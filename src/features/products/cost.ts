export interface CostRecipeItemInput {
  material_id: number;
  qty_per_100_pieces: number;
  material_name?: string;
  unit?: string;
}

export type LatestRateMap =
  | Record<number, number | null | undefined>
  | Map<number, number | null | undefined>;

export interface RecipeItemCostLine {
  material_id: number;
  material_name?: string;
  unit?: string;
  qty_per_100_pieces: number;
  rate: number | null;
  cost_per_100_pieces: number | null;
  missing_rate: boolean;
}

export interface RecipeCostSummary {
  lines: RecipeItemCostLine[];
  has_items: boolean;
  is_complete: boolean;
  missing_rate_material_ids: number[];
  known_cost_per_100_pieces: number;
  total_cost_per_100_pieces: number | null;
  cost_per_piece: number | null;
}

export interface EstimatedMarginSummary {
  product_price_per_piece: number;
  revenue_per_100_pieces: number;
  total_cost_per_100_pieces: number | null;
  known_cost_per_100_pieces: number;
  estimated_margin_per_100_pieces: number | null;
  estimated_margin_per_piece: number | null;
  estimated_margin_pct: number | null;
  is_complete: boolean;
  missing_rate_material_ids: number[];
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

function lookupRate(rateMap: LatestRateMap, materialId: number): number | null {
  const raw =
    rateMap instanceof Map ? rateMap.get(materialId) : rateMap[materialId];
  if (raw === null || raw === undefined || !Number.isFinite(raw) || raw < 0) {
    return null;
  }
  return raw;
}

/**
 * Computes estimated recipe cost per 100 pieces from recipe items and a latest_rate map.
 * Missing rates are tracked explicitly so incomplete recipes never report misleading full costs.
 */
export function calculateRecipeCost(
  items: CostRecipeItemInput[],
  rateMap: LatestRateMap,
): RecipeCostSummary {
  const missingRateIds: number[] = [];
  let knownSum = 0;

  const lines: RecipeItemCostLine[] = items.map((item) => {
    const qty = Number.isFinite(item.qty_per_100_pieces)
      ? Math.max(0, item.qty_per_100_pieces)
      : 0;
    const rate = lookupRate(rateMap, item.material_id);

    if (rate === null) {
      missingRateIds.push(item.material_id);
      return {
        material_id: item.material_id,
        material_name: item.material_name,
        unit: item.unit,
        qty_per_100_pieces: qty,
        rate: null,
        cost_per_100_pieces: null,
        missing_rate: true,
      };
    }

    const lineCost = round2(qty * rate);
    knownSum += lineCost;

    return {
      material_id: item.material_id,
      material_name: item.material_name,
      unit: item.unit,
      qty_per_100_pieces: qty,
      rate: round2(rate),
      cost_per_100_pieces: lineCost,
      missing_rate: false,
    };
  });

  const hasItems = items.length > 0;
  const isComplete = hasItems && missingRateIds.length === 0;
  const knownCost = round2(knownSum);
  const totalCost = isComplete ? knownCost : null;
  const costPerPiece = totalCost !== null ? round4(totalCost / 100) : null;

  return {
    lines,
    has_items: hasItems,
    is_complete: isComplete,
    missing_rate_material_ids: missingRateIds,
    known_cost_per_100_pieces: knownCost,
    total_cost_per_100_pieces: totalCost,
    cost_per_piece: costPerPiece,
  };
}

/**
 * Computes estimated gross margin vs current product selling price (per piece and per 100 pieces).
 */
export function calculateEstimatedMargin(
  productPricePerPiece: number,
  costSummary: RecipeCostSummary,
): EstimatedMarginSummary {
  const safePrice =
    Number.isFinite(productPricePerPiece) && productPricePerPiece >= 0
      ? round2(productPricePerPiece)
      : 0;
  const revenuePer100 = round2(safePrice * 100);

  if (
    !costSummary.is_complete ||
    costSummary.total_cost_per_100_pieces === null
  ) {
    return {
      product_price_per_piece: safePrice,
      revenue_per_100_pieces: revenuePer100,
      total_cost_per_100_pieces: null,
      known_cost_per_100_pieces: costSummary.known_cost_per_100_pieces,
      estimated_margin_per_100_pieces: null,
      estimated_margin_per_piece: null,
      estimated_margin_pct: null,
      is_complete: false,
      missing_rate_material_ids: costSummary.missing_rate_material_ids,
    };
  }

  const marginPer100 = round2(
    revenuePer100 - costSummary.total_cost_per_100_pieces,
  );
  const marginPerPiece = round4(
    safePrice - costSummary.total_cost_per_100_pieces / 100,
  );
  const marginPct =
    revenuePer100 > 0 ? round2((marginPer100 / revenuePer100) * 100) : null;

  return {
    product_price_per_piece: safePrice,
    revenue_per_100_pieces: revenuePer100,
    total_cost_per_100_pieces: costSummary.total_cost_per_100_pieces,
    known_cost_per_100_pieces: costSummary.known_cost_per_100_pieces,
    estimated_margin_per_100_pieces: marginPer100,
    estimated_margin_per_piece: marginPerPiece,
    estimated_margin_pct: marginPct,
    is_complete: true,
    missing_rate_material_ids: [],
  };
}
