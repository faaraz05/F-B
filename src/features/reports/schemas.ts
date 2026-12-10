import { z } from "zod";
import { todayIST } from "../../lib/format";

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidBusinessDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function defaultMonthStartIST(now: Date = new Date()): string {
  const today = todayIST(now);
  return `${today.slice(0, 7)}-01`;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export const CUSTOMER_TYPE_FILTERS = [
  "all",
  "retailer",
  "hotel",
  "canteen",
  "distributor",
] as const;

export type CustomerTypeFilter = (typeof CUSTOMER_TYPE_FILTERS)[number];

export const CUSTOMER_TYPE_FILTER_LABELS: Record<CustomerTypeFilter, string> = {
  all: "All Types",
  retailer: "Retailer",
  hotel: "Hotel",
  canteen: "Canteen",
  distributor: "Distributor",
};

export const SALES_GROUP_BY_OPTIONS = [
  "customer",
  "product",
  "route",
  "channel",
] as const;

export type SalesGroupBy = (typeof SALES_GROUP_BY_OPTIONS)[number];

export const SALES_GROUP_BY_LABELS: Record<SalesGroupBy, string> = {
  customer: "Customer",
  product: "Product",
  route: "Route",
  channel: "Channel",
};

export type ReportTab = "customer-credit" | "sales-summary";

export const CustomerCreditFilterSchema = z.object({
  as_of: z
    .string()
    .refine(isValidBusinessDate, "Enter a valid as-of date (YYYY-MM-DD)"),
  customer_type: z.enum(CUSTOMER_TYPE_FILTERS).default("all"),
  over_limit_only: z.boolean().default(false),
  search: z.string().default(""),
});

export type CustomerCreditFilterValues = z.infer<
  typeof CustomerCreditFilterSchema
>;

export const SalesSummaryFilterSchema = z
  .object({
    from_date: z
      .string()
      .refine(isValidBusinessDate, "Enter a valid from date (YYYY-MM-DD)"),
    to_date: z
      .string()
      .refine(isValidBusinessDate, "Enter a valid to date (YYYY-MM-DD)"),
    group_by: z.enum(SALES_GROUP_BY_OPTIONS).default("customer"),
  })
  .refine((data) => data.from_date <= data.to_date, {
    message: "From date cannot be after To date",
    path: ["to_date"],
  });

export type SalesSummaryFilterValues = z.infer<typeof SalesSummaryFilterSchema>;

export interface CustomerCreditRow {
  customer_id: number;
  customer_name: string;
  customer_type: string;
  credit_limit: number;
  paid: number;
  outstanding: number;
  bucket_0_7: number;
  bucket_8_15: number;
  bucket_16_30: number;
  bucket_30_plus: number;
  over_limit: boolean;
}

export interface CustomerCreditTotals {
  credit_limit: number;
  paid: number;
  outstanding: number;
  bucket_0_7: number;
  bucket_8_15: number;
  bucket_16_30: number;
  bucket_30_plus: number;
  over_limit_count: number;
}

export type CustomerCreditSortKey =
  | "customer_name"
  | "customer_type"
  | "credit_limit"
  | "paid"
  | "outstanding"
  | "bucket_0_7"
  | "bucket_8_15"
  | "bucket_16_30"
  | "bucket_30_plus"
  | "over_limit";

export type SortDirection = "asc" | "desc";

export interface SortSpec<K extends string> {
  key: K;
  direction: SortDirection;
}

export interface SalesSummaryRow {
  group_key: string;
  group_label: string;
  order_qty: number;
  order_sales: number;
  pos_qty: number;
  pos_sales: number;
  total_qty: number;
  total_sales: number;
}

export interface SalesSummaryTotals {
  order_qty: number;
  order_sales: number;
  pos_qty: number;
  pos_sales: number;
  total_qty: number;
  total_sales: number;
}

export type SalesSummarySortKey =
  | "group_label"
  | "order_qty"
  | "order_sales"
  | "pos_qty"
  | "pos_sales"
  | "total_qty"
  | "total_sales";

export function formatCustomerTypeLabel(type: string): string {
  const lower = type.toLowerCase();
  if (lower in CUSTOMER_TYPE_FILTER_LABELS) {
    return CUSTOMER_TYPE_FILTER_LABELS[lower as CustomerTypeFilter];
  }
  return type;
}

export function filterAndSortCustomerCredit(
  rows: CustomerCreditRow[],
  options: {
    customerType: CustomerTypeFilter;
    overLimitOnly: boolean;
    search: string;
    sort: SortSpec<CustomerCreditSortKey>;
  },
): CustomerCreditRow[] {
  const query = options.search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (
      options.customerType !== "all" &&
      row.customer_type.toLowerCase() !== options.customerType
    ) {
      return false;
    }
    if (options.overLimitOnly && !row.over_limit) {
      return false;
    }
    if (query) {
      const nameMatch = row.customer_name.toLowerCase().includes(query);
      const typeMatch = row.customer_type.toLowerCase().includes(query);
      if (!nameMatch && !typeMatch) {
        return false;
      }
    }
    return true;
  });

  const factor = options.sort.direction === "asc" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    const key = options.sort.key;
    if (key === "customer_name" || key === "customer_type") {
      const cmp = a[key].localeCompare(b[key], "en-IN", { sensitivity: "base" });
      return cmp !== 0 ? cmp * factor : a.customer_id - b.customer_id;
    }
    if (key === "over_limit") {
      const cmp = Number(a.over_limit) - Number(b.over_limit);
      return cmp !== 0
        ? cmp * factor
        : a.customer_name.localeCompare(b.customer_name);
    }
    const cmp = a[key] - b[key];
    return cmp !== 0
      ? cmp * factor
      : a.customer_name.localeCompare(b.customer_name);
  });
}

