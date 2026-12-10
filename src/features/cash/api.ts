import type { UserProfile } from "../../app/auth";
import type { Tables } from "../../lib/database.types";
import { todayIST } from "../../lib/format";
import { supabase } from "../../lib/supabase";
import {
  roundMoney,
  type CloseCashValues,
  type ExpenseCategoryValues,
  type ExpensePaymentMode,
  type ExpenseValues,
} from "./schemas";

export type CashClosingRow = Tables<"cash_closings">;
export type ExpenseCategoryRow = Tables<"expense_categories">;
export type ExpenseRow = Tables<"expenses">;
export type DayCashSummaryViewRow = Tables<"v_day_cash_summary">;

export interface ExpenseWithCategory {
  id: number;
  category_id: number;
  amount: number;
  payment_mode: ExpensePaymentMode;
  spent_on: string;
  note: string | null;
  user_id: string;
  client_request_id: string | null;
  created_at: string;
  updated_at: string;
  expense_categories: {
    id: number;
    name: string;
    active: boolean;
  } | null;
}

export interface DayCashSummary {
  summary_date: string;
  is_closed: boolean;
  opening_float: number;
  cash_pos_sales: number;
  upi_pos_sales: number;
  handed_over_cash_collections: number;
  cash_expenses: number;
  cash_voids_on_date: number;
  upi_voids_on_date: number;
  expected_cash: number;
  actual_cash: number | null;
  diff: number | null;
  float_change_reason: string | null;
  closed_by: string | null;
  unreceived_staff_cash: number;
  unreceived_staff_count: number;
  previous_closing_actual_cash: number | null;
}

export { createIdempotencyKey } from "./schemas";

function unwrapOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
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

export function toCashError(err: {
  code?: string;
  message?: string;
  details?: string;
}): Error {
  const raw = err.message ?? "";
  const msg = raw.toLowerCase();

  if (isPermissionError(err)) {
    return new Error("You do not have permission to perform this action.");
  }

  if (err.code === "23505") {
    if (msg.includes("cash_closings") || msg.includes("closing_date")) {
      return new Error("Cash closing already exists for this date.");
    }
    if (msg.includes("expense_categories") || msg.includes("name")) {
      return new Error("An expense category with that name already exists.");
    }
    return new Error("A duplicate record already exists.");
  }

  if (err.code === "23503") {
    return new Error("Selected expense category was not found.");
  }

  if (msg.includes("cash closing already exists")) {
    return new Error("Cash closing already exists for this date.");
  }
  if (msg.includes("float_change_reason is required")) {
    return new Error(
      "A reason is required when opening float differs from the previous closing's actual cash.",
    );
  }
  if (msg.includes("active expense category not found")) {
    return new Error("Please select an active expense category.");
  }
  if (msg.includes("expense amount must be greater than zero")) {
    return new Error("Expense amount must be greater than zero.");
  }
  if (msg.includes("payment_mode must be")) {
    return new Error("Payment mode must be cash, UPI, or bank.");
  }

  return new Error(raw || "Request failed. Please try again.");
}

export function formatClosedByDisplay(
  userId: string | null | undefined,
  staffMap: Map<string, string>,
  currentProfile?: Pick<UserProfile, "userId" | "employeeName"> | null,
): string {
  if (!userId) return "—";
  const mapped = staffMap.get(userId);
  if (mapped) return mapped;
  if (currentProfile && currentProfile.userId === userId) {
    return currentProfile.employeeName || "You";
  }
  return `Staff #${userId.slice(0, 8)}`;
}

interface RawEmployeeProfileRow {
  id: number;
  name: string;
  profiles:
    | { user_id: string; active: boolean }
    | Array<{ user_id: string; active: boolean }>
    | null;
}

/**
 * Resolves user_id -> employee name when Owner is logged in.
 * Under Week 1 RLS, Accountant cannot select from `employees` or `profiles`,
 * so permission errors fall back cleanly to a map containing only the current user.
 */
export async function listStaffNameMap(
  currentProfile: Pick<UserProfile, "userId" | "employeeName" | "role"> | null,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (currentProfile?.userId && currentProfile.employeeName) {
    map.set(currentProfile.userId, currentProfile.employeeName);
  }

  if (!currentProfile || currentProfile.role !== "owner") {
    return map;
  }

  const { data, error } = await supabase
    .from("employees")
    .select("id, name, profiles(user_id, active)");

  if (error) {
    if (isPermissionError(error)) {
      return map;
    }
    throw toCashError(error);
  }

  const rows = (data ?? []) as unknown as RawEmployeeProfileRow[];
  for (const row of rows) {
    const profile = unwrapOne(row.profiles);
    if (profile?.user_id && row.name) {
      map.set(profile.user_id, row.name);
    }
  }

  return map;
}

export async function listDayCashSummaries(): Promise<DayCashSummaryViewRow[]> {
  const { data, error } = await supabase
    .from("v_day_cash_summary")
    .select("*")
    .order("summary_date", { ascending: false });

  if (error) throw toCashError(error);
  return data ?? [];
}

