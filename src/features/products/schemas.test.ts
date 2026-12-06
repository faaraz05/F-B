import { describe, expect, it } from "vitest";
import {
  ChangePriceSchema,
  ProductSchema,
  RecipeItemSchema,
} from "./schemas";

describe("ProductSchema", () => {
  const baseProduct = {
    name: "  Ghee Chapathi  ",
    price: 7.5,
    shelf_life_days: 3,
    recyclable: true,
    active: true,
  };

  it("accepts a valid product and trims name", () => {
    const parsed = ProductSchema.safeParse(baseProduct);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        name: "Ghee Chapathi",
        price: 7.5,
        shelf_life_days: 3,
        recyclable: true,
        active: true,
      });
    }
  });

  it("allows price of 0 and defaults recyclable=false, active=true", () => {
    const parsed = ProductSchema.safeParse({
      name: "Appam",
      price: 0,
      shelf_life_days: 1,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.recyclable).toBe(false);
      expect(parsed.data.active).toBe(true);
    }
  });

  it("rejects empty name and negative price", () => {
    expect(
      ProductSchema.safeParse({ ...baseProduct, name: "   " }).success,
    ).toBe(false);
    expect(
      ProductSchema.safeParse({ ...baseProduct, price: -0.01 }).success,
    ).toBe(false);
  });

  it("requires shelf_life_days to be a positive integer", () => {
    expect(
      ProductSchema.safeParse({ ...baseProduct, shelf_life_days: 0 }).success,
    ).toBe(false);
    expect(
      ProductSchema.safeParse({ ...baseProduct, shelf_life_days: -1 }).success,
    ).toBe(false);
    expect(
      ProductSchema.safeParse({ ...baseProduct, shelf_life_days: 2.5 }).success,
    ).toBe(false);
  });

  it("enforces piece-only model with no pack size fields", () => {
    expect("pack_size" in ProductSchema.shape).toBe(false);
  });
});

describe("ChangePriceSchema", () => {
  it("accepts non-negative prices", () => {
    expect(ChangePriceSchema.safeParse({ price: 0 }).success).toBe(true);
    expect(ChangePriceSchema.safeParse({ price: "12.50" }).success).toBe(true);
  });

  it("rejects negative or invalid prices", () => {
    expect(ChangePriceSchema.safeParse({ price: -1 }).success).toBe(false);
    expect(ChangePriceSchema.safeParse({ price: "abc" }).success).toBe(false);
  });
});

describe("RecipeItemSchema", () => {
  it("accepts valid material_id and positive qty_per_100_pieces", () => {
    const parsed = RecipeItemSchema.safeParse({
      material_id: "4",
      qty_per_100_pieces: "2.25",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        material_id: 4,
        qty_per_100_pieces: 2.25,
      });
    }
  });

  it("rejects invalid material_id or non-positive qty_per_100_pieces", () => {
    expect(
      RecipeItemSchema.safeParse({ material_id: 0, qty_per_100_pieces: 1 })
        .success,
    ).toBe(false);
    expect(
      RecipeItemSchema.safeParse({ material_id: 1, qty_per_100_pieces: 0 })
        .success,
    ).toBe(false);
    expect(
      RecipeItemSchema.safeParse({ material_id: 1, qty_per_100_pieces: -0.5 })
        .success,
    ).toBe(false);
  });
});
