import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { RawMaterialStockRow } from "./api";
import {
  RawMaterialSchema,
  type RawMaterialFormInput,
  type RawMaterialFormValues,
} from "./schemas";

export interface RawMaterialFormDialogProps {
  open: boolean;
  onClose: () => void;
  material?: RawMaterialStockRow | null;
  onSubmitValues: (values: RawMaterialFormValues) => Promise<void>;
  submitting?: boolean;
}

export function RawMaterialFormDialog({
  open,
  onClose,
  material,
  onSubmitValues,
  submitting = false,
}: RawMaterialFormDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RawMaterialFormInput, unknown, RawMaterialFormValues>({
    resolver: zodResolver(RawMaterialSchema),
    defaultValues: {
      name: "",
      unit: "",
      reorder_level: 0,
      active: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    if (material) {
      reset({
        name: material.name,
        unit: material.unit,
        reorder_level: material.reorder_level,
        active: material.active,
      });
    } else {
      reset({
        name: "",
        unit: "",
        reorder_level: 0,
        active: true,
      });
    }
  }, [open, material, reset]);

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={material ? "Edit Raw Material" : "New Raw Material"}
      description={
        material
          ? "Update raw material details and reorder threshold."
          : "Add a raw material tracked in stock movements."
      }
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
            form="raw-material-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : material
                ? "Save Changes"
                : "Create Material"}
          </button>
        </>
      }
    >
      <form
        id="raw-material-form"
        onSubmit={handleSubmit(onSubmitValues)}
        className="space-y-3.5"
        noValidate
      >
        <div>
          <label
            htmlFor="rm-name"
            className="block text-sm font-medium text-stone-700"
          >
            Material Name *
          </label>
          <input
            id="rm-name"
            type="text"
            placeholder="e.g. Wheat Flour (Atta)"
            {...register("name")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.name ? (
            <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="rm-unit"
              className="block text-sm font-medium text-stone-700"
            >
              Unit *
            </label>
            <input
              id="rm-unit"
              type="text"
              placeholder="e.g. kg, L, cylinder"
              {...register("unit")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.unit ? (
              <p className="mt-1 text-xs text-red-600">{errors.unit.message}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="rm-reorder-level"
              className="block text-sm font-medium text-stone-700"
            >
              Reorder Level *
            </label>
            <input
              id="rm-reorder-level"
              type="number"
              step="0.001"
              min="0"
              {...register("reorder_level")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.reorder_level ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.reorder_level.message}
              </p>
            ) : null}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            id="rm-active"
            type="checkbox"
            {...register("active")}
            className="h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
          />
          Active material
        </label>
      </form>
    </FormDialog>
  );
}
