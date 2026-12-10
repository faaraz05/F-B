import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calendar,
  Flame,
  IndianRupee,
  Info,
  Package,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import { useDashboardSummary } from "./hooks";
import {
  canAccessDashboard,
  computeAgeingDistribution,
  computeSalesSplitPercentages,
  DateRangeSchema,
  formatCustomerTypeLabel,
  formatPaymentModeLabel,
  hasAnyReminder,
  resolveDateRangeForPreset,
  type DashboardReminders,
  type DateFilterPreset,
} from "./schemas";

const DashboardCharts = lazy(() => import("./DashboardCharts"));

const PRESET_OPTIONS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: "today", label: "Today" },
  { id: "week", label: "This Week" },
  { id: "month", label: "This Month" },
  { id: "custom", label: "Custom" },
];

function RemindersBanner({ reminders }: { reminders: DashboardReminders }) {
  const formattedUnclosedDates = useMemo(() => {
    const dates = reminders.unclosed_past_cash_days.dates;
    if (dates.length === 0) return "";
    const preview = dates.slice(0, 3).map((d) => formatDateIN(d));
    const remaining = dates.length - preview.length;
    return remaining > 0
      ? `${preview.join(", ")} +${remaining} more`
      : preview.join(", ");
  }, [reminders.unclosed_past_cash_days.dates]);

  if (!hasAnyReminder(reminders)) {
    return null;
  }

  return (
    <section
      aria-label="Action Reminders"
      data-testid="reminders-banner"
      className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-xs"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-sm font-semibold text-amber-950">
            Attention Required
          </h2>
          <ul className="space-y-1.5 text-sm">
            {reminders.unclosed_day_stock ? (
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/70 px-3 py-2">
                <span>
                  Day stock not closed:{" "}
                  <strong>
                    {reminders.unclosed_day_stock_qty} recyclable pcs
                  </strong>{" "}
                  pending closing review.
                </span>
                <Link
                  to="/production"
                  className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                >
                  Close day stock
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ) : null}

            {reminders.unreceived_staff_cash.count > 0 ? (
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/70 px-3 py-2">
                <span>
                  Un-received staff cash:{" "}
                  <strong>
                    {reminders.unreceived_staff_cash.count} payment
                    {reminders.unreceived_staff_cash.count === 1 ? "" : "s"} (
                    {formatINR(reminders.unreceived_staff_cash.amount)})
                  </strong>{" "}
                  held by field staff.
                </span>
                <Link
                  to="/payments"
                  className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                >
                  Receive cash
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ) : null}

            {reminders.unclosed_past_cash_days.count > 0 ? (
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/70 px-3 py-2">
                <span>
                  Past unclosed cash days:{" "}
                  <strong>
                    {reminders.unclosed_past_cash_days.count} day
                    {reminders.unclosed_past_cash_days.count === 1 ? "" : "s"}
                  </strong>{" "}
                  ({formattedUnclosedDates}).
                </span>
                <Link
                  to="/cash"
                  className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                >
                  Close cash
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ) : null}

            {reminders.over_credit_limit_count > 0 ? (
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/70 px-3 py-2">
                <span>
                  Over credit limit:{" "}
                  <strong>
                    {reminders.over_credit_limit_count} customer
                    {reminders.over_credit_limit_count === 1 ? "" : "s"}
                  </strong>{" "}
                  exceeded credit limit.
                </span>
                <Link
                  to="/reports"
                  className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                >
                  Credit report
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function DashboardPage() {
  const { profile } = useAuth();
  const hasAccess = canAccessDashboard(profile?.role);

  const today = todayIST();
  const [preset, setPreset] = useState<DateFilterPreset>("today");
  const [fromDate, setFromDate] = useState<string>(today);
  const [toDate, setToDate] = useState<string>(today);

  const rangeValidation = useMemo(
    () => DateRangeSchema.safeParse({ from_date: fromDate, to_date: toDate }),
    [fromDate, toDate],
  );

  const rangeError = rangeValidation.success
    ? null
    : (rangeValidation.error.issues[0]?.message ?? "Select a valid date range");

  const summaryQuery = useDashboardSummary(
    { from_date: fromDate, to_date: toDate },
    { enabled: hasAccess, isValidRange: rangeValidation.success },
  );

  const handleSelectPreset = (nextPreset: DateFilterPreset) => {
    setPreset(nextPreset);
    if (nextPreset !== "custom") {
      const resolved = resolveDateRangeForPreset(nextPreset, todayIST());
      setFromDate(resolved.from_date);
      setToDate(resolved.to_date);
    }
  };

  if (!hasAccess) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-red-900">
          <ShieldAlert className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-2 text-lg font-semibold">Access Restricted</h1>
          <p className="mt-1 text-sm text-red-800">
            The financial dashboard is restricted to Owner and Accountant
            accounts.
          </p>
        </div>
      </div>
    );
  }

  const data = summaryQuery.data;

  const salesSplit = data
    ? computeSalesSplitPercentages(data.customer_sales, data.counter_sales)
    : null;
  const ageingDist = data ? computeAgeingDistribution(data.ageing) : null;
  const collectionsTotal = data
    ? data.collections_by_mode.reduce((acc, item) => acc + item.amount, 0)
    : 0;

  return (
    <div className="space-y-6">
      {/* Header & Date Filter Bar */}
      <div className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">
              Financial Dashboard
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-stone-600">
              <Calendar className="h-4 w-4 text-amber-700" aria-hidden="true" />
              {fromDate === toDate
                ? `Business date: ${formatDateIN(fromDate)} (IST)`
                : `Period: ${formatDateIN(fromDate)} to ${formatDateIN(toDate)} (IST)`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void summaryQuery.refetch()}
            disabled={summaryQuery.isFetching || !rangeValidation.success}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                summaryQuery.isFetching && "animate-spin",
              )}
            />
            Refresh
          </button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div
            role="group"
            aria-label="Date range presets"
            className="flex flex-wrap gap-2"
          >
            {PRESET_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={preset === option.id}
                onClick={() => handleSelectPreset(option.id)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  preset === option.id
                    ? "bg-amber-700 text-white"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          {preset === "custom" ? (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="dashboard-from-date"
                  className="block text-xs font-medium text-stone-600"
                >
                  From Date
                </label>
                <input
                  id="dashboard-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="mt-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="dashboard-to-date"
                  className="block text-xs font-medium text-stone-600"
                >
                  To Date
                </label>
                <input
                  id="dashboard-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="mt-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                />
              </div>
            </div>
          ) : null}
        </div>

        {rangeError ? (
          <p role="alert" className="text-xs font-medium text-red-700">
            {rangeError}
          </p>
        ) : null}
      </div>

      {/* Loading / Error / Content (Never flash zeros while loading) */}
      {!rangeValidation.success ? null : summaryQuery.isPending ? (
        <LoadingState label="Loading financial dashboard..." />
      ) : summaryQuery.isError || !data ? (
        <ErrorState
          message={
            summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : "Failed to load financial dashboard."
          }
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          {/* Conditional Reminders Banner */}
          <RemindersBanner reminders={data.reminders} />

          {/* Primary KPI Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {/* Total Sales Card */}
            <section
              aria-label="Total Sales"
              data-testid="card-total-sales"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  Total Sales
                </h2>
                <IndianRupee className="h-4 w-4 text-amber-700" />
              </div>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatINR(data.total_sales)}
              </p>

              {/* Split bar */}
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                <div className="flex h-full w-full">
                  <div
                    className="bg-amber-700"
                    style={{ width: `${salesSplit?.customerPct ?? 0}%` }}
                  />
                  <div
                    className="bg-sky-600"
                    style={{ width: `${salesSplit?.counterPct ?? 0}%` }}
                  />
                </div>
              </div>

              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-stone-600">
                    <span className="h-2 w-2 rounded-full bg-amber-700" />
                    Customer Orders ({salesSplit?.customerPct.toFixed(0)}%)
                  </span>
                  <span className="font-semibold text-stone-900">
                    {formatINR(data.customer_sales)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-stone-600">
                    <span className="h-2 w-2 rounded-full bg-sky-600" />
                    Counter POS ({salesSplit?.counterPct.toFixed(0)}%)
                  </span>
                  <span className="font-semibold text-stone-900">
                    {formatINR(data.counter_sales)}
                  </span>
                </div>
              </div>
            </section>

            {/* Collections by Mode Card */}
            <section
              aria-label="Collections by Payment Mode"
              data-testid="card-collections"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  Collections by Mode
                </h2>
                <Wallet className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatINR(collectionsTotal)}
              </p>
              <ul className="mt-3 space-y-1.5 text-xs">
                {data.collections_by_mode.map((row) => (
                  <li
                    key={row.mode}
                    className="flex items-center justify-between rounded-md bg-stone-50 px-2.5 py-1.5"
                  >
                    <span className="font-medium text-stone-700">
                      {formatPaymentModeLabel(row.mode)}
                    </span>
                    <span className="font-semibold text-stone-900">
                      {formatINR(row.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Total Outstanding & Ageing Card */}
            <section
              aria-label="Total Outstanding and Ageing"
              data-testid="card-outstanding"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  Total Outstanding
                </h2>
                <Users className="h-4 w-4 text-rose-700" />
              </div>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatINR(data.total_outstanding)}
              </p>

              {/* Visual Ageing Bar */}
              <div
                data-testid="ageing-visual-bar"
                className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-stone-100"
                title="Customer ageing breakdown"
              >
                <div
                  className="bg-emerald-500"
                  style={{ width: `${ageingDist?.pct_0_7 ?? 0}%` }}
                />
                <div
                  className="bg-amber-400"
                  style={{ width: `${ageingDist?.pct_8_15 ?? 0}%` }}
                />
                <div
                  className="bg-orange-500"
                  style={{ width: `${ageingDist?.pct_16_30 ?? 0}%` }}
                />
                <div
                  className="bg-red-600"
                  style={{ width: `${ageingDist?.pct_30_plus ?? 0}%` }}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1.5 text-xs">
                <div className="flex items-center justify-between rounded bg-stone-50 px-2 py-1">
                  <span className="flex items-center gap-1 text-stone-600">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    0–7d
                  </span>
                  <span className="font-semibold text-stone-900">
                    {formatINR(data.ageing.bucket_0_7)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded bg-stone-50 px-2 py-1">
                  <span className="flex items-center gap-1 text-stone-600">
                    <span className="h-2 w-2 rounded-full bg-amber-400" />
                    8–15d
                  </span>
                  <span className="font-semibold text-stone-900">
                    {formatINR(data.ageing.bucket_8_15)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded bg-stone-50 px-2 py-1">
                  <span className="flex items-center gap-1 text-stone-600">
                    <span className="h-2 w-2 rounded-full bg-orange-500" />
                    16–30d
                  </span>
                  <span className="font-semibold text-stone-900">
                    {formatINR(data.ageing.bucket_16_30)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded bg-stone-50 px-2 py-1">
                  <span className="flex items-center gap-1 text-stone-600">
                    <span className="h-2 w-2 rounded-full bg-red-600" />
                    30+d
                  </span>
                  <span className="font-semibold text-stone-900">
                    {formatINR(data.ageing.bucket_30_plus)}
                  </span>
                </div>
              </div>
            </section>

            {/* Indicative P&L Summary Card */}
            <section
              aria-label="Indicative Profit and Loss Summary"
              data-testid="card-pnl-summary"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  P&amp;L Summary
                </h2>
                {data.pnl_summary.indicative_profit >= 0 ? (
                  <TrendingUp className="h-4 w-4 text-emerald-700" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-red-700" />
                )}
              </div>

              <div
                data-testid="indicative-pnl-notice"
                className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
              >
                <Info className="h-3.5 w-3.5 shrink-0" />
                <span>{data.pnl_summary.note}</span>
              </div>

              <p
                className={cn(
                  "mt-2 text-2xl font-bold",
                  data.pnl_summary.indicative_profit >= 0
                    ? "text-emerald-800"
                    : "text-red-700",
                )}
              >
                {formatINR(data.pnl_summary.indicative_profit)}
              </p>

              <dl className="mt-2.5 space-y-1 text-xs">
                <div className="flex justify-between text-stone-600">
                  <dt>Sales</dt>
                  <dd className="font-medium text-stone-900">
                    + {formatINR(data.pnl_summary.total_sales)}
                  </dd>
                </div>
                <div className="flex justify-between text-stone-600">
                  <dt>Purchases</dt>
                  <dd className="font-medium text-stone-900">
                    − {formatINR(data.pnl_summary.purchase_cost)}
                  </dd>
                </div>
                <div className="flex justify-between text-stone-600">
                  <dt>Expenses</dt>
                  <dd className="font-medium text-stone-900">
                    − {formatINR(data.pnl_summary.expenses_total)}
                  </dd>
                </div>
                <div className="flex justify-between text-stone-600">
                  <dt>Wastage &amp; Loss</dt>
                  <dd className="font-medium text-stone-900">
                    − {formatINR(data.pnl_summary.wastage_loss_value)}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Purchases & Expenses, Wastage, and Day Cash Position */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Purchases & Expenses Breakdown */}
            <section
              aria-label="Purchases and Expenses"
              data-testid="card-purchases-expenses"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-stone-900">
                  Purchases &amp; Expenses
                </h2>
                <Package className="h-4 w-4 text-amber-700" />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-stone-50 p-3">
                  <p className="text-xs text-stone-500">Raw Material Cost</p>
                  <p className="mt-1 text-base font-bold text-stone-900">
                    {formatINR(data.raw_material_purchase_cost)}
                  </p>
                </div>
                <div className="rounded-lg bg-stone-50 p-3">
                  <p className="text-xs text-stone-500">Recorded Expenses</p>
                  <p className="mt-1 text-base font-bold text-stone-900">
                    {formatINR(data.expenses_total)}
                  </p>
                </div>
              </div>

              <h3 className="mt-4 text-xs font-semibold tracking-wide text-stone-500 uppercase">
                Expenses by Category
              </h3>
              {data.expenses_by_category.length === 0 ? (
                <p className="mt-2 text-sm text-stone-500">
                  No recorded expenses in this period.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {data.expenses_by_category.map((cat) => {
                    const pct =
                      data.expenses_total > 0
                        ? Math.min(
                            100,
                            Math.round((cat.amount / data.expenses_total) * 100),
                          )
                        : 0;
                    return (
                      <li key={cat.category_id} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-stone-800">
                            {cat.category_name}
                          </span>
                          <span className="font-semibold text-stone-900">
                            {formatINR(cat.amount)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                          <div
                            className="h-full rounded-full bg-amber-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Wastage & Damaged */}
            <section
              aria-label="Wastage and Damaged"
              data-testid="card-wastage"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-stone-900">
                  Wastage &amp; Damaged
                </h2>
                <Flame className="h-4 w-4 text-orange-600" />
              </div>

              <div className="mt-3 rounded-lg bg-orange-50/70 p-3">
                <p className="text-xs text-stone-600">
                  Total Loss Value ({data.wastage_and_damaged.total_qty} pcs)
                </p>
                <p className="mt-1 text-xl font-bold text-orange-950">
                  {formatINR(data.wastage_and_damaged.total_value)}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-stone-100 bg-stone-50 p-2.5">
                  <p className="text-stone-500">Production Wastage</p>
                  <p className="mt-1 font-semibold text-stone-900">
                    {formatINR(data.wastage_and_damaged.wastage_value)}
                  </p>
                  <p className="text-stone-500">
                    {data.wastage_and_damaged.wastage_qty} pcs
                  </p>
                </div>
                <div className="rounded-lg border border-stone-100 bg-stone-50 p-2.5">
                  <p className="text-stone-500">Recycle Loss</p>
                  <p className="mt-1 font-semibold text-stone-900">
                    {formatINR(data.wastage_and_damaged.recycle_loss_value)}
                  </p>
                  <p className="text-stone-500">
                    {data.wastage_and_damaged.recycle_loss_qty} pcs
                  </p>
                </div>
              </div>

              {data.wastage_and_damaged.by_product.length > 0 ? (
                <div className="mt-3 space-y-1.5">
                  <h3 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                    By Product
                  </h3>
                  <ul className="space-y-1 text-xs">
                    {data.wastage_and_damaged.by_product.map((prod) => (
                      <li
                        key={prod.product_id}
                        className="flex items-center justify-between rounded bg-stone-50 px-2.5 py-1.5"
                      >
                        <span className="font-medium text-stone-800">
                          {prod.product_name} ({prod.total_loss_qty} pcs)
                        </span>
                        <span className="font-semibold text-stone-900">
                          {formatINR(prod.total_loss_value)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-3 text-sm text-stone-500">
                  No wastage or recycle loss recorded in this period.
                </p>
              )}
            </section>

            {/* Day Cash Position */}
            <section
              aria-label="Day Cash Position"
              data-testid="card-day-cash"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-stone-900">
                    Day Cash Position
                  </h2>
                  <p className="text-xs text-stone-500">
                    As of {formatDateIN(data.day_cash_position.date)}
                  </p>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                    data.day_cash_position.is_closed
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-amber-100 text-amber-900",
                  )}
                >
                  <Banknote className="h-3.5 w-3.5" />
                  {data.day_cash_position.is_closed ? "Closed" : "Open"}
                </span>
              </div>

              <dl className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-stone-600">Opening Float</dt>
                  <dd className="font-medium text-stone-900">
                    {formatINR(data.day_cash_position.opening_float)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-600">Cash POS Sales</dt>
                  <dd className="font-medium text-stone-900">
                    + {formatINR(data.day_cash_position.cash_pos_sales)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-600">Handed-Over Cash</dt>
                  <dd className="font-medium text-stone-900">
                    +{" "}
                    {formatINR(
                      data.day_cash_position.handed_over_cash_collections,
                    )}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-600">Cash Expenses</dt>
                  <dd className="font-medium text-stone-900">
                    − {formatINR(data.day_cash_position.cash_expenses)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-600">Cash Voids</dt>
                  <dd className="font-medium text-stone-900">
                    − {formatINR(data.day_cash_position.cash_voids_on_date)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-semibold">
                  <dt className="text-stone-900">Expected Cash</dt>
                  <dd className="text-stone-900">
                    {formatINR(data.day_cash_position.expected_cash)}
                  </dd>
                </div>
                {data.day_cash_position.is_closed &&
                data.day_cash_position.actual_cash !== null ? (
                  <>
                    <div className="flex justify-between font-medium">
                      <dt className="text-stone-700">Actual Counted</dt>
                      <dd className="text-stone-900">
                        {formatINR(data.day_cash_position.actual_cash)}
                      </dd>
                    </div>
                    <div className="flex justify-between font-medium">
                      <dt className="text-stone-700">Difference</dt>
                      <dd
                        className={cn(
                          (data.day_cash_position.diff ?? 0) === 0
                            ? "text-emerald-800"
                            : (data.day_cash_position.diff ?? 0) > 0
                              ? "text-sky-800"
                              : "text-red-700",
                        )}
                      >
                        {formatINR(data.day_cash_position.diff ?? 0)}
                      </dd>
                    </div>
                  </>
                ) : null}
              </dl>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-xs">
                <span className="text-stone-500">
                  UPI POS: {formatINR(data.day_cash_position.upi_pos_sales)}
                  {data.day_cash_position.latest_closing
                    ? ` · Last closed ${formatDateIN(data.day_cash_position.latest_closing.closing_date)}`
                    : ""}
                </span>
                <Link
                  to="/cash"
                  className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                >
                  Open cash closing
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>
          </div>

          {/* Lazy-loaded Recharts Charts */}
          <Suspense fallback={<LoadingState label="Loading charts..." />}>
            <DashboardCharts
              salesTrend={data.sales_trend}
              grossMargin={data.gross_margin_by_product}
            />
          </Suspense>

          {/* Top 10 Customers by Sales & Top 10 Customers by Dues */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Top 10 Customers by Sales */}
            <section
              aria-label="Top 10 Customers by Sales"
              data-testid="table-top-customers-sales"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-stone-900">
                    Top 10 Customers by Sales
                  </h2>
                  <p className="text-xs text-stone-500">
                    Delivered orders + linked POS sales in period
                  </p>
                </div>
              </div>

              {data.top_customers_by_sales.length === 0 ? (
                <p className="py-8 text-center text-sm text-stone-500">
                  No customer sales recorded in this period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-stone-200 text-left text-xs sm:text-sm">
                    <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                      <tr>
                        <th className="px-3 py-2">Customer</th>
                        <th className="px-3 py-2 text-right">Orders</th>
                        <th className="px-3 py-2 text-right">POS</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {data.top_customers_by_sales.map((cust) => (
                        <tr key={cust.customer_id} className="hover:bg-stone-50">
                          <td className="px-3 py-2.5">
                            <Link
                              to={`/customers/${cust.customer_id}`}
                              className="font-medium text-amber-800 hover:underline"
                            >
                              {cust.customer_name}
                            </Link>
                            <span className="ml-2 inline-block rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-600">
                              {formatCustomerTypeLabel(cust.customer_type)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap text-stone-700">
                            {formatINR(cust.order_sales)}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap text-stone-700">
                            {formatINR(cust.pos_sales)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap text-stone-900">
                            {formatINR(cust.total_sales)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Top 10 Customers by Dues */}
            <section
              aria-label="Top 10 Customers by Dues"
              data-testid="table-top-customers-dues"
              className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-stone-900">
                    Top 10 Customers by Dues
                  </h2>
                  <p className="text-xs text-stone-500">
                    Current positive balances &amp; credit limit status
                  </p>
                </div>
              </div>

              {data.top_customers_by_dues.length === 0 ? (
                <p className="py-8 text-center text-sm text-stone-500">
                  No customers currently have outstanding dues.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-stone-200 text-left text-xs sm:text-sm">
                    <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                      <tr>
                        <th className="px-3 py-2">Customer</th>
                        <th className="px-3 py-2 text-right">Credit Limit</th>
                        <th className="px-3 py-2 text-right">Balance Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {data.top_customers_by_dues.map((cust) => {
                        const isOverLimit =
                          cust.credit_limit > 0 &&
                          cust.balance > cust.credit_limit;
                        return (
                          <tr
                            key={cust.customer_id}
                            className="hover:bg-stone-50"
                          >
                            <td className="px-3 py-2.5">
                              <Link
                                to={`/customers/${cust.customer_id}`}
                                className="font-medium text-amber-800 hover:underline"
                              >
                                {cust.customer_name}
                              </Link>
                              <span className="ml-2 inline-block rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-600">
                                {formatCustomerTypeLabel(cust.customer_type)}
                              </span>
                              {isOverLimit ? (
                                <span className="ml-1.5 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                                  Over limit
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap text-stone-700">
                              {cust.credit_limit > 0
                                ? formatINR(cust.credit_limit)
                                : "No limit"}
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap text-stone-900">
                              {formatINR(cust.balance)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
