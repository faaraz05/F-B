import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Download,
  FileSpreadsheet,
  Search,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { useToast } from "../../components/Toast";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import {
  exportCustomerCreditExcel,
  exportSalesSummaryExcel,
} from "./exportExcel";
import { useCustomerCreditReport, useSalesSummaryReport } from "./hooks";
import {
  computeCustomerCreditTotals,
  computeSalesSummaryTotals,
  CUSTOMER_TYPE_FILTER_LABELS,
  CUSTOMER_TYPE_FILTERS,
  defaultMonthStartIST,
  filterAndSortCustomerCredit,
  filterAndSortSalesSummary,
  formatCustomerTypeLabel,
  isValidBusinessDate,
  SALES_GROUP_BY_LABELS,
  SALES_GROUP_BY_OPTIONS,
  type CustomerCreditSortKey,
  type CustomerTypeFilter,
  type ReportTab,
  type SalesGroupBy,
  type SalesSummarySortKey,
  type SortSpec,
} from "./schemas";

function SortIcon<K extends string>({
  column,
  sort,
}: {
  column: K;
  sort: SortSpec<K>;
}) {
  if (sort.key !== column) {
    return (
      <ArrowUpDown className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
    );
  }
  return sort.direction === "asc" ? (
    <ArrowUp className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
  ) : (
    <ArrowDown className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
  );
}

