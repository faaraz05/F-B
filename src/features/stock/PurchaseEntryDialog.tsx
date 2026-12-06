import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import { formatINR, todayIST } from "../../lib/format";
import type { RawMaterialStockRow, SupplierRow } from "./api";
import {
  computeLineTotal,
  computePurchaseTotal,
  createIdempotencyKey,
  PurchaseSchema,
  type PurchaseFormInput,
  type PurchaseFormValues,
} from "./schemas";

export interface PurchaseEntryDialogProps {
  open: boolean;
  onClose: () => void;
  suppliers: SupplierRow[];
  materials: RawMaterialStockRow[];
  onSubmitValues: (
    values: PurchaseFormValues,
    clientRequestId: string,
  ) => Promise<void>;
  submitting?: boolean;
}

export function PurchaseEntryDialog({
  open,
  onClose,
  suppliers,
  materials,
  onSubmitValues,
  submitting = false,
}: PurchaseEntryDialogProps) {
  const attemptIdRef = useRef<string>(createIdempotencyKey());
  const wasOpenRef = useRef<boolean>(open);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const activeSuppliers = suppliers.filter((s) => s.active);
  const activeMaterials = materials.filter((m) => m.active);
  const firstSupplierId = activeSuppliers[0]?.id ?? suppliers[0]?.id ?? 0;
  const firstMaterialId =
    activeMaterials[0]?.material_id ?? materials[0]?.material_id ?? 0;

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PurchaseFormInput, unknown, PurchaseFormValues>({
    resolver: zodResolver(PurchaseSchema),
    defaultValues: {
      supplier_id: firstSupplierId,
      bill_no: "",
      purchase_date: todayIST(),
      notes: "",
      items: [{ material_id: firstMaterialId, qty: 1, rate: 0 }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      attemptIdRef.current = createIdempotencyKey();
      setSubmitError(null);
      reset({
        supplier_id: firstSupplierId,
        bill_no: "",
        purchase_date: todayIST(),
        notes: "",
        items: [{ material_id: firstMaterialId, qty: 1, rate: 0 }],
      });
    }
    wasOpenRef.current = open;
  }, [open, reset, firstSupplierId, firstMaterialId]);

  const watchedItems = useWatch({ control, name: "items" });

  const normalizedWatchItems = (watchedItems ?? []).map((item) => ({
    qty: Number(item?.qty ?? 0),
    rate: Number(item?.rate ?? 0),
  }));
  const billTotal = computePurchaseTotal(normalizedWatchItems);

  const handleFormSubmit = async (values: PurchaseFormValues) => {
    setSubmitError(null);
    try {
      await onSubmitValues(values, attemptIdRef.current);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not record purchase.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="New Purchase"
      description="Record a supplier bill to add raw material stock."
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
            form="purchase-entry-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Record Purchase"}
          </button>
        </>
      }
    >
      <form
        id="purchase-entry-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-4"
        noValidate
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="purchase-supplier"
              className="block text-sm font-medium text-stone-700"
            >
              Supplier *
            </label>
            <select
              id="purchase-supplier"
              {...register("supplier_id")}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              <option value={0}>Select supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.active ? "" : " (Inactive)"}
                </option>
              ))}
            </select>
            {errors.supplier_id ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.supplier_id.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="purchase-bill-no"
              className="block text-sm font-medium text-stone-700"
            >
              Bill Number *
            </label>
            <input
              id="purchase-bill-no"
              type="text"
              placeholder="e.g. INV-1042"
              {...register("bill_no")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.bill_no ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.bill_no.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="purchase-date"
              className="block text-sm font-medium text-stone-700"
            >
              Purchase Date *
            </label>
            <input
              id="purchase-date"
              type="date"
              {...register("purchase_date")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.purchase_date ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.purchase_date.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-stone-800">
              Purchase Items *
            </h3>
            <button
              type="button"
              onClick={() =>
                append({ material_id: firstMaterialId, qty: 1, rate: 0 })
              }
              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </button>
          </div>

          {typeof errors.items?.message === "string" ? (
            <p className="text-xs text-red-600">{errors.items.message}</p>
          ) : null}

          <div className="space-y-2.5">
            {fields.map((field, index) => {
              const itemErrors = errors.items?.[index];
              const qtyVal = Number(watchedItems?.[index]?.qty ?? 0);
              const rateVal = Number(watchedItems?.[index]?.rate ?? 0);
              const lineTotal = computeLineTotal(qtyVal, rateVal);

              return (
                <div
                  key={field.id}
                  className="rounded-lg border border-stone-200 bg-stone-50 p-3"
                >
                  <div className="grid gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label
                        htmlFor={`purchase-item-material-${index}`}
                        className="block text-xs font-medium text-stone-600"
                      >
                        Material *
                      </label>
                      <select
                        id={`purchase-item-material-${index}`}
                        {...register(`items.${index}.material_id`)}
                        className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
                      >
                        <option value={0}>Select material</option>
                        {materials.map((m) => (
                          <option key={m.material_id} value={m.material_id}>
                            {m.name} ({m.unit})
                            {m.active ? "" : " - Inactive"}
                          </option>
                        ))}
                      </select>
                      {itemErrors?.material_id ? (
                        <p className="mt-1 text-xs text-red-600">
                          {itemErrors.material_id.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`purchase-item-qty-${index}`}
                        className="block text-xs font-medium text-stone-600"
                      >
                        Qty *
                      </label>
                      <input
                        id={`purchase-item-qty-${index}`}
                        type="number"
                        step="0.001"
                        min="0"
                        {...register(`items.${index}.qty`)}
                        className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
                      />
                      {itemErrors?.qty ? (
                        <p className="mt-1 text-xs text-red-600">
                          {itemErrors.qty.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`purchase-item-rate-${index}`}
                        className="block text-xs font-medium text-stone-600"
                      >
                        Rate (INR) *
                      </label>
                      <input
                        id={`purchase-item-rate-${index}`}
                        type="number"
                        step="0.01"
                        min="0"
                        {...register(`items.${index}.rate`)}
                        className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
                      />
                      {itemErrors?.rate ? (
                        <p className="mt-1 text-xs text-red-600">
                          {itemErrors.rate.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-end justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        disabled={fields.length <= 1}
                        aria-label={`Remove item ${index + 1}`}
                        className="rounded p-1.5 text-stone-500 hover:bg-stone-200 hover:text-red-700 disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-end gap-2 text-xs text-stone-600">
                    <span>Line total:</span>
                    <span
                      data-testid={`line-total-${index}`}
                      className="font-semibold text-stone-900"
                    >
                      {formatINR(lineTotal)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5">
          <span className="text-sm font-medium text-stone-700">Bill Total</span>
          <span
            data-testid="purchase-bill-total"
            className="text-base font-bold text-stone-900"
          >
            {formatINR(billTotal)}
          </span>
        </div>

        <div>
          <label
            htmlFor="purchase-notes"
            className="block text-sm font-medium text-stone-700"
          >
            Notes
          </label>
          <textarea
            id="purchase-notes"
            rows={2}
            placeholder="Optional remarks"
            {...register("notes")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.notes ? (
            <p className="mt-1 text-xs text-red-600">{errors.notes.message}</p>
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
