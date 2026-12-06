import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import { todayIST } from "../../lib/format";
import type { FinishedGoodsStockRow } from "./api";
import {
  CloseDayRecycleSchema,
  computeRecycleLossPreview,
  createIdempotencyKey,
  formatQty,
  type CloseDayRecycleFormInput,
  type CloseDayRecycleFormValues,
} from "./schemas";

export interface CloseDayStockDialogProps {
  open: boolean;
  onClose: () => void;
  finishedGoodsStock: FinishedGoodsStockRow[];
  defaultEntryDate?: string;
  defaultProductId?: number;
  onSubmitValues: (
    values: CloseDayRecycleFormValues,
    clientRequestId: string,
  ) => Promise<void>;
  submitting?: boolean;
}

export function CloseDayStockDialog({
  open,
  onClose,
  finishedGoodsStock,
  defaultEntryDate,
  defaultProductId,
  onSubmitValues,
  submitting = false,
}: CloseDayStockDialogProps) {
  const attemptIdRef = useRef<string>(createIdempotencyKey());
  const wasOpenRef = useRef<boolean>(open);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Strictly include ONLY recyclable products (D-04, PRD §5.11)
  const recyclableProducts = useMemo(
    () => finishedGoodsStock.filter((item) => item.recyclable),
    [finishedGoodsStock],
  );

  const initialProduct = useMemo(() => {
    if (defaultProductId) {
      const found = recyclableProducts.find(
        (p) => p.product_id === defaultProductId,
      );
      if (found) return found;
    }
    return (
      recyclableProducts.find((p) => p.stock_qty > 0) ??
      recyclableProducts[0] ??
      null
    );
  }, [recyclableProducts, defaultProductId]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<CloseDayRecycleFormInput, unknown, CloseDayRecycleFormValues>({
    resolver: zodResolver(CloseDayRecycleSchema),
    defaultValues: {
      product_id: initialProduct?.product_id ?? 0,
      qty: initialProduct ? Math.max(0, Math.floor(initialProduct.stock_qty)) : 0,
      loss_pct: 25,
      entry_date: defaultEntryDate || todayIST(),
    },
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      attemptIdRef.current = createIdempotencyKey();
      setSubmitError(null);
      reset({
        product_id: initialProduct?.product_id ?? 0,
        qty: initialProduct
          ? Math.max(0, Math.floor(initialProduct.stock_qty))
          : 0,
        loss_pct: 25,
        entry_date: defaultEntryDate || todayIST(),
      });
    }
    wasOpenRef.current = open;
  }, [open, reset, initialProduct, defaultEntryDate]);

  const watchedProductId = Number(
    useWatch({ control, name: "product_id" }) ?? 0,
  );
  const watchedQty = Number(useWatch({ control, name: "qty" }) ?? 0);
  const watchedLossPct = Number(useWatch({ control, name: "loss_pct" }) ?? 25);

  const selectedProduct = useMemo(
    () =>
      recyclableProducts.find((p) => p.product_id === watchedProductId) ??
      null,
    [recyclableProducts, watchedProductId],
  );

  const preview = computeRecycleLossPreview(watchedQty, watchedLossPct);

  const handleProductSelect = (nextProductId: number) => {
    setValue("product_id", nextProductId, { shouldValidate: true });
    const match = recyclableProducts.find(
      (p) => p.product_id === nextProductId,
    );
    setValue("qty", match ? Math.max(0, Math.floor(match.stock_qty)) : 0, {
      shouldValidate: true,
    });
  };

  const handleFormSubmit = async (values: CloseDayRecycleFormValues) => {
    setSubmitError(null);
    try {
      await onSubmitValues(values, attemptIdRef.current);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not close day stock.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="Close Day Stock (Recycle Unsold)"
      description="Move unsold recyclable finished goods into recycled stock with a 20%–30% processing loss."
      footer={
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
            form="close-day-recycle-form"
            disabled={submitting || recyclableProducts.length === 0}
            className="rounded-md bg-amber-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Closing..." : "Confirm Close Day Stock"}
          </button>
        </>
      }
    >
      {recyclableProducts.length === 0 ? (
        <div className="rounded-md border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
          No recyclable products are configured. Only products marked as
          recyclable can be moved to recycled stock.
        </div>
      ) : (
        <form
          id="close-day-recycle-form"
          noValidate
          onSubmit={handleSubmit(handleFormSubmit)}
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

          <div>
            <label
              htmlFor="recycle-product"
              className="block text-sm font-medium text-stone-700"
            >
              Recyclable Product *
            </label>
            <select
              id="recycle-product"
              value={watchedProductId}
              onChange={(e) => handleProductSelect(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              {recyclableProducts.map((product) => (
                <option key={product.product_id} value={product.product_id}>
                  {product.name} (On hand: {product.stock_qty} pcs)
                </option>
              ))}
            </select>
            {errors.product_id ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.product_id.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="recycle-qty"
                className="block text-sm font-medium text-stone-700"
              >
                Unsold Qty to Recycle (pcs) *
              </label>
              <input
                id="recycle-qty"
                type="number"
                min={1}
                step={1}
                {...register("qty")}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {selectedProduct ? (
                <p className="mt-1 text-xs text-stone-500">
                  Stock on hand: {selectedProduct.stock_qty} pcs
                </p>
              ) : null}
              {errors.qty ? (
                <p className="mt-1 text-xs text-red-600">
                  {errors.qty.message}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="recycle-loss-pct"
                className="block text-sm font-medium text-stone-700"
              >
                Loss Percentage (20%–30%) *
              </label>
              <input
                id="recycle-loss-pct"
                type="number"
                min={20}
                max={30}
                step="0.5"
                {...register("loss_pct")}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {errors.loss_pct ? (
                <p className="mt-1 text-xs text-red-600">
                  {errors.loss_pct.message}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="recycle-entry-date"
              className="block text-sm font-medium text-stone-700"
            >
              Closing Business Date *
            </label>
            <input
              id="recycle-entry-date"
              type="date"
              {...register("entry_date")}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.entry_date ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.entry_date.message}
              </p>
            ) : null}
          </div>

          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-sm">
            <div className="flex justify-between text-stone-600">
              <span>Estimated Damaged Loss ({watchedLossPct || 0}%):</span>
              <span className="font-medium text-red-700">
                {formatQty(preview.lossQty)}
              </span>
            </div>
            <div className="mt-1 flex justify-between text-stone-800">
              <span>Usable Recycled Stock Added:</span>
              <span className="font-semibold text-emerald-700">
                {formatQty(preview.usableQty)}
              </span>
            </div>
          </div>
        </form>
      )}
    </FormDialog>
  );
}
