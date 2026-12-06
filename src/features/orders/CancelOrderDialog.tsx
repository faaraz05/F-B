import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import {
  CancelOrderSchema,
  type CancelOrderInput,
  type CancelOrderValues,
} from "./schemas";

export interface CancelOrderDialogProps {
  open: boolean;
  onClose: () => void;
  orderId: number;
  customerName?: string;
  onConfirmCancel: (values: CancelOrderValues) => Promise<void>;
  submitting?: boolean;
}

export function CancelOrderDialog({
  open,
  onClose,
  orderId,
  customerName,
  onConfirmCancel,
  submitting = false,
}: CancelOrderDialogProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CancelOrderInput, unknown, CancelOrderValues>({
    resolver: zodResolver(CancelOrderSchema),
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({ reason: "" });
    }
  }, [open, reset]);

  const handleFormSubmit = async (values: CancelOrderValues) => {
    setSubmitError(null);
    try {
      await onConfirmCancel(values);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not cancel order.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={`Cancel Order #${orderId}`}
      description={
        customerName
          ? `Provide a mandatory reason to cancel this order for ${customerName}.`
          : "Provide a mandatory reason to cancel this order."
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[40px] rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Keep Order
          </button>
          <button
            type="submit"
            form="cancel-order-form"
            disabled={submitting}
            className="min-h-[40px] rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? "Cancelling..." : "Confirm Cancel"}
          </button>
        </>
      }
    >
      <form
        id="cancel-order-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-3"
        noValidate
      >
        <div>
          <label
            htmlFor="cancel-order-reason"
            className="block text-sm font-medium text-stone-700"
          >
            Reason *
          </label>
          <textarea
            id="cancel-order-reason"
            rows={3}
            placeholder="e.g. Customer closed for the day / requested cancellation"
            {...register("reason")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-red-600 focus:ring-1 focus:ring-red-600 focus:outline-none"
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
