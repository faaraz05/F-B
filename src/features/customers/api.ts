import type { Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type {
  CustomerFormValues,
  CustomerType,
  RouteFormValues,
} from "./schemas";

export type RouteRow = Tables<"routes">;
export type ProductRow = Tables<"products">;
export type CustomerPriceRow = Tables<"customer_prices">;
export type ActivityLogRow = Tables<"activity_log">;

export interface CustomerWithRoute {
  id: number;
  name: string;
  type: CustomerType;
  contact: string | null;
  delivery_address: string | null;
  route_id: number | null;
  gst_no: string | null;
  payment_terms: string | null;
  credit_limit: number;
  opening_bal: number;
  active: boolean;
  created_at: string;
  updated_at: string;
  routes: { id: number; name: string; active: boolean } | null;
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
  if (err.code === "23505") {
    return new Error("A record with that name already exists.");
  }
  return new Error(err.message || "Request failed. Please try again.");
}

function toPayload(values: CustomerFormValues) {
  return {
    name: values.name,
    type: values.type,
    contact: values.contact || null,
    delivery_address: values.delivery_address || null,
    route_id: values.route_id ?? null,
    gst_no: values.gst_no || null,
    payment_terms: values.payment_terms || null,
    credit_limit: Number(values.credit_limit.toFixed(2)),
    opening_bal: Number(values.opening_bal.toFixed(2)),
  };
}

export async function listCustomers(): Promise<CustomerWithRoute[]> {
  const { data, error } = await supabase
    .from("customers")
    .select(
      "id, name, type, contact, delivery_address, route_id, gst_no, payment_terms, credit_limit, opening_bal, active, created_at, updated_at, routes(id, name, active)",
    )
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return (data ?? []) as unknown as CustomerWithRoute[];
}

export async function getCustomer(id: number): Promise<CustomerWithRoute> {
  const { data, error } = await supabase
    .from("customers")
    .select(
      "id, name, type, contact, delivery_address, route_id, gst_no, payment_terms, credit_limit, opening_bal, active, created_at, updated_at, routes(id, name, active)",
    )
    .eq("id", id)
    .single();

  if (error) throw toDbError(error);
  return data as unknown as CustomerWithRoute;
}

export async function createCustomer(
  values: CustomerFormValues,
): Promise<Tables<"customers">> {
  const { data, error } = await supabase
    .from("customers")
    .insert(toPayload(values))
    .select()
    .single();

  if (error) throw toDbError(error);
  return data;
}

export async function updateCustomer(
  id: number,
  values: CustomerFormValues,
): Promise<Tables<"customers">> {
  const { data, error } = await supabase
    .from("customers")
    .update(toPayload(values))
    .eq("id", id)
    .select()
    .single();

  if (error) throw toDbError(error);
  return data;
}

export async function setCustomerActive(
  id: number,
  active: boolean,
): Promise<Tables<"customers">> {
  const { data, error } = await supabase
    .from("customers")
    .update({ active })
    .eq("id", id)
    .select()
    .single();

  if (error) throw toDbError(error);
  return data;
}

export async function listRoutes(): Promise<RouteRow[]> {
  const { data, error } = await supabase
    .from("routes")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function createRoute(values: RouteFormValues): Promise<RouteRow> {
  const { data, error } = await supabase
    .from("routes")
    .insert({ name: values.name })
    .select()
    .single();

  if (error) throw toDbError(error);
  return data;
}

export async function updateRoute(
  id: number,
  values: { name: string; active?: boolean },
): Promise<RouteRow> {
  const { data, error } = await supabase
    .from("routes")
    .update(values)
    .eq("id", id)
    .select()
    .single();

  if (error) throw toDbError(error);
  return data;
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
    .order("product_id", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function setCustomerPrice(input: {
  customerId: number;
  productId: number;
  price: number;
  active: boolean;
}): Promise<number> {
  const { data, error } = await supabase.rpc("set_customer_price", {
    p_customer_id: input.customerId,
    p_product_id: input.productId,
    p_price: Number(input.price.toFixed(2)),
    p_active: input.active,
  });

  if (error) throw toDbError(error);
  return data;
}

export async function listCustomerPriceHistory(
  priceIds: number[],
): Promise<ActivityLogRow[]> {
  if (priceIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from("activity_log")
    .select("*")
    .eq("entity", "customer_prices")
    .in(
      "entity_id",
      priceIds.map((id) => String(id)),
    )
    .order("at", { ascending: false });

  if (error) throw toDbError(error);
  return data ?? [];
}
