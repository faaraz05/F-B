import { describe, expect, it } from "vitest";
import {
  CloseDayRecycleSchema,
  computePlannedMaterialQty,
  computeRecycleLossPreview,
  createIdempotencyKey,
  PlanItemSchema,
  RecordBatchSchema,
} from "./schemas";

describe("production schemas", () => {
  describe("PlanItemSchema", () => {
    it("accepts valid plan item values", () => {
      const parsed = PlanItemSchema.safeParse({
        plan_id: 3,
        product_id: 1,
        planned_qty: 250,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data).toEqual({
          plan_id: 3,
          product_id: 1,
          planned_qty: 250,
        });
      }
    });

    it("accepts zero planned_qty without plan_id", () => {
      const parsed = PlanItemSchema.safeParse({
        product_id: "2",
        planned_qty: "0",
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects negative or non-integer planned_qty", () => {
      expect(
        PlanItemSchema.safeParse({ product_id: 1, planned_qty: -5 }).success,
      ).toBe(false);
      expect(
        PlanItemSchema.safeParse({ product_id: 1, planned_qty: 12.5 }).success,
      ).toBe(false);
      expect(
        PlanItemSchema.safeParse({ product_id: 0, planned_qty: 10 }).success,
      ).toBe(false);
    });
  });

  describe("RecordBatchSchema", () => {
    it("accepts a valid batch with overrides and recycled stock", () => {
      const parsed = RecordBatchSchema.safeParse({
        product_id: 1,
        production_date: "2026-12-06",
        qty_produced: 200,
        wastage_qty: 5,
        wastage_reason: "Torn edges",
        overrides: [{ material_id: 10, qty_used: 11.25 }],
        recycled_used: 12.5,
        allow_negative: false,
        negative_reason: "",
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects qty_produced <= 0 or negative wastage/recycled", () => {
      expect(
        RecordBatchSchema.safeParse({
          product_id: 1,
          production_date: "2026-12-06",
          qty_produced: 0,
        }).success,
      ).toBe(false);

      expect(
        RecordBatchSchema.safeParse({
          product_id: 1,
          production_date: "2026-12-06",
          qty_produced: 100,
          wastage_qty: -1,
        }).success,
      ).toBe(false);

      expect(
        RecordBatchSchema.safeParse({
          product_id: 1,
          production_date: "2026-12-06",
          qty_produced: 100,
          recycled_used: -2,
        }).success,
      ).toBe(false);
    });

    it("requires wastage_reason when wastage_qty > 0", () => {
      const missingReason = RecordBatchSchema.safeParse({
        product_id: 1,
        production_date: "2026-12-06",
        qty_produced: 100,
        wastage_qty: 4,
        wastage_reason: "   ",
      });
      expect(missingReason.success).toBe(false);
    });

    it("requires negative_reason when allow_negative is true", () => {
      const missingNegReason = RecordBatchSchema.safeParse({
        product_id: 1,
        production_date: "2026-12-06",
        qty_produced: 100,
        allow_negative: true,
        negative_reason: "",
      });
      expect(missingNegReason.success).toBe(false);

      const withNegReason = RecordBatchSchema.safeParse({
        product_id: 1,
        production_date: "2026-12-06",
        qty_produced: 100,
        allow_negative: true,
        negative_reason: "Supplier bill pending entry",
      });
      expect(withNegReason.success).toBe(true);
    });
  });

  describe("CloseDayRecycleSchema", () => {
    it("defaults loss_pct to 25 and accepts 20..30 inclusive", () => {
      const defaulted = CloseDayRecycleSchema.safeParse({
        product_id: 1,
        qty: 40,
      });
      expect(defaulted.success).toBe(true);
      if (defaulted.success) {
        expect(defaulted.data.loss_pct).toBe(25);
      }

      expect(
        CloseDayRecycleSchema.safeParse({
          product_id: 1,
          qty: 40,
          loss_pct: 20,
        }).success,
      ).toBe(true);

      expect(
        CloseDayRecycleSchema.safeParse({
          product_id: 1,
          qty: 40,
          loss_pct: 30,
        }).success,
      ).toBe(true);
    });

    it("rejects loss_pct outside 20..30 and invalid qty", () => {
      expect(
        CloseDayRecycleSchema.safeParse({
          product_id: 1,
          qty: 40,
          loss_pct: 19.9,
        }).success,
      ).toBe(false);

      expect(
        CloseDayRecycleSchema.safeParse({
          product_id: 1,
          qty: 40,
          loss_pct: 30.1,
        }).success,
      ).toBe(false);

      expect(
        CloseDayRecycleSchema.safeParse({
          product_id: 1,
          qty: 0,
          loss_pct: 25,
        }).success,
      ).toBe(false);

      expect(
        CloseDayRecycleSchema.safeParse({
          product_id: 1,
          qty: 10.5,
          loss_pct: 25,
        }).success,
      ).toBe(false);
    });
  });

  describe("pure calculation helpers", () => {
    it("scales planned material quantity from recipe per 100 pieces", () => {
      expect(computePlannedMaterialQty(5, 250)).toBe(12.5);
      expect(computePlannedMaterialQty(0.15, 333)).toBe(0.5);
      expect(computePlannedMaterialQty(5, 0)).toBe(0);
    });

    it("computes recycle loss and usable qty to 3 decimals", () => {
      expect(computeRecycleLossPreview(100, 25)).toEqual({
        lossQty: 25,
        usableQty: 75,
      });
      expect(computeRecycleLossPreview(33, 22)).toEqual({
        lossQty: 7.26,
        usableQty: 25.74,
      });
    });

    it("generates UUID v4 idempotency keys", () => {
      const key = createIdempotencyKey();
      expect(key).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
    });
  });
});
