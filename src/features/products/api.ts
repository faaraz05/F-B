import type { Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type { ProductFormValues, RecipeItemFormValues } from "./schemas";

export type ProductRow = Tables<"products">;
export type ProductPriceRow = Tables<"product_prices">;
export type RecipeRow = Tables<"recipes">;
export type RecipeItemRow = Tables<"recipe_items">;
export type RawMaterialRow = Tables<"raw_materials">;

export interface RecipeWithItems extends RecipeRow {
  recipe_items: RecipeItemRow[];
}

function toDbError(
  err: { code?: string; message?: string },
  duplicateMessage = "A record with that value already exists.",
): Error {
  const msg = (err.message ?? "").toLowerCase();
  if (
    err.code === "42501" ||
    msg.includes("row-level security") ||
    msg.includes("permission denied") ||
    msg.includes("forbidden")
  ) {
    return new Error("You do not have permission to perform this action.");
  }
  if (err.code === "23505") {
    return new Error(duplicateMessage);
  }
  if (err.code === "23503") {
    return new Error("Referenced record was not found or cannot be changed.");
  }
  if (err.code === "23514") {
    return new Error("One or more values violate validation rules.");
  }
  return new Error(err.message || "Request failed. Please try again.");
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

export async function listProducts(): Promise<ProductRow[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function getProduct(id: number): Promise<ProductRow> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .single();

  if (error) throw toDbError(error);
  return data;
}

export async function createProduct(
  values: ProductFormValues,
): Promise<ProductRow> {
  const roundedPrice = round2(values.price);
  const { data, error } = await supabase
    .from("products")
    .insert({
      name: values.name,
      price: roundedPrice,
      shelf_life_days: values.shelf_life_days,
      recyclable: values.recyclable,
      active: values.active,
    })
    .select()
    .single();

  if (error) {
    throw toDbError(error, "A product with this name already exists.");
  }

  // Record initial price in product_prices history
  const { error: priceError } = await supabase.from("product_prices").insert({
    product_id: data.id,
    price: roundedPrice,
  });

  if (priceError) {
    throw toDbError(priceError);
  }

  return data;
}

export async function updateProduct(
  id: number,
  values: ProductFormValues,
  previousPrice?: number,
): Promise<ProductRow> {
  const { data, error } = await supabase
    .from("products")
    .update({
      name: values.name,
      shelf_life_days: values.shelf_life_days,
      recyclable: values.recyclable,
      active: values.active,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    throw toDbError(error, "A product with this name already exists.");
  }

  const nextPrice = round2(values.price);
  const priceChanged =
    previousPrice === undefined || round2(previousPrice) !== nextPrice;

  if (priceChanged) {
    await changePrice(id, nextPrice);
    return getProduct(id);
  }

  return data;
}

export async function setProductActive(
  id: number,
  active: boolean,
): Promise<ProductRow> {
  const { data, error } = await supabase
    .from("products")
    .update({ active })
    .eq("id", id)
    .select()
    .single();

  if (error) throw toDbError(error);
  return data;
}

export async function changePrice(
  productId: number,
  price: number,
): Promise<number> {
  const { data, error } = await supabase.rpc("change_price", {
    p_product_id: productId,
    p_price: round2(price),
  });

  if (error) throw toDbError(error);
  return data;
}

export async function listProductPrices(
  productId: number,
): Promise<ProductPriceRow[]> {
  const { data, error } = await supabase
    .from("product_prices")
    .select("*")
    .eq("product_id", productId)
    .order("effective_from", { ascending: false })
    .order("id", { ascending: false });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listRawMaterials(): Promise<RawMaterialRow[]> {
  const { data, error } = await supabase
    .from("raw_materials")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function getProductRecipe(
  productId: number,
): Promise<RecipeWithItems | null> {
  const { data, error } = await supabase
    .from("recipes")
    .select(
      "id, product_id, notes, active, created_at, updated_at, recipe_items(id, recipe_id, material_id, qty_per_100_pieces, created_at, updated_at)",
    )
    .eq("product_id", productId)
    .maybeSingle();

  if (error) throw toDbError(error);
  if (!data) return null;

  const typed = data as unknown as RecipeWithItems;
  return {
    ...typed,
    recipe_items: [...(typed.recipe_items ?? [])].sort((a, b) => a.id - b.id),
  };
}

async function ensureRecipeForProduct(productId: number): Promise<RecipeRow> {
  const { data: existing, error: selectError } = await supabase
    .from("recipes")
    .select("*")
    .eq("product_id", productId)
    .maybeSingle();

  if (selectError) throw toDbError(selectError);
  if (existing) return existing;

  const { data: created, error: insertError } = await supabase
    .from("recipes")
    .insert({ product_id: productId, active: true })
    .select()
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: retry, error: retryError } = await supabase
        .from("recipes")
        .select("*")
        .eq("product_id", productId)
        .single();
      if (retryError) throw toDbError(retryError);
      return retry;
    }
    throw toDbError(insertError);
  }

  return created;
}

export async function updateRecipeNotes(
  productId: number,
  notes: string,
): Promise<RecipeRow> {
  const recipe = await ensureRecipeForProduct(productId);
  const { data, error } = await supabase
    .from("recipes")
    .update({ notes: notes.trim() || null })
    .eq("id", recipe.id)
    .select()
    .single();

  if (error) throw toDbError(error);
  return data;
}

export async function addRecipeItem(
  productId: number,
  values: RecipeItemFormValues,
): Promise<RecipeItemRow> {
  const recipe = await ensureRecipeForProduct(productId);
  const { data, error } = await supabase
    .from("recipe_items")
    .insert({
      recipe_id: recipe.id,
      material_id: values.material_id,
      qty_per_100_pieces: round3(values.qty_per_100_pieces),
    })
    .select()
    .single();

  if (error) {
    throw toDbError(
      error,
      "This raw material is already in the recipe. Edit its quantity instead.",
    );
  }
  return data;
}

export async function updateRecipeItem(
  itemId: number,
  values: RecipeItemFormValues,
): Promise<RecipeItemRow> {
  const { data, error } = await supabase
    .from("recipe_items")
    .update({
      material_id: values.material_id,
      qty_per_100_pieces: round3(values.qty_per_100_pieces),
    })
    .eq("id", itemId)
    .select()
    .single();

  if (error) {
    throw toDbError(
      error,
      "This raw material is already in the recipe.",
    );
  }
  return data;
}

export async function deleteRecipeItem(itemId: number): Promise<void> {
  const { error } = await supabase
    .from("recipe_items")
    .delete()
    .eq("id", itemId);

  if (error) throw toDbError(error);
}

export async function getLatestRate(
  materialId: number,
): Promise<number | null> {
  const { data, error } = await supabase.rpc("latest_rate", {
    p_material_id: materialId,
  });

  if (error) throw toDbError(error);
  if (data === null || data === undefined) return null;
  const num = Number(data);
  return Number.isFinite(num) ? num : null;
}

export async function getLatestRatesForMaterials(
  materialIds: number[],
): Promise<Record<number, number | null>> {
  const uniqueIds = Array.from(
    new Set(materialIds.filter((id) => Number.isInteger(id) && id > 0)),
  );
  if (uniqueIds.length === 0) {
    return {};
  }

  const entries = await Promise.all(
    uniqueIds.map(async (materialId) => {
      const rate = await getLatestRate(materialId);
      return [materialId, rate] as const;
    }),
  );

  return Object.fromEntries(entries);
}
