import { describe, expect, it, vi } from "vitest";
import { toDashboardError } from "./api";

vi.mock("../../lib/supabase", () => ({
  supabase: {},
}));
import {
  canAccessDashboard,
  computeAgeingDistribution,
  computeSalesSplitPercentages,
  DashboardSummarySchema,
  DateRangeSchema,
  formatCustomerTypeLabel,
  formatPaymentModeLabel,
  hasAnyReminder,
  resolveDateRangeForPreset,
  type DashboardReminders,
} from "./schemas";

const BASE_REMINDERS: DashboardReminders = {
  unclosed_day_stock: false,
  unclosed_day_stock_qty: 0,
  unreceived_staff_cash: { count: 0, amount: 0 },
  unclosed_past_cash_days: { count: 0, dates: [] },
  over_credit_limit_count: 0,
};

describe("dashboard schemas & logic", () => {
  it("restricts dashboard access to owner and accountant roles", () => {
    expect(canAccessDashboard("owner")).toBe(true);
    expect(canAccessDashboard("accountant")).toBe(true);
    expect(canAccessDashboard("sales")).toBe(false);
    expect(canAccessDashboard(null)).toBe(false);
    expect(canAccessDashboard(undefined)).toBe(false);
  });

  it("resolves Today, This Week (Monday–today), and This Month in IST", () => {
    // 2026-12-10 is Thursday
    expect(resolveDateRangeForPreset("today", "2026-12-10")).toEqual({
      from_date: "2026-12-10",
      to_date: "2026-12-10",
    });
    expect(resolveDateRangeForPreset("week", "2026-12-10")).toEqual({
      from_date: "2026-12-07",
      to_date: "2026-12-10",
    });
    // 2026-12-13 is Sunday -> week starts Monday 2026-12-07
    expect(resolveDateRangeForPreset("week", "2026-12-13")).toEqual({
      from_date: "2026-12-07",
      to_date: "2026-12-13",
    });
    // 2026-12-07 is Monday -> week starts 2026-12-07
    expect(resolveDateRangeForPreset("week", "2026-12-07")).toEqual({
      from_date: "2026-12-07",
      to_date: "2026-12-07",
    });
    expect(resolveDateRangeForPreset("month", "2026-12-10")).toEqual({
      from_date: "2026-12-01",
      to_date: "2026-12-10",
    });
  });

  it("validates custom date ranges and rejects inverted ranges", () => {
    expect(
      DateRangeSchema.safeParse({
        from_date: "2026-12-01",
        to_date: "2026-12-10",
      }).success,
    ).toBe(true);

    const inverted = DateRangeSchema.safeParse({
      from_date: "2026-12-12",
      to_date: "2026-12-10",
    });
    expect(inverted.success).toBe(false);
    if (!inverted.success) {
      expect(inverted.error.issues[0]?.message).toContain(
        "From date cannot be after To date",
      );
    }

    expect(
      DateRangeSchema.safeParse({
        from_date: "10-12-2026",
        to_date: "2026-12-10",
      }).success,
    ).toBe(false);
  });

  it("parses complete dashboard_summary RPC payload including numeric strings and nullable closing fields", () => {
    const parsed = DashboardSummarySchema.parse({
      from_date: "2026-12-01",
      to_date: "2026-12-10",
      customer_sales: "15250.50",
      counter_sales: 4749.5,
      total_sales: 20000,
      sales_trend: [
        {
          date: "2026-12-10",
          customer_sales: 15250.5,
          counter_sales: 4749.5,
          total_sales: 20000,
        },
      ],
      collections_by_mode: [
        { mode: "cash", amount: 8000 },
        { mode: "UPI", amount: 5000 },
        { mode: "bank", amount: 2500 },
      ],
      total_outstanding: 12000,
      ageing: {
        bucket_0_7: 6000,
        bucket_8_15: 3000,
        bucket_16_30: 2000,
        bucket_30_plus: 1000,
        total_outstanding: 12000,
      },
      raw_material_purchase_cost: 6500,
      expenses_by_category: [{ category_id: 1, category_name: "Gas", amount: 1200 }],
      expenses_total: 1200,
      wastage_and_damaged: {
        total_qty: 25,
        total_value: 250,
        wastage_qty: 10,
        wastage_value: 100,
        recycle_loss_qty: 15,
        recycle_loss_value: 150,
        by_product: [
          {
            product_id: 1,
            product_name: "Chapathi",
            wastage_qty: 10,
            wastage_value: 100,
            recycle_loss_qty: 15,
            recycle_loss_value: 150,
            total_loss_qty: 25,
            total_loss_value: 250,
          },
        ],
      },
      gross_margin_by_product: [
        {
          product_id: 1,
          product_name: "Chapathi",
          selling_price: 5,
          cost_per_piece: 2.5,
          margin_per_piece: 2.5,
          margin_pct: 50,
        },
      ],
      day_cash_position: {
        date: "2026-12-10",
        is_closed: false,
        opening_float: 2000,
        cash_pos_sales: 3000,
        upi_pos_sales: 1749.5,
        handed_over_cash_collections: 1500,
        cash_expenses: 500,
        cash_voids_on_date: 0,
        upi_voids_on_date: 0,
        expected_cash: 6000,
        actual_cash: null,
        diff: null,
        latest_closing: null,
      },
      top_customers_by_sales: [
        {
          customer_id: 10,
          customer_name: "Malabar Hotel",
          customer_type: "hotel",
          order_sales: 10000,
          pos_sales: 500,
          total_sales: 10500,
        },
      ],
      top_customers_by_dues: [
        {
          customer_id: 11,
          customer_name: "Green Mart",
          customer_type: "retailer",
          credit_limit: 5000,
          balance: 6200,
        },
      ],
      reminders: BASE_REMINDERS,
      pnl_summary: {
        indicative: true,
        note: "Indicative only, not statutory",
        total_sales: 20000,
        purchase_cost: 6500,
        expenses_total: 1200,
        wastage_loss_value: 250,
        indicative_profit: 12050,
      },
    });

    expect(parsed.customer_sales).toBe(15250.5);
    expect(parsed.day_cash_position.latest_closing).toBeNull();
  });

  it("detects active reminders accurately", () => {
    expect(hasAnyReminder(BASE_REMINDERS)).toBe(false);
    expect(
      hasAnyReminder({ ...BASE_REMINDERS, unclosed_day_stock: true }),
    ).toBe(true);
    expect(
      hasAnyReminder({
        ...BASE_REMINDERS,
        unreceived_staff_cash: { count: 1, amount: 500 },
      }),
    ).toBe(true);
    expect(
      hasAnyReminder({
        ...BASE_REMINDERS,
        unclosed_past_cash_days: { count: 2, dates: ["2026-12-09"] },
      }),
    ).toBe(true);
    expect(
      hasAnyReminder({ ...BASE_REMINDERS, over_credit_limit_count: 1 }),
    ).toBe(true);
  });

  it("computes ageing distribution and sales split safely including zero totals", () => {
    expect(
      computeAgeingDistribution({
        bucket_0_7: 0,
        bucket_8_15: 0,
        bucket_16_30: 0,
        bucket_30_plus: 0,
        total_outstanding: 0,
      }),
    ).toEqual({
      total: 0,
      pct_0_7: 0,
      pct_8_15: 0,
      pct_16_30: 0,
      pct_30_plus: 0,
    });

    expect(
      computeAgeingDistribution({
        bucket_0_7: 500,
        bucket_8_15: 250,
        bucket_16_30: 150,
        bucket_30_plus: 100,
        total_outstanding: 1000,
      }),
    ).toEqual({
      total: 1000,
      pct_0_7: 50,
      pct_8_15: 25,
      pct_16_30: 15,
      pct_30_plus: 10,
    });

    expect(computeSalesSplitPercentages(0, 0)).toEqual({
      customerPct: 0,
      counterPct: 0,
    });
    expect(computeSalesSplitPercentages(7500, 2500)).toEqual({
      customerPct: 75,
      counterPct: 25,
    });
  });

  it("formats labels and maps RPC errors cleanly", () => {
    expect(formatPaymentModeLabel("cash")).toBe("Cash");
    expect(formatPaymentModeLabel("UPI")).toBe("UPI");
    expect(formatPaymentModeLabel("bank")).toBe("Bank Transfer");
    expect(formatCustomerTypeLabel("distributor")).toBe("Distributor");

    expect(toDashboardError({ code: "42501", message: "forbidden" }).message).toContain(
      "do not have permission",
    );
    expect(
      toDashboardError({
        message: "from_date (2026-12-10) cannot be after to_date (2026-12-01)",
      }).message,
    ).toBe("From date cannot be after To date.");
  });
});
