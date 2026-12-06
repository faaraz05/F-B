import { describe, expect, it } from "vitest";
import { calculateEstimatedMargin, calculateRecipeCost } from "./cost";

describe("calculateRecipeCost", () => {
  it("computes line and total cost per 100 pieces when all rates are present", () => {
    const summary = calculateRecipeCost(
      [
        {
          material_id: 1,
          material_name: "Atta",
          unit: "kg",
          qty_per_100_pieces: 3.5,
        },
        {
          material_id: 2,
          material_name: "Ghee",
          unit: "kg",
          qty_per_100_pieces: 0.25,
        },
      ],
      { 1: 42, 2: 600 },
    );

    expect(summary.has_items).toBe(true);
    expect(summary.is_complete).toBe(true);
    expect(summary.missing_rate_material_ids).toEqual([]);
    expect(summary.lines).toEqual([
      {
        material_id: 1,
        material_name: "Atta",
        unit: "kg",
        qty_per_100_pieces: 3.5,
        rate: 42,
        cost_per_100_pieces: 147,
        missing_rate: false,
      },
      {
        material_id: 2,
        material_name: "Ghee",
        unit: "kg",
        qty_per_100_pieces: 0.25,
        rate: 600,
        cost_per_100_pieces: 150,
        missing_rate: false,
      },
    ]);
    expect(summary.known_cost_per_100_pieces).toBe(297);
    expect(summary.total_cost_per_100_pieces).toBe(297);
    expect(summary.cost_per_piece).toBe(2.97);
  });

  it("supports Map rate lookup and treats rate 0 as known", () => {
    const rateMap = new Map<number, number | null>([
      [1, 40],
      [2, 0],
    ]);
    const summary = calculateRecipeCost(
      [
        { material_id: 1, qty_per_100_pieces: 2 },
        { material_id: 2, qty_per_100_pieces: 5 },
      ],
      rateMap,
    );

    expect(summary.is_complete).toBe(true);
    expect(summary.total_cost_per_100_pieces).toBe(80);
    expect(summary.lines[1].missing_rate).toBe(false);
    expect(summary.lines[1].cost_per_100_pieces).toBe(0);
  });

  it("flags missing rates clearly and leaves total cost null", () => {
    const summary = calculateRecipeCost(
      [
        { material_id: 1, qty_per_100_pieces: 2 },
        { material_id: 3, qty_per_100_pieces: 0.5 },
      ],
      { 1: 50, 3: null },
    );

    expect(summary.has_items).toBe(true);
    expect(summary.is_complete).toBe(false);
    expect(summary.missing_rate_material_ids).toEqual([3]);
    expect(summary.known_cost_per_100_pieces).toBe(100);
    expect(summary.total_cost_per_100_pieces).toBeNull();
    expect(summary.cost_per_piece).toBeNull();
    expect(summary.lines[1].missing_rate).toBe(true);
    expect(summary.lines[1].cost_per_100_pieces).toBeNull();
  });

  it("handles empty recipe items safely", () => {
    const summary = calculateRecipeCost([], {});
    expect(summary.has_items).toBe(false);
    expect(summary.is_complete).toBe(false);
    expect(summary.total_cost_per_100_pieces).toBeNull();
    expect(summary.known_cost_per_100_pieces).toBe(0);
  });
});

describe("calculateEstimatedMargin", () => {
  it("computes margin per 100 pieces, per piece, and percentage", () => {
    const cost = calculateRecipeCost(
      [{ material_id: 1, qty_per_100_pieces: 4 }],
      { 1: 50 },
    );
    const margin = calculateEstimatedMargin(5, cost);

    expect(margin.is_complete).toBe(true);
    expect(margin.revenue_per_100_pieces).toBe(500);
    expect(margin.total_cost_per_100_pieces).toBe(200);
    expect(margin.estimated_margin_per_100_pieces).toBe(300);
    expect(margin.estimated_margin_per_piece).toBe(3);
    expect(margin.estimated_margin_pct).toBe(60);
  });

  it("handles negative margin when cost exceeds selling price", () => {
    const cost = calculateRecipeCost(
      [{ material_id: 1, qty_per_100_pieces: 10 }],
      { 1: 60 },
    );
    const margin = calculateEstimatedMargin(5, cost);

    expect(margin.estimated_margin_per_100_pieces).toBe(-100);
    expect(margin.estimated_margin_per_piece).toBe(-1);
    expect(margin.estimated_margin_pct).toBe(-20);
  });

  it("avoids division by zero when product price is 0", () => {
    const cost = calculateRecipeCost(
      [{ material_id: 1, qty_per_100_pieces: 2 }],
      { 1: 25 },
    );
    const margin = calculateEstimatedMargin(0, cost);

    expect(margin.is_complete).toBe(true);
    expect(margin.estimated_margin_per_100_pieces).toBe(-50);
    expect(margin.estimated_margin_pct).toBeNull();
  });

  it("returns null margin values when recipe cost is incomplete", () => {
    const cost = calculateRecipeCost(
      [{ material_id: 1, qty_per_100_pieces: 2 }],
      {},
    );
    const margin = calculateEstimatedMargin(6, cost);

    expect(margin.is_complete).toBe(false);
    expect(margin.revenue_per_100_pieces).toBe(600);
    expect(margin.estimated_margin_per_100_pieces).toBeNull();
    expect(margin.estimated_margin_per_piece).toBeNull();
    expect(margin.estimated_margin_pct).toBeNull();
    expect(margin.missing_rate_material_ids).toEqual([1]);
  });
});
