import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import { formatINR } from "../../lib/format";
import {
  ChangePriceSchema,
  type ChangePriceFormInput,
  type ChangePriceFormValues,
} from "./schemas";

interface ChangePriceDialogProps {
  open: boolean;
  onClose: () => void;
  productName: string;
  currentPrice: number;
  onSubmitPrice: (values: ChangePriceFormValues) => Promise<void>;
  submitting?: boolean;
}

export function ChangePriceDialog({
  open,
  onClose,
  productName,
  currentPrice,
  onSubmitPrice,
  submitting = false,
}: ChangePriceDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangePriceFormInput, unknown, ChangePriceFormValues>({
    resolver: zodResolver(ChangePriceSchema),
    defaultValues: { price: currentPrice },
  });

  useEffect(() => {
    if (open) {
      reset({ price: currentPrice });
    }
  }, [open, currentPrice, reset]);

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={`Change Price — ${productName}`}
      description={`Current standard price: ${formatINR(currentPrice)} per piece. Changes are recorded in price history.`}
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
            form="change-price-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Updating..." : "Update Price"}
          </button>
        </>
      }
    >
      <form
        id="change-price-form"
        onSubmit={handleSubmit(onSubmitPrice)}
        className="space-y-4"
        noValidate
      >
        <div>
          <label
            htmlFor="new-product-price"
            className="block text-sm font-medium text-stone-700"
          >
            New Price per Piece (INR) *
          </label>
          <input
            id="new-product-price"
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
      </form>
    </FormDialog>
  );
}