function toggleSort<K extends string>(
  current: SortSpec<K>,
  column: K,
  defaultDirection: "asc" | "desc" = "desc",
): SortSpec<K> {
  if (current.key === column) {
    return {
      key: column,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }
  return { key: column, direction: defaultDirection };
}

function formatQty(value: number): string {
  return value.toLocaleString("en-IN");
}

function CustomerCreditReportView({ hasAccess }: { hasAccess: boolean }) {
  const { toast } = useToast();
  const [asOf, setAsOf] = useState<string>(() => todayIST());
  const [customerType, setCustomerType] = useState<CustomerTypeFilter>("all");
  const [overLimitOnly, setOverLimitOnly] = useState<boolean>(false);
  const [search, setSearch] = useState<string>("");
  const [sort, setSort] = useState<SortSpec<CustomerCreditSortKey>>({
    key: "outstanding",
    direction: "desc",
  });
  const [isExporting, setIsExporting] = useState(false);

  const isDateValid = isValidBusinessDate(asOf);
  const query = useCustomerCreditReport(asOf, hasAccess && isDateValid);

  const filteredRows = useMemo(
    () =>
      filterAndSortCustomerCredit(query.data ?? [], {
        customerType,
        overLimitOnly,
        search,
        sort,
      }),
    [query.data, customerType, overLimitOnly, search, sort],
  );

  const totals = useMemo(
    () => computeCustomerCreditTotals(filteredRows),
    [filteredRows],
  );

  async function handleExport() {
    if (!isDateValid || query.isLoading || query.isError) return;
    setIsExporting(true);
    try {
      const filename = await exportCustomerCreditExcel({
        rows: filteredRows,
        asOf,
        customerType,
        overLimitOnly,
      });
      toast({
        variant: "success",
        title: "Excel exported",
        description: `Downloaded ${filename}`,
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Export failed",
        description:
          err instanceof Error ? err.message : "Could not generate Excel file.",
      });
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-lg border border-stone-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="credit-as-of"
              className="block text-xs font-medium text-stone-600"
            >
              As of date
            </label>
            <input
              id="credit-as-of"
              type="date"
              value={asOf}
              onChange={(e) => setAsOf(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="credit-customer-type"
              className="block text-xs font-medium text-stone-600"
            >
              Customer type
            </label>
            <select
              id="credit-customer-type"
              value={customerType}
              onChange={(e) =>
                setCustomerType(e.target.value as CustomerTypeFilter)
              }
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              {CUSTOMER_TYPE_FILTERS.map((opt) => (
                <option key={opt} value={opt}>
                  {CUSTOMER_TYPE_FILTER_LABELS[opt]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="credit-search"
              className="block text-xs font-medium text-stone-600"
            >
              Search customer
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="credit-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name..."
                className="w-full rounded-md border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-stone-700">
              <input
                type="checkbox"
                checked={overLimitOnly}
                onChange={(e) => setOverLimitOnly(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
              />
              Over limit only
            </label>
          </div>

          <div className="flex items-end justify-start lg:justify-end">
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={
                !isDateValid || query.isLoading || query.isError || isExporting
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50 lg:w-auto"
            >
              <Download className="h-4 w-4" />
              {isExporting ? "Exporting..." : "Export Excel"}
            </button>
          </div>
        </div>
        {isDateValid ? (
          <p className="mt-2 text-xs text-stone-500">
            Showing balances and FIFO ageing as of{" "}
            <span className="font-medium text-stone-700">
              {formatDateIN(asOf)}
            </span>
          </p>
        ) : (
          <p className="mt-2 text-xs font-medium text-red-700">
            Enter a valid as-of date.
          </p>
        )}
      </div>

      {!isDateValid ? null : query.isLoading ? (
        <LoadingState label="Loading customer credit report..." />
      ) : query.isError ? (
        <ErrorState
          message={
            query.error instanceof Error
              ? query.error.message
              : "Failed to load customer credit report."
          }
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">Customers</p>
              <p className="mt-1 text-lg font-bold text-stone-900">
                {filteredRows.length}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">Total Paid</p>
              <p className="mt-1 text-lg font-bold text-stone-900">
                {formatINR(totals.paid)}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">
                Total Outstanding
              </p>
              <p className="mt-1 text-lg font-bold text-stone-900">
                {formatINR(totals.outstanding)}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">Over Limit</p>
              <p
                className={`mt-1 text-lg font-bold ${
                  totals.over_limit_count > 0
                    ? "text-red-700"
                    : "text-emerald-700"
                }`}
              >
                {totals.over_limit_count}
              </p>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) =>
                          toggleSort(prev, "customer_name", "asc"),
                        )
                      }
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      Customer
                      <SortIcon column="customer_name" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) =>
                          toggleSort(prev, "customer_type", "asc"),
                        )
                      }
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      Type
                      <SortIcon column="customer_type" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "credit_limit"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      Credit Limit
                      <SortIcon column="credit_limit" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "paid"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      Paid
                      <SortIcon column="paid" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "outstanding"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      Outstanding
                      <SortIcon column="outstanding" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "bucket_0_7"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      0-7 Days
                      <SortIcon column="bucket_0_7" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "bucket_8_15"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      8-15 Days
                      <SortIcon column="bucket_8_15" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "bucket_16_30"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      16-30 Days
                      <SortIcon column="bucket_16_30" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "bucket_30_plus"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      30+ Days
                      <SortIcon column="bucket_30_plus" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "over_limit"))
                      }
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      Limit Status
                      <SortIcon column="over_limit" sort={sort} />
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-stone-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-4 py-8 text-center text-sm text-stone-500"
                    >
                      No customer credit records match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr
                      key={row.customer_id}
                      className={
                        row.over_limit ? "bg-red-50/40" : "bg-white"
                      }
                    >
                      <td className="px-4 py-3 font-medium whitespace-nowrap">
                        <Link
                          to={`/customers/${row.customer_id}`}
                          className="text-amber-800 hover:underline"
                        >
                          {row.customer_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-stone-700">
                        {formatCustomerTypeLabel(row.customer_type)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.credit_limit)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.paid)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-stone-900">
                        {formatINR(row.outstanding)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.bucket_0_7)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.bucket_8_15)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.bucket_16_30)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.bucket_30_plus)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {row.over_limit ? (
                          <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                            Over limit
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            Within limit
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              <tfoot
                data-testid="credit-totals-row"
                className="border-t-2 border-stone-200 bg-stone-50 font-semibold text-stone-900"
              >
                <tr>
                  <td className="px-4 py-3 whitespace-nowrap">Total</td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs font-normal text-stone-600">
                    {filteredRows.length} customer
                    {filteredRows.length === 1 ? "" : "s"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.credit_limit)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.paid)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.outstanding)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.bucket_0_7)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.bucket_8_15)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.bucket_16_30)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.bucket_30_plus)}
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap text-stone-700">
                    {totals.over_limit_count} over limit
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function SalesSummaryReportView({ hasAccess }: { hasAccess: boolean }) {
  const { toast } = useToast();
  const [fromDate, setFromDate] = useState<string>(() =>
    defaultMonthStartIST(),
  );
  const [toDate, setToDate] = useState<string>(() => todayIST());
  const [groupBy, setGroupBy] = useState<SalesGroupBy>("customer");
  const [search, setSearch] = useState<string>("");
  const [sort, setSort] = useState<SortSpec<SalesSummarySortKey>>({
    key: "total_sales",
    direction: "desc",
  });
  const [isExporting, setIsExporting] = useState(false);

  const datesValid =
    isValidBusinessDate(fromDate) && isValidBusinessDate(toDate);
  const dateRangeError = !datesValid
    ? "Enter valid From and To dates."
    : fromDate > toDate
      ? "From date cannot be after To date."
      : null;

  const query = useSalesSummaryReport(
    fromDate,
    toDate,
    groupBy,
    hasAccess && !dateRangeError,
  );

  const filteredRows = useMemo(
    () =>
      filterAndSortSalesSummary(query.data ?? [], {
        search,
        sort,
      }),
    [query.data, search, sort],
  );

  const totals = useMemo(
    () => computeSalesSummaryTotals(filteredRows),
    [filteredRows],
  );

  async function handleExport() {
    if (dateRangeError || query.isLoading || query.isError) return;
    setIsExporting(true);
    try {
      const filename = await exportSalesSummaryExcel({
        rows: filteredRows,
        fromDate,
        toDate,
        groupBy,
      });
      toast({
        variant: "success",
        title: "Excel exported",
        description: `Downloaded ${filename}`,
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Export failed",
        description:
          err instanceof Error ? err.message : "Could not generate Excel file.",
      });
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-lg border border-stone-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="sales-from-date"
              className="block text-xs font-medium text-stone-600"
            >
              From date
            </label>
            <input
              id="sales-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="sales-to-date"
              className="block text-xs font-medium text-stone-600"
            >
              To date
            </label>
            <input
              id="sales-to-date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="sales-group-by"
              className="block text-xs font-medium text-stone-600"
            >
              Group by
            </label>
            <select
              id="sales-group-by"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as SalesGroupBy)}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              {SALES_GROUP_BY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {SALES_GROUP_BY_LABELS[opt]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sales-search"
              className="block text-xs font-medium text-stone-600"
            >
              Search {SALES_GROUP_BY_LABELS[groupBy].toLowerCase()}
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="sales-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter by ${SALES_GROUP_BY_LABELS[groupBy].toLowerCase()}...`}
                className="w-full rounded-md border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-end justify-start lg:justify-end">
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={
                Boolean(dateRangeError) ||
                query.isLoading ||
                query.isError ||
                isExporting
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50 lg:w-auto"
            >
              <Download className="h-4 w-4" />
              {isExporting ? "Exporting..." : "Export Excel"}
            </button>
          </div>
        </div>

        {dateRangeError ? (
          <p role="alert" className="mt-2 text-xs font-medium text-red-700">
            {dateRangeError}
          </p>
        ) : (
          <p className="mt-2 text-xs text-stone-500">
            Period:{" "}
            <span className="font-medium text-stone-700">
              {formatDateIN(fromDate)}
            </span>{" "}
            to{" "}
            <span className="font-medium text-stone-700">
              {formatDateIN(toDate)}
            </span>{" "}
            · Grouped by{" "}
            <span className="font-medium text-stone-700">
              {SALES_GROUP_BY_LABELS[groupBy]}
            </span>
          </p>
        )}
      </div>

      {dateRangeError ? null : query.isLoading ? (
        <LoadingState label="Loading sales summary report..." />
      ) : query.isError ? (
        <ErrorState
          message={
            query.error instanceof Error
              ? query.error.message
              : "Failed to load sales summary report."
          }
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">
                {SALES_GROUP_BY_LABELS[groupBy]}s
              </p>
              <p className="mt-1 text-lg font-bold text-stone-900">
                {filteredRows.length}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">Order Sales</p>
              <p className="mt-1 text-lg font-bold text-stone-900">
                {formatINR(totals.order_sales)}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">POS Sales</p>
              <p className="mt-1 text-lg font-bold text-stone-900">
                {formatINR(totals.pos_sales)}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-medium text-stone-500">Total Sales</p>
              <p className="mt-1 text-lg font-bold text-amber-800">
                {formatINR(totals.total_sales)}
              </p>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "group_label", "asc"))
                      }
                      className="inline-flex items-center gap-1 hover:text-stone-900"
                    >
                      {SALES_GROUP_BY_LABELS[groupBy]}
                      <SortIcon column="group_label" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "order_qty"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      Order Qty
                      <SortIcon column="order_qty" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "order_sales"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      Order Sales
                      <SortIcon column="order_sales" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "pos_qty"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      POS Qty
                      <SortIcon column="pos_qty" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "pos_sales"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      POS Sales
                      <SortIcon column="pos_sales" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "total_qty"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      Total Qty
                      <SortIcon column="total_qty" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        setSort((prev) => toggleSort(prev, "total_sales"))
                      }
                      className="inline-flex items-center justify-end gap-1 hover:text-stone-900"
                    >
                      Total Sales
                      <SortIcon column="total_sales" sort={sort} />
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-stone-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-sm text-stone-500"
                    >
                      No sales records found for the selected period.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr key={row.group_key} className="bg-white">
                      <td className="px-4 py-3 font-medium whitespace-nowrap text-stone-900">
                        {row.group_label}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatQty(row.order_qty)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.order_sales)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatQty(row.pos_qty)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-stone-700">
                        {formatINR(row.pos_sales)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap text-stone-900">
                        {formatQty(row.total_qty)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-stone-900">
                        {formatINR(row.total_sales)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              <tfoot
                data-testid="sales-totals-row"
                className="border-t-2 border-stone-200 bg-stone-50 font-semibold text-stone-900"
              >
                <tr>
                  <td className="px-4 py-3 whitespace-nowrap">Total</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatQty(totals.order_qty)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.order_sales)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatQty(totals.pos_qty)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.pos_sales)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatQty(totals.total_qty)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatINR(totals.total_sales)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function ReportsPage() {
  const { profile } = useAuth();
  const hasAccess =
    profile?.role === "owner" || profile?.role === "accountant";
  const [activeTab, setActiveTab] = useState<ReportTab>("customer-credit");

  if (!hasAccess) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-red-900">
          <ShieldAlert className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-2 text-lg font-semibold">Access Restricted</h1>
          <p className="mt-1 text-sm text-red-800">
            Financial reports and Excel exports are restricted to Owner and
            Accountant accounts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-stone-900 sm:text-2xl">
            <FileSpreadsheet className="h-6 w-6 text-amber-700" />
            Reports & Excel Export
          </h1>
          <p className="mt-0.5 text-sm text-stone-600">
            Review customer credit ageing and sales summaries across orders and
            POS, and export to Excel.
          </p>
        </div>
      </div>

      {/* Report selector tabs */}
      <div
        role="tablist"
        aria-label="Report types"
        className="flex flex-wrap gap-2 border-b border-stone-200 pb-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "customer-credit"}
          onClick={() => setActiveTab("customer-credit")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === "customer-credit"
              ? "bg-amber-700 text-white"
              : "bg-white text-stone-700 hover:bg-stone-100"
          }`}
        >
          <Users className="h-4 w-4" />
          Customer Credit Report
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "sales-summary"}
          onClick={() => setActiveTab("sales-summary")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === "sales-summary"
              ? "bg-amber-700 text-white"
              : "bg-white text-stone-700 hover:bg-stone-100"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Sales Summary Report
        </button>
      </div>

      {activeTab === "customer-credit" ? (
        <CustomerCreditReportView hasAccess={hasAccess} />
      ) : (
        <SalesSummaryReportView hasAccess={hasAccess} />
      )}
    </div>
  );
}
