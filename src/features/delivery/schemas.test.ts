import { describe, expect, it } from "vitest";
import {
  ConfirmDeliveryLineSchema,
  CreateDeliverySchema,
  computeLineValue,
  computeStopValues,
} from "./schemas";

const VALID_DRIVER_UUID = "11111111-2222-4333-8444-555555555555";

describe("CreateDeliverySchema", () => {
  it("accepts a valid delivery creation payload", () => {
    const result = CreateDeliverySchema.safeParse({
      route_id: 2,
      driver_id: VALID_DRIVER_UUID,
      delivered_on: "2026-12-06",
      order_item_ids: [101, 102],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        route_id: 2,
        driver_id: VALID_DRIVER_UUID,
        delivered_on: "2026-12-06",
        order_item_ids: [101, 102],
      });
    }
  });

  it("rejects empty order_item_ids, invalid driver UUID, and invalid date", () => {
    const result = CreateDeliverySchema.safeParse({
      route_id: 0,
      driver_id: "not-a-uuid",
      delivered_on: "2026-02-30",
      order_item_ids: [],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path[0]);
      expect(paths).toContain("route_id");
      expect(paths).toContain("driver_id");
      expect(paths).toContain("delivered_on");
      expect(paths).toContain("order_item_ids");
    }
  });
});

describe("ConfirmDeliveryLineSchema", () => {
  it("accepts exact delivery with zero returns", () => {
    const result = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: 50,
      returned: 0,
      reason: "",
      over_delivered: false,
    });

    expect(result.success).toBe(true);
  });

  it("requires reason when returned > 0", () => {
    const missingReason = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: 45,
      returned: 5,
      reason: "   ",
      over_delivered: false,
    });

    expect(missingReason.success).toBe(false);
    if (!missingReason.success) {
      expect(missingReason.error.issues[0]?.path).toContain("reason");
    }

    const withReason = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: 45,
      returned: 5,
      reason: "Damaged in transit",
      over_delivered: false,
    });

    expect(withReason.success).toBe(true);
  });

  it("enforces explicit over_delivered confirmation when delivered > ordered_qty (D-06)", () => {
    const unconfirmed = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: 55,
      returned: 0,
      reason: "",
      over_delivered: false,
    });

    expect(unconfirmed.success).toBe(false);
    if (!unconfirmed.success) {
      expect(unconfirmed.error.issues[0]?.path).toContain("over_delivered");
    }

    const confirmed = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: 55,
      returned: 0,
      reason: "",
      over_delivered: true,
    });

    expect(confirmed.success).toBe(true);
  });

  it("enforces explicit over_delivered confirmation when delivered + returned > ordered_qty (D-06)", () => {
    const unconfirmed = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: 45,
      returned: 10,
      reason: "Extra packets returned",
      over_delivered: false,
    });

    expect(unconfirmed.success).toBe(false);
    if (!unconfirmed.success) {
      expect(unconfirmed.error.issues[0]?.path).toContain("over_delivered");
    }

    const confirmed = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: 45,
      returned: 10,
      reason: "Extra packets returned",
      over_delivered: true,
    });

    expect(confirmed.success).toBe(true);
  });

  it("rejects negative delivered or returned quantities", () => {
    const result = ConfirmDeliveryLineSchema.safeParse({
      order_item_id: 10,
      ordered_qty: 50,
      delivered: -1,
      returned: -2,
      reason: "",
      over_delivered: false,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path[0]);
      expect(paths).toContain("delivered");
      expect(paths).toContain("returned");
    }
  });
});

describe("DEL-3 value calculation helpers", () => {
  it("recalculates line and stop order value based on delivered qty", () => {
    expect(computeLineValue(80, 12.5)).toBe(1000);

    const totals = computeStopValues([
      { orderedQty: 100, delivered: 80, returned: 20, unitPrice: 12 },
      { orderedQty: 50, delivered: 55, returned: 0, unitPrice: 10 },
    ]);

    expect(totals).toEqual({
      orderedTotal: 1700,
      deliveredTotal: 1510,
      returnedReduction: 240,
      deltaFromOrdered: -190,
    });
  });
});
