import { describe, expect, it } from "vitest";
import {
  OpeningStockSchema,
  PurchaseSchema,
  RawMaterialSchema,
  StockAdjustmentSchema,
  SupplierSchema,
  computeLineTotal,
  computePurchaseTotal,
} from "./schemas";

describe("RawMaterialSchema", () => {
  it("accepts valid raw material with zero reorder level", () => {
    const parsed = RawMaterialSchema.safeParse({
      name: "Wheat Flour",
      unit: "kg",
      reorder_level: 0,
      active: true,
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects empty name, empty unit, and negative reorder_level", () => {
    expect(
      RawMaterialSchema.safeParse({
        name: "   ",
        unit: "kg",
        reorder_level: 10,
        active: true,
      }).success,
    ).toBe(false);

    expect(
      RawMaterialSchema.safeParse({
        name: "Cooking Oil",
        unit: "  ",
        reorder_level: 5,
        active: true,
      }).success,
    ).toBe(false);

    expect(
      RawMaterialSchema.safeParse({
        name: "Cooking Oil",
        unit: "L",
        reorder_level: -0.1,
        active: true,
      }).success,
    ).toBe(false);
  });
});

describe("SupplierSchema", () => {
  const baseSupplier = {
    name: "Kerala Agro Mills",
    phone: "9876543210",
    gst_no: "",
    address: "Market Road, Ernakulam",
    active: true,
  };

  it("accepts valid supplier with empty GSTIN", () => {
    expect(SupplierSchema.safeParse(baseSupplier).success).toBe(true);
  });

  it("uppercases and validates 15-character Indian GSTIN", () => {
    const parsed = SupplierSchema.safeParse({
      ...baseSupplier,
      gst_no: "32aabcu9603r1zm",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.gst_no).toBe("32AABCU9603R1ZM");
    }
  });

  it("rejects malformed GSTIN and blank name", () => {
    expect(
      SupplierSchema.safeParse({ ...baseSupplier, gst_no: "BADGST" }).success,
    ).toBe(false);
    expect(
      SupplierSchema.safeParse({ ...baseSupplier, name: "  " }).success,
    ).toBe(false);
  });
});

describe("PurchaseSchema & totals", () => {
  const basePurchase = {
    supplier_id: 1,
    bill_no: "BILL-001",
    purchase_date: "2026-12-06",
    notes: "",
    items: [{ material_id: 10, qty: 25.5, rate: 42 }],
  };

  it("accepts valid purchase with rate >= 0 and qty > 0", () => {
    expect(PurchaseSchema.safeParse(basePurchase).success).toBe(true);
    expect(
      PurchaseSchema.safeParse({
        ...basePurchase,
        items: [{ material_id: 10, qty: 1, rate: 0 }],
      }).success,
    ).toBe(true);
  });

  it("rejects empty items array, non-positive qty, and negative rate", () => {
    expect(
      PurchaseSchema.safeParse({ ...basePurchase, items: [] }).success,
    ).toBe(false);
    expect(
      PurchaseSchema.safeParse({
        ...basePurchase,
        items: [{ material_id: 10, qty: 0, rate: 40 }],
      }).success,
    ).toBe(false);
    expect(
      PurchaseSchema.safeParse({
        ...basePurchase,
        items: [{ material_id: 10, qty: 5, rate: -1 }],
      }).success,
    ).toBe(false);
  });

  it("computes line totals and bill total with 2-decimal rounding", () => {
    expect(computeLineTotal(2.5, 43.33)).toBe(108.33);
    expect(
      computePurchaseTotal([
        { qty: 2.5, rate: 43.33 },
        { qty: 10, rate: 100 },
      ]),
    ).toBe(1108.33);
  });
});

describe("StockAdjustmentSchema & OpeningStockSchema", () => {
  it("allows positive and negative non-zero adjustment with reason", () => {
    expect(
      StockAdjustmentSchema.safeParse({
        material_id: 1,
        qty: -2.5,
        reason: "Damaged flour bag",
      }).success,
    ).toBe(true);

    expect(
      StockAdjustmentSchema.safeParse({
        material_id: 1,
        qty: 5,
        reason: "Physical count correction",
      }).success,
    ).toBe(true);
  });

  it("rejects zero qty and empty or whitespace reason", () => {
    expect(
      StockAdjustmentSchema.safeParse({
        material_id: 1,
        qty: 0,
        reason: "Count check",
      }).success,
    ).toBe(false);

    expect(
      StockAdjustmentSchema.safeParse({
        material_id: 1,
        qty: -1,
        reason: "   ",
      }).success,
    ).toBe(false);
  });

  it("requires qty > 0 for opening stock", () => {
    expect(
      OpeningStockSchema.safeParse({ material_id: 1, qty: 50 }).success,
    ).toBe(true);
    expect(
      OpeningStockSchema.safeParse({ material_id: 1, qty: 0 }).success,
    ).toBe(false);
    expect(
      OpeningStockSchema.safeParse({ material_id: 1, qty: -5 }).success,
    ).toBe(false);
  });
});
