import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { RawMaterialStockRow } from "./api";
import {
  createIdempotencyKey,
  OpeningStockSchema,
  type OpeningStockFormInput,
  type OpeningStockFormValues,
} from "./schemas";

export interface OpeningStockDialogProps {
  open: boolean;
  onClose: () => void;
  materials: RawMaterialStockRow[];
  initialMaterialId?: number | null;
  onSubmitValues: (
    values: OpeningStockFormValues,
    clientRequestId: string,
  ) => Promise<void>;
  submitting?: boolean;
}

export function OpeningStockDialog({
  open,
  onClose,
  materials,
  initialMaterialId,
  onSubmitValues,
  submitting = false,
}: OpeningStockDialogProps) {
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
  } = useForm<OpeningStockFormInput, unknown, OpeningStockFormValues>({
    resolver: zodResolver(OpeningStockSchema),
    defaultValues: {
      material_id: defaultMaterialId,
      qty: 0,
    },
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      attemptIdRef.current = createIdempotencyKey();
      setSubmitError(null);
      reset({
        material_id: initialMaterialId ?? materials[0]?.material_id ?? 0,
        qty: 0,
      });
    } else if (open && initialMaterialId) {
      setSubmitError(null);
      reset({
        material_id: initialMaterialId,
        qty: 0,
      });
    }
    wasOpenRef.current = open;
  }, [open, initialMaterialId, materials, reset]);

  const selectedMaterialId = useWatch({ control, name: "material_id" });
  const selectedMaterial = materials.find(
    (m) => m.material_id === Number(selectedMaterialId),
  );

  const handleFormSubmit = async (values: OpeningStockFormValues) => {
    setSubmitError(null);
    try {
      await onSubmitValues(values, attemptIdRef.current);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not set opening stock.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Set Opening Stock"
      description="Records an opening stock movement (> 0) for a raw material."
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
            form="opening-stock-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Save Opening Stock"}
          </button>
        </>
      }
    >
      <form
        id="opening-stock-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-3.5"
        noValidate
      >
        <div>
          <label
            htmlFor="opening-material"
            className="block text-sm font-medium text-stone-700"
          >
            Raw Material *
          </label>
          <select
            id="opening-material"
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
            htmlFor="opening-qty"
            className="block text-sm font-medium text-stone-700"
          >
            Opening Quantity *
          </label>
          <input
            id="opening-qty"
            type="number"
            step="0.001"
            min="0"
            {...register("qty")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.qty ? (
            <p className="mt-1 text-xs text-red-600">{errors.qty.message}</p>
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
