import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FormDialog } from "../../components/FormDialog";
import { formatDateIN, todayIST } from "../../lib/format";
import type {
  ProductRow,
  RawMaterialStockRow,
  RecipeWithItems,
  RecordBatchResult,
  RecycledStockRow,
} from "./api";
import {
  computePlannedMaterialQty,
  createIdempotencyKey,
  formatQty,
  RecordBatchSchema,
  round3,
  type RecordBatchFormValues,
} from "./schemas";

export interface BatchEntryDialogProps {
  open: boolean;
  onClose: () => void;
  products: ProductRow[];
  recipes: RecipeWithItems[];
  rawMaterialStock: RawMaterialStockRow[];
  recycledStock: RecycledStockRow[];
  defaultProductId?: number;
  defaultDate?: string;
  onSubmitValues: (
    values: RecordBatchFormValues,
    clientRequestId: string,
  ) => Promise<RecordBatchResult>;
  onBatchRecorded?: (result: RecordBatchResult) => void;
  submitting?: boolean;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day + days));
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export function BatchEntryDialog({
  open,
  onClose,
  products,
  recipes,
  rawMaterialStock,
  recycledStock,
  defaultProductId,
  defaultDate,
  onSubmitValues,
  onBatchRecorded,
  submitting = false,
}: BatchEntryDialogProps) {
  const attemptIdRef = useRef<string>(createIdempotencyKey());
  const wasOpenRef = useRef<boolean>(open);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active),
    [products],
  );
  const selectableProducts =
    activeProducts.length > 0 ? activeProducts : products;

  const initialProductId = useMemo(() => {
    if (
      defaultProductId &&
      selectableProducts.some((p) => p.id === defaultProductId)
    ) {
      return defaultProductId;
    }
    return selectableProducts[0]?.id ?? 0;
  }, [defaultProductId, selectableProducts]);

  const [productId, setProductId] = useState<number>(initialProductId);
  const [productionDate, setProductionDate] = useState<string>(
    defaultDate || todayIST(),
  );
  const [qtyProducedInput, setQtyProducedInput] = useState<string>("100");
  const [wastageQtyInput, setWastageQtyInput] = useState<string>("0");
  const [wastageReason, setWastageReason] = useState<string>("");
  const [recycledUsedInput, setRecycledUsedInput] = useState<string>("0");
  const [overrideInputs, setOverrideInputs] = useState<Record<number, string>>(
    {},
  );
  const [allowNegative, setAllowNegative] = useState<boolean>(false);
  const [negativeReason, setNegativeReason] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<RecordBatchResult | null>(
    null,
  );

  const resetForNewBatch = (nextProductId: number, nextDate: string) => {
    attemptIdRef.current = createIdempotencyKey();
    setProductId(nextProductId);
    setProductionDate(nextDate);
    setQtyProducedInput("100");
    setWastageQtyInput("0");
    setWastageReason("");
    setRecycledUsedInput("0");
    setOverrideInputs({});
    setAllowNegative(false);
    setNegativeReason("");
    setFieldErrors({});
    setSubmitError(null);
    setSavedResult(null);
  };

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      resetForNewBatch(initialProductId, defaultDate || todayIST());
    }
    wasOpenRef.current = open;
  }, [open, initialProductId, defaultDate]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [products, productId],
  );

  const activeRecipe = useMemo(
    () => recipes.find((r) => r.product_id === productId && r.active) ?? null,
    [recipes, productId],
  );

  const stockByMaterialId = useMemo(() => {
    const map = new Map<number, RawMaterialStockRow>();
    for (const row of rawMaterialStock) {
      map.set(row.material_id, row);
    }
    return map;
  }, [rawMaterialStock]);

  const availableRecycledQty = useMemo(() => {
    if (!selectedProduct?.recyclable) return 0;
    const row = recycledStock.find((r) => r.product_id === productId);
    return Number(row?.stock_qty ?? 0);
  }, [recycledStock, productId, selectedProduct]);

  const qtyProduced = Number(qtyProducedInput);
  const validQtyProduced =
    Number.isFinite(qtyProduced) && qtyProduced > 0 ? qtyProduced : 0;

  const materialRows = useMemo(() => {
    if (!activeRecipe) return [];
    return activeRecipe.recipe_items.map((item) => {
      const plannedQty = computePlannedMaterialQty(
        item.qty_per_100_pieces,
        validQtyProduced,
      );
      const hasOverrideInput = Object.prototype.hasOwnProperty.call(
        overrideInputs,
        item.material_id,
      );
      const rawInput = hasOverrideInput
        ? overrideInputs[item.material_id]
        : String(plannedQty);
      const parsedUsed = Number(rawInput);
      const qtyUsed =
        rawInput !== "" && Number.isFinite(parsedUsed) && parsedUsed >= 0
          ? round3(parsedUsed)
          : 0;
      const isOverridden =
        hasOverrideInput && round3(qtyUsed) !== round3(plannedQty);
      const stockRow = stockByMaterialId.get(item.material_id);
      const currentStock = Number(stockRow?.stock_qty ?? 0);
      const projectedRemaining = round3(currentStock - qtyUsed);
      return {
        materialId: item.material_id,
        name:
          item.raw_materials?.name ??
          stockRow?.name ??
          `Material #${item.material_id}`,
        unit: item.raw_materials?.unit ?? stockRow?.unit ?? "",
        qtyPer100Pieces: item.qty_per_100_pieces,
        plannedQty,
        rawInput,
        qtyUsed,
        isOverridden,
        currentStock,
        projectedRemaining,
        wouldGoNegative: qtyUsed > 0 && projectedRemaining < 0,
      };
    });
  }, [activeRecipe, validQtyProduced, overrideInputs, stockByMaterialId]);

  const negativeMaterials = useMemo(
    () => materialRows.filter((row) => row.wouldGoNegative),
    [materialRows],
  );
  const hasNegativeStock = negativeMaterials.length > 0;

  const computedExpiryDate = useMemo(() => {
    if (!selectedProduct || !productionDate) return "";
    return addDaysToIsoDate(productionDate, selectedProduct.shelf_life_days);
  }, [selectedProduct, productionDate]);

  const handleProductChange = (nextId: number) => {
    setProductId(nextId);
    setOverrideInputs({});
    setRecycledUsedInput("0");
    setAllowNegative(false);
    setNegativeReason("");
    setFieldErrors({});
    setSubmitError(null);
  };

  const handleMaterialQtyChange = (materialId: number, value: string) => {
    setOverrideInputs((prev) => ({
      ...prev,
      [materialId]: value,
    }));
    setFieldErrors((prev) => {
      const copy = { ...prev };
      delete copy[`material_${materialId}`];
      return copy;
    });
  };

  const handleResetMaterialOverride = (materialId: number) => {
    setOverrideInputs((prev) => {
      const next = { ...prev };
      delete next[materialId];
      return next;
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const nextErrors: Record<string, string> = {};

    if (!activeRecipe || materialRows.length === 0) {
      setSubmitError(
        "Selected product has no active recipe. Configure its recipe in Products first.",
      );
      return;
    }

    for (const row of materialRows) {
      const parsed = Number(row.rawInput);
      if (row.rawInput.trim() === "" || !Number.isFinite(parsed) || parsed < 0) {
        nextErrors[`material_${row.materialId}`] =
          `Enter a valid non-negative quantity for ${row.name}`;
      }
    }

    const overrides = materialRows
      .filter((row) => row.isOverridden)
      .map((row) => ({
        material_id: row.materialId,
        qty_used: row.qtyUsed,
      }));

    const recycledUsedNum = selectedProduct?.recyclable
      ? Number(recycledUsedInput || 0)
      : 0;

    if (
      selectedProduct?.recyclable &&
      Number.isFinite(recycledUsedNum) &&
      recycledUsedNum > availableRecycledQty
    ) {
      nextErrors.recycled_used = `Cannot exceed available recycled stock (${formatQty(availableRecycledQty)})`;
    }

    if (hasNegativeStock) {
      if (!allowNegative) {
        nextErrors.allow_negative =
          "Confirm allowing negative raw material stock before saving.";
      }
      if (!negativeReason.trim()) {
        nextErrors.negative_reason =
          "Reason is mandatory when raw material stock goes negative.";
      }
    }

    const parsed = RecordBatchSchema.safeParse({
      product_id: productId,
      production_date: productionDate,
      qty_produced: qtyProducedInput,
      wastage_qty: wastageQtyInput === "" ? 0 : wastageQtyInput,
      wastage_reason: wastageReason,
      overrides,
      recycled_used: selectedProduct?.recyclable ? recycledUsedInput || 0 : 0,
      allow_negative: hasNegativeStock ? allowNegative : false,
      negative_reason: hasNegativeStock ? negativeReason : "",
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    try {
      const result = await onSubmitValues(parsed.data, attemptIdRef.current);
      setSavedResult(result);
      onBatchRecorded?.(result);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not record batch.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={savedResult ? "Batch Recorded" : "Record Production Batch"}
      description={
        savedResult
          ? "Raw material stock has been updated immediately."
          : "Raw material quantities auto-fill from the active recipe and can be overridden."
      }
      footer={
        savedResult ? (
          <>
            <button
              type="button"
              onClick={() =>
                resetForNewBatch(
                  productId || initialProductId,
                  productionDate || todayIST(),
                )
              }
              className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              Record Another Batch
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-amber-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-800"
            >
              Done
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="record-batch-form"
              disabled={submitting || selectableProducts.length === 0}
              className="rounded-md bg-amber-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {submitting ? "Recording..." : "Save Batch"}
            </button>
          </>
        )
      }
    >
      {savedResult ? (
        <div className="space-y-4" data-testid="batch-saved-summary">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-950">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div className="text-sm">
                <p className="font-semibold">
                  Batch {savedResult.batch_no} saved
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Expiry Date: {formatDateIN(savedResult.expiry_date)}
                </p>
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-stone-600 uppercase">
              Raw Material Remaining (PRO-3)
            </h3>
            <div className="overflow-hidden rounded-lg border border-stone-200">
              <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                  <tr>
                    <th className="px-3 py-2">Material</th>
                    <th className="px-3 py-2 text-right">Remaining Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {savedResult.remaining_materials.map((mat) => (
                    <tr key={mat.material_id}>
                      <td className="px-3 py-2 font-medium text-stone-900">
                        {mat.name}
                      </td>
                      <td
                        className={
                          mat.stock_qty < 0
                            ? "px-3 py-2 text-right font-semibold text-red-700"
                            : "px-3 py-2 text-right font-medium text-stone-800"
                        }
                      >
                        {formatQty(mat.stock_qty)} {mat.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <form
          id="record-batch-form"
          noValidate
          onSubmit={handleFormSubmit}
          className="space-y-4"
        >
          {submitError ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {submitError}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="batch-product"
                className="block text-sm font-medium text-stone-700"
              >
                Product *
              </label>
              <select
                id="batch-product"
                value={productId}
                onChange={(e) => handleProductChange(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              >
                {selectableProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                    {product.recyclable ? " (Recyclable)" : ""}
                  </option>
                ))}
              </select>
              {fieldErrors.product_id ? (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.product_id}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="batch-production-date"
                className="block text-sm font-medium text-stone-700"
              >
                Production Date *
              </label>
              <input
                id="batch-production-date"
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {computedExpiryDate ? (
                <p className="mt-1 text-xs text-stone-500">
                  Expiry Date: {formatDateIN(computedExpiryDate)} (
                  {selectedProduct?.shelf_life_days}d shelf life)
                </p>
              ) : null}
              {fieldErrors.production_date ? (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.production_date}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="batch-qty-produced"
                className="block text-sm font-medium text-stone-700"
              >
                Qty Produced (pieces) *
              </label>
              <input
                id="batch-qty-produced"
                type="number"
                min={1}
                step={1}
                value={qtyProducedInput}
                onChange={(e) => setQtyProducedInput(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {fieldErrors.qty_produced ? (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.qty_produced}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="batch-wastage-qty"
                className="block text-sm font-medium text-stone-700"
              >
                Wastage Qty (pieces)
              </label>
              <input
                id="batch-wastage-qty"
                type="number"
                min={0}
                step={1}
                value={wastageQtyInput}
                onChange={(e) => setWastageQtyInput(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {fieldErrors.wastage_qty ? (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.wastage_qty}
                </p>
              ) : null}
            </div>
          </div>

          {Number(wastageQtyInput || 0) > 0 ? (
            <div>
              <label
                htmlFor="batch-wastage-reason"
                className="block text-sm font-medium text-stone-700"
              >
                Wastage Reason *
              </label>
              <input
                id="batch-wastage-reason"
                type="text"
                value={wastageReason}
                onChange={(e) => setWastageReason(e.target.value)}
                placeholder="e.g. Overcooked, torn dough"
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {fieldErrors.wastage_reason ? (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.wastage_reason}
                </p>
              ) : null}
            </div>
          ) : null}

          {selectedProduct?.recyclable ? (
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="batch-recycled-used"
                  className="block text-sm font-medium text-stone-700"
                >
                  Recycled Stock Used
                </label>
                <span className="text-xs text-stone-500">
                  Available: {formatQty(availableRecycledQty)}
                </span>
              </div>
              <input
                id="batch-recycled-used"
                type="number"
                min={0}
                step="0.001"
                value={recycledUsedInput}
                onChange={(e) => setRecycledUsedInput(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {fieldErrors.recycled_used ? (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.recycled_used}
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-medium text-stone-800">
                Raw Material Consumption
              </span>
              <span className="text-xs text-stone-500">
                Auto-scaled from recipe
              </span>
            </div>

            {!activeRecipe || materialRows.length === 0 ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                No active recipe items found for this product. Add recipe items
                in Products before recording a batch.
              </div>
            ) : (
              <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
                {materialRows.map((row) => (
                  <div
                    key={row.materialId}
                    data-testid={`batch-material-row-${row.materialId}`}
                    className="rounded-md border border-stone-200 bg-white p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium text-stone-900">
                            {row.name}
                          </span>
                          {row.isOverridden ? (
                            <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                              Overridden
                            </span>
                          ) : null}
                          {row.wouldGoNegative ? (
                            <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                              Negative after batch
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-stone-500">
                          Recipe: {formatQty(row.plannedQty)} {row.unit} · In
                          stock: {formatQty(row.currentStock)} {row.unit} ·
                          After: {formatQty(row.projectedRemaining)} {row.unit}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor={`batch-material-qty-${row.materialId}`}
                          className="sr-only"
                        >
                          {row.name} quantity used
                        </label>
                        <input
                          id={`batch-material-qty-${row.materialId}`}
                          type="number"
                          min={0}
                          step="0.001"
                          value={row.rawInput}
                          onChange={(e) =>
                            handleMaterialQtyChange(
                              row.materialId,
                              e.target.value,
                            )
                          }
                          className="w-24 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-right text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                        />
                        <span className="text-xs text-stone-500">
                          {row.unit}
                        </span>
                        {row.isOverridden ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleResetMaterialOverride(row.materialId)
                            }
                            aria-label={`Reset ${row.name} to recipe`}
                            className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {fieldErrors[`material_${row.materialId}`] ? (
                      <p className="mt-1 text-xs text-red-600">
                        {fieldErrors[`material_${row.materialId}`]}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          {hasNegativeStock ? (
            <div
              role="alert"
              className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3"
            >
              <div className="flex items-start gap-2 text-red-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div className="text-xs">
                  <p className="font-semibold">
                    Negative raw material stock confirmation required
                  </p>
                  <p className="mt-0.5 text-red-800">
                    The following will go negative:{" "}
                    {negativeMaterials
                      .map(
                        (m) =>
                          `${m.name} (${formatQty(m.projectedRemaining)} ${m.unit})`,
                      )
                      .join(", ")}
                    .
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-red-950">
                <input
                  type="checkbox"
                  checked={allowNegative}
                  onChange={(e) => setAllowNegative(e.target.checked)}
                  className="h-4 w-4 rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                Confirm allowing negative raw material stock
              </label>
              {fieldErrors.allow_negative ? (
                <p className="text-xs text-red-700">
                  {fieldErrors.allow_negative}
                </p>
              ) : null}

              <div>
                <label
                  htmlFor="batch-negative-reason"
                  className="block text-xs font-medium text-red-950"
                >
                  Mandatory Reason for Negative Stock *
                </label>
                <input
                  id="batch-negative-reason"
                  type="text"
                  value={negativeReason}
                  onChange={(e) => setNegativeReason(e.target.value)}
                  placeholder="e.g. Purchase bill pending entry from supplier"
                  className="mt-1 w-full rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm text-stone-900 focus:border-red-500 focus:ring-1 focus:ring-red-500 focus:outline-none"
                />
                {fieldErrors.negative_reason ? (
                  <p className="mt-1 text-xs text-red-700">
                    {fieldErrors.negative_reason}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </form>
      )}
    </FormDialog>
  );
}
