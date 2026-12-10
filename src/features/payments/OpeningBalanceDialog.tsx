import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import { formatINR } from "../../lib/format";
import type { PaymentCustomerOption } from "./api";
import {
  OpeningBalanceSchema,
  type OpeningBalanceInput,
  type OpeningBalanceValues,
} from "./schemas";

export interface OpeningBalanceDialogProps {
  open: boolean;
  onClose: () => void;
  customers: PaymentCustomerOption[];
  defaultCustomerId?: number;
  onSubmitOpeningBalance: (values: OpeningBalanceValues) => Promise<void>;
  submitting?: boolean;
}

export function OpeningBalanceDialog({
  open,
  onClose,
  customers,
  defaultCustomerId,
  onSubmitOpeningBalance,
  submitting = false,
}: OpeningBalanceDialogProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const initialCustomer = useMemo(() => {
    if (defaultCustomerId && defaultCustomerId > 0) {
      return customers.find((c) => c.id === defaultCustomerId) ?? null;
    }
    return null;
  }, [customers, defaultCustomerId]);

  const initialValues = useMemo<OpeningBalanceInput>(
    () => ({
      customer_id: initialCustomer?.id ?? 0,
      amount: initialCustomer ? String(initialCustomer.opening_bal) : "",
      reason: "",
    }),
    [initialCustomer],
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<OpeningBalanceInput, unknown, OpeningBalanceValues>({
    resolver: zodResolver(OpeningBalanceSchema),
    defaultValues: initialValues,
  });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset(initialValues);
    }
  }, [open, reset, initialValues]);

  const watchedCustomerId = Number(
    useWatch({ control, name: "customer_id" }) ?? 0,
  );
  const selectedCustomer = customers.find((c) => c.id === watchedCustomerId);

  const handleCustomerChange = (value: string) => {
    const id = Number(value);
    setValue("customer_id", id, { shouldValidate: true });
    const cust = customers.find((c) => c.id === id);
    if (cust) {
      setValue("amount", String(cust.opening_bal), { shouldValidate: true });
    }
  };

  const handleFormSubmit = async (values: OpeningBalanceValues) => {
    setSubmitError(null);
    try {
      await onSubmitOpeningBalance(values);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Could not update opening balance.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Set Customer Opening Balance"
      description="Updates customer opening balance and writes an audit log entry."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="opening-balance-form"
            disabled={submitting}
            className="min-h-[44px] rounded-md bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Save Opening Balance"}
          </button>
        </>
      }
    >
      <form
        id="opening-balance-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-4"
        noValidate
      >
        <div>
          <label
            htmlFor="opening-bal-customer"
            className="block text-sm font-medium text-stone-700"
          >
            Customer *
          </label>
          <select
            id="opening-bal-customer"
            {...register("customer_id")}
            onChange={(e) => handleCustomerChange(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          >
            <option value={0}>Select customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {errors.customer_id ? (
            <p className="mt-1 text-xs text-red-600">
              {errors.customer_id.message}
            </p>
          ) : null}
          {selectedCustomer ? (
            <p className="mt-1 text-xs text-stone-600">
              Current Opening Balance:{" "}
              <strong className="text-stone-900">
                {formatINR(selectedCustomer.opening_bal)}
              </strong>
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="opening-bal-amount"
            className="block text-sm font-medium text-stone-700"
          >
            New Opening Balance (INR) *
          </label>
          <input
            id="opening-bal-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="0.00 (negative for advance)"
            {...register("amount")}
            className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.amount ? (
            <p className="mt-1 text-xs text-red-600">{errors.amount.message}</p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="opening-bal-reason"
            className="block text-sm font-medium text-stone-700"
          >
            Reason *
          </label>
          <textarea
            id="opening-bal-reason"
            rows={2}
            placeholder="Mandatory reason for opening balance update"
            {...register("reason")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.reason ? (
            <p className="mt-1 text-xs text-red-600">{errors.reason.message}</p>
          ) : null}
        </div>

        {submitError ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {submitError}
          </p>
        ) : null}
      </form>
    </FormDialog>
  );
}
