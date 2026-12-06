import type { Json, Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type {
  CancelOrderValues,
  EditOrderValues,
  OrderFormValues,
  OrderStatus,
  RepeatOrderValues,
  TemplateFormValues,
} from "./schemas";

export type OrderRow = Tables<"orders">;
export type OrderItemRow = Tables<"order_items">;
export type OrderTemplateRow = Tables<"order_templates">;
export type OrderTemplateItemRow = Tables<"order_template_items">;
export type OrderValueRow = Tables<"v_order_value">;
export type DailyOrderSummaryRow = Tables<"v_daily_order_summary">;
export type CustomerRow = Tables<"customers">;
export type RouteRow = Tables<"routes">;
export type ProductRow = Tables<"products">;
export type CustomerPriceRow = Tables<"customer_prices">;

export interface OrderListRecord {
  id: number;
  customer_id: number;
  order_date: string;
  delivery_date: string;
  route_id: number | null;
  status: OrderStatus;
  cancel_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  customers: {
    id: number;
    name: string;
    contact: string | null;
    route_id: number | null;
    credit_limit: number;
    active: boolean;
  } | null;
  routes: {
    id: number;
    name: string;
  } | null;
}

export interface OrderItemDeliveryInfo {
  id: number;
  confirmed_at: string | null;
  delivered: number;
  returned: number;
  reason: string | null;
  over_delivered: boolean;
}

export interface OrderItemDetail {
  id: number;
  order_id: number;
  product_id: number;
  qty: number;
  unit_price: number;
  created_at: string;
  updated_at: string;
  products: {
    id: number;
    name: string;
    price: number;
    active: boolean;
  } | null;
  delivery_items: OrderItemDeliveryInfo | null;
}

export interface OrderTemplateWithItems {
  id: number;
  name: string;
  customer_id: number;
  route_id: number | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  customers: {
    id: number;
    name: string;
    route_id: number | null;
  } | null;
  routes: {
    id: number;
    name: string;
  } | null;
  order_template_items: Array<{
    id: number;
    product_id: number;
    qty: number;
    products: {
      id: number;
      name: string;
      price: number;
      active: boolean;
    } | null;
  }>;
}

export interface EditOrderResult {
  order_id: number;
  plan_warning: boolean;
}

export interface OrderListFilters {
  delivery_date?: string;
  status?: string;
  customer_id?: number | null;
  route_id?: number | null;
}

function toDbError(err: { code?: string; message?: string }): Error {
  const msg = (err.message ?? "").toLowerCase();
  if (
    err.code === "42501" ||
    msg.includes("row-level security") ||
    msg.includes("permission denied") ||
    msg.includes("forbidden")
  ) {
    return new Error("You do not have permission to perform this action.");
  }
  return new Error(err.message || "Request failed. Please try again.");
}

export async function listOrders(
  filters?: OrderListFilters,
): Promise<OrderListRecord[]> {
  let query = supabase
    .from("orders")
    .select(
      "id, customer_id, order_date, delivery_date, route_id, status, cancel_reason, notes, created_at, updated_at, customers(id, name, contact, route_id, credit_limit, active), routes(id, name)",
    )
    .order("delivery_date", { ascending: false })
    .order("id", { ascending: false });

  if (filters?.delivery_date) {
    query = query.eq("delivery_date", filters.delivery_date);
  }
  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }
  if (filters?.customer_id && filters.customer_id > 0) {
    query = query.eq("customer_id", filters.customer_id);
  }
  if (filters?.route_id && filters.route_id > 0) {
    query = query.eq("route_id", filters.route_id);
  }

  const { data, error } = await query;
  if (error) throw toDbError(error);
  return (data ?? []) as unknown as OrderListRecord[];
}

export async function listOrderValues(): Promise<OrderValueRow[]> {
  const { data, error } = await supabase.from("v_order_value").select("*");
  if (error) throw toDbError(error);
  return data ?? [];
}

export async function getOrder(id: number): Promise<OrderListRecord> {
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, customer_id, order_date, delivery_date, route_id, status, cancel_reason, notes, created_at, updated_at, customers(id, name, contact, route_id, credit_limit, active), routes(id, name)",
    )
    .eq("id", id)
    .single();

  if (error) throw toDbError(error);
  return data as unknown as OrderListRecord;
}

