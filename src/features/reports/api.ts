import { supabase } from "../../lib/supabase";
import type {
  CustomerCreditRow,
  SalesGroupBy,
  SalesSummaryRow,
} from "./schemas";

function isPermissionError(err: { code?: string; message?: string }): boolean {
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "42501" ||
    msg.includes("row-level security") ||
    msg.includes("permission denied") ||
    msg.includes("forbidden")
  );
}

export function toReportsError(err: {
  code?: string;
  message?: string;
}): Error {
  const raw = err.message ?? "";
  const msg = raw.toLowerCase();

  if (isPermissionError(err)) {
    return new Error("You do not have permission to view financial reports.");
  }

  if (msg.includes("cannot be after")) {
    return new Error("From date cannot be after To date.");
  }

  if (msg.includes("group_by must be")) {
    return new Error("Invalid grouping option selected.");
  }

  return new Error(raw || "Failed to load report data.");
}

function toNumber(value: number | string | null | undefined): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === "string" && value !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export async function fetchCustomerCreditReport(
  asOf: string,
): Promise<CustomerCreditRow[]> {
  const { data, error } = await supabase.rpc("report_customer_credit", {
    p_as_of: asOf,
  });

  if (error) {
    throw toReportsError(error);
  }

  return (data ?? []).map((row) => ({
    customer_id: Number(row.customer_id),
    customer_name: row.customer_name,
    customer_type: row.customer_type,
    credit_limit: toNumber(row.credit_limit),
    paid: toNumber(row.paid),
    outstanding: toNumber(row.outstanding),
    bucket_0_7: toNumber(row.bucket_0_7),
    bucket_8_15: toNumber(row.bucket_8_15),
    bucket_16_30: toNumber(row.bucket_16_30),
    bucket_30_plus: toNumber(row.bucket_30_plus),
    over_limit: Boolean(row.over_limit),
  }));
}

export async function fetchSalesSummaryReport(
  fromDate: string,
  toDate: string,
  groupBy: SalesGroupBy,
): Promise<SalesSummaryRow[]> {
  const { data, error } = await supabase.rpc("report_sales_summary", {
    p_from_date: fromDate,
    p_to_date: toDate,
    p_group_by: groupBy,
  });

  if (error) {
    throw toReportsError(error);
  }

  return (data ?? []).map((row) => ({
    group_key: row.group_key,
    group_label: row.group_label,
    order_qty: Math.trunc(toNumber(row.order_qty)),
    order_sales: toNumber(row.order_sales),
    pos_qty: Math.trunc(toNumber(row.pos_qty)),
    pos_sales: toNumber(row.pos_sales),
    total_qty: Math.trunc(toNumber(row.total_qty)),
    total_sales: toNumber(row.total_sales),
  }));
}
