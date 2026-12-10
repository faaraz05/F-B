import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { UserRole } from "../../app/auth";
import { FormDialog } from "../../components/FormDialog";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import type {
  AllocationTarget,
  CustomerBalanceSummary,
  PaymentCustomerOption,
} from "./api";
import { useOpenAllocationTargets } from "./hooks";
import {
  PAYMENT_MODE_LABELS,
  RecordPaymentSchema,
  computeAllocationsTotal,
  computeUnallocatedAmount,
  createIdempotencyKey,
  getAllowedPaymentModes,
  roundMoney,
  validatePaymentModeForRole,
  type PaymentMode,
  type RecordPaymentInput,
  type RecordPaymentValues,
} from "./schemas";

export interface RecordPaymentDialogProps {
  open: boolean;
  onClose: () => void;
  role?: UserRole | null;
  customers: PaymentCustomerOption[];
  balances: CustomerBalanceSummary[];
  defaultCustomerId?: number;
  onSubmitPayment: (
    values: RecordPaymentValues,
    clientRequestId: string,
  ) => Promise<void>;
  submitting?: boolean;
}

function targetKey(target: Pick<AllocationTarget, "kind" | "id">): string {
  return `${target.kind}:${target.id}`;
}

export function RecordPaymentDialog({
  open,
  onClose,
  role,
  customers,
  balances,
  defaultCustomerId,
  onSubmitPayment,
  submitting = false,
}: RecordPaymentDialogProps) {
  const attemptIdRef = useRef<string>(createIdempotencyKey());
  const wasOpenRef = useRef<boolean>(open);
  const [customerSearch, setCustomerSearch] = useState("");
  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const allowedModes = useMemo(() => getAllowedPaymentModes(role), [role]);
  const isSales = role === "sales";

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.active),
    [customers],
  );

  const filteredCustomers = useMemo(() => {
    const list = activeCustomers.length > 0 ? activeCustomers : customers;
    const q = customerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.contact ?? "").toLowerCase().includes(q),
    );
  }, [activeCustomers, customers, customerSearch]);

  const balanceByCustomer = useMemo(() => {
    const map = new Map<number, CustomerBalanceSummary>();
    for (const b of balances) {
      map.set(b.customer_id, b);
    }
    return map;
  }, [balances]);

  const initialValues = useMemo<RecordPaymentInput>(
    () => ({
      customer_id: defaultCustomerId && defaultCustomerId > 0 ? defaultCustomerId : 0,
      amount: undefined as unknown as number,
      mode: allowedModes[0] ?? "cash",
      paid_on: todayIST(),
      reference: "",
      allocations: [],
    }),
    [defaultCustomerId, allowedModes],
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<RecordPaymentInput, unknown, RecordPaymentValues>({
    resolver: zodResolver(RecordPaymentSchema),
    defaultValues: initialValues,
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      attemptIdRef.current = createIdempotencyKey();
      setCustomerSearch("");
      setAllocInputs({});
      setSubmitError(null);
      reset(initialValues);
    }
    wasOpenRef.current = open;
  }, [open, reset, initialValues]);

  const watchedCustomerId = Number(
    useWatch({ control, name: "customer_id" }) ?? 0,
  );
  const watchedAmountRaw = useWatch({ control, name: "amount" });
  const parsedPaymentAmount = useMemo(() => {
    const num = Number(watchedAmountRaw ?? 0);
    return Number.isFinite(num) && num > 0 ? roundMoney(num) : 0;
  }, [watchedAmountRaw]);

  const targetsQuery = useOpenAllocationTargets(
    watchedCustomerId,
    role ?? undefined,
    open && watchedCustomerId > 0,
  );
  const targets = useMemo(
    () => targetsQuery.data ?? [],
    [targetsQuery.data],
  );

  const selectedBalance = balanceByCustomer.get(watchedCustomerId);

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
  const remainingOnAccount = useMemo(
    () => computeUnallocatedAmount(parsedPaymentAmount, allocTotal),
    [parsedPaymentAmount, allocTotal],
  );
  const exceedsPaymentAmount =
    parsedPaymentAmount > 0 && allocTotal > parsedPaymentAmount;
  const anyExceedsTarget = parsedAllocations.some((a) => a.exceedsOutstanding);

  const handleCustomerChange = (value: string) => {
    const id = Number(value);
    setValue("customer_id", id, { shouldValidate: true });
    setAllocInputs({});
    setSubmitError(null);
  };

  const handleAllocInputChange = (key: string, value: string) => {
    setAllocInputs((prev) => ({ ...prev, [key]: value }));
    setSubmitError(null);
  };

  const handleFillTarget = (target: AllocationTarget) => {
    const key = targetKey(target);
    const currentVal = Number(allocInputs[key] ?? 0);
    const otherAllocated = roundMoney(
      allocTotal - (Number.isFinite(currentVal) && currentVal > 0 ? currentVal : 0),
    );
    const available = roundMoney(Math.max(parsedPaymentAmount - otherAllocated, 0));
    const fillAmount =
      parsedPaymentAmount > 0
        ? Math.min(target.outstanding, available)
        : target.outstanding;
    if (fillAmount > 0) {
      handleAllocInputChange(key, String(fillAmount));
    }
  };

  const handleFormSubmit = async (values: RecordPaymentValues) => {
    setSubmitError(null);
    const roleError = validatePaymentModeForRole(values.mode, role);
    if (roleError) {
      setSubmitError(roleError);
      return;
    }

    if (anyExceedsTarget) {
      setSubmitError("An allocation exceeds the open order or bill balance.");
      return;
    }

    const allocationsPayload = parsedAllocations.map((a) =>
      a.target.kind === "order"
        ? { order_id: a.target.id, pos_sale_id: null, amount: a.amount }
        : { order_id: null, pos_sale_id: a.target.id, amount: a.amount },
    );

    const validated = RecordPaymentSchema.safeParse({
      ...values,
      allocations: allocationsPayload,
    });
    if (!validated.success) {
      setSubmitError(
        validated.error.issues[0]?.message ?? "Please check payment details.",
      );
      return;
    }

    try {
      await onSubmitPayment(validated.data, attemptIdRef.current);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not record payment.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Record Payment"
      description="Enter customer collection and optionally allocate to unpaid orders or POS credit bills."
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
            form="record-payment-form"
            disabled={submitting || exceedsPaymentAmount || anyExceedsTarget}
            className="min-h-[44px] rounded-md bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Save Payment"}
          </button>
        </>
      }
    >
      <form
        id="record-payment-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-4"
        noValidate
      >
        <div className="space-y-2">
          <label
            htmlFor="payment-customer-search"
            className="block text-sm font-medium text-stone-700"
          >
            Customer *
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              id="payment-customer-search"
              type="search"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search customer name or phone..."
              className="min-h-[40px] w-full rounded-md border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
          </div>
          <select
            id="payment-customer"
            aria-label="Customer *"
            {...register("customer_id")}
            onChange={(e) => handleCustomerChange(e.target.value)}
            className="min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          >
            <option value={0}>Select customer</option>
            {filteredCustomers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.contact ? ` (${c.contact})` : ""}
              </option>
            ))}
          </select>
          {errors.customer_id ? (
            <p className="text-xs text-red-600">{errors.customer_id.message}</p>
          ) : null}
          {selectedBalance ? (
            <p
              data-testid="payment-customer-balance"
              className="text-xs text-stone-600"
            >
              Current Balance Due:{" "}
              <strong className="text-stone-900">
                {formatINR(selectedBalance.balance)}
              </strong>
            </p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="payment-amount"
              className="block text-sm font-medium text-stone-700"
            >
              Amount (INR) *
            </label>
            <input
              id="payment-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              {...register("amount")}
              className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.amount ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.amount.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="payment-mode"
              className="block text-sm font-medium text-stone-700"
            >
              Payment Mode *
            </label>
            <select
              id="payment-mode"
              {...register("mode")}
              className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              {allowedModes.map((mode: PaymentMode) => (
                <option key={mode} value={mode}>
                  {PAYMENT_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
            {errors.mode ? (
              <p className="mt-1 text-xs text-red-600">{errors.mode.message}</p>
            ) : null}
            {isSales ? (
              <p
                data-testid="sales-cash-only-note"
                className="mt-1 text-xs text-amber-800"
              >
                Sales staff may record cash payments only.
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="payment-paid-on"
              className="block text-sm font-medium text-stone-700"
            >
              Payment Date *
            </label>
            <input
              id="payment-paid-on"
              type="date"
              {...register("paid_on")}
              className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.paid_on ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.paid_on.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="payment-reference"
              className="block text-sm font-medium text-stone-700"
            >
              Reference
            </label>
            <input
              id="payment-reference"
              type="text"
              placeholder="Receipt / UPI / Bank ref (optional)"
              {...register("reference")}
              className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.reference ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.reference.message}
              </p>
            ) : null}
          </div>
        </div>

        {/* Optional Allocations */}
        {watchedCustomerId > 0 ? (
          <div className="space-y-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-stone-700 uppercase">
                Allocate to Open Orders / Credit Bills (Optional)
              </h3>
              <span className="text-xs text-stone-500">
                Remainder stays on account
              </span>
            </div>

            {targetsQuery.isLoading ? (
              <p className="text-xs text-stone-500">
                Loading unpaid orders...
              </p>
            ) : targets.length === 0 ? (
              <p className="text-xs text-stone-500">
                No unpaid orders or POS credit bills found. Full payment will be
                kept on account.
              </p>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {targets.map((target) => {
                  const key = targetKey(target);
                  const val = allocInputs[key] ?? "";
                  const numVal = Number(val);
                  const overTarget =
                    val.trim() !== "" &&
                    Number.isFinite(numVal) &&
                    roundMoney(numVal) > target.outstanding;

                  return (
                    <div
                      key={key}
                      className="flex flex-col gap-2 rounded-md border border-stone-200 bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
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
                          value={val}
                          onChange={(e) =>
                            handleAllocInputChange(key, e.target.value)
                          }
                          placeholder="0.00"
                          className="min-h-[38px] w-28 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-right text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleFillTarget(target)}
                          className="min-h-[38px] rounded-md border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                        >
                          Fill
                        </button>
                      </div>
                      {overTarget ? (
                        <p className="text-xs text-red-600 sm:hidden">
                          Exceeds due {formatINR(target.outstanding)}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2 text-xs">
              <span>
                Allocated:{" "}
                <strong
                  data-testid="payment-allocated-total"
                  className="text-stone-900"
                >
                  {formatINR(allocTotal)}
                </strong>
              </span>
              <span>
                On Account:{" "}
                <strong
                  data-testid="payment-on-account"
                  className="text-amber-800"
                >
                  {formatINR(remainingOnAccount)}
                </strong>
              </span>
            </div>

            {exceedsPaymentAmount ? (
              <p
                role="alert"
                data-testid="allocation-exceeds-error"
                className="flex items-center gap-1.5 text-xs font-medium text-red-600"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Total allocated amount cannot exceed payment amount.
              </p>
            ) : null}

            {anyExceedsTarget ? (
              <p role="alert" className="text-xs font-medium text-red-600">
                Allocation amount cannot exceed the open balance on an order or
                bill.
              </p>
            ) : null}
          </div>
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
