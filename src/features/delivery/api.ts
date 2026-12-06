import type { UserProfile, UserRole } from "../../app/auth";
import type { Json, Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type { CreateDeliveryValues } from "./schemas";

export type RouteRow = Tables<"routes">;
export type DeliveryStatus = "Pending" | "Completed";
export type OrderStatus = "New" | "Pending" | "Delivered" | "Cancelled";

export interface DriverOption {
  user_id: string;
  name: string;
  role: UserRole;
  phone: string | null;
}

export interface DeliveryStopItem {
  delivery_item_id: number;
  delivery_id: number;
  order_item_id: number;
  order_id: number;
  product_id: number;
  product_name: string;
  recyclable: boolean;
  ordered_qty: number;
  unit_price: number;
  delivered: number;
  returned: number;
  reason: string | null;
  over_delivered: boolean;
  confirmed_at: string | null;
  confirmed_by: string | null;
  customer_id: number;
  customer_name: string;
  customer_contact: string | null;
  delivery_address: string | null;
  order_route_id: number | null;
  order_route_name: string | null;
  order_status: OrderStatus;
  order_notes: string | null;
  order_delivery_date: string;
}

export interface DeliveryWithItems {
  id: number;
  driver_id: string;
  route_id: number | null;
  route_name: string | null;
  delivered_on: string;
  status: DeliveryStatus;
  client_request_id: string | null;
  created_at: string;
  updated_at: string;
  items: DeliveryStopItem[];
}

export interface DeliveryCustomerStop {
  key: string;
  customer_id: number;
  customer_name: string;
  customer_contact: string | null;
  delivery_address: string | null;
  route_name: string | null;
  items: DeliveryStopItem[];
  allConfirmed: boolean;
  pendingCount: number;
  confirmedCount: number;
}

export interface AssignableOrderItem {
  order_item_id: number;
  order_id: number;
  order_date: string;
  delivery_date: string;
  order_status: OrderStatus;
  order_notes: string | null;
  customer_id: number;
  customer_name: string;
  customer_contact: string | null;
  delivery_address: string | null;
  route_id: number | null;
  route_name: string | null;
  product_id: number;
  product_name: string;
  recyclable: boolean;
  qty: number;
  unit_price: number;
}

export interface ConfirmDeliveryLinePayload {
  delivery_item_id?: number;
  order_item_id: number;
  delivered: number;
  returned: number;
  reason: string | null;
  over_delivered: boolean;
}

export interface ConfirmDeliveryInput {
  delivery_id: number;
  lines: ConfirmDeliveryLinePayload[];
  client_request_id: string;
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

function isPermissionError(err: { code?: string; message?: string }): boolean {
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "42501" ||
    msg.includes("row-level security") ||
    msg.includes("permission denied") ||
    msg.includes("forbidden")
  );
}

function unwrapOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function buildTelHref(contact: string | null | undefined): string | null {
  if (!contact) return null;
  const cleaned = contact.replace(/[^\d+]/g, "");
  if (!cleaned) return null;
  return `tel:${cleaned}`;
}

export function buildMapsHref(
  address: string | null | undefined,
  customerName?: string,
): string | null {
  const query = [customerName?.trim(), address?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(", ");
  if (!query) return null;
  return `https://maps.google.com/?q=${encodeURIComponent(query)}`;
}

export function formatDriverDisplay(
  driverId: string,
  driverMap: Map<string, DriverOption>,
  currentProfile?: Pick<UserProfile, "userId" | "employeeName"> | null,
): string {
  const known = driverMap.get(driverId);
  if (known) {
    return known.name;
  }
  if (currentProfile && currentProfile.userId === driverId) {
    return currentProfile.employeeName || "You";
  }
  return `Driver #${driverId.slice(0, 8)}`;
}

export function groupDeliveryStops(
  items: DeliveryStopItem[],
): DeliveryCustomerStop[] {
  const map = new Map<string, DeliveryCustomerStop>();

  for (const item of items) {
    const key = String(item.customer_id);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        customer_id: item.customer_id,
        customer_name: item.customer_name,
        customer_contact: item.customer_contact,
        delivery_address: item.delivery_address,
        route_name: item.order_route_name,
        items: [item],
        allConfirmed: Boolean(item.confirmed_at),
        pendingCount: item.confirmed_at ? 0 : 1,
        confirmedCount: item.confirmed_at ? 1 : 0,
      });
    } else {
      existing.items.push(item);
      if (item.confirmed_at) {
        existing.confirmedCount += 1;
      } else {
        existing.pendingCount += 1;
        existing.allConfirmed = false;
      }
    }
  }

  return Array.from(map.values());
}