export async function listOrderItems(
  orderId: number,
): Promise<OrderItemDetail[]> {
  const { data, error } = await supabase
    .from("order_items")
    .select(
      "id, order_id, product_id, qty, unit_price, created_at, updated_at, products(id, name, price, active), delivery_items(id, confirmed_at, delivered, returned, reason, over_delivered)",
    )
    .eq("order_id", orderId)
    .order("id", { ascending: true });

  if (error) throw toDbError(error);
  return (data ?? []) as unknown as OrderItemDetail[];
}

export async function getOrderValue(
  orderId: number,
): Promise<OrderValueRow | null> {
  const { data, error } = await supabase
    .from("v_order_value")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle();

  if (error) throw toDbError(error);
  return data;
}

export async function listOrderTemplates(): Promise<OrderTemplateWithItems[]> {
  const { data, error } = await supabase
    .from("order_templates")
    .select(
      "id, name, customer_id, route_id, notes, active, created_at, updated_at, customers(id, name, route_id), routes(id, name), order_template_items(id, product_id, qty, products(id, name, price, active))",
    )
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return (data ?? []) as unknown as OrderTemplateWithItems[];
}

export async function listDailyOrderSummary(
  deliveryDate: string,
): Promise<DailyOrderSummaryRow[]> {
  const { data, error } = await supabase
    .from("v_daily_order_summary")
    .select("*")
    .eq("delivery_date", deliveryDate)
    .order("route_name", { ascending: true })
    .order("product_name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listCustomers(): Promise<CustomerRow[]> {
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listRoutes(): Promise<RouteRow[]> {
  const { data, error } = await supabase
    .from("routes")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listProducts(): Promise<ProductRow[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listCustomerPrices(
  customerId: number,
): Promise<CustomerPriceRow[]> {
  const { data, error } = await supabase
    .from("customer_prices")
    .select("*")
    .eq("customer_id", customerId)
    .eq("active", true);

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function createOrder(
  values: OrderFormValues,
  clientRequestId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc("create_order", {
    p_customer_id: values.customer_id,
    p_delivery_date: values.delivery_date,
    p_route_id: values.route_id as unknown as number,
    p_items: values.items.map((item) => ({
      product_id: item.product_id,
      qty: item.qty,
    })) as unknown as Json,
    p_notes: values.notes ? values.notes : undefined,
    p_client_request_id: clientRequestId,
  });

  if (error) throw toDbError(error);
  return Number(data);
}

export async function editOrder(
  orderId: number,
  values: EditOrderValues,
): Promise<EditOrderResult> {
  const { data, error } = await supabase.rpc("edit_order", {
    p_order_id: orderId,
    p_delivery_date: values.delivery_date,
    p_route_id: values.route_id as unknown as number,
    p_items: values.items.map((item) => ({
      product_id: item.product_id,
      qty: item.qty,
    })) as unknown as Json,
    p_notes: values.notes ? values.notes : undefined,
  });

  if (error) throw toDbError(error);

  const parsed = (data ?? {}) as Partial<EditOrderResult>;
  return {
    order_id: Number(parsed.order_id ?? orderId),
    plan_warning: Boolean(parsed.plan_warning),
  };
}

export async function cancelOrder(
  orderId: number,
  values: CancelOrderValues,
): Promise<void> {
  const { error } = await supabase.rpc("cancel_order", {
    p_order_id: orderId,
    p_reason: values.reason,
  });

  if (error) throw toDbError(error);
}

export async function repeatOrder(
  values: RepeatOrderValues,
  clientRequestId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc("repeat_order", {
    p_source_type: values.source_type,
    p_source_id: values.source_id,
    p_new_delivery_date: values.new_delivery_date,
    p_client_request_id: clientRequestId,
  });

  if (error) throw toDbError(error);
  return Number(data);
}

export async function saveOrderTemplate(
  values: TemplateFormValues,
): Promise<number> {
  const { data, error } = await supabase.rpc("save_order_template", {
    p_name: values.name,
    p_customer_id: values.customer_id,
    p_route_id: values.route_id as unknown as number,
    p_items: values.items.map((item) => ({
      product_id: item.product_id,
      qty: item.qty,
    })) as unknown as Json,
    p_notes: values.notes ? values.notes : undefined,
  });

  if (error) throw toDbError(error);
  return Number(data);
}
