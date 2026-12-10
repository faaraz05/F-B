import { describe, expect, it } from "vitest";
import {
  AllocatePaymentSchema,
  OpeningBalanceSchema,
  RecordPaymentSchema,
  computeAllocationsTotal,
  computeUnallocatedAmount,
  getAllowedPaymentModes,
  validatePaymentModeForRole,
} from "./schemas";

describe("payments schemas", () => {
  it("validates a valid payment with partial allocation leaving remainder on account", () => {
    const parsed = RecordPaymentSchema.safeParse({
      customer_id: "10",
      amount: "1000.50",
      mode: "UPI",
      paid_on: "2026-12-06",
      reference: "UPI-998877",
      allocations: [{ order_id: 42, pos_sale_id: null, amount: 600 }],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.customer_id).toBe(10);
      expect(parsed.data.amount).toBe(1000.5);
      expect(parsed.data.allocations).toHaveLength(1);
      expect(
        computeUnallocatedAmount(
          parsed.data.amount,
          computeAllocationsTotal(parsed.data.allocations),
        ),
      ).toBe(400.5);
    }
  });

  it("rejects zero or negative payment amounts and missing customer", () => {
    const parsed = RecordPaymentSchema.safeParse({
      customer_id: 0,
      amount: 0,
      mode: "cash",
      paid_on: "2026-12-06",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const messages = parsed.error.issues.map((i) => i.message);
      expect(messages).toContain("Select a customer");
      expect(messages).toContain("Payment amount must be greater than zero");
    }
  });

  it("rejects allocations whose total exceeds payment amount", () => {
    const parsed = RecordPaymentSchema.safeParse({
      customer_id: 5,
      amount: 500,
      mode: "cash",
      paid_on: "2026-12-06",
      allocations: [
        { order_id: 1, pos_sale_id: null, amount: 300 },
        { order_id: null, pos_sale_id: 2, amount: 250 },
      ],
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.map((i) => i.message)).toContain(
        "Total allocated amount cannot exceed payment amount",
      );
    }
  });

  it("rejects allocation rows with both or neither order_id and pos_sale_id", () => {
    const both = AllocatePaymentSchema.safeParse({
      payment_id: 1,
      allocations: [{ order_id: 1, pos_sale_id: 2, amount: 100 }],
    });
    expect(both.success).toBe(false);

    const neither = AllocatePaymentSchema.safeParse({
      payment_id: 1,
      allocations: [{ order_id: null, pos_sale_id: null, amount: 100 }],
    });
    expect(neither.success).toBe(false);
  });

  it("enforces mandatory reason on OpeningBalanceSchema", () => {
    const missingReason = OpeningBalanceSchema.safeParse({
      customer_id: 10,
      amount: 2500,
      reason: "   ",
    });
    expect(missingReason.success).toBe(false);
    if (!missingReason.success) {
      expect(missingReason.error.issues[0].message).toBe(
        "Reason is mandatory",
      );
    }

    const valid = OpeningBalanceSchema.safeParse({
      customer_id: 10,
      amount: -500,
      reason: "Imported advance credit from ledger",
    });
    expect(valid.success).toBe(true);
  });

  it("restricts Sales role to cash mode only", () => {
    expect(getAllowedPaymentModes("sales")).toEqual(["cash"]);
    expect(getAllowedPaymentModes("owner")).toEqual(["cash", "bank", "UPI"]);
    expect(getAllowedPaymentModes("accountant")).toEqual([
      "cash",
      "bank",
      "UPI",
    ]);

    expect(validatePaymentModeForRole("cash", "sales")).toBeNull();
    expect(validatePaymentModeForRole("UPI", "sales")).toBe(
      "Sales staff may record cash payments only.",
    );
    expect(validatePaymentModeForRole("bank", "sales")).toBe(
      "Sales staff may record cash payments only.",
    );
    expect(validatePaymentModeForRole("UPI", "accountant")).toBeNull();
  });
});
