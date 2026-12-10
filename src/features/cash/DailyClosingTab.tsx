import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { UserProfile } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { useToast } from "../../components/Toast";
import { formatDateIN, formatDateTimeIN, formatINR, todayIST } from "../../lib/format";
import {
  formatClosedByDisplay,
  type CashClosingRow,
  type DayCashSummary,
} from "./api";
import { useCloseCash, useDayCashSummary } from "./hooks";
import {
  CloseCashSchema,
  computeCashDifference,
  computeExpectedCash,
  doesFloatDifferFromPrevious,
} from "./schemas";

interface DailyClosingTabProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  closings: CashClosingRow[];
  staffMap: Map<string, string>;
  currentProfile: UserProfile | null;
}

function getDiffBadge(diff: number): { label: string; className: string } {
  if (diff === 0) {
    return {
      label: "Exact Match",
      className: "bg-emerald-100 text-emerald-800",
    };
  }
  if (diff > 0) {
    return {
      label: "Cash Surplus",
      className: "bg-blue-100 text-blue-800",
    };
  }
  return {
    label: "Cash Short",
    className: "bg-red-100 text-red-800",
  };
}

export function DailyClosingTab({
  selectedDate,
  onDateChange,
  closings,
  staffMap,
  currentProfile,
}: DailyClosingTabProps) {
  const { toast } = useToast();
  const today = todayIST();
  const summaryQuery = useDayCashSummary(selectedDate, Boolean(currentProfile));
  const closeCashMutation = useCloseCash();

  const [openingFloatInput, setOpeningFloatInput] = useState("0");
  const [actualCashInput, setActualCashInput] = useState("");
  const [floatChangeReason, setFloatChangeReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    opening_float?: string;
    actual_cash?: string;
    float_change_reason?: string;
    form?: string;
  }>({});

  const summary: DayCashSummary | undefined = summaryQuery.data;

  // Determine closed state strictly from either cash_closings table or summary flag
  const existingClosing =
    closings.find((row) => row.closing_date === selectedDate) ?? null;
  const isClosed = Boolean(existingClosing) || Boolean(summary?.is_closed);

  const summaryDate = summary?.summary_date;
  const summaryOpeningFloat = summary?.opening_float;
  const summaryActualCash = summary?.actual_cash;
  const summaryFloatReason = summary?.float_change_reason;
  const summaryIsClosed = summary?.is_closed;

  // Sync editable form fields whenever the selected date or loaded summary changes
  useEffect(() => {
    if (summaryDate === undefined) return;
    setOpeningFloatInput(String(summaryOpeningFloat ?? 0));
    setActualCashInput(
      summaryActualCash !== null && summaryActualCash !== undefined
        ? String(summaryActualCash)
        : "",
    );
    setFloatChangeReason(summaryFloatReason ?? "");
    setFieldErrors({});
  }, [
    selectedDate,
    summaryDate,
    summaryOpeningFloat,
    summaryActualCash,
    summaryFloatReason,
    summaryIsClosed,
  ]);

  if (summaryQuery.isLoading) {
    return <LoadingState label="Loading day cash summary..." />;
  }

  if (summaryQuery.isError || !summary) {
    return (
      <ErrorState
        message={
          summaryQuery.error instanceof Error
            ? summaryQuery.error.message
            : "Failed to load day cash summary."
        }
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const parsedOpeningFloat = Number(openingFloatInput);
  const validOpeningFloat =
    openingFloatInput.trim() !== "" &&
    Number.isFinite(parsedOpeningFloat) &&
    parsedOpeningFloat >= 0
      ? parsedOpeningFloat
      : 0;

  const displayOpeningFloat = isClosed
    ? Number(existingClosing?.opening_float ?? summary.opening_float)
    : validOpeningFloat;

  const liveExpectedCash = isClosed
    ? Number(existingClosing?.expected_cash ?? summary.expected_cash)
    : computeExpectedCash({
        opening_float: displayOpeningFloat,
        cash_pos_sales: summary.cash_pos_sales,
        handed_over_cash_collections: summary.handed_over_cash_collections,
        cash_expenses: summary.cash_expenses,
        cash_voids_on_date: summary.cash_voids_on_date,
      });

  const parsedActualCash = Number(actualCashInput);
  const hasValidActualInput =
    actualCashInput.trim() !== "" &&
    Number.isFinite(parsedActualCash) &&
    parsedActualCash >= 0;

  const displayActualCash = isClosed
    ? Number(existingClosing?.actual_cash ?? summary.actual_cash ?? 0)
    : hasValidActualInput
      ? parsedActualCash
      : null;

  const displayDiff = isClosed
    ? Number(existingClosing?.diff ?? summary.diff ?? 0)
    : displayActualCash !== null
      ? computeCashDifference(displayActualCash, liveExpectedCash)
      : null;

  const displayReason = isClosed
    ? (existingClosing?.float_change_reason ?? summary.float_change_reason)
    : floatChangeReason;

  const closedById = existingClosing?.closed_by ?? summary.closed_by;
  const floatDiffers =
    !isClosed &&
    doesFloatDifferFromPrevious(
      validOpeningFloat,
      summary.previous_closing_actual_cash,
    );

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isClosed) return;

    const parsed = CloseCashSchema.safeParse({
      closing_date: selectedDate,
      opening_float: openingFloatInput,
      actual_cash: actualCashInput,
      float_change_reason: floatChangeReason,
      previous_actual_cash: summary.previous_closing_actual_cash,
    });

    if (!parsed.success) {
      const nextErrors: typeof fieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "opening_float" && !nextErrors.opening_float) {
          nextErrors.opening_float = issue.message;
        } else if (key === "actual_cash" && !nextErrors.actual_cash) {
          nextErrors.actual_cash = issue.message;
        } else if (
          key === "float_change_reason" &&
          !nextErrors.float_change_reason
        ) {
          nextErrors.float_change_reason = issue.message;
        } else if (!nextErrors.form) {
          nextErrors.form = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    try {
      await closeCashMutation.mutateAsync({
        closing_date: parsed.data.closing_date,
        opening_float: parsed.data.opening_float,
        actual_cash: parsed.data.actual_cash,
        float_change_reason: parsed.data.float_change_reason,
      });
      toast({
        title: "Day cash closed",
        description: `Closing saved for ${formatDateIN(parsed.data.closing_date)}.`,
        variant: "success",
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to close cash.";
      setFieldErrors({ form: message });
      toast({
        title: "Cash closing failed",
        description: message,
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Date selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="closing-date-picker"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-700"
          >
            <Calendar className="h-4 w-4 text-stone-500" />
            Business Date
          </label>
          <input
            id="closing-date-picker"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) {
                onDateChange(e.target.value);
              }
            }}
            className="min-h-[40px] rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          <span className="text-sm text-stone-500">
            ({formatDateIN(selectedDate)})
          </span>
          {selectedDate !== today ? (
            <button
              type="button"
              onClick={() => onDateChange(today)}
              className="rounded-md border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
            >
              Jump to Today
            </button>
          ) : null}
        </div>

        {isClosed ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-200 px-3 py-1 text-xs font-semibold text-stone-800">
            <Lock className="h-3.5 w-3.5" />
            Closed (Read-only)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Open for Closing
          </span>
        )}
      </div>

      {/* D-07: Prominent warning banner when unreceived_staff_cash > 0 */}
      {summary.unreceived_staff_cash > 0 ? (
        <div
          role="alert"
          data-testid="unreceived-staff-cash-warning"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                Un-received staff cash pending handover:{" "}
                {formatINR(summary.unreceived_staff_cash)}
              </p>
              <p className="text-amber-900">
                {summary.unreceived_staff_count} field cash payment
                {summary.unreceived_staff_count === 1 ? " is" : "s are"} still
                held by sales staff and not yet marked received at the counter.
                Per D-07, only handed-over cash collections are included in
                expected drawer cash.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Closed Day Read-Only Banner */}
      {isClosed ? (
        <div
          data-testid="closed-day-banner"
          className="rounded-lg border border-stone-300 bg-stone-100 p-4 text-stone-800"
        >
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-stone-600" />
            <div className="text-sm">
              <p className="font-semibold">
                Cash closing for {formatDateIN(selectedDate)} is locked and
                read-only.
              </p>
              <p className="mt-0.5 text-xs text-stone-600">
                Closed by{" "}
                <span className="font-medium text-stone-800">
                  {formatClosedByDisplay(closedById, staffMap, currentProfile)}
                </span>
                {existingClosing?.created_at
                  ? ` on ${formatDateTimeIN(existingClosing.created_at)}`
                  : ""}
                . Closed days cannot be edited or re-submitted.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Closing Card */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid gap-5 lg:grid-cols-12"
      >
        {/* Left: Expected Cash Breakdown */}
        <div className="rounded-lg border border-stone-200 bg-white p-5 lg:col-span-7">
          <h2 className="text-base font-semibold text-stone-900">
            Drawer Cash Breakdown
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Expected = Opening Float + Cash POS Sales + Handed-Over Collections
            − Cash Voids − Cash Expenses
          </p>

          <div className="mt-4 divide-y divide-stone-100 text-sm">
            {/* Opening Float */}
            <div className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="opening-float-input"
                    className="font-medium text-stone-800"
                  >
                    Opening Cash Float
                  </label>
                  {summary.previous_closing_actual_cash !== null ? (
                    <p className="text-xs text-stone-500">
                      Pre-filled from previous closing actual cash:{" "}
                      {formatINR(summary.previous_closing_actual_cash)}
                    </p>
                  ) : (
                    <p className="text-xs text-stone-500">
                      No previous cash closing found (defaults to ₹0.00)
                    </p>
                  )}
                </div>

                {isClosed ? (
                  <span className="font-semibold text-stone-900">
                    {formatINR(displayOpeningFloat)}
                  </span>
                ) : (
                  <div className="w-40">
                    <input
                      id="opening-float-input"
                      type="number"
                      step="0.01"
                      min="0"
                      value={openingFloatInput}
                      onChange={(e) => {
                        setOpeningFloatInput(e.target.value);
                        setFieldErrors((prev) => ({
                          ...prev,
                          opening_float: undefined,
                          float_change_reason: undefined,
                        }));
                      }}
                      className="min-h-[44px] w-full rounded-md border border-stone-300 px-3 py-2 text-right font-medium text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {fieldErrors.opening_float ? (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.opening_float}
                </p>
              ) : null}

              {/* Float Change Reason */}
              {isClosed ? (
                displayReason ? (
                  <p className="mt-2 rounded bg-stone-50 px-2.5 py-1.5 text-xs text-stone-700">
                    <span className="font-medium">Float change reason:</span>{" "}
                    {displayReason}
                  </p>
                ) : null
              ) : floatDiffers ? (
                <div className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 p-3">
                  <label
                    htmlFor="float-change-reason-input"
                    className="mb-1 block text-xs font-semibold text-amber-950"
                  >
                    Reason for Opening Float Change{" "}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="float-change-reason-input"
                    type="text"
                    placeholder="Explain why opening float differs from previous actual cash"
                    value={floatChangeReason}
                    onChange={(e) => {
                      setFloatChangeReason(e.target.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        float_change_reason: undefined,
                      }));
                    }}
                    className="w-full rounded-md border border-amber-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                  />
                  {fieldErrors.float_change_reason ? (
                    <p
                      role="alert"
                      className="mt-1 text-xs font-medium text-red-600"
                    >
                      {fieldErrors.float_change_reason}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-between py-3">
              <span className="text-stone-700">(+) Cash POS Sales</span>
              <span className="font-medium text-emerald-700">
                {formatINR(summary.cash_pos_sales)}
              </span>
            </div>

            <div className="flex items-center justify-between py-3">
              <span className="text-stone-700">
                (+) Handed-Over Cash Collections
              </span>
              <span className="font-medium text-emerald-700">
                {formatINR(summary.handed_over_cash_collections)}
              </span>
            </div>

            <div className="flex items-center justify-between py-3">
              <span className="text-stone-700">(−) Cash Voids on Date</span>
              <span className="font-medium text-red-700">
                {formatINR(summary.cash_voids_on_date)}
              </span>
            </div>

            <div className="flex items-center justify-between py-3">
              <span className="text-stone-700">(−) Cash Expenses</span>
              <span className="font-medium text-red-700">
                {formatINR(summary.cash_expenses)}
              </span>
            </div>

            <div className="flex items-center justify-between bg-stone-50 px-3 py-3.5 font-semibold text-stone-900">
              <span>(=) Expected Drawer Cash</span>
              <span data-testid="expected-cash-value" className="text-base">
                {formatINR(liveExpectedCash)}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-4 border-t border-stone-100 pt-3 text-xs text-stone-500">
            <span>UPI POS Sales: {formatINR(summary.upi_pos_sales)}</span>
            <span>UPI Voids: {formatINR(summary.upi_voids_on_date)}</span>
          </div>
        </div>

        {/* Right: Counted Cash & Difference */}
        <div className="flex flex-col justify-between rounded-lg border border-stone-200 bg-white p-5 lg:col-span-5">
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-stone-900">
              Physical Cash Count
            </h2>

            {fieldErrors.form ? (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {fieldErrors.form}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="actual-cash-input"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Counted Actual Cash (INR)
                {!isClosed ? <span className="text-red-600"> *</span> : null}
              </label>

              {isClosed ? (
                <div
                  data-testid="readonly-actual-cash"
                  className="rounded-md border border-stone-200 bg-stone-50 px-3 py-2.5 text-lg font-semibold text-stone-900"
                >
                  {formatINR(displayActualCash ?? 0)}
                </div>
              ) : (
                <>
                  <input
                    id="actual-cash-input"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Enter counted drawer cash"
                    value={actualCashInput}
                    onChange={(e) => {
                      setActualCashInput(e.target.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        actual_cash: undefined,
                        form: undefined,
                      }));
                    }}
                    className="min-h-[44px] w-full rounded-md border border-stone-300 px-3 py-2 text-base font-medium text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                  />
                  {fieldErrors.actual_cash ? (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.actual_cash}
                    </p>
                  ) : null}
                </>
              )}
            </div>

            <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-stone-600">
                  Difference (Actual − Expected)
                </span>
                {displayDiff !== null ? (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${getDiffBadge(displayDiff).className}`}
                  >
                    {getDiffBadge(displayDiff).label}
                  </span>
                ) : null}
              </div>
              <p
                data-testid="cash-diff-value"
                className={`mt-2 text-2xl font-bold ${
                  displayDiff === null
                    ? "text-stone-400"
                    : displayDiff === 0
                      ? "text-emerald-700"
                      : displayDiff > 0
                        ? "text-blue-700"
                        : "text-red-700"
                }`}
              >
                {displayDiff !== null ? formatINR(displayDiff) : "—"}
              </p>
            </div>
          </div>

          {!isClosed ? (
            <button
              type="submit"
              disabled={closeCashMutation.isPending}
              className="mt-6 min-h-[44px] w-full rounded-md bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {closeCashMutation.isPending
                ? "Closing Cash..."
                : "Submit Cash Closing"}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
