import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { ProductRow } from "./api";
import {
  ProductSchema,
  type ProductFormInput,
  type ProductFormValues,
} from "./schemas";

interface ProductFormDialogProps {
  open: boolean;
  onClose: () => void;
  product?: ProductRow | null;
  onSubmitValues: (values: ProductFormValues) => Promise<void>;
  submitting?: boolean;
}

export function ProductFormDialog({
  open,
  onClose,
  product,
  onSubmitValues,
  submitting = false,
}: ProductFormDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProductFormInput, unknown, ProductFormValues>({
    resolver: zodResolver(ProductSchema),
    defaultValues: {
      name: "",
      price: 0,
      shelf_life_days: 1,
      recyclable: false,
      active: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    if (product) {
      reset({
        name: product.name,
        price: product.price,
        shelf_life_days: product.shelf_life_days,
        recyclable: product.recyclable,
        active: product.active,
      });
    } else {
      reset({
        name: "",
        price: 0,
        shelf_life_days: 1,
        recyclable: false,
        active: true,
      });
    }
  }, [open, product, reset]);

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={product ? "Edit Product" : "New Product"}
      description="Sold by piece count only (no pack sizes)."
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
            form="product-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : product
                ? "Save Changes"
                : "Create Product"}
          </button>
        </>
      }
    >
      <form
        id="product-form"
        onSubmit={handleSubmit(onSubmitValues)}
        className="space-y-4"
        noValidate
      >
        <div>
          <label
            htmlFor="product-name"
            className="block text-sm font-medium text-stone-700"
          >
            Product Name *
          </label>
          <input
            id="product-name"
            type="text"
            {...register("name")}
            placeholder="e.g. Ghee Chapathi"
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.name ? (
            <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="product-price"
              className="block text-sm font-medium text-stone-700"
            >
              Price per Piece (INR) *
            </label>
            <input
              id="product-price"
              type="number"
              step="0.01"
              min="0"
              {...register("price")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.price ? (
              <p className="mt-1 text-xs text-red-600">{errors.price.message}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="product-shelf-life"
              className="block text-sm font-medium text-stone-700"
            >
              Shelf Life (Days) *
            </label>
            <input
              id="product-shelf-life"
              type="number"
              step="1"
              min="1"
              {...register("shelf_life_days")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.shelf_life_days ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.shelf_life_days.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <label className="flex items-start gap-2.5 text-sm text-stone-700">
            <input
              type="checkbox"
              {...register("recyclable")}
              className="mt-0.5 h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
            />
            <span>
              <span className="font-medium text-stone-900">Recyclable</span>
              <span className="block text-xs text-stone-500">
                Enable for chapathi products whose returned/unsold stock can be
                reprocessed in later batches.
              </span>
            </span>
          </label>

          <label className="flex items-center gap-2.5 text-sm text-stone-700">
            <input
              type="checkbox"
              {...register("active")}
              className="h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
            />
            <span className="font-medium text-stone-900">Active product</span>
          </label>
        </div>
      </form>
    </FormDialog>
  );
}
