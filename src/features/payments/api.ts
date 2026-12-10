import type { UserRole } from "../../app/auth";
import type { Json, Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import {
  computeAllocationsTotal,
  computeUnallocatedAmount,
  roundMoney,
  type AllocatePaymentValues,
  type OpeningBalanceValues,
  type PaymentMode,
  type RecordPaymentValues,
} from "./schemas";

export type CustomerAgeingRow = Tables<"v_customer_ageing">;
export type CreditReportRow = Tables<"v_credit_report">;
export type CustomerLedgerRow = Tables<"v_customer_ledger">;
export type CustomerBalanceFullRow = Tables<"v_customer_balance">;
export type CustomerBalanceBasicRow = Tables<"v_customer_balance_basic">;

export interface PaymentCustomerOption {
  id: number;
  name: string;
  type: string;
  contact: string | null;
  route_id: number | null;
  credit_limit: number;
  opening_bal: number;
  active: boolean;
}

export interface PaymentAllocationDetail {
  id: number;
  payment_id: number;
  order_id: number | null;
  pos_sale_id: number | null;
  amount: number;
}

export interface PaymentRecord {
  id: number;
  customer_id: number;
  paid_on: string;
  amount: number;
  mode: PaymentMode;
  reference: string | null;
  received_by: string;
  handed_over: boolean;
  handed_over_at: string | null;
  handed_over_by: string | null;
  client_request_id: string | null;
  created_at: string;
  updated_at: string;
  customers: {
    id: number;
    name: string;
    contact: string | null;
  } | null;
  payment_allocations: PaymentAllocationDetail[];
  allocated_amount: number;
  unallocated_amount: number;
}

export interface AllocationTarget {
  kind: "order" | "pos_sale";
  id: number;
  label: string;
  date: string;
  totalAmount: number;
  allocatedAmount: number;
  outstanding: number;
}

export interface CustomerBalanceSummary {
  customer_id: number;
  customer_name: string;
  credit_limit: number;
  balance: number;
  customer_type?: string | null;
  route_id?: number | null;
  opening_bal?: number | null;
  delivered_order_value?: number | null;
  pos_credit_sales?: number | null;
  payments_total?: number | null;
}

export interface CustomerOrderHistoryRow {
  id: number;
  order_date: string;
  delivery_date: string;
  status: string;
  route_name: string | null;
  ordered_value: number;
  effective_value: number;
  allocated_amount: number;
  outstanding: number;
  payment_status: "unpaid" | "partial" | "paid";
}

export interface CreditCheckResult {
  would_exceed: boolean;
  balance: number;
  limit: number;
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

function unwrapOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

interface RawPaymentRow {
  id: number;
  customer_id: number;
  paid_on: string;
  amount: number;
  mode: string;
  reference: string | null;
  received_by: string;
  handed_over: boolean;
  handed_over_at: string | null;
  handed_over_by: string | null;
  client_request_id: string | null;
  created_at: string;
  updated_at: string;
  customers:
    | { id: number; name: string; contact: string | null }
    | Array<{ id: number; name: string; contact: string | null }>
    | null;
  payment_allocations: PaymentAllocationDetail[] | null;
}

function normalizePaymentRows(rows: RawPaymentRow[]): PaymentRecord[] {
  return rows.map((row) => {
    const allocations = (row.payment_allocations ?? []).map((a) => ({
      id: a.id,
      payment_id: a.payment_id,
      order_id: a.order_id,
      pos_sale_id: a.pos_sale_id,
      amount: roundMoney(Number(a.amount)),
    }));
    const amount = roundMoney(Number(row.amount));
    const allocated = computeAllocationsTotal(allocations);
    const unallocated = computeUnallocatedAmount(amount, allocated);
    return {
      id: row.id,
      customer_id: row.customer_id,
      paid_on: row.paid_on,
      amount,
      mode: row.mode as PaymentMode,
      reference: row.reference,
      received_by: row.received_by,
      handed_over: Boolean(row.handed_over),
      handed_over_at: row.handed_over_at,
      handed_over_by: row.handed_over_by,
      client_request_id: row.client_request_id,
      created_at: row.created_at,
      updated_at: row.updated_at,
      customers: unwrapOne(row.customers),
      payment_allocations: allocations,
      allocated_amount: allocated,
      unallocated_amount: unallocated,
    };
  });
}

export async function listPaymentCustomers(): Promise<
  PaymentCustomerOption[]
> {
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, type, contact, route_id, credit_limit, opening_bal, active")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return (data ?? []).map((c) => ({
    ...c,
    credit_limit: Number(c.credit_limit),
    opening_bal: Number(c.opening_bal),
  }));
}