export function computeCustomerCreditTotals(
  rows: CustomerCreditRow[],
): CustomerCreditTotals {
  let creditLimit = 0;
  let paid = 0;
  let outstanding = 0;
  let bucket07 = 0;
  let bucket815 = 0;
  let bucket1630 = 0;
  let bucket30Plus = 0;
  let overLimitCount = 0;

  for (const row of rows) {
    creditLimit += row.credit_limit;
    paid += row.paid;
    outstanding += row.outstanding;
    bucket07 += row.bucket_0_7;
    bucket815 += row.bucket_8_15;
    bucket1630 += row.bucket_16_30;
    bucket30Plus += row.bucket_30_plus;
    if (row.over_limit) {
      overLimitCount += 1;
    }
  }

  return {
    credit_limit: roundMoney(creditLimit),
    paid: roundMoney(paid),
    outstanding: roundMoney(outstanding),
    bucket_0_7: roundMoney(bucket07),
    bucket_8_15: roundMoney(bucket815),
    bucket_16_30: roundMoney(bucket1630),
    bucket_30_plus: roundMoney(bucket30Plus),
    over_limit_count: overLimitCount,
  };
}

export function filterAndSortSalesSummary(
  rows: SalesSummaryRow[],
  options: {
    search: string;
    sort: SortSpec<SalesSummarySortKey>;
  },
): SalesSummaryRow[] {
  const query = options.search.trim().toLowerCase();
  const filtered = query
    ? rows.filter((row) => row.group_label.toLowerCase().includes(query))
    : rows;

  const factor = options.sort.direction === "asc" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    const key = options.sort.key;
    if (key === "group_label") {
      const cmp = a.group_label.localeCompare(b.group_label, "en-IN", {
        sensitivity: "base",
      });
      return cmp !== 0 ? cmp * factor : a.group_key.localeCompare(b.group_key);
    }
    const cmp = a[key] - b[key];
    return cmp !== 0
      ? cmp * factor
      : a.group_label.localeCompare(b.group_label, "en-IN", {
          sensitivity: "base",
        });
  });
}

export function computeSalesSummaryTotals(
  rows: SalesSummaryRow[],
): SalesSummaryTotals {
  let orderQty = 0;
  let orderSales = 0;
  let posQty = 0;
  let posSales = 0;
  let totalQty = 0;
  let totalSales = 0;

  for (const row of rows) {
    orderQty += row.order_qty;
    orderSales += row.order_sales;
    posQty += row.pos_qty;
    posSales += row.pos_sales;
    totalQty += row.total_qty;
    totalSales += row.total_sales;
  }

  return {
    order_qty: Math.trunc(orderQty),
    order_sales: roundMoney(orderSales),
    pos_qty: Math.trunc(posQty),
    pos_sales: roundMoney(posSales),
    total_qty: Math.trunc(totalQty),
    total_sales: roundMoney(totalSales),
  };
}
