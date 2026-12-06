import { describe, expect, it } from "vitest";
import {
  canCancelOrder,
  canEditOrder,
  canMutateOrders,
  CancelOrderSchema,
  computeOrderLineTotal,
  computeOrderTotal,
  EditOrderSchema,
  OrderFormSchema,
  RepeatOrderSchema,
  resolveCustomerOrStandardPrice,
  TemplateSchema,
} from "./schemas";

describe("OrderFormSchema", () => {
  const validOrder = {
    customer_id: 1,
    delivery_date: "2026-12-07",
    route_id: 2,
    notes: "Deliver before 7am",
    items: [
      { product_id: 10, qty: 100 },
      { product_id: 11, qty: 50 },
    ],
  };

  it("accepts a valid order with multiple products", () => {
    const parsed = OrderFormSchema.safeParse(validOrder);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.customer_id).toBe(1);
      expect(parsed.data.route_id).toBe(2);
      expect(parsed.data.items).toHaveLength(2);
    }
  });

  it("treats empty string or 0 route_id as null", () => {
    const parsed = OrderFormSchema.safeParse({ ...validOrder, route_id: "" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.route_id).toBeNull();
    }
  });

  it("rejects missing customer, invalid date, empty items, and non-integer or zero qty", () => {
    expect(
      OrderFormSchema.safeParse({ ...validOrder, customer_id: 0 }).success,
    ).toBe(false);
    expect(
      OrderFormSchema.safeParse({ ...validOrder, delivery_date: "07-12-2026" })
        .success,
    ).toBe(false);
    expect(
      OrderFormSchema.safeParse({ ...validOrder, items: [] }).success,
    ).toBe(false);
    expect(
      OrderFormSchema.safeParse({
        ...validOrder,
        items: [{ product_id: 10, qty: 0 }],
      }).success,
    ).toBe(false);
    expect(
      OrderFormSchema.safeParse({
        ...validOrder,
        items: [{ product_id: 10, qty: 12.5 }],
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate product_ids in the same order", () => {
    const parsed = OrderFormSchema.safeParse({
      ...validOrder,
      items: [
        { product_id: 10, qty: 20 },
        { product_id: 10, qty: 30 },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});

describe("EditOrderSchema, CancelOrderSchema, TemplateSchema, RepeatOrderSchema", () => {
  it("validates EditOrderSchema", () => {
    expect(
      EditOrderSchema.safeParse({
        delivery_date: "2026-12-08",
        route_id: null,
        notes: "",
        items: [{ product_id: 1, qty: 40 }],
      }).success,
    ).toBe(true);

    expect(
      EditOrderSchema.safeParse({
        delivery_date: "2026-12-08",
        route_id: null,
        items: [
          { product_id: 1, qty: 40 },
          { product_id: 1, qty: 20 },
        ],
      }).success,
    ).toBe(false);
  });

  it("requires a non-empty reason in CancelOrderSchema", () => {
    expect(CancelOrderSchema.safeParse({ reason: "   " }).success).toBe(false);
    expect(
      CancelOrderSchema.safeParse({ reason: "Shop closed today" }).success,
    ).toBe(true);
  });

  it("validates TemplateSchema", () => {
    expect(
      TemplateSchema.safeParse({
        name: "Daily Standing",
        customer_id: 1,
        route_id: 1,
        notes: "",
        items: [{ product_id: 2, qty: 100 }],
      }).success,
    ).toBe(true);
    expect(
      TemplateSchema.safeParse({
        name: "   ",
        customer_id: 1,
        route_id: 1,
        items: [{ product_id: 2, qty: 100 }],
      }).success,
    ).toBe(false);
  });

  it("validates RepeatOrderSchema", () => {
    expect(
      RepeatOrderSchema.safeParse({
        source_type: "order",
        source_id: 5,
        new_delivery_date: "2026-12-09",
      }).success,
    ).toBe(true);
    expect(
      RepeatOrderSchema.safeParse({
        source_type: "template",
        source_id: 0,
        new_delivery_date: "2026-12-09",
      }).success,
    ).toBe(false);
  });
});

describe("Pricing and D-02 rule helpers", () => {
  it("defaults to active customer-specific price, else standard price", () => {
    const customerPrices = [
      { product_id: 1, price: 4.5, active: true },
      { product_id: 2, price: 3.0, active: false },
    ];

    expect(
      resolveCustomerOrStandardPrice({
        productId: 1,
        standardPrice: 5.0,
        customerPrices,
      }),
    ).toEqual({ unitPrice: 4.5, source: "customer" });

    expect(
      resolveCustomerOrStandardPrice({
        productId: 2,
        standardPrice: 6.0,
        customerPrices,
      }),
    ).toEqual({ unitPrice: 6.0, source: "standard" });

    expect(
      resolveCustomerOrStandardPrice({
        productId: 3,
        standardPrice: 7.25,
        customerPrices,
      }),
    ).toEqual({ unitPrice: 7.25, source: "standard" });
  });

  it("computes line totals and order totals accurately", () => {
    expect(computeOrderLineTotal(100, 4.5)).toBe(450);
    expect(
      computeOrderTotal([
        { qty: 100, unitPrice: 4.5 },
        { qty: 50, unitPrice: 6.25 },
      ]),
    ).toBe(762.5);
  });

  it("enforces D-02 edit/cancel rules and Accountant read-only", () => {
    expect(canMutateOrders("owner")).toBe(true);
    expect(canMutateOrders("sales")).toBe(true);
    expect(canMutateOrders("accountant")).toBe(false);

    // Accountant is always read-only even on New orders
    expect(
      canEditOrder({
        status: "New",
        hasConfirmedDeliveryLine: false,
        role: "accountant",
      }),
    ).toBe(false);
    expect(
      canCancelOrder({
        status: "New",
        hasConfirmedDeliveryLine: false,
        role: "accountant",
      }),
    ).toBe(false);

    // Owner/Sales on New
    expect(
      canEditOrder({
        status: "New",
        hasConfirmedDeliveryLine: false,
        role: "sales",
      }),
    ).toBe(true);
    expect(
      canCancelOrder({
        status: "New",
        hasConfirmedDeliveryLine: false,
        role: "sales",
      }),
    ).toBe(true);

    // Pending without confirmed delivery line -> editable & cancellable
    expect(
      canEditOrder({
        status: "Pending",
        hasConfirmedDeliveryLine: false,
        role: "owner",
      }),
    ).toBe(true);
    expect(
      canCancelOrder({
        status: "Pending",
        hasConfirmedDeliveryLine: false,
        role: "owner",
      }),
    ).toBe(true);

    // Pending with confirmed delivery line -> locked per D-02
    expect(
      canEditOrder({
        status: "Pending",
        hasConfirmedDeliveryLine: true,
        role: "owner",
      }),
    ).toBe(false);
    expect(
      canCancelOrder({
        status: "Pending",
        hasConfirmedDeliveryLine: true,
        role: "owner",
      }),
    ).toBe(false);

    // Delivered & Cancelled -> read-only
    expect(
      canEditOrder({
        status: "Delivered",
        hasConfirmedDeliveryLine: true,
        role: "owner",
      }),
    ).toBe(false);
    expect(
      canCancelOrder({
        status: "Cancelled",
        hasConfirmedDeliveryLine: false,
        role: "owner",
      }),
    ).toBe(false);
  });
});