export async function listPayments(params?: {
  customerId?: number;
  role?: UserRole;
  currentUserId?: string;
}): Promise<PaymentRecord[]> {
  let query = supabase
    .from("payments")
    .select(
      "id, customer_id, paid_on, amount, mode, reference, received_by, handed_over, handed_over_at, handed_over_by, client_request_id, created_at, updated_at, customers(id, name, contact), payment_allocations(id, payment_id, order_id, pos_sale_id, amount)",
    )
    .order("paid_on", { ascending: false })
    .order("id", { ascending: false });

  if (params?.customerId && params.customerId > 0) {
    query = query.eq("customer_id", params.customerId);
  }
  if (params?.role === "sales" && params.currentUserId) {
    query = query.eq("received_by", params.currentUserId);
  }

  const { data, error } = await query;
  if (error) throw toDbError(error);

  const normalized = normalizePaymentRows(
    (data ?? []) as unknown as RawPaymentRow[],
  );
  if (params?.role === "sales" && params.currentUserId) {
    return normalized.filter((p) => p.received_by === params.currentUserId);
  }
  return normalized;
}

export async function listOpenAllocationTargets(params: {
  customerId: number;
  role?: UserRole;
}): Promise<AllocationTarget[]> {
  if (!Number.isInteger(params.customerId) || params.customerId <= 0) {
    return [];
  }

  const [ordersRes, statusRes] = await Promise.all([
    supabase
      .from("orders")
      .select("id, customer_id, delivery_date, status")
      .eq("customer_id", params.customerId)
      .neq("status", "Cancelled")
      .order("delivery_date", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("v_order_payment_status")
      .select(
        "order_id, customer_id, effective_value, allocated_amount, outstanding, payment_status",
      )
      .eq("customer_id", params.customerId),
  ]);

  if (ordersRes.error) throw toDbError(ordersRes.error);
  if (statusRes.error) throw toDbError(statusRes.error);

  const statusMap = new Map<
    number,
    {
      effective_value: number;
      allocated_amount: number;
      outstanding: number;
    }
  >();
  for (const row of statusRes.data ?? []) {
    statusMap.set(row.order_id, {
      effective_value: roundMoney(Number(row.effective_value ?? 0)),
      allocated_amount: roundMoney(Number(row.allocated_amount ?? 0)),
      outstanding: roundMoney(Number(row.outstanding ?? 0)),
    });
  }

  const targets: AllocationTarget[] = [];

  for (const order of ordersRes.data ?? []) {
    const st = statusMap.get(order.id);
    const outstanding = st ? st.outstanding : 0;
    if (outstanding <= 0) continue;

    targets.push({
      kind: "order",
      id: order.id,
      label: `Order #${order.id}${order.status !== "Delivered" ? ` (${order.status})` : ""}`,
      date: order.delivery_date,
      totalAmount: st?.effective_value ?? 0,
      allocatedAmount: st?.allocated_amount ?? 0,
      outstanding,
    });
  }

  if (params.role === "owner" || params.role === "accountant") {
    const posRes = await supabase
      .from("pos_sales")
      .select("id, bill_no, sale_date, credit_amount, pay_status")
      .eq("customer_id", params.customerId)
      .neq("pay_status", "void")
      .gt("credit_amount", 0)
      .order("sale_date", { ascending: true })
      .order("id", { ascending: true });

    if (posRes.error) throw toDbError(posRes.error);

    const posSales = posRes.data ?? [];
    if (posSales.length > 0) {
      const posIds = posSales.map((ps) => ps.id);
      const allocRes = await supabase
        .from("payment_allocations")
        .select("pos_sale_id, amount")
        .in("pos_sale_id", posIds);

      if (allocRes.error) throw toDbError(allocRes.error);

      const allocByPos = new Map<number, number>();
      for (const a of allocRes.data ?? []) {
        if (a.pos_sale_id == null) continue;
        allocByPos.set(
          a.pos_sale_id,
          roundMoney((allocByPos.get(a.pos_sale_id) ?? 0) + Number(a.amount)),
        );
      }

      for (const sale of posSales) {
        const creditAmt = roundMoney(Number(sale.credit_amount));
        const allocated = allocByPos.get(sale.id) ?? 0;
        const outstanding = roundMoney(Math.max(creditAmt - allocated, 0));
        if (outstanding <= 0) continue;

        targets.push({
          kind: "pos_sale",
          id: sale.id,
          label: `POS ${sale.bill_no}`,
          date: sale.sale_date,
          totalAmount: creditAmt,
          allocatedAmount: allocated,
          outstanding,
        });
      }
    }
  }

  targets.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  return targets;
}

export async function listCustomerBalances(
  role?: UserRole,
): Promise<CustomerBalanceSummary[]> {
  if (role === "owner" || role === "accountant") {
    const { data, error } = await supabase
      .from("v_customer_balance")
      .select("*")
      .order("customer_name", { ascending: true });

    if (error) throw toDbError(error);
    return (data ?? [])
      .filter((row) => row.customer_id !== null)
      .map((row) => ({
        customer_id: Number(row.customer_id),
        customer_name: row.customer_name ?? "",
        credit_limit: roundMoney(Number(row.credit_limit ?? 0)),
        balance: roundMoney(Number(row.balance ?? 0)),
        customer_type: row.customer_type,
        route_id: row.route_id,
        opening_bal: roundMoney(Number(row.opening_bal ?? 0)),
        delivered_order_value: roundMoney(
          Number(row.delivered_order_value ?? 0),
        ),
        pos_credit_sales: roundMoney(Number(row.pos_credit_sales ?? 0)),
        payments_total: roundMoney(Number(row.payments_total ?? 0)),
      }));
  }

  const { data, error } = await supabase
    .from("v_customer_balance_basic")
    .select("*")
    .order("customer_name", { ascending: true });

  if (error) throw toDbError(error);
  return (data ?? [])
    .filter((row) => row.customer_id !== null)
    .map((row) => ({
      customer_id: Number(row.customer_id),
      customer_name: row.customer_name ?? "",
      credit_limit: roundMoney(Number(row.credit_limit ?? 0)),
      balance: roundMoney(Number(row.balance ?? 0)),
    }));
}

export async function getCustomerBalance(
  customerId: number,
  role?: UserRole,
): Promise<CustomerBalanceSummary | null> {
  if (!Number.isInteger(customerId) || customerId <= 0) return null;

  if (role === "owner" || role === "accountant") {
    const { data, error } = await supabase
      .from("v_customer_balance")
      .select("*")
      .eq("customer_id", customerId)
      .maybeSingle();

    if (error) throw toDbError(error);
    if (!data || data.customer_id === null) return null;
    return {
      customer_id: Number(data.customer_id),
      customer_name: data.customer_name ?? "",
      credit_limit: roundMoney(Number(data.credit_limit ?? 0)),
      balance: roundMoney(Number(data.balance ?? 0)),
      customer_type: data.customer_type,
      route_id: data.route_id,
      opening_bal: roundMoney(Number(data.opening_bal ?? 0)),
      delivered_order_value: roundMoney(
        Number(data.delivered_order_value ?? 0),
      ),
      pos_credit_sales: roundMoney(Number(data.pos_credit_sales ?? 0)),
      payments_total: roundMoney(Number(data.payments_total ?? 0)),
    };
  }

  const { data, error } = await supabase
    .from("v_customer_balance_basic")
    .select("*")
    .eq("customer_id", customerId)
    .maybeSingle();

  if (error) throw toDbError(error);
  if (!data || data.customer_id === null) return null;
  return {
    customer_id: Number(data.customer_id),
    customer_name: data.customer_name ?? "",
    credit_limit: roundMoney(Number(data.credit_limit ?? 0)),
    balance: roundMoney(Number(data.balance ?? 0)),
  };
}

export async function listCustomerAgeing(): Promise<CustomerAgeingRow[]> {
  const { data, error } = await supabase
    .from("v_customer_ageing")
    .select("*")
    .order("total_outstanding", { ascending: false })
    .order("customer_name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listCreditReport(): Promise<CreditReportRow[]> {
  const { data, error } = await supabase
    .from("v_credit_report")
    .select("*")
    .order("over_limit_by", { ascending: false })
    .order("customer_name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listUnhandedOverCashPayments(): Promise<PaymentRecord[]> {
  const { data, error } = await supabase
    .from("payments")
    .select(
      "id, customer_id, paid_on, amount, mode, reference, received_by, handed_over, handed_over_at, handed_over_by, client_request_id, created_at, updated_at, customers(id, name, contact), payment_allocations(id, payment_id, order_id, pos_sale_id, amount)",
    )
    .eq("mode", "cash")
    .eq("handed_over", false)
    .order("paid_on", { ascending: true })
    .order("id", { ascending: true });

  if (error) throw toDbError(error);
  return normalizePaymentRows((data ?? []) as unknown as RawPaymentRow[]);
}

export async function listCustomerLedger(
  customerId: number,
): Promise<CustomerLedgerRow[]> {
  if (!Number.isInteger(customerId) || customerId <= 0) return [];
  const { data, error } = await supabase
    .from("v_customer_ledger")
    .select("*")
    .eq("customer_id", customerId)
    .order("entry_date", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("entry_id", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

interface RawCustomerOrderRow {
  id: number;
  order_date: string;
  delivery_date: string;
  status: string;
  routes: { id: number; name: string } | Array<{ id: number; name: string }> | null;
}

export async function listCustomerOrderHistory(
  customerId: number,
): Promise<CustomerOrderHistoryRow[]> {
  if (!Number.isInteger(customerId) || customerId <= 0) return [];

  const [ordersRes, valuesRes, payStatusRes] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_date, delivery_date, status, routes(id, name)")
      .eq("customer_id", customerId)
      .order("delivery_date", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("v_order_value")
      .select("order_id, ordered_value, effective_value")
      .eq("customer_id", customerId),
    supabase
      .from("v_order_payment_status")
      .select("order_id, allocated_amount, outstanding, payment_status")
      .eq("customer_id", customerId),
  ]);

  if (ordersRes.error) throw toDbError(ordersRes.error);
  if (valuesRes.error) throw toDbError(valuesRes.error);
  if (payStatusRes.error) throw toDbError(payStatusRes.error);

  const valueByOrder = new Map<
    number,
    { ordered_value: number; effective_value: number }
  >();
  for (const row of valuesRes.data ?? []) {
    valueByOrder.set(row.order_id, {
      ordered_value: roundMoney(Number(row.ordered_value ?? 0)),
      effective_value: roundMoney(Number(row.effective_value ?? 0)),
    });
  }

  const payByOrder = new Map<
    number,
    {
      allocated_amount: number;
      outstanding: number;
      payment_status: "unpaid" | "partial" | "paid";
    }
  >();
  for (const row of payStatusRes.data ?? []) {
    const status =
      row.payment_status === "paid" || row.payment_status === "partial"
        ? row.payment_status
        : "unpaid";
    payByOrder.set(row.order_id, {
      allocated_amount: roundMoney(Number(row.allocated_amount ?? 0)),
      outstanding: roundMoney(Number(row.outstanding ?? 0)),
      payment_status: status,
    });
  }

  const rows = (ordersRes.data ?? []) as unknown as RawCustomerOrderRow[];
  return rows.map((o) => {
    const route = unwrapOne(o.routes);
    const val = valueByOrder.get(o.id);
    const pay = payByOrder.get(o.id);
    return {
      id: o.id,
      order_date: o.order_date,
      delivery_date: o.delivery_date,
      status: o.status,
      route_name: route?.name ?? null,
      ordered_value: val?.ordered_value ?? 0,
      effective_value: val?.effective_value ?? 0,
      allocated_amount: pay?.allocated_amount ?? 0,
      outstanding: pay?.outstanding ?? 0,
      payment_status: pay?.payment_status ?? "unpaid",
    };
  });
}

export async function checkCredit(
  customerId: number,
  extraAmount = 0,
): Promise<CreditCheckResult> {
  const { data, error } = await supabase.rpc("check_credit", {
    p_customer_id: customerId,
    p_extra_amount: roundMoney(extraAmount),
  });

  if (error) throw toDbError(error);
  const obj = (data ?? {}) as Record<string, unknown>;
  return {
    would_exceed: Boolean(obj.would_exceed),
    balance: roundMoney(Number(obj.balance ?? 0)),
    limit: roundMoney(Number(obj.limit ?? 0)),
  };
}

function serializeAllocations(
  allocations: ReadonlyArray<{
    order_id?: number | null;
    pos_sale_id?: number | null;
    amount: number;
  }>,
): Json {
  return allocations.map((item) => ({
    order_id: item.order_id ?? null,
    pos_sale_id: item.pos_sale_id ?? null,
    amount: roundMoney(item.amount),
  })) as unknown as Json;
}

export async function recordPayment(
  values: RecordPaymentValues,
  clientRequestId: string,
): Promise<number> {
  const { data, error } = await supabase.rpc("record_payment", {
    p_customer_id: values.customer_id,
    p_amount: roundMoney(values.amount),
    p_mode: values.mode,
    p_paid_on: values.paid_on,
    p_reference: values.reference ? values.reference : undefined,
    p_allocations: serializeAllocations(values.allocations),
    p_client_request_id: clientRequestId,
  });

  if (error) throw toDbError(error);
  return Number(data);
}

export async function allocatePayment(
  values: AllocatePaymentValues,
): Promise<void> {
  const { error } = await supabase.rpc("allocate_payment", {
    p_payment_id: values.payment_id,
    p_allocations: serializeAllocations(values.allocations),
  });

  if (error) throw toDbError(error);
}

export async function receiveCashHandover(
  paymentIds: number[],
): Promise<number> {
  const { data, error } = await supabase.rpc("receive_cash_handover", {
    p_payment_ids: paymentIds,
  });

  if (error) throw toDbError(error);
  return Number(data ?? 0);
}

export async function setOpeningBalance(
  values: OpeningBalanceValues,
): Promise<void> {
  const { error } = await supabase.rpc("set_opening_balance", {
    p_customer_id: values.customer_id,
    p_amount: roundMoney(values.amount),
    p_reason: values.reason.trim(),
  });

  if (error) throw toDbError(error);
}