export async function getDayCashSummary(date: string): Promise<DayCashSummary> {
  const [summaryRes, prevClosingRes, unreceivedRes] = await Promise.all([
    supabase.rpc("v_day_cash_summary_for_date", { p_date: date }),
    supabase
      .from("cash_closings")
      .select("closing_date, actual_cash")
      .lt("closing_date", date)
      .order("closing_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("payments")
      .select("id, amount, paid_on")
      .eq("mode", "cash")
      .eq("handed_over", false),
  ]);

  if (summaryRes.error) throw toCashError(summaryRes.error);
  if (prevClosingRes.error) throw toCashError(prevClosingRes.error);
  if (unreceivedRes.error) throw toCashError(unreceivedRes.error);

  const row = unwrapOne(summaryRes.data);
  const prevClosing = prevClosingRes.data;
  const previousClosingActualCash =
    prevClosing && prevClosing.actual_cash !== null
      ? Number(prevClosing.actual_cash)
      : null;

  const isHistoricalDate = date < todayIST();
  const unreceivedRows = (unreceivedRes.data ?? []).filter((item) => {
    if (!isHistoricalDate || !item.paid_on) return true;
    return item.paid_on <= date;
  });

  const unreceivedStaffCash = roundMoney(
    unreceivedRows.reduce((sum, item) => sum + Number(item.amount ?? 0), 0),
  );

  const openingFloat = row
    ? Number(row.opening_float ?? 0)
    : (previousClosingActualCash ?? 0);

  return {
    summary_date: row?.summary_date ?? date,
    is_closed: Boolean(row?.is_closed),
    opening_float: openingFloat,
    cash_pos_sales: Number(row?.cash_pos_sales ?? 0),
    upi_pos_sales: Number(row?.upi_pos_sales ?? 0),
    handed_over_cash_collections: Number(
      row?.handed_over_cash_collections ?? 0,
    ),
    cash_expenses: Number(row?.cash_expenses ?? 0),
    cash_voids_on_date: Number(row?.cash_voids_on_date ?? 0),
    upi_voids_on_date: Number(row?.upi_voids_on_date ?? 0),
    expected_cash: Number(row?.expected_cash ?? openingFloat),
    actual_cash:
      row?.actual_cash !== null && row?.actual_cash !== undefined
        ? Number(row.actual_cash)
        : null,
    diff:
      row?.diff !== null && row?.diff !== undefined ? Number(row.diff) : null,
    float_change_reason: row?.float_change_reason ?? null,
    closed_by: row?.closed_by ?? null,
    unreceived_staff_cash: unreceivedStaffCash,
    unreceived_staff_count: unreceivedRows.length,
    previous_closing_actual_cash: previousClosingActualCash,
  };
}

export async function listCashClosings(): Promise<CashClosingRow[]> {
  const { data, error } = await supabase
    .from("cash_closings")
    .select("*")
    .order("closing_date", { ascending: false });

  if (error) throw toCashError(error);
  return data ?? [];
}

export async function closeCash(
  values: Pick<
    CloseCashValues,
    "closing_date" | "opening_float" | "actual_cash" | "float_change_reason"
  >,
): Promise<number> {
  const { data, error } = await supabase.rpc("close_cash", {
    p_closing_date: values.closing_date,
    p_opening_float: roundMoney(values.opening_float),
    p_actual_cash: roundMoney(values.actual_cash),
    p_float_change_reason: values.float_change_reason ?? undefined,
  });

  if (error) throw toCashError(error);
  return Number(data);
}

export async function listExpenseCategories(): Promise<ExpenseCategoryRow[]> {
  const { data, error } = await supabase
    .from("expense_categories")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw toCashError(error);
  return data ?? [];
}

export async function createExpenseCategory(
  values: ExpenseCategoryValues,
): Promise<ExpenseCategoryRow> {
  const { data, error } = await supabase
    .from("expense_categories")
    .insert({
      name: values.name.trim(),
      active: values.active,
    })
    .select("*")
    .single();

  if (error) throw toCashError(error);
  return data;
}

export async function updateExpenseCategory(
  id: number,
  values: ExpenseCategoryValues,
): Promise<ExpenseCategoryRow> {
  const { data, error } = await supabase
    .from("expense_categories")
    .update({
      name: values.name.trim(),
      active: values.active,
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error) throw toCashError(error);
  return data;
}

export async function setExpenseCategoryActive(
  id: number,
  active: boolean,
): Promise<ExpenseCategoryRow> {
  const { data, error } = await supabase
    .from("expense_categories")
    .update({ active })
    .eq("id", id)
    .select("*")
    .single();

  if (error) throw toCashError(error);
  return data;
}

export interface ListExpensesFilters {
  spentOn?: string;
  categoryId?: number | null;
}

export async function listExpenses(
  filters?: ListExpensesFilters,
): Promise<ExpenseWithCategory[]> {
  let query = supabase
    .from("expenses")
    .select("*, expense_categories(id, name, active)")
    .order("spent_on", { ascending: false })
    .order("id", { ascending: false });

  if (filters?.spentOn) {
    query = query.eq("spent_on", filters.spentOn);
  }
  if (filters?.categoryId) {
    query = query.eq("category_id", filters.categoryId);
  }

  const { data, error } = await query;
  if (error) throw toCashError(error);
  return (data ?? []) as unknown as ExpenseWithCategory[];
}

export interface RecordExpensePayload extends ExpenseValues {
  client_request_id: string;
}

export async function recordExpense(
  payload: RecordExpensePayload,
): Promise<number> {
  const { data, error } = await supabase.rpc("record_expense", {
    p_category_id: payload.category_id,
    p_amount: roundMoney(payload.amount),
    p_payment_mode: payload.payment_mode,
    p_spent_on: payload.spent_on,
    p_note: payload.note ?? undefined,
    p_client_request_id: payload.client_request_id,
  });

  if (error) throw toCashError(error);
  return Number(data);
}
