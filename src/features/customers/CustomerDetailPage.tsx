import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  IndianRupee,
  MessageCircle,
  Pencil,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR } from "../../lib/format";
import {
  buildWhatsAppInvoiceLink,
  formatOutstandingWhatsAppMessage,
} from "../../lib/whatsapp";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import {
  useCustomerBalance,
  useCustomerLedger,
  useCustomerOrderHistory,
  usePayments,
} from "../payments/hooks";
import { CustomerFormDialog } from "./CustomerFormDialog";
import {
  useCreateRoute,
  useCustomer,
  useRoutes,
  useUpdateCustomer,
  useUpdateRoute,
} from "./hooks";
import { CUSTOMER_TYPE_LABELS } from "./schemas";

type DetailTab = "orders" | "payments" | "ledger";

const PAY_STATUS_STYLES: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-800",
  partial: "bg-amber-100 text-amber-900",
  unpaid: "bg-red-100 text-red-800",
};

const LEDGER_TYPE_LABELS: Record<string, string> = {
  opening_balance: "Opening Balance",
  order: "Order",
  pos_sale: "POS Credit",
  payment: "Payment",
};

export function CustomerDetailPage() {
  const { id } = useParams();
  const customerId = Number(id);
  const { profile } = useAuth();

  const isOwner = profile?.role === "owner";
  const canEdit = profile?.role === "owner" || profile?.role === "sales";
  const canSeeGstAndLedger =
    profile?.role === "owner" || profile?.role === "accountant";

  const customerQuery = useCustomer(customerId);
  const routesQuery = useRoutes();
  const updateCustomer = useUpdateCustomer(customerId);
  const createRoute = useCreateRoute();
  const updateRoute = useUpdateRoute();

  const [activeTab, setActiveTab] = useState<DetailTab>("orders");
  const [editOpen, setEditOpen] = useState(false);

  const effectiveTab: DetailTab =
    activeTab === "ledger" && !canSeeGstAndLedger ? "orders" : activeTab;

  const balanceQuery = useCustomerBalance(
    customerId,
    profile?.role,
    Boolean(profile) && Number.isInteger(customerId) && customerId > 0,
  );
  const ordersQuery = useCustomerOrderHistory(
    customerId,
    effectiveTab === "orders",
  );
  const paymentsQuery = usePayments({
    customerId,
    role: profile?.role,
    currentUserId: profile?.userId,
    enabled: Boolean(profile) && effectiveTab === "payments",
  });
  const ledgerQuery = useCustomerLedger(
    customerId,
    canSeeGstAndLedger && effectiveTab === "ledger",
  );

  const balanceDue = balanceQuery.data?.balance ?? null;

  const openOrderLinesForWhatsApp = useMemo(
    () =>
      (ordersQuery.data ?? [])
        .filter((o) => o.status !== "Cancelled" && o.outstanding > 0)
        .slice(0, 5)
        .map((o) => ({
          orderId: o.id,
          deliveryDate: o.delivery_date,
          outstanding: o.outstanding,
        })),
    [ordersQuery.data],
  );

  if (customerQuery.isLoading) {
    return <LoadingState label="Loading customer..." />;
  }

  if (customerQuery.isError || !customerQuery.data) {
    return (
      <ErrorState
        message={
          customerQuery.error?.message ?? "Customer record could not be loaded."
        }
        onRetry={() => void customerQuery.refetch()}
      />
    );
  }

  const customer = customerQuery.data;

  const tabs: { id: DetailTab; label: string }[] = [
    { id: "orders", label: "Order History" },
    { id: "payments", label: "Payment History" },
    ...(canSeeGstAndLedger
      ? [{ id: "ledger" as const, label: "Ledger" }]
      : []),
  ];

  const statementWhatsAppHref = buildWhatsAppInvoiceLink(
    customer.contact,
    formatOutstandingWhatsAppMessage({
      customerName: customer.name,
      balanceDue: balanceDue ?? customer.opening_bal,
      openOrders: openOrderLinesForWhatsApp,
    }),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            to="/customers"
            className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Customers
          </Link>
          <div className="mt-1 flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-stone-900">
              {customer.name}
            </h2>
            <span
              className={
                customer.active
                  ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"
                  : "rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700"
              }
            >
              {customer.active ? "Active" : "Inactive"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statementWhatsAppHref ? (
            <a
              href={statementWhatsAppHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
            >
              <MessageCircle className="h-4 w-4" />
              Share Statement
            </a>
          ) : null}
          {isOwner ? (
            <Link
              to={`/customers/${customer.id}/prices`}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              <IndianRupee className="h-4 w-4" />
              Customer Prices
            </Link>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-800"
            >
              <Pencil className="h-4 w-4" />
              Edit
            </button>
          ) : null}
        </div>
      </div>

      {/* Customer master summary */}
      <div className="grid gap-4 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-stone-500">Type</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {CUSTOMER_TYPE_LABELS[customer.type]}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Route</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {customer.routes?.name ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Contact</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {customer.contact ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Balance Due</p>
          <p
            data-testid="customer-balance-due"
            className={cn(
              "mt-0.5 text-sm font-bold",
              (balanceDue ?? 0) > customer.credit_limit &&
                customer.credit_limit > 0
                ? "text-red-700"
                : "text-amber-900",
            )}
          >
            {balanceQuery.isLoading
              ? "Loading..."
              : balanceDue !== null
                ? formatINR(balanceDue)
                : formatINR(customer.opening_bal)}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Credit Limit</p>
          <p className="mt-0.5 text-sm font-semibold text-stone-900">
            {formatINR(customer.credit_limit)}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Opening Balance</p>
          <p className="mt-0.5 text-sm font-semibold text-stone-900">
            {formatINR(customer.opening_bal)}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Payment Terms</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {customer.payment_terms ?? "—"}
          </p>
        </div>
        {canSeeGstAndLedger ? (
          <div>
            <p className="text-xs text-stone-500">GST Number</p>
            <p className="mt-0.5 text-sm font-medium text-stone-900">
              {customer.gst_no ?? "—"}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-xs text-stone-500">Created On</p>
            <p className="mt-0.5 text-sm font-medium text-stone-900">
              {formatDateIN(customer.created_at)}
            </p>
          </div>
        )}
        <div className="sm:col-span-2 lg:col-span-4">
          <p className="text-xs text-stone-500">Delivery Address</p>
          <p className="mt-0.5 text-sm text-stone-900">
            {customer.delivery_address ?? "—"}
          </p>
        </div>
      </div>

      {/* History & Ledger Tabs */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="flex border-b border-stone-200 px-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap",
                effectiveTab === tab.id
                  ? "border-amber-700 text-amber-800"
                  : "border-transparent text-stone-600 hover:text-stone-900",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Order History Tab */}
        {effectiveTab === "orders" ? (
          ordersQuery.isLoading ? (
            <LoadingState label="Loading order history..." />
          ) : ordersQuery.isError ? (
            <div className="p-4">
              <ErrorState
                message={
                  ordersQuery.error?.message ?? "Could not load orders."
                }
                onRetry={() => void ordersQuery.refetch()}
              />
            </div>
          ) : (ordersQuery.data ?? []).length === 0 ? (
            <div className="p-6 text-center text-sm text-stone-500">
              No orders found for this customer.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Delivery Date</th>
                    <th className="px-4 py-3">Route</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Billed Value</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {(ordersQuery.data ?? []).map((order) => (
                    <tr key={order.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3 font-medium">
                        <Link
                          to={`/orders/${order.id}`}
                          className="text-amber-800 hover:underline"
                        >
                          #{order.id}
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-stone-700">
                        {formatDateIN(order.delivery_date)}
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        {order.route_name ?? "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-stone-900">
                        {formatINR(order.effective_value)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {order.status === "Cancelled" ? (
                          <span className="text-xs text-stone-400">—</span>
                        ) : (
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-xs font-semibold capitalize",
                              PAY_STATUS_STYLES[order.payment_status] ??
                                "bg-stone-100 text-stone-700",
                            )}
                          >
                            {order.payment_status}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-stone-900">
                        {order.status === "Cancelled"
                          ? "—"
                          : formatINR(order.outstanding)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {/* Payment History Tab */}
        {effectiveTab === "payments" ? (
          <div>
            {!canSeeGstAndLedger ? (
              <div className="border-b border-stone-100 bg-stone-50 px-4 py-2 text-xs text-stone-500">
                Showing cash payments recorded by you.
              </div>
            ) : null}
            {paymentsQuery.isLoading ? (
              <LoadingState label="Loading payment history..." />
            ) : paymentsQuery.isError ? (
              <div className="p-4">
                <ErrorState
                  message={
                    paymentsQuery.error?.message ?? "Could not load payments."
                  }
                  onRetry={() => void paymentsQuery.refetch()}
                />
              </div>
            ) : (paymentsQuery.data ?? []).length === 0 ? (
              <div className="p-6 text-center text-sm text-stone-500">
                No payment records found for this customer.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Handover</th>
                      <th className="px-4 py-3">Allocation</th>
                      <th className="px-4 py-3 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {(paymentsQuery.data ?? []).map((p) => {
                      const waHref = buildWhatsAppInvoiceLink(
                        customer.contact,
                        formatOutstandingWhatsAppMessage({
                          customerName: customer.name,
                          balanceDue: balanceDue ?? customer.opening_bal,
                          asOfDate: p.paid_on,
                          recentPayment: {
                            amount: p.amount,
                            paidOn: p.paid_on,
                            mode: p.mode,
                            reference: p.reference,
                          },
                        }),
                      );

                      return (
                        <tr key={p.id} className="hover:bg-stone-50/70">
                          <td className="px-4 py-3 whitespace-nowrap text-stone-800">
                            {formatDateIN(p.paid_on)}
                          </td>
                          <td className="px-4 py-3 uppercase text-stone-700">
                            {p.mode}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-stone-900">
                            {formatINR(p.amount)}
                          </td>
                          <td className="px-4 py-3 text-stone-600">
                            {p.reference || "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {p.mode === "cash" && !p.handed_over ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                                <Clock className="h-3 w-3" />
                                With Staff
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                {p.mode === "cash" ? "Handed Over" : "Cleared"}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-stone-700">
                            {p.unallocated_amount === 0
                              ? "Fully Allocated"
                              : p.allocated_amount > 0
                                ? `${formatINR(p.unallocated_amount)} on account`
                                : `On Account (${formatINR(p.amount)})`}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {waHref ? (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                WhatsApp
                              </a>
                            ) : (
                              <span className="text-xs text-stone-400">
                                No Phone
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {/* Ledger Tab (Owner & Accountant only) */}
        {effectiveTab === "ledger" && canSeeGstAndLedger ? (
          <div className="space-y-4 p-4">
            {balanceQuery.data ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                  <p className="text-xs text-stone-500">Opening Balance</p>
                  <p className="mt-0.5 text-sm font-semibold text-stone-900">
                    {formatINR(balanceQuery.data.opening_bal)}
                  </p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                  <p className="text-xs text-stone-500">Delivered Orders</p>
                  <p className="mt-0.5 text-sm font-semibold text-stone-900">
                    {formatINR(balanceQuery.data.delivered_order_value)}
                  </p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                  <p className="text-xs text-stone-500">POS Credit Sales</p>
                  <p className="mt-0.5 text-sm font-semibold text-stone-900">
                    {formatINR(balanceQuery.data.pos_credit_sales)}
                  </p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                  <p className="text-xs text-stone-500">Payments Received</p>
                  <p className="mt-0.5 text-sm font-semibold text-emerald-700">
                    {formatINR(balanceQuery.data.payments_total)}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs font-medium text-amber-900">
                    Net Balance Due
                  </p>
                  <p className="mt-0.5 text-base font-bold text-amber-950">
                    {formatINR(balanceQuery.data.balance)}
                  </p>
                </div>
              </div>
            ) : null}

            {ledgerQuery.isLoading ? (
              <LoadingState label="Loading customer ledger..." />
            ) : ledgerQuery.isError ? (
              <ErrorState
                message={
                  ledgerQuery.error?.message ?? "Could not load ledger."
                }
                onRetry={() => void ledgerQuery.refetch()}
              />
            ) : (ledgerQuery.data ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-stone-500">
                No ledger entries recorded for this customer.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-stone-200">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3 text-right">Debit</th>
                      <th className="px-4 py-3 text-right">Credit</th>
                      <th className="px-4 py-3 text-right">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {(ledgerQuery.data ?? []).map((entry) => (
                      <tr
                        key={`${entry.entry_type}-${entry.entry_id}-${entry.sort_order}`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-stone-700">
                          {formatDateIN(entry.entry_date)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-stone-700">
                          {LEDGER_TYPE_LABELS[entry.entry_type ?? ""] ??
                            entry.entry_type}
                        </td>
                        <td className="px-4 py-3 font-medium text-stone-900">
                          {entry.reference}
                        </td>
                        <td className="px-4 py-3 text-right text-stone-800">
                          {Number(entry.debit ?? 0) > 0
                            ? formatINR(entry.debit)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right text-emerald-700">
                          {Number(entry.credit ?? 0) > 0
                            ? formatINR(entry.credit)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-stone-900">
                          {formatINR(entry.running_balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </div>

      {canEdit ? (
        <CustomerFormDialog
          open={editOpen}
          onClose={() => setEditOpen(false)}
          customer={customer}
          routes={routesQuery.data ?? []}
          canManageRoutes={canEdit}
          onSubmitValues={async (values) => {
            await updateCustomer.mutateAsync(values);
            setEditOpen(false);
          }}
          onCreateRoute={(vals) => createRoute.mutateAsync(vals)}
          onUpdateRoute={(vals) => updateRoute.mutateAsync(vals)}
          submitting={updateCustomer.isPending}
        />
      ) : null}
    </div>
  );
}