export async function listRoutes(): Promise<RouteRow[]> {
  const { data, error } = await supabase
    .from("routes")
    .select("*")
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

interface RawEmployeeDriverRow {
  id: number;
  name: string;
  phone: string | null;
  active: boolean;
  profiles:
    | {
        user_id: string;
        role: string;
        active: boolean;
      }
    | Array<{
        user_id: string;
        role: string;
        active: boolean;
      }>
    | null;
}

/**
 * Lists sales drivers for delivery assignment and display.
 * - Owner can read employees + profiles directly via RLS.
 * - Accountant cannot read profiles/employees under Week 1 RLS, so permission
 *   denials or empty RLS results fall back gracefully to an empty list.
 * - Sales cannot read other users' profiles via RLS, so only the current user
 *   is returned from the authenticated session profile.
 */
export async function listDrivers(
  currentProfile: UserProfile | null,
): Promise<DriverOption[]> {
  if (!currentProfile) {
    return [];
  }

  if (currentProfile.role === "sales") {
    return [
      {
        user_id: currentProfile.userId,
        name: currentProfile.employeeName || "Me",
        role: "sales",
        phone: null,
      },
    ];
  }

  const { data, error } = await supabase
    .from("employees")
    .select("id, name, phone, active, profiles(user_id, role, active)")
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) {
    if (isPermissionError(error)) {
      return [];
    }
    throw toDbError(error);
  }

  const rows = (data ?? []) as unknown as RawEmployeeDriverRow[];
  const drivers: DriverOption[] = [];

  for (const emp of rows) {
    const profile = unwrapOne(emp.profiles);
    if (!profile || !profile.active) continue;
    if (profile.role !== "sales" && profile.role !== "owner") continue;
    drivers.push({
      user_id: profile.user_id,
      name: emp.name,
      role: profile.role as UserRole,
      phone: emp.phone,
    });
  }

  // Sort sales staff ahead of owner fallback so sales drivers are selected first
  drivers.sort((a, b) => {
    if (a.role !== b.role) {
      return a.role === "sales" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  if (drivers.length === 0) {
    return [
      {
        user_id: currentProfile.userId,
        name: currentProfile.employeeName || "Owner",
        role: currentProfile.role,
        phone: null,
      },
    ];
  }

  return drivers;
}

interface RawDeliveryRow {
  id: number;
  driver_id: string;
  route_id: number | null;
  delivered_on: string;
  status: string;
  client_request_id: string | null;
  created_at: string;
  updated_at: string;
  routes: { id: number; name: string } | { id: number; name: string }[] | null;
  delivery_items: Array<{
    id: number;
    delivery_id: number;
    order_item_id: number;
    delivered: number;
    returned: number;
    reason: string | null;
    over_delivered: boolean;
    confirmed_at: string | null;
    confirmed_by: string | null;
    order_items:
      | {
          id: number;
          order_id: number;
          product_id: number;
          qty: number;
          unit_price: number;
          products:
            | { id: number; name: string; recyclable: boolean }
            | Array<{ id: number; name: string; recyclable: boolean }>
            | null;
          orders:
            | {
                id: number;
                customer_id: number;
                order_date: string;
                delivery_date: string;
                route_id: number | null;
                status: string;
                notes: string | null;
                routes:
                  | { id: number; name: string }
                  | Array<{ id: number; name: string }>
                  | null;
                customers:
                  | {
                      id: number;
                      name: string;
                      contact: string | null;
                      delivery_address: string | null;
                    }
                  | Array<{
                      id: number;
                      name: string;
                      contact: string | null;
                      delivery_address: string | null;
                    }>
                  | null;
              }
            | Array<{
                id: number;
                customer_id: number;
                order_date: string;
                delivery_date: string;
                route_id: number | null;
                status: string;
                notes: string | null;
                routes:
                  | { id: number; name: string }
                  | Array<{ id: number; name: string }>
                  | null;
                customers:
                  | {
                      id: number;
                      name: string;
                      contact: string | null;
                      delivery_address: string | null;
                    }
                  | Array<{
                      id: number;
                      name: string;
                      contact: string | null;
                      delivery_address: string | null;
                    }>
                  | null;
              }>
            | null;
        }
      | Array<{
          id: number;
          order_id: number;
          product_id: number;
          qty: number;
          unit_price: number;
          products:
            | { id: number; name: string; recyclable: boolean }
            | Array<{ id: number; name: string; recyclable: boolean }>
            | null;
          orders:
            | {
                id: number;
                customer_id: number;
                order_date: string;
                delivery_date: string;
                route_id: number | null;
                status: string;
                notes: string | null;
                routes:
                  | { id: number; name: string }
                  | Array<{ id: number; name: string }>
                  | null;
                customers:
                  | {
                      id: number;
                      name: string;
                      contact: string | null;
                      delivery_address: string | null;
                    }
                  | Array<{
                      id: number;
                      name: string;
                      contact: string | null;
                      delivery_address: string | null;
                    }>
                  | null;
              }
            | null;
        }>
      | null;
  }> | null;
}

export async function listDeliveries(params: {
  deliveredOn?: string;
  role?: UserRole;
  currentUserId?: string;
}): Promise<DeliveryWithItems[]> {
  let query = supabase
    .from("deliveries")
    .select(
      `
      id, driver_id, route_id, delivered_on, status, client_request_id, created_at, updated_at,
      routes ( id, name ),
      delivery_items (
        id, delivery_id, order_item_id, delivered, returned, reason, over_delivered, confirmed_at, confirmed_by,
        order_items (
          id, order_id, product_id, qty, unit_price,
          products ( id, name, recyclable ),
          orders (
            id, customer_id, order_date, delivery_date, route_id, status, notes,
            routes ( id, name ),
            customers ( id, name, contact, delivery_address )
          )
        )
      )
    `,
    )
    .order("delivered_on", { ascending: false })
    .order("id", { ascending: false });

  if (params.deliveredOn) {
    query = query.eq("delivered_on", params.deliveredOn);
  }

  // Enforce Sales seeing only their own deliveries cleanly on client query as well as RLS
  if (params.role === "sales" && params.currentUserId) {
    query = query.eq("driver_id", params.currentUserId);
  }

  const { data, error } = await query;
  if (error) throw toDbError(error);

  const rows = (data ?? []) as unknown as RawDeliveryRow[];

  return rows
    .filter((d) => {
      if (params.role === "sales" && params.currentUserId) {
        return d.driver_id === params.currentUserId;
      }
      return true;
    })
    .map((d) => {
      const deliveryRoute = unwrapOne(d.routes);
      const rawItems = d.delivery_items ?? [];
      const items: DeliveryStopItem[] = [];

      for (const di of rawItems) {
        const oi = unwrapOne(di.order_items);
        const order = oi ? unwrapOne(oi.orders) : null;
        const product = oi ? unwrapOne(oi.products) : null;
        const customer = order ? unwrapOne(order.customers) : null;
        const orderRoute = order ? unwrapOne(order.routes) : null;

        if (!oi || !order || !product || !customer) continue;

        items.push({
          delivery_item_id: di.id,
          delivery_id: di.delivery_id,
          order_item_id: di.order_item_id,
          order_id: oi.order_id,
          product_id: oi.product_id,
          product_name: product.name,
          recyclable: product.recyclable,
          ordered_qty: Number(oi.qty),
          unit_price: Number(oi.unit_price),
          delivered: Number(di.delivered),
          returned: Number(di.returned),
          reason: di.reason,
          over_delivered: Boolean(di.over_delivered),
          confirmed_at: di.confirmed_at,
          confirmed_by: di.confirmed_by,
          customer_id: customer.id,
          customer_name: customer.name,
          customer_contact: customer.contact,
          delivery_address: customer.delivery_address,
          order_route_id: order.route_id,
          order_route_name: orderRoute?.name ?? null,
          order_status: order.status as OrderStatus,
          order_notes: order.notes,
          order_delivery_date: order.delivery_date,
        });
      }

      items.sort((a, b) => {
        const custCmp = a.customer_name.localeCompare(b.customer_name);
        if (custCmp !== 0) return custCmp;
        return a.order_item_id - b.order_item_id;
      });

      return {
        id: d.id,
        driver_id: d.driver_id,
        route_id: d.route_id,
        route_name: deliveryRoute?.name ?? null,
        delivered_on: d.delivered_on,
        status: (d.status === "Completed" ? "Completed" : "Pending") as DeliveryStatus,
        client_request_id: d.client_request_id,
        created_at: d.created_at,
        updated_at: d.updated_at,
        items,
      };
    });
}

interface RawAssignableOrderItemRow {
  id: number;
  order_id: number;
  product_id: number;
  qty: number;
  unit_price: number;
  products:
    | { id: number; name: string; recyclable: boolean }
    | Array<{ id: number; name: string; recyclable: boolean }>
    | null;
  orders:
    | {
        id: number;
        customer_id: number;
        order_date: string;
        delivery_date: string;
        route_id: number | null;
        status: string;
        notes: string | null;
        routes:
          | { id: number; name: string }
          | Array<{ id: number; name: string }>
          | null;
        customers:
          | {
              id: number;
              name: string;
              contact: string | null;
              delivery_address: string | null;
            }
          | Array<{
              id: number;
              name: string;
              contact: string | null;
              delivery_address: string | null;
            }>
          | null;
      }
    | Array<{
        id: number;
        customer_id: number;
        order_date: string;
        delivery_date: string;
        route_id: number | null;
        status: string;
        notes: string | null;
        routes:
          | { id: number; name: string }
          | Array<{ id: number; name: string }>
          | null;
        customers:
          | {
              id: number;
              name: string;
              contact: string | null;
              delivery_address: string | null;
            }
          | Array<{
              id: number;
              name: string;
              contact: string | null;
              delivery_address: string | null;
            }>
          | null;
      }>
    | null;
  delivery_items: { id: number } | Array<{ id: number }> | null;
}

export async function listAssignableOrderItems(): Promise<AssignableOrderItem[]> {
  const { data, error } = await supabase
    .from("order_items")
    .select(
      `
      id, order_id, product_id, qty, unit_price,
      products ( id, name, recyclable ),
      orders!inner (
        id, customer_id, order_date, delivery_date, route_id, status, notes,
        routes ( id, name ),
        customers ( id, name, contact, delivery_address )
      ),
      delivery_items ( id )
    `,
    )
    .in("orders.status", ["New", "Pending"])
    .order("id", { ascending: true });

  if (error) throw toDbError(error);

  const rows = (data ?? []) as unknown as RawAssignableOrderItemRow[];
  const result: AssignableOrderItem[] = [];

  for (const row of rows) {
    const alreadyAssigned = Array.isArray(row.delivery_items)
      ? row.delivery_items.length > 0
      : Boolean(row.delivery_items);
    if (alreadyAssigned) continue;

    const order = unwrapOne(row.orders);
    const product = unwrapOne(row.products);
    const customer = order ? unwrapOne(order.customers) : null;
    const route = order ? unwrapOne(order.routes) : null;

    if (!order || !product || !customer) continue;

    result.push({
      order_item_id: row.id,
      order_id: row.order_id,
      order_date: order.order_date,
      delivery_date: order.delivery_date,
      order_status: order.status as OrderStatus,
      order_notes: order.notes,
      customer_id: customer.id,
      customer_name: customer.name,
      customer_contact: customer.contact,
      delivery_address: customer.delivery_address,
      route_id: order.route_id,
      route_name: route?.name ?? null,
      product_id: row.product_id,
      product_name: product.name,
      recyclable: product.recyclable,
      qty: Number(row.qty),
      unit_price: Number(row.unit_price),
    });
  }

  result.sort((a, b) => {
    const dateCmp = a.delivery_date.localeCompare(b.delivery_date);
    if (dateCmp !== 0) return dateCmp;
    const custCmp = a.customer_name.localeCompare(b.customer_name);
    if (custCmp !== 0) return custCmp;
    return a.order_id - b.order_id || a.order_item_id - b.order_item_id;
  });

  return result;
}

export async function createDelivery(
  values: CreateDeliveryValues,
  clientRequestId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc("create_delivery", {
    p_route_id: values.route_id,
    p_driver_id: values.driver_id,
    p_delivered_on: values.delivered_on,
    p_order_item_ids: values.order_item_ids,
    p_client_request_id: clientRequestId,
  });

  if (error) throw toDbError(error);
  return Number(data);
}

export async function confirmDelivery(
  input: ConfirmDeliveryInput,
): Promise<void> {
  const linesPayload = input.lines.map((line) => ({
    delivery_item_id: line.delivery_item_id,
    order_item_id: line.order_item_id,
    delivered: line.delivered,
    returned: line.returned,
    reason: line.reason ? line.reason.trim() : null,
    over_delivered: line.over_delivered,
  }));

  const { error } = await supabase.rpc("confirm_delivery", {
    p_delivery_id: input.delivery_id,
    p_lines: linesPayload as unknown as Json,
    p_client_request_id: input.client_request_id,
  });

  if (error) throw toDbError(error);
}
