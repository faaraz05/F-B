import type { ColumnDef } from "@tanstack/react-table";
import {
  BarChart2,
  Copy,
  Eye,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { DataTable } from "../../components/DataTable";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import { OrderFormDialog } from "./OrderFormDialog";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { RepeatOrderDialog } from "./RepeatOrderDialog";
import type { OrderListRecord, OrderTemplateWithItems } from "./api";
import {
  useCreateOrder,
  useCustomerPricesForOrder,
  useOrderCustomers,
  useOrderProducts,
  useOrderRoutes,
  useOrders,
  useOrderTemplates,
  useOrderValues,
  useRepeatOrder,
} from "./hooks";
import {
  canMutateOrders,
  ORDER_STATUSES,
  type OrderFormValues,
  type RepeatOrderValues,
} from "./schemas";

type OrdersTab = "orders" | "templates";

export function OrdersPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const canMutate = canMutateOrders(profile?.role);

  const [activeTab, setActiveTab] = useState<OrdersTab>("orders");
  const [deliveryDateFilter, setDeliveryDateFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [customerFilter, setCustomerFilter] = useState<string>("all");
  const [routeFilter, setRouteFilter] = useState<string>("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number>(0);

  const [repeatTarget, setRepeatTarget] = useState<{
    sourceType: "order" | "template";
    sourceId: number;
    label: string;
  } | null>(null);

  const ordersQuery = useOrders({
    delivery_date: deliveryDateFilter || undefined,
    status: statusFilter,
    customer_id: customerFilter !== "all" ? Number(customerFilter) : null,
    route_id: routeFilter !== "all" ? Number(routeFilter) : null,
  });
  const orderValuesQuery = useOrderValues();
  const templatesQuery = useOrderTemplates();
  const customersQuery = useOrderCustomers();
  const routesQuery = useOrderRoutes();
  const productsQuery = useOrderProducts();
  const customerPricesQuery = useCustomerPricesForOrder(selectedCustomerId);

  const createOrder = useCreateOrder();
  const repeatOrder = useRepeatOrder();

  const valueByOrderId = useMemo(() => {
    const map = new Map<number, { ordered: number; effective: number }>();
    for (const row of orderValuesQuery.data ?? []) {
      map.set(row.order_id, {
        ordered: Number(row.ordered_value ?? 0),
        effective: Number(row.effective_value ?? 0),
      });
    }
    return map;
  }, [orderValuesQuery.data]);

  const handleCreateOrder = async (
    values: OrderFormValues,
    clientRequestId: string,
  ) => {
    const orderId = await createOrder.mutateAsync({ values, clientRequestId });
    setCreateOpen(false);
    navigate(`/orders/${orderId}`);
  };

  const handleRepeatOrder = async (
    values: RepeatOrderValues,
    clientRequestId: string,
  ) => {
    const newOrderId = await repeatOrder.mutateAsync({
      values,
      clientRequestId,
    });
    setRepeatTarget(null);
    navigate(`/orders/${newOrderId}`);
  };

  const orderColumns = useMemo<ColumnDef<OrderListRecord, unknown>[]>(
    () => [
      {
        accessorKey: "id",
        header: "Order #",
        cell: ({ row }) => (
          <Link
            to={`/orders/${row.original.id}`}
            className="font-semibold text-amber-800 hover:underline"
          >
            #{row.original.id}
          </Link>
        ),
      },
      {
        accessorKey: "delivery_date",
        header: "Delivery Date",
        cell: ({ row }) => formatDateIN(row.original.delivery_date),
      },
      {
        id: "customer",
        accessorFn: (row) => row.customers?.name ?? `Customer #${row.customer_id}`,
        header: "Customer",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-stone-900">
              {row.original.customers?.name ??
                `Customer #${row.original.customer_id}`}
            </p>
            {row.original.customers?.contact ? (
              <p className="text-xs text-stone-500">
                {row.original.customers.contact}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: "route",
        accessorFn: (row) => row.routes?.name ?? "—",
        header: "Route",
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <OrderStatusBadge status={row.original.status} />,
      },
      {
        id: "value",
        accessorFn: (row) => valueByOrderId.get(row.id)?.effective ?? 0,
        header: "Value",
        cell: ({ row }) => {
          const val = valueByOrderId.get(row.original.id);
          return (
            <span className="font-medium text-stone-900">
              {formatINR(val?.effective ?? 0)}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Link
              to={`/orders/${row.original.id}`}
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Eye className="h-3.5 w-3.5" />
              View
            </Link>
            {canMutate ? (
              <button
                type="button"
                onClick={() =>
                  setRepeatTarget({
                    sourceType: "order",
                    sourceId: row.original.id,
                    label: `Order #${row.original.id} (${row.original.customers?.name ?? "Customer"})`,
                  })
                }
                className="inline-flex min-h-[44px] items-center gap-1 rounded border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                <Copy className="h-3.5 w-3.5" />
                Repeat
              </button>
            ) : null}
          </div>
        ),
      },
    ],
    [canMutate, valueByOrderId],
  );

  const templateColumns = useMemo<ColumnDef<OrderTemplateWithItems, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Template Name",
        cell: ({ row }) => (
          <span className="font-medium text-stone-900">
            {row.original.name}
          </span>
        ),
      },
      {
        id: "customer",
        accessorFn: (row) =>
          row.customers?.name ?? `Customer #${row.customer_id}`,
        header: "Customer",
      },
      {
        id: "route",
        accessorFn: (row) => row.routes?.name ?? "—",
        header: "Route",
      },
      {
        id: "items",
        accessorFn: (row) =>
          row.order_template_items
            .map((i) => `${i.products?.name ?? "Item"} × ${i.qty}`)
            .join(", "),
        header: "Items",
        cell: ({ row }) => (
          <span className="text-xs text-stone-600">
            {row.original.order_template_items
              .map((i) => `${i.products?.name ?? "Item"} × ${i.qty}`)
              .join(", ")}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) =>
          canMutate ? (
            <button
              type="button"
              onClick={() =>
                setRepeatTarget({
                  sourceType: "template",
                  sourceId: row.original.id,
                  label: `Template "${row.original.name}"`,
                })
              }
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <Copy className="h-3.5 w-3.5" />
              Create Order
            </button>
          ) : (
            <span className="text-xs text-stone-400">Read-only</span>
          ),
      },
    ],
    [canMutate],
  );

  const isLoading =
    ordersQuery.isLoading ||
    customersQuery.isLoading ||
    routesQuery.isLoading ||
    productsQuery.isLoading;

  if (isLoading) {
    return <LoadingState label="Loading orders..." />;
  }

  if (ordersQuery.isError) {
    return (
      <ErrorState
        message={ordersQuery.error.message}
        onRetry={() => void ordersQuery.refetch()}
      />
    );
  }

  const hasActiveFilters =
    deliveryDateFilter !== "" ||
    statusFilter !== "all" ||
    customerFilter !== "all" ||
    routeFilter !== "all";

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Orders</h2>
          <p className="text-sm text-stone-500">
            Create, track, and repeat daily customer orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/orders/summary"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            <BarChart2 className="h-4 w-4 text-amber-700" />
            Daily Order Summary
          </Link>

          {canMutate ? (
            <button
              type="button"
              onClick={() => {
                setSelectedCustomerId(0);
                setCreateOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
            >
              <Plus className="h-4 w-4" />
              New Order
            </button>
          ) : null}
        </div>
      </div>

      {/* Tabs: Orders | Templates */}
      <div className="flex border-b border-stone-200">
        <button
          type="button"
          aria-pressed={activeTab === "orders"}
          onClick={() => setActiveTab("orders")}
          className={cn(
            "min-h-[44px] border-b-2 px-4 py-2.5 text-sm font-medium",
            activeTab === "orders"
              ? "border-amber-700 text-amber-800"
              : "border-transparent text-stone-600 hover:text-stone-900",
          )}
        >
          Orders ({(ordersQuery.data ?? []).length})
        </button>
        <button
          type="button"
          aria-pressed={activeTab === "templates"}
          onClick={() => setActiveTab("templates")}
          className={cn(
            "min-h-[44px] border-b-2 px-4 py-2.5 text-sm font-medium",
            activeTab === "templates"
              ? "border-amber-700 text-amber-800"
              : "border-transparent text-stone-600 hover:text-stone-900",
          )}
        >
          Saved Templates ({(templatesQuery.data ?? []).length})
        </button>
      </div>

      {activeTab === "orders" ? (
        <>
          {/* Filters */}
          <div className="grid gap-3 rounded-lg border border-stone-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="orders-filter-date"
                  className="block text-xs font-medium text-stone-600"
                >
                  Delivery Date
                </label>
                <button
                  type="button"
                  onClick={() => setDeliveryDateFilter(todayIST())}
                  className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-amber-800 hover:underline"
                >
                  Today
                </button>
              </div>
              <input
                id="orders-filter-date"
                type="date"
                value={deliveryDateFilter}
                onChange={(e) => setDeliveryDateFilter(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="orders-filter-status"
                className="block text-xs font-medium text-stone-600"
              >
                Status
              </label>
              <select
                id="orders-filter-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="all">All statuses</option>
                {ORDER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="orders-filter-customer"
                className="block text-xs font-medium text-stone-600"
              >
                Customer
              </label>
              <select
                id="orders-filter-customer"
                value={customerFilter}
                onChange={(e) => setCustomerFilter(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="all">All customers</option>
                {(customersQuery.data ?? []).map((customer) => (
                  <option key={customer.id} value={String(customer.id)}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="orders-filter-route"
                  className="block text-xs font-medium text-stone-600"
                >
                  Route
                </label>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeliveryDateFilter("");
                      setStatusFilter("all");
                      setCustomerFilter("all");
                      setRouteFilter("all");
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1 px-2 text-xs font-medium text-stone-600 hover:text-stone-900"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                ) : null}
              </div>
              <select
                id="orders-filter-route"
                value={routeFilter}
                onChange={(e) => setRouteFilter(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="all">All routes</option>
                {(routesQuery.data ?? []).map((route) => (
                  <option key={route.id} value={String(route.id)}>
                    {route.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataTable
            data={ordersQuery.data ?? []}
            columns={orderColumns}
            searchPlaceholder="Search by order #, customer, route..."
            emptyMessage="No orders match the current filters."
          />
        </>
      ) : (
        <DataTable
          data={templatesQuery.data ?? []}
          columns={templateColumns}
          searchPlaceholder="Search saved templates..."
          emptyMessage="No saved order templates yet. Open any order and click Save as Template."
        />
      )}

      {canMutate ? (
        <OrderFormDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          mode="create"
          customers={customersQuery.data ?? []}
          routes={routesQuery.data ?? []}
          products={productsQuery.data ?? []}
          customerPrices={customerPricesQuery.data ?? []}
          loadingCustomerPrices={customerPricesQuery.isFetching}
          onCustomerChange={setSelectedCustomerId}
          onCreateOrder={handleCreateOrder}
          submitting={createOrder.isPending}
        />
      ) : null}

      {canMutate && repeatTarget ? (
        <RepeatOrderDialog
          open={Boolean(repeatTarget)}
          onClose={() => setRepeatTarget(null)}
          sourceType={repeatTarget.sourceType}
          sourceId={repeatTarget.sourceId}
          sourceLabel={repeatTarget.label}
          onRepeatOrder={handleRepeatOrder}
          submitting={repeatOrder.isPending}
        />
      ) : null}
    </div>
  );
}
