import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import { todayIST } from "../../lib/format";
import {
  createIdempotencyKey,
  RepeatOrderSchema,
  type RepeatOrderInput,
  type RepeatOrderValues,
} from "./schemas";

export interface RepeatOrderDialogProps {
  open: boolean;
  onClose: () => void;
  sourceType: "order" | "template";
  sourceId: number;
  sourceLabel: string;
  onRepeatOrder: (
    values: RepeatOrderValues,
    clientRequestId: string,
  ) => Promise<void>;
  submitting?: boolean;
}

export function RepeatOrderDialog({
  open,
  onClose,
  sourceType,
  sourceId,
  sourceLabel,
  onRepeatOrder,
  submitting = false,
}: RepeatOrderDialogProps) {
  const attemptIdRef = useRef<string>(createIdempotencyKey());
  const wasOpenRef = useRef<boolean>(open);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RepeatOrderInput, unknown, RepeatOrderValues>({
    resolver: zodResolver(RepeatOrderSchema),
    defaultValues: {
      source_type: sourceType,
      source_id: sourceId,
      new_delivery_date: todayIST(),
    },
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      attemptIdRef.current = createIdempotencyKey();
      setSubmitError(null);
      reset({
        source_type: sourceType,
        source_id: sourceId,
        new_delivery_date: todayIST(),
      });
    }
    wasOpenRef.current = open;
  }, [open, reset, sourceType, sourceId]);

  const handleFormSubmit = async (values: RepeatOrderValues) => {
    setSubmitError(null);
    try {
      await onRepeatOrder(values, attemptIdRef.current);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not repeat order.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Repeat Order"
      description={`Copy ${sourceLabel} into a new order with current customer/standard prices.`}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[40px] rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="repeat-order-form"
            disabled={submitting}
            className="min-h-[40px] rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create Repeat Order"}
          </button>
        </>
      }
    >
      <form
        id="repeat-order-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-3"
        noValidate
      >
        <div>
          <label
            htmlFor="repeat-delivery-date"
            className="block text-sm font-medium text-stone-700"
          >
            New Delivery Date *
          </label>
          <input
            id="repeat-delivery-date"
            type="date"
            {...register("new_delivery_date")}
            className="mt-1 min-h-[42px] w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.new_delivery_date ? (
            <p className="mt-1 text-xs text-red-600">
              {errors.new_delivery_date.message}
            </p>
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
