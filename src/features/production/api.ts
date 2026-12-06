import type { Json, Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type {
  CloseDayRecycleFormValues,
  PlanItemValues,
  RecordBatchFormValues,
} from "./schemas";

export type ProductRow = Tables<"products">;
export type ProductionPlanRow = Tables<"production_plans">;
export type ProductionPlanItemRow = Tables<"production_plan_items">;
export type ProductionBatchRow = Tables<"production_batches">;
export type BatchMaterialRow = Tables<"batch_materials">;
export type RecipeRow = Tables<"recipes">;
export type RecipeItemRow = Tables<"recipe_items">;

export interface DailyOrderSummaryRow {
  delivery_date: string;
  product_id: number;
  product_name: string;
  route_id: number | null;
  route_name: string | null;
  total_qty: number;
}

export interface ProductionPlanItemWithProduct extends ProductionPlanItemRow {
  products: {
    id: number;
    name: string;
    recyclable: boolean;
    shelf_life_days: number;
    active: boolean;
  } | null;
}

export interface BatchMaterialWithMaterial extends BatchMaterialRow {
  raw_materials: {
    id: number;
    name: string;
    unit: string;
  } | null;
}

export interface ProductionBatchWithDetails extends ProductionBatchRow {
  products: {
    id: number;
    name: string;
    recyclable: boolean;
    shelf_life_days: number;
  } | null;
  batch_materials: BatchMaterialWithMaterial[];
}

export interface FinishedGoodsStockRow {
  product_id: number;
  name: string;
  recyclable: boolean;
  shelf_life_days: number;
  active: boolean;
  stock_qty: number;
}

export interface RawMaterialStockRow {
  material_id: number;
  name: string;
  unit: string;
  reorder_level: number;
  active: boolean;
  stock_qty: number;
}

export interface RecycledStockRow {
  product_id: number;
  name: string;
  recyclable: boolean;
  active: boolean;
  stock_qty: number;
}

export interface WastageReportRow {
  report_date: string;
  product_id: number;
  product_name: string;
  wastage_qty: number;
  wastage_value: number;
  recycle_loss_qty: number;
  recycle_loss_value: number;
  total_loss_qty: number;
  total_loss_value: number;
}

export interface RecipeItemWithMaterial extends RecipeItemRow {
  raw_materials: {
    id: number;
    name: string;
    unit: string;
  } | null;
}

export interface RecipeWithItems extends RecipeRow {
  recipe_items: RecipeItemWithMaterial[];
}

export interface RemainingMaterialSnapshot {
  material_id: number;
  name: string;
  unit: string;
  stock_qty: number;
}

export interface RecordBatchResult {
  batch_id: number;
  batch_no: string;
  expiry_date: string;
  remaining_materials: RemainingMaterialSnapshot[];
}

export { createIdempotencyKey } from "./schemas";

export function toProductionError(err: {
  code?: string;
  message?: string;
  details?: string;
}): Error {
  const raw = err.message ?? "";
  const msg = raw.toLowerCase();

  if (
    err.code === "42501" ||
    msg.includes("row-level security") ||
    msg.includes("permission denied") ||
    msg.includes("forbidden")
  ) {
    return new Error("You do not have permission to perform this action.");
  }

  if (msg.includes("active recipe not found")) {
    return new Error(
      "No active recipe found for this product. Configure its recipe in Products first.",
    );
  }

  if (msg.includes("insufficient raw material stock")) {
    return new Error(
      `${raw}. Enable negative stock override and provide a mandatory reason to continue.`,
    );
  }

  if (msg.includes("insufficient recycled stock")) {
    return new Error(raw);
  }

  if (msg.includes("recycled stock can only be used for recyclable products")) {
    return new Error(
      "Recycled stock can only be used for recyclable products.",
    );
  }

  if (msg.includes("is not recyclable")) {
    return new Error("Only recyclable products can be closed to recycled stock.");
  }

  if (msg.includes("loss_pct must be between 20 and 30")) {
    return new Error("Loss percentage must be between 20% and 30%.");
  }

  if (msg.includes("closing stock recycle qty must be a whole integer")) {
    return new Error("Closing stock quantity must be a whole integer.");
  }

  if (err.code === "23505") {
    return new Error("A duplicate production record already exists.");
  }

  if (err.code === "23503") {
    return new Error("Referenced product, material, or plan was not found.");
  }

  if (err.code === "23514") {
    return new Error("One or more values failed validation rules.");
  }

  return new Error(raw || "Request failed. Please try again.");
}

export async function listProducts(): Promise<ProductRow[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toProductionError(error);
  return data ?? [];
}

export async function listActiveRecipes(): Promise<RecipeWithItems[]> {
  const { data, error } = await supabase
    .from("recipes")
    .select(
      "id, product_id, notes, active, created_at, updated_at, recipe_items(id, recipe_id, material_id, qty_per_100_pieces, created_at, updated_at, raw_materials(id, name, unit))",
    )
    .eq("active", true)
    .order("product_id", { ascending: true });

  if (error) throw toProductionError(error);
  const rows = (data ?? []) as unknown as RecipeWithItems[];
  return rows.map((recipe) => ({
    ...recipe,
    recipe_items: [...(recipe.recipe_items ?? [])].sort((a, b) => a.id - b.id),
  }));
}

export async function listDailyOrderSummary(
  deliveryDate: string,
): Promise<DailyOrderSummaryRow[]> {
  const { data, error } = await supabase
    .from("v_daily_order_summary")
    .select(
      "delivery_date, product_id, product_name, route_id, route_name, total_qty",
    )
    .eq("delivery_date", deliveryDate)
    .order("product_name", { ascending: true });

  if (error) throw toProductionError(error);
  return (data ?? []).map((row) => ({
    delivery_date: row.delivery_date,
    product_id: row.product_id,
    product_name: row.product_name,
    route_id: row.route_id,
    route_name: row.route_name,
    total_qty: Number(row.total_qty ?? 0),
  }));
}

export async function getProductionPlanByDate(
  planDate: string,
): Promise<ProductionPlanRow | null> {
  const { data, error } = await supabase
    .from("production_plans")
    .select("*")
    .eq("plan_date", planDate)
    .maybeSingle();

  if (error) throw toProductionError(error);
  return data ?? null;
}

export async function listUnclosedPreviousPlans(
  beforeDate: string,
): Promise<ProductionPlanRow[]> {
  const { data, error } = await supabase
    .from("production_plans")
    .select("*")
    .lt("plan_date", beforeDate)
    .is("day_closed_at", null)
    .order("plan_date", { ascending: false })
    .limit(10);

  if (error) throw toProductionError(error);
  return data ?? [];
}

export async function listProductionPlanItems(
  planId: number,
): Promise<ProductionPlanItemWithProduct[]> {
  const { data, error } = await supabase
    .from("production_plan_items")
    .select(
      "id, plan_id, product_id, ordered_qty, planned_qty, created_at, updated_at, products(id, name, recyclable, shelf_life_days, active)",
    )
    .eq("plan_id", planId)
    .order("product_id", { ascending: true });

  if (error) throw toProductionError(error);
  return (data ?? []) as unknown as ProductionPlanItemWithProduct[];
}

export async function listProductionBatches(
  limit = 50,
): Promise<ProductionBatchWithDetails[]> {
  const { data, error } = await supabase
    .from("production_batches")
    .select(
      "id, batch_no, production_date, expiry_date, product_id, qty_produced, wastage_qty, wastage_reason, recycled_used, client_request_id, created_by, created_at, updated_at, products(id, name, recyclable, shelf_life_days), batch_materials(id, batch_id, material_id, planned_qty, qty_used, is_overridden, created_at, updated_at, raw_materials(id, name, unit))",
    )
    .order("production_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);

  if (error) throw toProductionError(error);
  return (data ?? []) as unknown as ProductionBatchWithDetails[];
}

export async function listBatchMaterials(
  batchId: number,
): Promise<BatchMaterialWithMaterial[]> {
  const { data, error } = await supabase
    .from("batch_materials")
    .select(
      "id, batch_id, material_id, planned_qty, qty_used, is_overridden, created_at, updated_at, raw_materials(id, name, unit)",
    )
    .eq("batch_id", batchId)
    .order("id", { ascending: true });

  if (error) throw toProductionError(error);
  return (data ?? []) as unknown as BatchMaterialWithMaterial[];
}

export async function listFinishedGoodsStock(): Promise<
  FinishedGoodsStockRow[]
> {
  const { data, error } = await supabase
    .from("v_finished_goods_stock")
    .select("product_id, name, recyclable, shelf_life_days, active, stock_qty")
    .order("name", { ascending: true });

  if (error) throw toProductionError(error);
  return (data ?? []).map((row) => ({
    product_id: row.product_id,
    name: row.name,
    recyclable: Boolean(row.recyclable),
    shelf_life_days: Number(row.shelf_life_days ?? 0),
    active: Boolean(row.active),
    stock_qty: Number(row.stock_qty ?? 0),
  }));
}

export async function listRawMaterialStock(): Promise<RawMaterialStockRow[]> {
  const { data, error } = await supabase
    .from("v_raw_material_stock")
    .select("material_id, name, unit, reorder_level, active, stock_qty")
    .order("name", { ascending: true });

  if (error) throw toProductionError(error);
  return (data ?? []).map((row) => ({
    material_id: row.material_id,
    name: row.name,
    unit: row.unit,
    reorder_level: Number(row.reorder_level ?? 0),
    active: Boolean(row.active),
    stock_qty: Number(row.stock_qty ?? 0),
  }));
}

export async function listRecycledStock(): Promise<RecycledStockRow[]> {
  const { data, error } = await supabase
    .from("v_recycled_stock")
    .select("product_id, name, recyclable, active, stock_qty")
    .order("name", { ascending: true });

  if (error) throw toProductionError(error);
  return (data ?? []).map((row) => ({
    product_id: row.product_id,
    name: row.name,
    recyclable: Boolean(row.recyclable),
    active: Boolean(row.active),
    stock_qty: Number(row.stock_qty ?? 0),
  }));
}

export async function listWastageReport(
  limit = 100,
): Promise<WastageReportRow[]> {
  const { data, error } = await supabase
    .from("v_wastage_report")
    .select(
      "report_date, product_id, product_name, wastage_qty, wastage_value, recycle_loss_qty, recycle_loss_value, total_loss_qty, total_loss_value",
    )
    .order("report_date", { ascending: false })
    .order("product_name", { ascending: true })
    .limit(limit);

  if (error) throw toProductionError(error);
  return (data ?? [])
    .filter(
      (row): row is typeof row & { report_date: string; product_id: number } =>
        row.report_date !== null && row.product_id !== null,
    )
    .map((row) => ({
      report_date: row.report_date,
      product_id: row.product_id,
      product_name: row.product_name,
      wastage_qty: Number(row.wastage_qty ?? 0),
      wastage_value: Number(row.wastage_value ?? 0),
      recycle_loss_qty: Number(row.recycle_loss_qty ?? 0),
      recycle_loss_value: Number(row.recycle_loss_value ?? 0),
      total_loss_qty: Number(row.total_loss_qty ?? 0),
      total_loss_value: Number(row.total_loss_value ?? 0),
    }));
}

export async function createProductionPlan(planDate: string): Promise<number> {
  const { data, error } = await supabase.rpc("create_production_plan", {
    p_plan_date: planDate,
  });

  if (error) throw toProductionError(error);
  return data;
}

export async function updateProductionPlanItem(
  planId: number,
  values: PlanItemValues,
): Promise<void> {
  const { error } = await supabase.rpc("update_production_plan_item", {
    p_plan_id: planId,
    p_product_id: values.product_id,
    p_planned_qty: values.planned_qty,
  });

  if (error) throw toProductionError(error);
}

export async function recordBatch(
  values: RecordBatchFormValues,
  clientRequestId: string,
): Promise<RecordBatchResult> {
  const overridesPayload = values.overrides.map((item) => ({
    material_id: item.material_id,
    qty_used: Number(item.qty_used.toFixed(3)),
  })) as unknown as Json;

  const { data, error } = await supabase.rpc("record_batch", {
    p_product_id: values.product_id,
    p_production_date: values.production_date,
    p_qty_produced: values.qty_produced,
    p_wastage_qty: values.wastage_qty,
    p_wastage_reason: values.wastage_reason || undefined,
    p_overrides: overridesPayload,
    p_recycled_used: Number(values.recycled_used.toFixed(3)),
    p_allow_negative: values.allow_negative,
    p_negative_reason: values.allow_negative
      ? values.negative_reason || undefined
      : undefined,
    p_client_request_id: clientRequestId,
  });

  if (error) throw toProductionError(error);

  const raw = (data ?? {}) as {
    batch_id?: number;
    batch_no?: string;
    expiry_date?: string;
    remaining_materials?: Array<{
      material_id: number;
      name: string;
      unit: string;
      stock_qty: number;
    }>;
  };

  return {
    batch_id: Number(raw.batch_id ?? 0),
    batch_no: String(raw.batch_no ?? ""),
    expiry_date: String(raw.expiry_date ?? ""),
    remaining_materials: (raw.remaining_materials ?? []).map((item) => ({
      material_id: Number(item.material_id),
      name: String(item.name),
      unit: String(item.unit),
      stock_qty: Number(item.stock_qty ?? 0),
    })),
  };
}

export async function recycleStock(
  values: CloseDayRecycleFormValues,
  clientRequestId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc("recycle_stock", {
    p_product_id: values.product_id,
    p_qty: values.qty,
    p_loss_pct: Number(values.loss_pct.toFixed(2)),
    p_entry_date: values.entry_date || undefined,
    p_source: "closing_stock",
    p_client_request_id: clientRequestId,
  });

  if (error) throw toProductionError(error);
  return data;
}
