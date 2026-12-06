import { ArrowLeft, IndianRupee, Pencil } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR } from "../../lib/format";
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
          <p className="text-xs text-stone-500">Created On</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {formatDateIN(customer.created_at)}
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
        ) : null}
        <div className="sm:col-span-2 lg:col-span-4">
          <p className="text-xs text-stone-500">Delivery Address</p>
          <p className="mt-0.5 text-sm text-stone-900">
            {customer.delivery_address ?? "—"}
          </p>
        </div>
      </div>

      {/* History & Ledger Tabs */}
      <div className="rounded-xl border border-stone-200 bg-white">
        <div className="flex border-b border-stone-200 px-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap",
                activeTab === tab.id
                  ? "border-amber-700 text-amber-800"
                  : "border-transparent text-stone-600 hover:text-stone-900",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-6 text-center text-sm text-stone-600">
          {activeTab === "orders" ? (
            <p>
              Order history will be available after Week 3 once orders and
              deliveries are implemented.
            </p>
          ) : activeTab === "payments" ? (
            <p>
              Payment history will be available after Week 4 once payments are
              implemented.
            </p>
          ) : (
            <p>
              Customer ledger will be available after Week 4 once orders and
              payments are linked.
            </p>
          )}
        </div>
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
