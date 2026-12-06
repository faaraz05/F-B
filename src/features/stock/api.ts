import type { Json, Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type {
  OpeningStockFormValues,
  PurchaseFormValues,
  RawMaterialFormValues,
  StockAdjustmentFormValues,
  SupplierFormValues,
} from "./schemas";

export type RawMaterialRow = Tables<"raw_materials">;
export type SupplierRow = Tables<"suppliers">;
export type PurchaseRow = Tables<"purchases">;
export type PurchaseItemRow = Tables<"purchase_items">;
export type RawMaterialMovementRow = Tables<"raw_material_movements">;

export interface RawMaterialStockRow {
  material_id: number;
  name: string;
  unit: string;
  reorder_level: number;
  active: boolean;
  stock_qty: number;
}

export interface PurchaseItemWithMaterial {
  id: number;
  purchase_id: number;
  material_id: number;
  qty: number;
  rate: number;
  line_total: number | null;
  raw_materials: { id: number; name: string; unit: string } | null;
}

export interface PurchaseWithRelations {
  id: number;
  supplier_id: number;
  bill_no: string;
  purchase_date: string;
  total: number;
  notes: string | null;
  client_request_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  suppliers: { id: number; name: string } | null;
  purchase_items: PurchaseItemWithMaterial[];
}

export interface RawMaterialMovementWithMaterial {
  id: number;
  material_id: number;
  qty: number;
  type: "purchase" | "production_use" | "adjustment" | "wastage" | "void";
  source_table: string;
  source_id: number | null;
  batch_id: number | null;
  reason: string | null;
  client_request_id: string | null;
  user_id: string;
  created_at: string;
  updated_at: string;
  raw_materials: { id: number; name: string; unit: string } | null;
}

export { createIdempotencyKey } from "./schemas";

export function toStockError(err: {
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

  if (err.code === "23505") {
    if (msg.includes("raw_materials") || msg.includes("name")) {
      return new Error("A raw material with that name already exists.");
    }
    return new Error("A duplicate record already exists.");
  }

  if (err.code === "23503") {
    return new Error("Selected supplier or raw material was not found.");
  }

  if (msg.includes("reason is mandatory")) {
    return new Error("Reason is mandatory for stock adjustments.");
  }
  if (msg.includes("qty must be non-zero")) {
    return new Error("Adjustment quantity cannot be zero.");
  }
  if (msg.includes("opening stock qty must be greater than zero")) {
    return new Error("Opening stock quantity must be greater than zero.");
  }
  if (msg.includes("bill_no is required")) {
    return new Error("Bill number is required.");
  }
  if (msg.includes("purchase_date is required")) {
    return new Error("Purchase date is required.");
  }
  if (msg.includes("items must be a non-empty array")) {
    return new Error("Add at least one purchase item.");
  }
  if (msg.includes("each purchase item requires")) {
    return new Error(
      "Each purchase item requires a material, quantity > 0, and rate >= 0.",
    );
  }
  if (err.code === "23514") {
    return new Error("One or more values failed database validation.");
  }

  return new Error(raw || "Request failed. Please try again.");
}

export async function listRawMaterialStock(): Promise<RawMaterialStockRow[]> {
  const { data, error } = await supabase
    .from("v_raw_material_stock")
    .select("material_id, name, unit, reorder_level, active, stock_qty")
    .order("name", { ascending: true });

  if (error) throw toStockError(error);
  return (data ?? []).map((row) => ({
    material_id: row.material_id,
    name: row.name,
    unit: row.unit,
    reorder_level: Number(row.reorder_level ?? 0),
    active: Boolean(row.active),
    stock_qty: Number(row.stock_qty ?? 0),
  }));
}

export async function listRawMaterials(): Promise<RawMaterialRow[]> {
  const { data, error } = await supabase
    .from("raw_materials")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toStockError(error);
  return data ?? [];
}

export async function createRawMaterial(
  values: RawMaterialFormValues,
): Promise<RawMaterialRow> {
  const { data, error } = await supabase
    .from("raw_materials")
    .insert({
      name: values.name,
      unit: values.unit,
      reorder_level: Number(values.reorder_level.toFixed(3)),
      active: values.active,
    })
    .select()
    .single();

  if (error) throw toStockError(error);
  return data;
}

export async function updateRawMaterial(
  id: number,
  values: RawMaterialFormValues,
): Promise<RawMaterialRow> {
  const { data, error } = await supabase
    .from("raw_materials")
    .update({
      name: values.name,
      unit: values.unit,
      reorder_level: Number(values.reorder_level.toFixed(3)),
      active: values.active,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) throw toStockError(error);
  return data;
}

export async function setRawMaterialActive(
  id: number,
  active: boolean,
): Promise<RawMaterialRow> {
  const { data, error } = await supabase
    .from("raw_materials")
    .update({ active })
    .eq("id", id)
    .select()
    .single();

  if (error) throw toStockError(error);
  return data;
}

export async function listSuppliers(): Promise<SupplierRow[]> {
  const { data, error } = await supabase
    .from("suppliers")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toStockError(error);
  return data ?? [];
}

export async function createSupplier(
  values: SupplierFormValues,
): Promise<SupplierRow> {
  const { data, error } = await supabase
    .from("suppliers")
    .insert({
      name: values.name,
      phone: values.phone || null,
      gst_no: values.gst_no || null,
      address: values.address || null,
      active: values.active,
    })
    .select()
    .single();

  if (error) throw toStockError(error);
  return data;
}

export async function updateSupplier(
  id: number,
  values: SupplierFormValues,
): Promise<SupplierRow> {
  const { data, error } = await supabase
    .from("suppliers")
    .update({
      name: values.name,
      phone: values.phone || null,
      gst_no: values.gst_no || null,
      address: values.address || null,
      active: values.active,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) throw toStockError(error);
  return data;
}

export async function setSupplierActive(
  id: number,
  active: boolean,
): Promise<SupplierRow> {
  const { data, error } = await supabase
    .from("suppliers")
    .update({ active })
    .eq("id", id)
    .select()
    .single();

  if (error) throw toStockError(error);
  return data;
}

export async function listPurchases(): Promise<PurchaseWithRelations[]> {
  const { data, error } = await supabase
    .from("purchases")
    .select(
      "id, supplier_id, bill_no, purchase_date, total, notes, client_request_id, created_by, created_at, updated_at, suppliers(id, name), purchase_items(id, purchase_id, material_id, qty, rate, line_total, raw_materials(id, name, unit))",
    )
    .order("purchase_date", { ascending: false })
    .order("id", { ascending: false });

  if (error) throw toStockError(error);
  return (data ?? []) as unknown as PurchaseWithRelations[];
}

export async function listPurchaseItems(
  purchaseId: number,
): Promise<PurchaseItemWithMaterial[]> {
  const { data, error } = await supabase
    .from("purchase_items")
    .select(
      "id, purchase_id, material_id, qty, rate, line_total, raw_materials(id, name, unit)",
    )
    .eq("purchase_id", purchaseId)
    .order("id", { ascending: true });

  if (error) throw toStockError(error);
  return (data ?? []) as unknown as PurchaseItemWithMaterial[];
}

export async function createPurchase(
  values: PurchaseFormValues,
  clientRequestId: string,
): Promise<number> {
  const itemsPayload: Json = values.items.map((item) => ({
    material_id: item.material_id,
    qty: Number(item.qty.toFixed(3)),
    rate: Number(item.rate.toFixed(2)),
  }));

  const { data, error } = await supabase.rpc("create_purchase", {
    p_supplier_id: values.supplier_id,
    p_bill_no: values.bill_no,
    p_purchase_date: values.purchase_date,
    p_items: itemsPayload,
    p_notes: values.notes || undefined,
    p_client_request_id: clientRequestId,
  });

  if (error) throw toStockError(error);
  return data;
}

export async function adjustStock(
  values: StockAdjustmentFormValues,
  clientRequestId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc("adjust_stock", {
    p_kind: "raw_material",
    p_item_id: values.material_id,
    p_qty: Number(values.qty.toFixed(3)),
    p_reason: values.reason,
    p_client_request_id: clientRequestId,
  });

  if (error) throw toStockError(error);
  return data;
}

export async function setOpeningStock(
  values: OpeningStockFormValues,
  clientRequestId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc("set_opening_stock", {
    p_material_id: values.material_id,
    p_qty: Number(values.qty.toFixed(3)),
    p_client_request_id: clientRequestId,
  });

  if (error) throw toStockError(error);
  return data;
}

export async function listRawMaterialMovements(
  materialId?: number | null,
): Promise<RawMaterialMovementWithMaterial[]> {
  let query = supabase
    .from("raw_material_movements")
    .select(
      "id, material_id, qty, type, source_table, source_id, batch_id, reason, client_request_id, user_id, created_at, updated_at, raw_materials(id, name, unit)",
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (materialId && Number.isInteger(materialId) && materialId > 0) {
    query = query.eq("material_id", materialId);
  }

  const { data, error } = await query;
  if (error) throw toStockError(error);
  return (data ?? []) as unknown as RawMaterialMovementWithMaterial[];
}
