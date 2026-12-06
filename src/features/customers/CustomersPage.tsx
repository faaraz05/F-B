import type { ColumnDef } from "@tanstack/react-table";
import { Eye, IndianRupee, Pencil, Plus, Power } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { DataTable } from "../../components/DataTable";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { formatINR } from "../../lib/format";
import { CustomerFormDialog } from "./CustomerFormDialog";
import type { CustomerWithRoute } from "./api";
import {
  useCreateCustomer,
  useCreateRoute,
  useCustomers,
  useRoutes,
  useSetCustomerActive,
  useUpdateCustomer,
  useUpdateRoute,
} from "./hooks";
import {
  CUSTOMER_TYPES,
  CUSTOMER_TYPE_LABELS,
  type CustomerFormValues,
  type CustomerType,
} from "./schemas";

export function CustomersPage() {
  const { profile } = useAuth();
  const canEdit = profile?.role === "owner" || profile?.role === "sales";
  const isOwner = profile?.role === "owner";

  const customersQuery = useCustomers();
  const routesQuery = useRoutes();
  const createCustomer = useCreateCustomer();
  const createRoute = useCreateRoute();
  const updateRoute = useUpdateRoute();
  const setCustomerActive = useSetCustomerActive();

  const [typeFilter, setTypeFilter] = useState<"all" | CustomerType>("all");
  const [routeFilter, setRouteFilter] = useState<string>("all");
  const [activeFilter, setActiveFilter] = useState<
    "active" | "inactive" | "all"
  >("active");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] =
    useState<CustomerWithRoute | null>(null);
  const [statusTarget, setStatusTarget] = useState<CustomerWithRoute | null>(
    null,
  );

  const updateCustomer = useUpdateCustomer(editingCustomer?.id ?? 0);

  const filteredCustomers = useMemo(() => {
    const items = customersQuery.data ?? [];
    return items.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (routeFilter !== "all" && String(item.route_id ?? "") !== routeFilter)
        return false;
      if (activeFilter === "active" && !item.active) return false;
      if (activeFilter === "inactive" && item.active) return false;
      return true;
    });
  }, [customersQuery.data, typeFilter, routeFilter, activeFilter]);

  const handleFormSubmit = async (values: CustomerFormValues) => {
    if (editingCustomer) {
      await updateCustomer.mutateAsync(values);
    } else {
      await createCustomer.mutateAsync(values);
    }
    setDialogOpen(false);
    setEditingCustomer(null);
  };

  const columns = useMemo<ColumnDef<CustomerWithRoute, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Customer",
        cell: ({ row }) => (
          <div>
            <Link
              to={`/customers/${row.original.id}`}
              className="font-medium text-amber-800 hover:underline"
            >
              {row.original.name}
            </Link>
            {row.original.contact ? (
              <p className="text-xs text-stone-500">{row.original.contact}</p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "type",
        header: "Type",
        cell: ({ row }) => CUSTOMER_TYPE_LABELS[row.original.type],
      },
      {
        id: "route",
        accessorFn: (row) => row.routes?.name ?? "—",
        header: "Route",
      },
      {
        accessorKey: "credit_limit",
        header: "Credit Limit",
        cell: ({ row }) => formatINR(row.original.credit_limit),
      },
      {
        accessorKey: "opening_bal",
        header: "Opening Bal",
        cell: ({ row }) => formatINR(row.original.opening_bal),
      },
      {
        accessorKey: "active",
        header: "Status",
        cell: ({ row }) => (
          <span
            className={
              row.original.active
                ? "inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"
                : "inline-flex rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700"
            }
          >
            {row.original.active ? "Active" : "Inactive"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Link
              to={`/customers/${row.original.id}`}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Eye className="h-3.5 w-3.5" />
              View
            </Link>
            {isOwner ? (
              <Link
                to={`/customers/${row.original.id}/prices`}
                className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                <IndianRupee className="h-3.5 w-3.5" />
                Prices
              </Link>
            ) : null}
            {canEdit ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomer(row.original);
                    setDialogOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setStatusTarget(row.original)}
                  className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  <Power className="h-3.5 w-3.5" />
                  {row.original.active ? "Deactivate" : "Reactivate"}
                </button>
              </>
            ) : null}
          </div>
        ),
      },
    ],
    [canEdit, isOwner],
  );

  if (customersQuery.isLoading || routesQuery.isLoading) {
    return <LoadingState label="Loading customers..." />;
  }

  if (customersQuery.isError) {
    return (
      <ErrorState
        message={customersQuery.error.message}
        onRetry={() => void customersQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Customers</h2>
          <p className="text-sm text-stone-500">
            Manage retail, hotel, canteen, and distributor accounts.
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setDialogOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
          >
            <Plus className="h-4 w-4" />
            New Customer
          </button>
        ) : null}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-lg border border-stone-200 bg-white p-3 sm:grid-cols-3">
        <div>
          <label
            htmlFor="filter-type"
            className="block text-xs font-medium text-stone-600"
          >
            Type
          </label>
          <select
            id="filter-type"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as "all" | CustomerType)
            }
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="all">All types</option>
            {CUSTOMER_TYPES.map((t) => (
              <option key={t} value={t}>
                {CUSTOMER_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-route"
            className="block text-xs font-medium text-stone-600"
          >
            Route
          </label>
          <select
            id="filter-route"
            value={routeFilter}
            onChange={(e) => setRouteFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="all">All routes</option>
            {(routesQuery.data ?? []).map((route) => (
              <option key={route.id} value={String(route.id)}>
                {route.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-active"
            className="block text-xs font-medium text-stone-600"
          >
            Status
          </label>
          <select
            id="filter-active"
            value={activeFilter}
            onChange={(e) =>
              setActiveFilter(e.target.value as "active" | "inactive" | "all")
            }
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
            <option value="all">All statuses</option>
          </select>
        </div>
      </div>

      <DataTable
        data={filteredCustomers}
        columns={columns}
        searchPlaceholder="Search by name, contact, route..."
        emptyMessage="No customers match the current filters."
      />

      {canEdit ? (
        <CustomerFormDialog
          open={dialogOpen}
          onClose={() => {
            setDialogOpen(false);
            setEditingCustomer(null);
          }}
          customer={editingCustomer}
          routes={routesQuery.data ?? []}
          canManageRoutes={canEdit}
          onSubmitValues={handleFormSubmit}
          onCreateRoute={(vals) => createRoute.mutateAsync(vals)}
          onUpdateRoute={(vals) => updateRoute.mutateAsync(vals)}
          submitting={createCustomer.isPending || updateCustomer.isPending}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={async () => {
          if (!statusTarget) return;
          await setCustomerActive.mutateAsync({
            id: statusTarget.id,
            active: !statusTarget.active,
          });
          setStatusTarget(null);
        }}
        title={
          statusTarget?.active ? "Deactivate customer?" : "Reactivate customer?"
        }
        description={
          statusTarget?.active
            ? `Deactivating ${statusTarget.name} keeps all historical records intact and hides them from new orders.`
            : `Reactivating ${statusTarget?.name ?? ""} makes this customer available again.`
        }
        confirmLabel={statusTarget?.active ? "Deactivate" : "Reactivate"}
        variant={statusTarget?.active ? "danger" : "default"}
        loading={setCustomerActive.isPending}
      />
    </div>
  );
}
