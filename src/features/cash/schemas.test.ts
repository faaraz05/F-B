import { describe, expect, it } from "vitest";
import {
  CloseCashSchema,
  computeCashDifference,
  computeExpectedCash,
  doesFloatDifferFromPrevious,
  ExpenseCategorySchema,
  ExpenseSchema,
} from "./schemas";

describe("CloseCashSchema", () => {
  it("accepts matching opening float without a reason", () => {
    const result = CloseCashSchema.safeParse({
      closing_date: "2026-12-06",
      opening_float: 1500,
      actual_cash: 5200,
      previous_actual_cash: 1500,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.float_change_reason).toBeNull();
    }
  });

  it("requires float_change_reason when opening_float differs from previous closing actual_cash", () => {
    const missingReason = CloseCashSchema.safeParse({
      closing_date: "2026-12-06",
      opening_float: 1200,
      actual_cash: 5000,
      float_change_reason: "   ",
      previous_actual_cash: 1500,
    });
    expect(missingReason.success).toBe(false);
    if (!missingReason.success) {
      expect(missingReason.error.issues[0]?.path).toEqual([
        "float_change_reason",
      ]);
    }

    const withReason = CloseCashSchema.safeParse({
      closing_date: "2026-12-06",
      opening_float: 1200,
      actual_cash: 5000,
      float_change_reason: " Kept ₹300 in safe ",
      previous_actual_cash: 1500,
    });
    expect(withReason.success).toBe(true);
    if (withReason.success) {
      expect(withReason.data.float_change_reason).toBe("Kept ₹300 in safe");
    }
  });

  it("allows any non-negative opening float on first closing when previous_actual_cash is null", () => {
    const result = CloseCashSchema.safeParse({
      closing_date: "2026-12-06",
      opening_float: 1000,
      actual_cash: 3400,
      previous_actual_cash: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects negative floats, negative actual cash, and invalid date", () => {
    const negFloat = CloseCashSchema.safeParse({
      closing_date: "2026-12-06",
      opening_float: -1,
      actual_cash: 0,
    });
    expect(negFloat.success).toBe(false);

    const negActual = CloseCashSchema.safeParse({
      closing_date: "2026-12-06",
      opening_float: 0,
      actual_cash: -10,
    });
    expect(negActual.success).toBe(false);

    const badDate = CloseCashSchema.safeParse({
      closing_date: "06-12-2026",
      opening_float: 0,
      actual_cash: 100,
    });
    expect(badDate.success).toBe(false);
  });
});

describe("ExpenseSchema", () => {
  it("defaults payment_mode to cash", () => {
    const result = ExpenseSchema.safeParse({
      category_id: 2,
      amount: 450,
      spent_on: "2026-12-06",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.payment_mode).toBe("cash");
      expect(result.data.note).toBeNull();
    }
  });

  it("accepts UPI and bank payment modes and rejects invalid mode or zero amount", () => {
    expect(
      ExpenseSchema.safeParse({
        category_id: 1,
        amount: 2500,
        payment_mode: "UPI",
        spent_on: "2026-12-06",
        note: "Gas cylinder",
      }).success,
    ).toBe(true);

    expect(
      ExpenseSchema.safeParse({
        category_id: 1,
        amount: 10000,
        payment_mode: "bank",
        spent_on: "2026-12-06",
      }).success,
    ).toBe(true);

    expect(
      ExpenseSchema.safeParse({
        category_id: 1,
        amount: 0,
        payment_mode: "cash",
        spent_on: "2026-12-06",
      }).success,
    ).toBe(false);

    expect(
      ExpenseSchema.safeParse({
        category_id: 1,
        amount: 100,
        payment_mode: "cheque",
        spent_on: "2026-12-06",
      }).success,
    ).toBe(false);
  });
});

describe("ExpenseCategorySchema", () => {
  it("trims name, defaults active to true, and rejects empty names", () => {
    const valid = ExpenseCategorySchema.safeParse({ name: "  Packaging  " });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.name).toBe("Packaging");
      expect(valid.data.active).toBe(true);
    }

    expect(ExpenseCategorySchema.safeParse({ name: "   " }).success).toBe(
      false,
    );
  });
});

describe("cash math helpers", () => {
  it("computes expected cash per PRD §5.8 + D-05/D-07/D-09", () => {
    expect(
      computeExpectedCash({
        opening_float: 1500,
        cash_pos_sales: 4200,
        handed_over_cash_collections: 1800,
        cash_expenses: 650,
        cash_voids_on_date: 200,
      }),
    ).toBe(6650);
  });

  it("computes cash difference as actual minus expected", () => {
    expect(computeCashDifference(6600, 6650)).toBe(-50);
    expect(computeCashDifference(6700, 6650)).toBe(50);
    expect(computeCashDifference(6650, 6650)).toBe(0);
  });

  it("detects float difference at 2-decimal precision", () => {
    expect(doesFloatDifferFromPrevious(1500, 1500)).toBe(false);
    expect(doesFloatDifferFromPrevious(1500.001, 1500)).toBe(false);
    expect(doesFloatDifferFromPrevious(1499.99, 1500)).toBe(true);
    expect(doesFloatDifferFromPrevious(1200, null)).toBe(false);
  });
});
