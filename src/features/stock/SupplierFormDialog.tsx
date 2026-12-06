import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { SupplierRow } from "./api";
import {
  SupplierSchema,
  type SupplierFormInput,
  type SupplierFormValues,
} from "./schemas";

export interface SupplierFormDialogProps {
  open: boolean;
  onClose: () => void;
  supplier?: SupplierRow | null;
  onSubmitValues: (values: SupplierFormValues) => Promise<void>;
  submitting?: boolean;
}

export function SupplierFormDialog({
  open,
  onClose,
  supplier,
  onSubmitValues,
  submitting = false,
}: SupplierFormDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SupplierFormInput, unknown, SupplierFormValues>({
    resolver: zodResolver(SupplierSchema),
    defaultValues: {
      name: "",
      phone: "",
      gst_no: "",
      address: "",
      active: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    if (supplier) {
      reset({
        name: supplier.name,
        phone: supplier.phone ?? "",
        gst_no: supplier.gst_no ?? "",
        address: supplier.address ?? "",
        active: supplier.active,
      });
    } else {
      reset({
        name: "",
        phone: "",
        gst_no: "",
        address: "",
        active: true,
      });
    }
  }, [open, supplier, reset]);

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={supplier ? "Edit Supplier" : "New Supplier"}
      description={
        supplier
          ? "Update supplier contact and GST details."
          : "Add a raw material supplier."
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
            form="supplier-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : supplier
                ? "Save Changes"
                : "Create Supplier"}
          </button>
        </>
      }
    >
      <form
        id="supplier-form"
        onSubmit={handleSubmit(onSubmitValues)}
        className="space-y-3.5"
        noValidate
      >
        <div>
          <label
            htmlFor="supplier-name"
            className="block text-sm font-medium text-stone-700"
          >
            Supplier Name *
          </label>
          <input
            id="supplier-name"
            type="text"
            placeholder="e.g. Kerala Agro Mills"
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
              htmlFor="supplier-phone"
              className="block text-sm font-medium text-stone-700"
            >
              Phone
            </label>
            <input
              id="supplier-phone"
              type="text"
              placeholder="e.g. 9876543210"
              {...register("phone")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.phone ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.phone.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="supplier-gst"
              className="block text-sm font-medium text-stone-700"
            >
              GSTIN
            </label>
            <input
              id="supplier-gst"
              type="text"
              placeholder="32AABCU9603R1ZM"
              {...register("gst_no")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm uppercase text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.gst_no ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.gst_no.message}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label
            htmlFor="supplier-address"
            className="block text-sm font-medium text-stone-700"
          >
            Address
          </label>
          <textarea
            id="supplier-address"
            rows={2}
            {...register("address")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.address ? (
            <p className="mt-1 text-xs text-red-600">
              {errors.address.message}
            </p>
          ) : null}
        </div>

        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            id="supplier-active"
            type="checkbox"
            {...register("active")}
            className="h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
          />
          Active supplier
        </label>
      </form>
    </FormDialog>
  );
}
