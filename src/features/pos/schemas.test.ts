import { describe, expect, it } from "vitest";
import {
  canAccessPos,
  canVoidPosSale,
  computePaymentsTotal,
  computePosTotal,
  normalizePaymentsForRpc,
  PosSaleSchema,
  resolveCustomerOrStandardPrice,
  VoidPosSaleSchema,
} from "./schemas";

describe("PosSaleSchema", () => {
  const baseItems = [
    { product_id: 1, qty: 10, unit_price: 5 },
    { product_id: 2, qty: 5, unit_price: 10 },
  ]; // total = 100

  it("accepts a walk-in sale paid in full via split Cash + UPI", () => {
    const parsed = PosSaleSchema.safeParse({
      customer_id: null,
      items: baseItems,
      payments: [
        { mode: "cash", amount: 60 },
        { mode: "UPI", amount: 40 },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts walk-in cash tendered above total and normalizes change for RPC", () => {
    const parsed = PosSaleSchema.safeParse({
      customer_id: null,
      items: baseItems,
      payments: [{ mode: "cash", amount: 150 }],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(normalizePaymentsForRpc(parsed.data.payments, 100)).toEqual([
        { mode: "cash", amount: 100 },
      ]);
    }
  });

  it("rejects walk-in short payment or zero payment", () => {
    const shortPay = PosSaleSchema.safeParse({
      customer_id: null,
      items: baseItems,
      payments: [{ mode: "cash", amount: 90 }],
    });
    expect(shortPay.success).toBe(false);

    const noPay = PosSaleSchema.safeParse({
      customer_id: null,
      items: baseItems,
      payments: [],
    });
    expect(noPay.success).toBe(false);
  });

  it("rejects UPI payment exceeding bill total", () => {
    const parsed = PosSaleSchema.safeParse({
      customer_id: null,
      items: baseItems,
      payments: [{ mode: "UPI", amount: 120 }],
    });
    expect(parsed.success).toBe(false);
  });

  it("allows linked customer to leave full or partial unpaid balance as credit", () => {
    const fullCredit = PosSaleSchema.safeParse({
      customer_id: 7,
      items: baseItems,
      payments: [],
    });
    expect(fullCredit.success).toBe(true);

    const partialCredit = PosSaleSchema.safeParse({
      customer_id: 7,
      items: baseItems,
      payments: [{ mode: "UPI", amount: 30 }],
    });
    expect(partialCredit.success).toBe(true);
  });

  it("rejects empty items, non-positive qty, negative unit_price, invalid mode, or non-positive payment", () => {
    expect(
      PosSaleSchema.safeParse({
        customer_id: 7,
        items: [],
        payments: [],
      }).success,
    ).toBe(false);

    expect(
      PosSaleSchema.safeParse({
        customer_id: 7,
        items: [{ product_id: 1, qty: 0, unit_price: 5 }],
        payments: [],
      }).success,
    ).toBe(false);

    expect(
      PosSaleSchema.safeParse({
        customer_id: 7,
        items: [{ product_id: 1, qty: 2, unit_price: -1 }],
        payments: [],
      }).success,
    ).toBe(false);

    expect(
      PosSaleSchema.safeParse({
        customer_id: 7,
        items: baseItems,
        payments: [{ mode: "bank", amount: 100 }],
      }).success,
    ).toBe(false);

    expect(
      PosSaleSchema.safeParse({
        customer_id: 7,
        items: baseItems,
        payments: [{ mode: "cash", amount: 0 }],
      }).success,
    ).toBe(false);
  });
});

describe("VoidPosSaleSchema", () => {
  it("requires positive sale_id and non-empty reason", () => {
    expect(
      VoidPosSaleSchema.safeParse({ sale_id: 12, reason: "Wrong qty" }).success,
    ).toBe(true);
    expect(
      VoidPosSaleSchema.safeParse({ sale_id: 12, reason: "   " }).success,
    ).toBe(false);
    expect(
      VoidPosSaleSchema.safeParse({ sale_id: 0, reason: "Wrong qty" }).success,
    ).toBe(false);
  });
});

describe("POS helpers & D-05 void rules", () => {
  it("resolves customer price only when customer is linked and price is active", () => {
    const prices = [
      { product_id: 1, price: 4.5, active: true },
      { product_id: 2, price: 8, active: false },
    ];

    expect(
      resolveCustomerOrStandardPrice({
        productId: 1,
        standardPrice: 5,
        customerPrices: prices,
        hasCustomer: false,
      }),
    ).toEqual({ unitPrice: 5, source: "standard" });

    expect(
      resolveCustomerOrStandardPrice({
        productId: 1,
        standardPrice: 5,
        customerPrices: prices,
        hasCustomer: true,
      }),
    ).toEqual({ unitPrice: 4.5, source: "customer" });

    expect(
      resolveCustomerOrStandardPrice({
        productId: 2,
        standardPrice: 10,
        customerPrices: prices,
        hasCustomer: true,
      }),
    ).toEqual({ unitPrice: 10, source: "standard" });
  });

  it("computes totals accurately", () => {
    expect(
      computePosTotal([
        { qty: 3, unit_price: 4.5 },
        { qty: 2, unit_price: 12.25 },
      ]),
    ).toBe(38);
    expect(
      computePaymentsTotal([{ amount: 20.5 }, { amount: 17.5 }]),
    ).toBe(38);
  });

  it("enforces D-05 void eligibility for Owner, Accountant, and Sales", () => {
    expect(canAccessPos("owner")).toBe(true);
    expect(canAccessPos("accountant")).toBe(true);
    expect(canAccessPos("sales")).toBe(false);

    // Accountant: only today's open-day non-voided bills
    expect(
      canVoidPosSale({
        role: "accountant",
        saleDate: "2026-12-06",
        payStatus: "paid",
        today: "2026-12-06",
        isSaleDateClosed: false,
      }),
    ).toBe(true);

    expect(
      canVoidPosSale({
        role: "accountant",
        saleDate: "2026-12-06",
        payStatus: "paid",
        today: "2026-12-06",
        isSaleDateClosed: true,
      }),
    ).toBe(false);

    expect(
      canVoidPosSale({
        role: "accountant",
        saleDate: "2026-12-05",
        payStatus: "paid",
        today: "2026-12-06",
        isSaleDateClosed: false,
      }),
    ).toBe(false);

    // Owner: can void today's, closed day's, and older day's bills
    expect(
      canVoidPosSale({
        role: "owner",
        saleDate: "2026-12-05",
        payStatus: "paid",
        today: "2026-12-06",
        isSaleDateClosed: true,
      }),
    ).toBe(true);

    // Nobody can void an already voided bill
    expect(
      canVoidPosSale({
        role: "owner",
        saleDate: "2026-12-06",
        payStatus: "void",
        today: "2026-12-06",
        isSaleDateClosed: false,
      }),
    ).toBe(false);

    // Sales cannot void anything
    expect(
      canVoidPosSale({
        role: "sales",
        saleDate: "2026-12-06",
        payStatus: "paid",
        today: "2026-12-06",
        isSaleDateClosed: false,
      }),
    ).toBe(false);
  });
});
