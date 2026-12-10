import { ArrowLeft, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { useToast } from "../../components/Toast";
import { exportDailyOrderSummaryExcel } from "../../lib/excel";
import { formatDateIN, todayIST } from "../../lib/format";
import { useDailyOrderSummary } from "./hooks";

export function DailyOrderSummaryPage() {
  const [deliveryDate, setDeliveryDate] = useState<string>(todayIST());
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();

  const summaryQuery = useDailyOrderSummary(deliveryDate);

  const rows = useMemo(() => summaryQuery.data ?? [], [summaryQuery.data]);

  const byProduct = useMemo(() => {
    const map = new Map<
      number,
      { productId: number; productName: string; totalQty: number }
    >();
    for (const row of rows) {
      const existing = map.get(row.product_id);
      const qty = Number(row.total_qty ?? 0);
      if (existing) {
        existing.totalQty += qty;
      } else {
        map.set(row.product_id, {
          productId: row.product_id,
          productName: row.product_name,
          totalQty: qty,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.productName.localeCompare(b.productName),
    );
  }, [rows]);

  const byRoute = useMemo(() => {
    return rows.map((row) => ({
      routeName: row.route_name ?? "Unassigned Route",
      productName: row.product_name,
      totalQty: Number(row.total_qty ?? 0),
    }));
  }, [rows]);

  const grandTotalPieces = useMemo(
    () => byProduct.reduce((sum, item) => sum + item.totalQty, 0),
    [byProduct],
  );

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportDailyOrderSummaryExcel({
        deliveryDate,
        byProduct: byProduct.map((p) => ({
          productName: p.productName,
          totalQty: p.totalQty,
        })),
        byRoute,
      });
      toast({ title: "Excel exported", variant: "success" });
    } catch (err) {
      toast({
        title: "Excel export failed",
        description:
          err instanceof Error ? err.message : "Could not generate workbook.",
        variant: "error",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            to="/orders"
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Orders
          </Link>
          <h2 className="mt-1 text-xl font-bold text-stone-900">
            Daily Order Summary
          </h2>
          <p className="text-sm text-stone-500">
            Non-cancelled order totals by product and by route for{" "}
            {formatDateIN(deliveryDate)}.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label
              htmlFor="summary-delivery-date"
              className="block text-xs font-medium text-stone-600"
            >
              Delivery Date
            </label>
            <input
              id="summary-delivery-date"
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="mt-1 min-h-[44px] rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm"
            />
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting || summaryQuery.isLoading || rows.length === 0}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exporting ? "Exporting..." : "Export Excel"}
          </button>
        </div>
      </div>

      {summaryQuery.isLoading ? (
        <LoadingState label="Loading daily summary..." />
      ) : summaryQuery.isError ? (
        <ErrorState
          message={summaryQuery.error.message}
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
          No active orders scheduled for {formatDateIN(deliveryDate)}.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* By Product */}
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
            <div className="border-b border-stone-200 bg-stone-50 px-4 py-3">
              <h3 className="text-sm font-semibold text-stone-900">
                Totals by Product
              </h3>
            </div>
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5 text-right">Total Pieces</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {byProduct.map((row) => (
                  <tr key={row.productId}>
                    <td className="px-4 py-2.5 font-medium text-stone-900">
                      {row.productName}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-stone-800">
                      {row.totalQty}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-stone-200 bg-amber-50/70 font-semibold text-stone-900">
                <tr>
                  <td className="px-4 py-2.5">Grand Total</td>
                  <td className="px-4 py-2.5 text-right">
                    {grandTotalPieces} pcs
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* By Route */}
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
            <div className="border-b border-stone-200 bg-stone-50 px-4 py-3">
              <h3 className="text-sm font-semibold text-stone-900">
                Totals by Route &amp; Product
              </h3>
            </div>
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Route</th>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5 text-right">Total Pieces</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {byRoute.map((row, idx) => (
                  <tr key={`${row.routeName}-${row.productName}-${idx}`}>
                    <td className="px-4 py-2.5 text-stone-700">
                      {row.routeName}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-stone-900">
                      {row.productName}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-stone-800">
                      {row.totalQty}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-stone-200 bg-amber-50/70 font-semibold text-stone-900">
                <tr>
                  <td className="px-4 py-2.5" colSpan={2}>
                    Grand Total
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {grandTotalPieces} pcs
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
