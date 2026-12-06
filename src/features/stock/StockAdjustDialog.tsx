import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { RawMaterialStockRow } from "./api";
import {
  createIdempotencyKey,
  StockAdjustmentSchema,
  type StockAdjustmentFormInput,
  type StockAdjustmentFormValues,
} from "./schemas";

export interface StockAdjustDialogProps {
  open: boolean;
  onClose: () => void;
  materials: RawMaterialStockRow[];
  initialMaterialId?: number | null;
  onSubmitValues: (
    values: StockAdjustmentFormValues,
    clientRequestId: string,
  ) => Promise<void>;
  submitting?: boolean;
}

export function StockAdjustDialog({
  open,
  onClose,
  materials,
  initialMaterialId,
  onSubmitValues,
  submitting = false,
}: StockAdjustDialogProps) {
  const attemptIdRef = useRef<string>(createIdempotencyKey());
  const wasOpenRef = useRef<boolean>(open);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const defaultMaterialId =
    initialMaterialId ?? materials[0]?.material_id ?? 0;

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<StockAdjustmentFormInput, unknown, StockAdjustmentFormValues>({
    resolver: zodResolver(StockAdjustmentSchema),
    defaultValues: {
      material_id: defaultMaterialId,
      qty: 0,
      reason: "",
    },
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      attemptIdRef.current = createIdempotencyKey();
      setSubmitError(null);
      reset({
        material_id: initialMaterialId ?? materials[0]?.material_id ?? 0,
        qty: 0,
        reason: "",
      });
    } else if (open && initialMaterialId) {
      setSubmitError(null);
      reset({
        material_id: initialMaterialId,
        qty: 0,
        reason: "",
      });
    }
    wasOpenRef.current = open;
  }, [open, initialMaterialId, materials, reset]);

  const selectedMaterialId = useWatch({ control, name: "material_id" });
  const selectedMaterial = materials.find(
    (m) => m.material_id === Number(selectedMaterialId),
  );

  const handleFormSubmit = async (values: StockAdjustmentFormValues) => {
    setSubmitError(null);
    try {
      await onSubmitValues(values, attemptIdRef.current);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not adjust stock.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Adjust Raw Material Stock"
      description="Records an immutable adjustment movement with a mandatory reason."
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
            form="stock-adjust-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Record Adjustment"}
          </button>
        </>
      }
    >
      <form
        id="stock-adjust-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-3.5"
        noValidate
      >
        <div>
          <label
            htmlFor="adjust-material"
            className="block text-sm font-medium text-stone-700"
          >
            Raw Material *
          </label>
          <select
            id="adjust-material"
            {...register("material_id")}
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          >
            <option value={0}>Select raw material</option>
            {materials.map((m) => (
              <option key={m.material_id} value={m.material_id}>
                {m.name} ({m.stock_qty} {m.unit})
              </option>
            ))}
          </select>
          {errors.material_id ? (
            <p className="mt-1 text-xs text-red-600">
              {errors.material_id.message}
            </p>
          ) : null}
        </div>

        {selectedMaterial ? (
          <div className="rounded-md border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
            Current stock:{" "}
            <span className="font-semibold text-stone-900">
              {selectedMaterial.stock_qty} {selectedMaterial.unit}
            </span>
          </div>
        ) : null}

        <div>
          <label
            htmlFor="adjust-qty"
            className="block text-sm font-medium text-stone-700"
          >
            Adjustment Quantity *
          </label>
          <input
            id="adjust-qty"
            type="number"
            step="0.001"
            {...register("qty")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          <p className="mt-1 text-xs text-stone-500">
            Use positive values to add stock, negative values (e.g. -2.5) to
            deduct damaged or lost stock.
          </p>
          {errors.qty ? (
            <p className="mt-1 text-xs text-red-600">{errors.qty.message}</p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="adjust-reason"
            className="block text-sm font-medium text-stone-700"
          >
            Reason *
          </label>
          <textarea
            id="adjust-reason"
            rows={2}
            placeholder="e.g. Damaged bag, physical count correction"
            {...register("reason")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.reason ? (
            <p className="mt-1 text-xs text-red-600">{errors.reason.message}</p>
          ) : null}
        </div>
        {submitError ? (
          <p role="alert" className="text-xs text-red-600">
            {submitError}
          </p>
        ) : null}
      </form>
    </FormDialog>
  );
}
