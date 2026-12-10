import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDateIN, formatINR } from "../../lib/format";
import type { GrossMarginProduct, SalesTrendPoint } from "./schemas";

export interface DashboardChartsProps {
  salesTrend: SalesTrendPoint[];
  grossMargin: GrossMarginProduct[];
}

function formatShortDateAxis(dateStr: string): string {
  const formatted = formatDateIN(dateStr);
  if (!formatted) return dateStr;
  return formatted.slice(0, 5); // DD-MM
}

function formatCompactINR(value: number): string {
  if (!Number.isFinite(value)) return "₹0";
  if (Math.abs(value) >= 100000) {
    return `₹${(value / 100000).toFixed(1)}L`;
  }
  if (Math.abs(value) >= 1000) {
    return `₹${(value / 1000).toFixed(1)}k`;
  }
  return `₹${value}`;
}

function formatTooltipCurrency(
  value: number | string | readonly (number | string)[] | undefined,
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return formatINR(raw ?? 0);
}

function getMarginBadgeClass(marginPct: number): string {
  if (marginPct < 0) return "bg-red-100 text-red-900";
  if (marginPct >= 25) return "bg-emerald-100 text-emerald-900";
  return "bg-amber-100 text-amber-900";
}

export default function DashboardCharts({
  salesTrend,
  grossMargin,
}: DashboardChartsProps) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {/* Daily Sales Trend */}
      <section
        aria-label="Daily Sales Trend"
        className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Daily Sales Trend
            </h2>
            <p className="text-xs text-stone-500">
              Customer orders vs Counter POS sales (INR)
            </p>
          </div>
        </div>

        {salesTrend.length === 0 ? (
          <p className="py-12 text-center text-sm text-stone-500">
            No sales trend data for the selected date range.
          </p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={salesTrend}
                margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatShortDateAxis}
                  tick={{ fontSize: 11, fill: "#57534e" }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fontSize: 11, fill: "#57534e" }}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  labelFormatter={(label) => formatDateIN(String(label ?? ""))}
                  formatter={(value, name) => [
                    formatTooltipCurrency(value),
                    name === "customer_sales"
                      ? "Customer Orders"
                      : "Counter POS",
                  ]}
                  contentStyle={{
                    borderRadius: "0.5rem",
                    borderColor: "#e7e5e4",
                    fontSize: "0.75rem",
                  }}
                />
                <Legend
                  formatter={(value) =>
                    value === "customer_sales"
                      ? "Customer Orders"
                      : "Counter POS"
                  }
                  wrapperStyle={{ fontSize: "0.75rem" }}
                />
                <Bar
                  dataKey="customer_sales"
                  stackId="sales"
                  fill="#b45309"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="counter_sales"
                  stackId="sales"
                  fill="#0284c7"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Gross Margin by Product */}
      <section
        aria-label="Estimated Gross Margin by Product"
        className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <div className="mb-4">
          <h2 className="text-base font-semibold text-stone-900">
            Estimated Gross Margin by Product
          </h2>
          <p className="text-xs text-stone-500">
            Selling price vs recipe cost at latest purchase rates
          </p>
        </div>

        {grossMargin.length === 0 ? (
          <p className="py-12 text-center text-sm text-stone-500">
            No active products with recipe cost data found.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={grossMargin}
                  margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis
                    dataKey="product_name"
                    tick={{ fontSize: 11, fill: "#57534e" }}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    tickFormatter={(v: number) => `₹${v}`}
                    tick={{ fontSize: 11, fill: "#57534e" }}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatTooltipCurrency(value),
                      name === "selling_price"
                        ? "Selling Price"
                        : name === "cost_per_piece"
                          ? "Recipe Cost / pc"
                          : "Margin / pc",
                    ]}
                    contentStyle={{
                      borderRadius: "0.5rem",
                      borderColor: "#e7e5e4",
                      fontSize: "0.75rem",
                    }}
                  />
                  <Legend
                    formatter={(value) =>
                      value === "selling_price"
                        ? "Selling Price"
                        : "Recipe Cost / pc"
                    }
                    wrapperStyle={{ fontSize: "0.75rem" }}
                  />
                  <Bar
                    dataKey="selling_price"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="cost_per_piece"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto rounded-lg border border-stone-100">
              <table className="min-w-full divide-y divide-stone-100 text-left text-xs">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Product</th>
                    <th className="px-3 py-2 text-right font-semibold">
                      Price
                    </th>
                    <th className="px-3 py-2 text-right font-semibold">Cost</th>
                    <th className="px-3 py-2 text-right font-semibold">
                      Margin
                    </th>
                    <th className="px-3 py-2 text-right font-semibold">
                      Margin %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {grossMargin.map((item) => (
                    <tr key={item.product_id}>
                      <td className="px-3 py-2 font-medium text-stone-900">
                        {item.product_name}
                      </td>
                      <td className="px-3 py-2 text-right text-stone-700">
                        {formatINR(item.selling_price)}
                      </td>
                      <td className="px-3 py-2 text-right text-stone-700">
                        {formatINR(item.cost_per_piece)}
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-stone-900">
                        {formatINR(item.margin_per_piece)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${getMarginBadgeClass(item.margin_pct)}`}
                        >
                          {item.margin_pct.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
