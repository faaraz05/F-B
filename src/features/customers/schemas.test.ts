import { describe, expect, it } from "vitest";
import { CustomerPriceSchema, CustomerSchema, RouteSchema } from "./schemas";

describe("CustomerSchema", () => {
  const baseCustomer = {
    name: "Malabar Bakery",
    type: "retailer" as const,
    contact: "9876543210",
    delivery_address: "MG Road, Kochi",
    route_id: 1,
    gst_no: "",
    payment_terms: "Weekly",
    credit_limit: 15000,
    opening_bal: 1200.5,
  };

  it("accepts valid customer with empty GSTIN", () => {
    const parsed = CustomerSchema.safeParse(baseCustomer);
    expect(parsed.success).toBe(true);
  });

  it("uppercases and accepts valid 15-character Indian GSTIN", () => {
    const parsed = CustomerSchema.safeParse({
      ...baseCustomer,
      gst_no: "32aabcu9603r1zm",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.gst_no).toBe("32AABCU9603R1ZM");
    }
  });

  it("rejects malformed GSTIN", () => {
    const parsed = CustomerSchema.safeParse({
      ...baseCustomer,
      gst_no: "INVALID-GST",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects empty name and negative credit limit", () => {
    expect(
      CustomerSchema.safeParse({ ...baseCustomer, name: "   " }).success,
    ).toBe(false);
    expect(
      CustomerSchema.safeParse({ ...baseCustomer, credit_limit: -1 }).success,
    ).toBe(false);
  });

  it("allows negative opening balance (advance/credit)", () => {
    const parsed = CustomerSchema.safeParse({
      ...baseCustomer,
      opening_bal: -500,
    });
    expect(parsed.success).toBe(true);
  });
});

describe("RouteSchema & CustomerPriceSchema", () => {
  it("validates route names", () => {
    expect(RouteSchema.safeParse({ name: "North Route" }).success).toBe(true);
    expect(RouteSchema.safeParse({ name: "   " }).success).toBe(false);
  });

  it("validates customer-specific prices", () => {
    expect(
      CustomerPriceSchema.safeParse({
        product_id: 1,
        price: 4.5,
        active: true,
      }).success,
    ).toBe(true);
    expect(
      CustomerPriceSchema.safeParse({
        product_id: 1,
        price: -1,
        active: true,
      }).success,
    ).toBe(false);
  });
});
