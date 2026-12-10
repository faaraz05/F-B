import type { Json, Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import {
  computePosTotal,
  normalizePaymentsForRpc,
  type PosPayStatus,
  type PosPaymentMode,
  type PosSaleValues,
  type VoidPosSaleValues,
} from "./schemas";

export type ProductRow = Tables<"products">;
export type CustomerRow = Tables<"customers">;
export type CustomerPriceRow = Tables<"customer_prices">;
export type CustomerBalanceRow = Tables<"v_customer_balance">;
export type CashClosingSummaryRow = Pick<
  Tables<"cash_closings">,
  "id" | "closing_date"
>;

export interface PosSaleItemDetail {
  id: number;
  sale_id: number;
  product_id: number;
  qty: number;
  unit_price: number;
  line_total: number;
  products: {
    id: number;
    name: string;
  } | null;
}

export interface PosPaymentDetail {
  id: number;
  sale_id: number;
  mode: PosPaymentMode;
  amount: number;
}

export interface PosSaleRecord {
  id: number;
  bill_no: string;
  sale_date: string;
  customer_id: number | null;
  total: number;
  paid_amount: number;
  credit_amount: number;
  pay_status: PosPayStatus;
  voided_at: string | null;
  voided_on: string | null;
  voided_by: string | null;
  void_reason: string | null;
  client_request_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  customers: {
    id: number;
    name: string;
    contact: string | null;
  } | null;
  pos_sale_items: PosSaleItemDetail[];
  pos_payments: PosPaymentDetail[];
}

export interface CreatePosSaleResult {
  sale_id: number;
  bill_no: string;
  total: number;
  paid_amount: number;
  credit_amount: number;
  credit_warning: boolean;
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

export async function listPosProducts(): Promise<ProductRow[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listPosCustomers(): Promise<CustomerRow[]> {
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listPosCustomerPrices(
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

export async function listPosCustomerBalances(): Promise<CustomerBalanceRow[]> {
  const { data, error } = await supabase
    .from("v_customer_balance")
    .select("*");

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function listPosSales(): Promise<PosSaleRecord[]> {
  const { data, error } = await supabase
    .from("pos_sales")
    .select(
      "id, bill_no, sale_date, customer_id, total, paid_amount, credit_amount, pay_status, voided_at, voided_on, voided_by, void_reason, client_request_id, created_by, created_at, updated_at, customers(id, name, contact), pos_sale_items(id, sale_id, product_id, qty, unit_price, line_total, products(id, name)), pos_payments(id, sale_id, mode, amount)",
    )
    .order("sale_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(100);

  if (error) throw toDbError(error);
  return (data ?? []) as unknown as PosSaleRecord[];
}

export async function listCashClosings(): Promise<CashClosingSummaryRow[]> {
  const { data, error } = await supabase
    .from("cash_closings")
    .select("id, closing_date")
    .order("closing_date", { ascending: false })
    .limit(90);

  if (error) throw toDbError(error);
  return data ?? [];
}

export async function checkCustomerCredit(
  customerId: number,
  extraAmount: number,
): Promise<CreditCheckResult> {
  const { data, error } = await supabase.rpc("check_credit", {
    p_customer_id: customerId,
    p_extra_amount: extraAmount,
  });

  if (error) throw toDbError(error);
  const parsed = (data ?? {}) as Partial<CreditCheckResult>;
  return {
    would_exceed: Boolean(parsed.would_exceed),
    balance: Number(parsed.balance ?? 0),
    limit: Number(parsed.limit ?? 0),
  };
}

export async function createPosSale(
  values: PosSaleValues,
  clientRequestId: string,
): Promise<CreatePosSaleResult> {
  const billTotal = computePosTotal(values.items);
  const normalizedPayments = normalizePaymentsForRpc(values.payments, billTotal);

  const { data, error } = await supabase.rpc("create_pos_sale", {
    p_customer_id: (values.customer_id ?? null) as unknown as number,
    p_items: values.items.map((item) => ({
      product_id: item.product_id,
      qty: item.qty,
    })) as unknown as Json,
    p_payments: normalizedPayments.map((pay) => ({
      mode: pay.mode,
      amount: pay.amount,
    })) as unknown as Json,
    p_client_request_id: clientRequestId,
  });

  if (error) throw toDbError(error);

  const parsed = (data ?? {}) as Partial<CreatePosSaleResult>;
  return {
    sale_id: Number(parsed.sale_id ?? 0),
    bill_no: String(parsed.bill_no ?? ""),
    total: Number(parsed.total ?? billTotal),
    paid_amount: Number(parsed.paid_amount ?? 0),
    credit_amount: Number(parsed.credit_amount ?? 0),
    credit_warning: Boolean(parsed.credit_warning),
  };
}

export async function voidPosSale(values: VoidPosSaleValues): Promise<void> {
  const { error } = await supabase.rpc("void_pos_sale", {
    p_sale_id: values.sale_id,
    p_reason: values.reason,
  });

  if (error) throw toDbError(error);
}
