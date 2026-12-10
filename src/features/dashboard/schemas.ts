import { z } from "zod";
import { todayIST } from "../../lib/format";

export const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type DateFilterPreset = "today" | "week" | "month" | "custom";

export function canAccessDashboard(role?: string | null): boolean {
  return role === "owner" || role === "accountant";
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parseISODateParts(dateStr: string): {
  year: number;
  month: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date: ${dateStr}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function formatUTCDate(utcMs: number): string {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Resolves Today, This Week (Monday–today), or This Month (1st–today)
 * using IST business-date strings (YYYY-MM-DD) without browser-timezone drift.
 */
export function resolveDateRangeForPreset(
  preset: Exclude<DateFilterPreset, "custom">,
  referenceDate: string = todayIST(),
): { from_date: string; to_date: string } {
  const { year, month, day } = parseISODateParts(referenceDate);
  const utcDayMs = Date.UTC(year, month - 1, day);

  if (preset === "today") {
    return { from_date: referenceDate, to_date: referenceDate };
  }

  if (preset === "week") {
    const weekday = new Date(utcDayMs).getUTCDay(); // 0 = Sun, 1 = Mon, ...
    const daysSinceMonday = weekday === 0 ? 6 : weekday - 1;
    const mondayMs = utcDayMs - daysSinceMonday * 24 * 60 * 60 * 1000;
    return {
      from_date: formatUTCDate(mondayMs),
      to_date: referenceDate,
    };
  }

  const monthStart = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
  return {
    from_date: monthStart,
    to_date: referenceDate,
  };
}

export const DateRangeSchema = z
  .object({
    from_date: z
      .string()
      .trim()
      .regex(DATE_ONLY_REGEX, "Select a valid start date"),
    to_date: z
      .string()
      .trim()
      .regex(DATE_ONLY_REGEX, "Select a valid end date"),
  })
  .refine((data) => data.from_date <= data.to_date, {
    path: ["from_date"],
    message: "From date cannot be after To date",
  });

export type DateRangeInput = z.infer<typeof DateRangeSchema>;

const numericField = z.coerce.number().finite();
const nullableNumericField = z
  .union([z.null(), z.coerce.number().finite()])
  .transform((val) => val);

export const SalesTrendPointSchema = z.object({
  date: z.string(),
  customer_sales: numericField,
  counter_sales: numericField,
  total_sales: numericField,
});

export const CollectionByModeSchema = z.object({
  mode: z.string(),
  amount: numericField,
});

export const AgeingSummarySchema = z.object({
  bucket_0_7: numericField,
  bucket_8_15: numericField,
  bucket_16_30: numericField,
  bucket_30_plus: numericField,
  total_outstanding: numericField,
});

export const ExpenseByCategorySchema = z.object({
  category_id: numericField,
  category_name: z.string(),
  amount: numericField,
});

export const WastageByProductSchema = z.object({
  product_id: numericField,
  product_name: z.string(),
  wastage_qty: numericField,
  wastage_value: numericField,
  recycle_loss_qty: numericField,
  recycle_loss_value: numericField,
  total_loss_qty: numericField,
  total_loss_value: numericField,
});

export const WastageAndDamagedSchema = z.object({
  total_qty: numericField,
  total_value: numericField,
  wastage_qty: numericField,
  wastage_value: numericField,
  recycle_loss_qty: numericField,
  recycle_loss_value: numericField,
  by_product: z.array(WastageByProductSchema),
});

export const GrossMarginProductSchema = z.object({
  product_id: numericField,
  product_name: z.string(),
  selling_price: numericField,
  cost_per_piece: numericField,
  margin_per_piece: numericField,
  margin_pct: numericField,
});

export const LatestClosingSchema = z.object({
  closing_date: z.string(),
  opening_float: numericField,
  expected_cash: numericField,
  actual_cash: numericField,
  diff: numericField,
  closed_by: z.string().nullable(),
  created_at: z.string(),
});

export const DayCashPositionSchema = z.object({
  date: z.string(),
  is_closed: z.boolean(),
  opening_float: numericField,
  cash_pos_sales: numericField,
  upi_pos_sales: numericField,
  handed_over_cash_collections: numericField,
  cash_expenses: numericField,
  cash_voids_on_date: numericField,
  upi_voids_on_date: numericField,
  expected_cash: numericField,
  actual_cash: nullableNumericField,
  diff: nullableNumericField,
  latest_closing: LatestClosingSchema.nullable(),
});

export const TopCustomerBySalesSchema = z.object({
  customer_id: numericField,
  customer_name: z.string(),
  customer_type: z.string(),
  order_sales: numericField,
  pos_sales: numericField,
  total_sales: numericField,
});

export const TopCustomerByDuesSchema = z.object({
  customer_id: numericField,
  customer_name: z.string(),
  customer_type: z.string(),
  credit_limit: numericField,
  balance: numericField,
});

export const DashboardRemindersSchema = z.object({
  unclosed_day_stock: z.boolean(),
  unclosed_day_stock_qty: numericField,
  unreceived_staff_cash: z.object({
    count: numericField,
    amount: numericField,
  }),
  unclosed_past_cash_days: z.object({
    count: numericField,
    dates: z.array(z.string()),
  }),
  over_credit_limit_count: numericField,
});

export const PnlSummarySchema = z.object({
  indicative: z.boolean(),
  note: z.string(),
  total_sales: numericField,
  purchase_cost: numericField,
  expenses_total: numericField,
  wastage_loss_value: numericField,
  indicative_profit: numericField,
});

export const DashboardSummarySchema = z.object({
  from_date: z.string(),
  to_date: z.string(),
  customer_sales: numericField,
  counter_sales: numericField,
  total_sales: numericField,
  sales_trend: z.array(SalesTrendPointSchema),
  collections_by_mode: z.array(CollectionByModeSchema),
  total_outstanding: numericField,
  ageing: AgeingSummarySchema,
  raw_material_purchase_cost: numericField,
  expenses_by_category: z.array(ExpenseByCategorySchema),
  expenses_total: numericField,
  wastage_and_damaged: WastageAndDamagedSchema,
  gross_margin_by_product: z.array(GrossMarginProductSchema),
  day_cash_position: DayCashPositionSchema,
  top_customers_by_sales: z.array(TopCustomerBySalesSchema),
  top_customers_by_dues: z.array(TopCustomerByDuesSchema),
  reminders: DashboardRemindersSchema,
  pnl_summary: PnlSummarySchema,
});

export type SalesTrendPoint = z.infer<typeof SalesTrendPointSchema>;
export type CollectionByMode = z.infer<typeof CollectionByModeSchema>;
export type AgeingSummary = z.infer<typeof AgeingSummarySchema>;
export type ExpenseByCategory = z.infer<typeof ExpenseByCategorySchema>;
export type WastageByProduct = z.infer<typeof WastageByProductSchema>;
export type WastageAndDamaged = z.infer<typeof WastageAndDamagedSchema>;
export type GrossMarginProduct = z.infer<typeof GrossMarginProductSchema>;
export type DayCashPosition = z.infer<typeof DayCashPositionSchema>;
export type TopCustomerBySales = z.infer<typeof TopCustomerBySalesSchema>;
export type TopCustomerByDues = z.infer<typeof TopCustomerByDuesSchema>;
export type DashboardReminders = z.infer<typeof DashboardRemindersSchema>;
export type PnlSummary = z.infer<typeof PnlSummarySchema>;
export type DashboardSummary = z.infer<typeof DashboardSummarySchema>;

export function hasAnyReminder(reminders: DashboardReminders): boolean {
  return (
    reminders.unclosed_day_stock ||
    reminders.unreceived_staff_cash.count > 0 ||
    reminders.unclosed_past_cash_days.count > 0 ||
    reminders.over_credit_limit_count > 0
  );
}

export interface AgeingDistribution {
  total: number;
  pct_0_7: number;
  pct_8_15: number;
  pct_16_30: number;
  pct_30_plus: number;
}

export function computeAgeingDistribution(
  ageing: AgeingSummary,
): AgeingDistribution {
  const b0 = Math.max(0, ageing.bucket_0_7);
  const b8 = Math.max(0, ageing.bucket_8_15);
  const b16 = Math.max(0, ageing.bucket_16_30);
  const b30 = Math.max(0, ageing.bucket_30_plus);
  const total = roundMoney(b0 + b8 + b16 + b30);

  if (total <= 0) {
    return {
      total: 0,
      pct_0_7: 0,
      pct_8_15: 0,
      pct_16_30: 0,
      pct_30_plus: 0,
    };
  }

  return {
    total,
    pct_0_7: roundMoney((b0 / total) * 100),
    pct_8_15: roundMoney((b8 / total) * 100),
    pct_16_30: roundMoney((b16 / total) * 100),
    pct_30_plus: roundMoney((b30 / total) * 100),
  };
}

export function computeSalesSplitPercentages(
  customerSales: number,
  counterSales: number,
): { customerPct: number; counterPct: number } {
  const cust = Math.max(0, customerSales);
  const pos = Math.max(0, counterSales);
  const total = cust + pos;
  if (total <= 0) {
    return { customerPct: 0, counterPct: 0 };
  }
  const customerPct = roundMoney((cust / total) * 100);
  const counterPct = roundMoney(100 - customerPct);
  return { customerPct, counterPct };
}

export function formatPaymentModeLabel(mode: string): string {
  const normalized = mode.trim().toLowerCase();
  if (normalized === "cash") return "Cash";
  if (normalized === "upi") return "UPI";
  if (normalized === "bank") return "Bank Transfer";
  return mode;
}

export function formatCustomerTypeLabel(type: string): string {
  const trimmed = type.trim();
  if (!trimmed) return "Customer";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}
