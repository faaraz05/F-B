import { AlertTriangle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { UserRole } from "../../app/auth";
import { FormDialog } from "../../components/FormDialog";
import { formatDateIN, formatINR } from "../../lib/format";
import type { AllocationTarget, PaymentRecord } from "./api";
import { useOpenAllocationTargets } from "./hooks";
import {
  AllocatePaymentSchema,
  computeAllocationsTotal,
  roundMoney,
  type AllocatePaymentValues,
} from "./schemas";

export interface AllocatePaymentDialogProps {
  open: boolean;
  onClose: () => void;
  payment: PaymentRecord | null;
  role?: UserRole | null;
  onSubmitAllocate: (values: AllocatePaymentValues) => Promise<void>;
  submitting?: boolean;
}

function targetKey(target: Pick<AllocationTarget, "kind" | "id">): string {
  return `${target.kind}:${target.id}`;
}

export function AllocatePaymentDialog({
  open,
  onClose,
  payment,
  role,
  onSubmitAllocate,
  submitting = false,
}: AllocatePaymentDialogProps) {
  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAllocInputs({});
      setSubmitError(null);
    }
  }, [open, payment?.id]);

  const targetsQuery = useOpenAllocationTargets(
    payment?.customer_id ?? 0,
    role ?? undefined,
    open && Boolean(payment),
  );
  const targets = useMemo(
    () => targetsQuery.data ?? [],
    [targetsQuery.data],
  );

  const unallocated = payment?.unallocated_amount ?? 0;

  const parsedAllocations = useMemo(() => {
    const list: Array<{
      target: AllocationTarget;
      amount: number;
      exceedsOutstanding: boolean;
    }> = [];
    for (const target of targets) {
      const raw = allocInputs[targetKey(target)] ?? "";
      const num = Number(raw);
      if (raw.trim() !== "" && Number.isFinite(num) && num > 0) {
        const rounded = roundMoney(num);
        list.push({
          target,
          amount: rounded,
          exceedsOutstanding: rounded > target.outstanding,
        });
      }
    }
    return list;
  }, [targets, allocInputs]);

  const allocTotal = useMemo(
    () => computeAllocationsTotal(parsedAllocations),
    [parsedAllocations],
  );
  const exceedsUnallocated = allocTotal > unallocated;
  const anyExceedsTarget = parsedAllocations.some((a) => a.exceedsOutstanding);

  const handleFill = (target: AllocationTarget) => {
    const key = targetKey(target);
    const current = Number(allocInputs[key] ?? 0);
    const otherTotal = roundMoney(
      allocTotal - (Number.isFinite(current) && current > 0 ? current : 0),
    );
    const remaining = roundMoney(Math.max(unallocated - otherTotal, 0));
    const fill = Math.min(target.outstanding, remaining);
    if (fill > 0) {
      setAllocInputs((prev) => ({ ...prev, [key]: String(fill) }));
      setSubmitError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment) return;
    setSubmitError(null);

    if (anyExceedsTarget) {
      setSubmitError("An allocation exceeds the open balance on a bill.");
      return;
    }
    if (exceedsUnallocated) {
      setSubmitError(
        `Allocations total (${formatINR(allocTotal)}) exceeds unallocated payment amount (${formatINR(unallocated)}).`,
      );
      return;
    }

    const payload = parsedAllocations.map((a) =>
      a.target.kind === "order"
        ? { order_id: a.target.id, pos_sale_id: null, amount: a.amount }
        : { order_id: null, pos_sale_id: a.target.id, amount: a.amount },
    );

    const parsed = AllocatePaymentSchema.safeParse({
      payment_id: payment.id,
      allocations: payload,
    });

    if (!parsed.success) {
      setSubmitError(
        parsed.error.issues[0]?.message ?? "Add at least one allocation.",
      );
      return;
    }

    try {
      await onSubmitAllocate(parsed.data);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not allocate payment.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={payment ? `Allocate Payment #${payment.id}` : "Allocate Payment"}
      description={
        payment
          ? `${payment.customers?.name ?? `Customer #${payment.customer_id}`} · Unallocated: ${formatINR(unallocated)}`
          : undefined
      }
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
            form="allocate-payment-form"
            disabled={
              submitting ||
              allocTotal <= 0 ||
              exceedsUnallocated ||
              anyExceedsTarget
            }
            className="min-h-[44px] rounded-md bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Allocating..." : "Apply Allocations"}
          </button>
        </>
      }
    >
      <form
        id="allocate-payment-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {payment ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-stone-700">
            <span>
              Payment Amount:{" "}
              <strong className="text-stone-900">
                {formatINR(payment.amount)}
              </strong>
            </span>
            <span>
              Available to Allocate:{" "}
              <strong className="text-amber-900">
                {formatINR(unallocated)}
              </strong>
            </span>
          </div>
        ) : null}

        {targetsQuery.isLoading ? (
          <p className="text-sm text-stone-500">Loading open bills...</p>
        ) : targets.length === 0 ? (
          <p className="text-sm text-stone-500">
            No unpaid orders or POS credit bills found for this customer.
          </p>
        ) : (
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {targets.map((target) => {
              const key = targetKey(target);
              return (
                <div
                  key={key}
                  className="flex flex-col gap-2 rounded-md border border-stone-200 bg-stone-50 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-stone-900">
                      {target.label}
                    </p>
                    <p className="text-xs text-stone-500">
                      {formatDateIN(target.date)} · Due:{" "}
                      <strong className="text-stone-800">
                        {formatINR(target.outstanding)}
                      </strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      aria-label={`Allocate to ${target.label}`}
                      value={allocInputs[key] ?? ""}
                      onChange={(e) => {
                        setAllocInputs((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }));
                        setSubmitError(null);
                      }}
                      placeholder="0.00"
                      className="min-h-[38px] w-28 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-right text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleFill(target)}
                      className="min-h-[38px] rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                    >
                      Fill
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-stone-200 pt-2 text-xs text-stone-700">
          <span>Total to Allocate</span>
          <strong className="text-sm text-stone-900">
            {formatINR(allocTotal)}
          </strong>
        </div>

        {exceedsUnallocated ? (
          <p
            role="alert"
            className="flex items-center gap-1.5 text-xs font-medium text-red-600"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Allocations total exceeds available unallocated amount.
          </p>
        ) : null}

        {submitError ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {submitError}
          </p>
        ) : null}
      </form>
    </FormDialog>
  );
}
