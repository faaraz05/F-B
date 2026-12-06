import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle,
  ArrowDownUp,
  Eye,
  History,
  PackageCheck,
  Pencil,
  Plus,
  Power,
  ShieldAlert,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "../../app/auth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { DataTable } from "../../components/DataTable";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { formatDateIN, formatDateTimeIN, formatINR } from "../../lib/format";
import { OpeningStockDialog } from "./OpeningStockDialog";
import { PurchaseEntryDialog } from "./PurchaseEntryDialog";
import { RawMaterialFormDialog } from "./RawMaterialFormDialog";
import { StockAdjustDialog } from "./StockAdjustDialog";
import { SupplierFormDialog } from "./SupplierFormDialog";
import type {
  PurchaseWithRelations,
  RawMaterialMovementWithMaterial,
  RawMaterialStockRow,
  SupplierRow,
} from "./api";
import {
  useAdjustStock,
  useCreatePurchase,
  useCreateRawMaterial,
  useCreateSupplier,
  usePurchases,
  useRawMaterialMovements,
  useRawMaterialStock,
  useSetOpeningStock,
  useSetRawMaterialActive,
  useSetSupplierActive,
  useSuppliers,
  useUpdateRawMaterial,
  useUpdateSupplier,
} from "./hooks";
import {
  computeLineTotal,
  type OpeningStockFormValues,
  type PurchaseFormValues,
  type RawMaterialFormValues,
  type StockAdjustmentFormValues,
  type SupplierFormValues,
} from "./schemas";

type StockTab = "materials" | "suppliers" | "purchases" | "movements";

const MOVEMENT_TYPE_LABELS: Record<
  RawMaterialMovementWithMaterial["type"],
  string
> = {
  purchase: "Purchase",
  production_use: "Production Use",
  adjustment: "Adjustment",
  wastage: "Wastage",
  void: "Void",
};

const MOVEMENT_TYPE_STYLES: Record<
  RawMaterialMovementWithMaterial["type"],
  string
> = {
  purchase: "bg-emerald-100 text-emerald-800",
  production_use: "bg-blue-100 text-blue-800",
  adjustment: "bg-amber-100 text-amber-900",
  wastage: "bg-red-100 text-red-800",
  void: "bg-stone-200 text-stone-700",
};

function formatQty(qty: number): string {
  const rounded = Math.round((qty + Number.EPSILON) * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(3).replace(/\.?0+$/, "");
}

export function StockPage() {
  const { profile } = useAuth();
  const hasAccess =
    profile?.role === "owner" || profile?.role === "accountant";

  const [activeTab, setActiveTab] = useState<StockTab>("materials");

  // Raw Materials state
  const [materialStatusFilter, setMaterialStatusFilter] = useState<
    "active" | "inactive" | "all"
  >("active");
  const [belowReorderOnly, setBelowReorderOnly] = useState(false);
  const [rmDialogOpen, setRmDialogOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] =
    useState<RawMaterialStockRow | null>(null);
  const [rmStatusTarget, setRmStatusTarget] =
    useState<RawMaterialStockRow | null>(null);

  // Suppliers state
  const [supplierStatusFilter, setSupplierStatusFilter] = useState<
    "active" | "inactive" | "all"
  >("active");
  const [supplierDialogOpen, setSupplierDialogOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRow | null>(
    null,
  );
  const [supplierStatusTarget, setSupplierStatusTarget] =
    useState<SupplierRow | null>(null);

  // Stock action dialogs
  const [adjustDialogOpen, setAdjustDialogOpen] = useState(false);
  const [adjustMaterialId, setAdjustMaterialId] = useState<number | null>(null);
  const [openingDialogOpen, setOpeningDialogOpen] = useState(false);
  const [openingMaterialId, setOpeningMaterialId] = useState<number | null>(
    null,
  );

  // Purchases state
  const [purchaseDialogOpen, setPurchaseDialogOpen] = useState(false);
  const [selectedPurchase, setSelectedPurchase] =
    useState<PurchaseWithRelations | null>(null);

  // Movements state
  const [movementMaterialId, setMovementMaterialId] = useState<number | null>(
    null,
  );

  const materialsQuery = useRawMaterialStock(hasAccess);
  const suppliersQuery = useSuppliers(hasAccess);
  const purchasesQuery = usePurchases(hasAccess);
  const movementsQuery = useRawMaterialMovements(movementMaterialId, hasAccess);

  const createRawMaterial = useCreateRawMaterial();
  const updateRawMaterial = useUpdateRawMaterial(
    editingMaterial?.material_id ?? 0,
  );
  const setRawMaterialActive = useSetRawMaterialActive();

  const createSupplier = useCreateSupplier();
  const updateSupplier = useUpdateSupplier(editingSupplier?.id ?? 0);
  const setSupplierActive = useSetSupplierActive();

  const createPurchase = useCreatePurchase();
  const adjustStock = useAdjustStock();
  const setOpeningStock = useSetOpeningStock();

  const materials = useMemo(
    () => materialsQuery.data ?? [],
    [materialsQuery.data],
  );
  const suppliers = useMemo(
    () => suppliersQuery.data ?? [],
    [suppliersQuery.data],
  );
  const purchases = useMemo(
    () => purchasesQuery.data ?? [],
    [purchasesQuery.data],
  );
  const movements = useMemo(
    () => movementsQuery.data ?? [],
    [movementsQuery.data],
  );

  const belowReorderCount = useMemo(
    () =>
      materials.filter((m) => m.active && m.stock_qty < m.reorder_level).length,
    [materials],
  );

  const filteredMaterials = useMemo(
    () =>
      materials.filter((item) => {
        if (materialStatusFilter === "active" && !item.active) return false;
        if (materialStatusFilter === "inactive" && item.active) return false;
        if (belowReorderOnly && item.stock_qty >= item.reorder_level)
          return false;
        return true;
      }),
    [materials, materialStatusFilter, belowReorderOnly],
  );

  const filteredSuppliers = useMemo(
    () =>
      suppliers.filter((item) => {
        if (supplierStatusFilter === "active" && !item.active) return false;
        if (supplierStatusFilter === "inactive" && item.active) return false;
        return true;
      }),
    [suppliers, supplierStatusFilter],
  );

  const activePurchaseView = useMemo(() => {
    if (!selectedPurchase) return null;
    return (
      purchases.find((p) => p.id === selectedPurchase.id) ?? selectedPurchase
    );
  }, [purchases, selectedPurchase]);

  const handleMaterialFormSubmit = async (values: RawMaterialFormValues) => {
    try {
      if (editingMaterial) {
        await updateRawMaterial.mutateAsync(values);
      } else {
        await createRawMaterial.mutateAsync(values);
      }
      setRmDialogOpen(false);
      setEditingMaterial(null);
    } catch {
      // Error toast displayed by mutation hook
    }
  };

  const handleSupplierFormSubmit = async (values: SupplierFormValues) => {
    try {
      if (editingSupplier) {
        await updateSupplier.mutateAsync(values);
      } else {
        await createSupplier.mutateAsync(values);
      }
      setSupplierDialogOpen(false);
      setEditingSupplier(null);
    } catch {
      // Error toast displayed by mutation hook
    }
  };

  const handlePurchaseSubmit = async (
    values: PurchaseFormValues,
    clientRequestId: string,
  ) => {
    try {
      await createPurchase.mutateAsync({ values, clientRequestId });
      setPurchaseDialogOpen(false);
    } catch {
      // Keep dialog open so retry reuses the same clientRequestId
    }
  };

  const handleAdjustSubmit = async (
    values: StockAdjustmentFormValues,
    clientRequestId: string,
  ) => {
    try {
      await adjustStock.mutateAsync({ values, clientRequestId });
      setAdjustDialogOpen(false);
      setAdjustMaterialId(null);
    } catch {
      // Keep dialog open so retry reuses the same clientRequestId
    }
  };

  const handleOpeningSubmit = async (
    values: OpeningStockFormValues,
    clientRequestId: string,
  ) => {
    try {
      await setOpeningStock.mutateAsync({ values, clientRequestId });
      setOpeningDialogOpen(false);
      setOpeningMaterialId(null);
    } catch {
      // Keep dialog open so retry reuses the same clientRequestId
    }
  };

  const materialColumns = useMemo<ColumnDef<RawMaterialStockRow, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Raw Material",
        cell: ({ row }) => (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-stone-900">
                {row.original.name}
              </span>
              {row.original.stock_qty < row.original.reorder_level ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                  <AlertTriangle className="h-3 w-3" />
                  Below reorder
                </span>
              ) : null}
            </div>
            <p className="text-xs text-stone-500">Unit: {row.original.unit}</p>
          </div>
        ),
      },
      {
        accessorKey: "stock_qty",
        header: "Stock Qty",
        cell: ({ row }) => (
          <span
            className={
              row.original.stock_qty < row.original.reorder_level
                ? "font-semibold text-amber-800"
                : "font-medium text-stone-900"
            }
          >
            {formatQty(row.original.stock_qty)} {row.original.unit}
          </span>
        ),
      },
      {
        accessorKey: "reorder_level",
        header: "Reorder Level",
        cell: ({ row }) => (
          <span>
            {formatQty(row.original.reorder_level)} {row.original.unit}
          </span>
        ),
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
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAdjustMaterialId(row.original.material_id);
                setAdjustDialogOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Adjust Stock
            </button>
            <button
              type="button"
              onClick={() => {
                setOpeningMaterialId(row.original.material_id);
                setOpeningDialogOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <PackageCheck className="h-3.5 w-3.5" />
              Opening Stock
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingMaterial(row.original);
                setRmDialogOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setRmStatusTarget(row.original)}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Power className="h-3.5 w-3.5" />
              {row.original.active ? "Deactivate" : "Reactivate"}
            </button>
          </div>
        ),
      },
    ],
    [],
  );

  const supplierColumns = useMemo<ColumnDef<SupplierRow, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Supplier",
        cell: ({ row }) => (
          <div>
            <span className="font-medium text-stone-900">
              {row.original.name}
            </span>
            {row.original.address ? (
              <p className="max-w-xs truncate text-xs text-stone-500">
                {row.original.address}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "phone",
        header: "Phone",
        cell: ({ row }) => row.original.phone || "—",
      },
      {
        accessorKey: "gst_no",
        header: "GSTIN",
        cell: ({ row }) => (
          <span className="font-mono text-xs">
            {row.original.gst_no || "—"}
          </span>
        ),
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
            <button
              type="button"
              onClick={() => {
                setEditingSupplier(row.original);
                setSupplierDialogOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setSupplierStatusTarget(row.original)}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Power className="h-3.5 w-3.5" />
              {row.original.active ? "Deactivate" : "Reactivate"}
            </button>
          </div>
        ),
      },
    ],
    [],
  );

  const purchaseColumns = useMemo<ColumnDef<PurchaseWithRelations, unknown>[]>(
    () => [
      {
        accessorKey: "purchase_date",
        header: "Date",
        cell: ({ row }) => formatDateIN(row.original.purchase_date),
      },
      {
        accessorKey: "bill_no",
        header: "Bill No",
        cell: ({ row }) => (
          <span className="font-medium text-stone-900">
            {row.original.bill_no}
          </span>
        ),
      },
      {
        id: "supplier",
        accessorFn: (row) => row.suppliers?.name ?? "—",
        header: "Supplier",
      },
      {
        id: "items_count",
        accessorFn: (row) => row.purchase_items?.length ?? 0,
        header: "Items",
        cell: ({ row }) => {
          const count = row.original.purchase_items?.length ?? 0;
          return `${count} item${count === 1 ? "" : "s"}`;
        },
      },
      {
        accessorKey: "total",
        header: "Bill Total",
        cell: ({ row }) => (
          <span className="font-semibold text-stone-900">
            {formatINR(row.original.total)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Details",
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() =>
              setSelectedPurchase((prev) =>
                prev?.id === row.original.id ? null : row.original,
              )
            }
            className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <Eye className="h-3.5 w-3.5" />
            {activePurchaseView?.id === row.original.id ? "Hide" : "View Items"}
          </button>
        ),
      },
    ],
    [activePurchaseView?.id],
  );

  const movementColumns = useMemo<
    ColumnDef<RawMaterialMovementWithMaterial, unknown>[]
  >(
    () => [
      {
        accessorKey: "created_at",
        header: "Date & Time (IST)",
        cell: ({ row }) => formatDateTimeIN(row.original.created_at),
      },
      {
        id: "material",
        accessorFn: (row) => row.raw_materials?.name ?? "",
        header: "Material",
        cell: ({ row }) => row.original.raw_materials?.name ?? `#${row.original.material_id}`,
      },
      {
        accessorKey: "type",
        header: "Type",
        cell: ({ row }) => (
          <span
            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
              MOVEMENT_TYPE_STYLES[row.original.type] ??
              "bg-stone-100 text-stone-800"
            }`}
          >
            {MOVEMENT_TYPE_LABELS[row.original.type] ?? row.original.type}
          </span>
        ),
      },
      {
        accessorKey: "qty",
        header: "Qty",
        cell: ({ row }) => {
          const unit = row.original.raw_materials?.unit ?? "";
          const positive = row.original.qty > 0;
          return (
            <span
              className={
                positive
                  ? "font-semibold text-emerald-700"
                  : "font-semibold text-red-700"
              }
            >
              {positive ? "+" : ""}
              {formatQty(row.original.qty)} {unit}
            </span>
          );
        },
      },
      {
        accessorKey: "reason",
        header: "Reason / Source",
        cell: ({ row }) =>
          row.original.reason || row.original.source_table || "—",
      },
      {
        accessorKey: "user_id",
        header: "User ID",
        cell: ({ row }) => (
          <span
            title={row.original.user_id}
            className="font-mono text-xs text-stone-600"
          >
            {row.original.user_id}
          </span>
        ),
      },
    ],
    [],
  );

  if (!hasAccess) {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-700" />
        <h2 className="mt-3 text-base font-semibold text-stone-900">
          Access Restricted
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Raw materials, suppliers, purchases, and stock adjustments are only
          accessible to Owner and Accountant roles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-900">
            Raw Materials & Stock
          </h2>
          <p className="text-sm text-stone-500">
            Manage raw materials, suppliers, purchases, adjustments, and the
            immutable stock ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "materials" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setAdjustMaterialId(null);
                  setAdjustDialogOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Adjust Stock
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpeningMaterialId(null);
                  setOpeningDialogOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                <PackageCheck className="h-4 w-4" />
                Opening Stock
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingMaterial(null);
                  setRmDialogOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-800"
              >
                <Plus className="h-4 w-4" />
                New Raw Material
              </button>
            </>
          ) : null}

          {activeTab === "suppliers" ? (
            <button
              type="button"
              onClick={() => {
                setEditingSupplier(null);
                setSupplierDialogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-800"
            >
              <Plus className="h-4 w-4" />
              New Supplier
            </button>
          ) : null}

          {activeTab === "purchases" ? (
            <button
              type="button"
              onClick={() => setPurchaseDialogOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-800"
            >
              <Plus className="h-4 w-4" />
              New Purchase
            </button>
          ) : null}
        </div>
      </div>

      {belowReorderCount > 0 ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-950"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>{belowReorderCount}</strong> active raw material
              {belowReorderCount === 1 ? " is" : "s are"} below reorder level.
            </span>
          </div>
          {activeTab === "materials" ? (
            <button
              type="button"
              onClick={() => setBelowReorderOnly((prev) => !prev)}
              className="text-xs font-semibold text-amber-800 hover:underline"
            >
              {belowReorderOnly ? "Show all materials" : "Filter below reorder"}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Stock sections"
        className="flex flex-wrap gap-1 border-b border-stone-200"
      >
        {(
          [
            {
              id: "materials",
              label: "Raw Materials",
              icon: ArrowDownUp,
            },
            {
              id: "suppliers",
              label: "Suppliers",
              icon: Truck,
            },
            {
              id: "purchases",
              label: "Purchases",
              icon: ShoppingCart,
            },
            {
              id: "movements",
              label: "Movement History",
              icon: History,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={
                selected
                  ? "inline-flex items-center gap-2 border-b-2 border-amber-700 px-4 py-2.5 text-sm font-semibold text-amber-800"
                  : "inline-flex items-center gap-2 border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-stone-600 hover:text-stone-900"
              }
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Raw Materials */}
      {activeTab === "materials" ? (
        <div className="space-y-3">
          {materialsQuery.isLoading ? (
            <LoadingState label="Loading raw materials..." />
          ) : materialsQuery.isError ? (
            <ErrorState
              message={materialsQuery.error.message}
              onRetry={() => void materialsQuery.refetch()}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-4 rounded-lg border border-stone-200 bg-white p-3">
                <div>
                  <label
                    htmlFor="rm-status-filter"
                    className="block text-xs font-medium text-stone-600"
                  >
                    Status
                  </label>
                  <select
                    id="rm-status-filter"
                    value={materialStatusFilter}
                    onChange={(e) =>
                      setMaterialStatusFilter(
                        e.target.value as "active" | "inactive" | "all",
                      )
                    }
                    className="mt-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="active">Active only</option>
                    <option value="inactive">Inactive only</option>
                    <option value="all">All statuses</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 pb-1 text-sm text-stone-700">
                  <input
                    type="checkbox"
                    checked={belowReorderOnly}
                    onChange={(e) => setBelowReorderOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
                  />
                  Below reorder only
                </label>
              </div>

              <DataTable
                data={filteredMaterials}
                columns={materialColumns}
                searchPlaceholder="Search raw materials..."
                emptyMessage="No raw materials match the current filters."
              />
            </>
          )}
        </div>
      ) : null}

      {/* Tab 2: Suppliers */}
      {activeTab === "suppliers" ? (
        <div className="space-y-3">
          {suppliersQuery.isLoading ? (
            <LoadingState label="Loading suppliers..." />
          ) : suppliersQuery.isError ? (
            <ErrorState
              message={suppliersQuery.error.message}
              onRetry={() => void suppliersQuery.refetch()}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-4 rounded-lg border border-stone-200 bg-white p-3">
                <div>
                  <label
                    htmlFor="supplier-status-filter"
                    className="block text-xs font-medium text-stone-600"
                  >
                    Status
                  </label>
                  <select
                    id="supplier-status-filter"
                    value={supplierStatusFilter}
                    onChange={(e) =>
                      setSupplierStatusFilter(
                        e.target.value as "active" | "inactive" | "all",
                      )
                    }
                    className="mt-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="active">Active only</option>
                    <option value="inactive">Inactive only</option>
                    <option value="all">All statuses</option>
                  </select>
                </div>
              </div>

              <DataTable
                data={filteredSuppliers}
                columns={supplierColumns}
                searchPlaceholder="Search suppliers by name, phone, GSTIN..."
                emptyMessage="No suppliers match the current filters."
              />
            </>
          )}
        </div>
      ) : null}

      {/* Tab 3: Purchases */}
      {activeTab === "purchases" ? (
        <div className="space-y-4">
          {purchasesQuery.isLoading ? (
            <LoadingState label="Loading purchases..." />
          ) : purchasesQuery.isError ? (
            <ErrorState
              message={purchasesQuery.error.message}
              onRetry={() => void purchasesQuery.refetch()}
            />
          ) : (
            <>
              <DataTable
                data={purchases}
                columns={purchaseColumns}
                searchPlaceholder="Search by bill no or supplier..."
                emptyMessage="No purchases recorded yet."
              />

              {activePurchaseView ? (
                <div className="rounded-lg border border-stone-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
                    <div>
                      <h3 className="text-base font-semibold text-stone-900">
                        Bill #{activePurchaseView.bill_no} —{" "}
                        {activePurchaseView.suppliers?.name ?? "Supplier"}
                      </h3>
                      <p className="text-xs text-stone-500">
                        Purchase Date:{" "}
                        {formatDateIN(activePurchaseView.purchase_date)} ·
                        Recorded:{" "}
                        {formatDateTimeIN(activePurchaseView.created_at)}
                      </p>
                      {activePurchaseView.notes ? (
                        <p className="mt-1 text-xs text-stone-600">
                          Notes: {activePurchaseView.notes}
                        </p>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-stone-500">Bill Total</p>
                      <p className="text-lg font-bold text-stone-900">
                        {formatINR(activePurchaseView.total)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                      <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                        <tr>
                          <th className="px-3 py-2">Material</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Rate</th>
                          <th className="px-3 py-2 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {(activePurchaseView.purchase_items ?? []).map(
                          (item) => {
                            const lineTotal =
                              item.line_total ??
                              computeLineTotal(item.qty, item.rate);
                            return (
                              <tr key={item.id}>
                                <td className="px-3 py-2 text-stone-900">
                                  {item.raw_materials?.name ??
                                    `#${item.material_id}`}
                                </td>
                                <td className="px-3 py-2 text-right text-stone-700">
                                  {formatQty(item.qty)}{" "}
                                  {item.raw_materials?.unit ?? ""}
                                </td>
                                <td className="px-3 py-2 text-right text-stone-700">
                                  {formatINR(item.rate)}
                                </td>
                                <td className="px-3 py-2 text-right font-medium text-stone-900">
                                  {formatINR(lineTotal)}
                                </td>
                              </tr>
                            );
                          },
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* Tab 4: Movement History */}
      {activeTab === "movements" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3">
            <div>
              <label
                htmlFor="movement-material-filter"
                className="block text-xs font-medium text-stone-600"
              >
                Filter by Raw Material
              </label>
              <select
                id="movement-material-filter"
                value={movementMaterialId ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setMovementMaterialId(val === "" ? null : Number(val));
                }}
                className="mt-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="">All raw materials</option>
                {materials.map((m) => (
                  <option key={m.material_id} value={m.material_id}>
                    {m.name} ({m.unit})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-stone-500">
              Read-only immutable ledger. Corrections are recorded via Adjust
              Stock.
            </p>
          </div>

          {movementsQuery.isLoading ? (
            <LoadingState label="Loading movement history..." />
          ) : movementsQuery.isError ? (
            <ErrorState
              message={movementsQuery.error.message}
              onRetry={() => void movementsQuery.refetch()}
            />
          ) : (
            <DataTable
              data={movements}
              columns={movementColumns}
              searchPlaceholder="Search movements by material, type, reason..."
              emptyMessage="No stock movements recorded yet."
            />
          )}
        </div>
      ) : null}

      {/* Dialogs */}
      <RawMaterialFormDialog
        open={rmDialogOpen}
        onClose={() => {
          setRmDialogOpen(false);
          setEditingMaterial(null);
        }}
        material={editingMaterial}
        onSubmitValues={handleMaterialFormSubmit}
        submitting={
          createRawMaterial.isPending || updateRawMaterial.isPending
        }
      />

      <ConfirmDialog
        open={Boolean(rmStatusTarget)}
        onClose={() => setRmStatusTarget(null)}
        onConfirm={async () => {
          if (!rmStatusTarget) return;
          try {
            await setRawMaterialActive.mutateAsync({
              id: rmStatusTarget.material_id,
              active: !rmStatusTarget.active,
            });
            setRmStatusTarget(null);
          } catch {
            // Toast shown by hook
          }
        }}
        title={
          rmStatusTarget?.active
            ? "Deactivate raw material?"
            : "Reactivate raw material?"
        }
        description={
          rmStatusTarget?.active
            ? `Deactivating ${rmStatusTarget.name} preserves all movement history while hiding it from new entries.`
            : `Reactivating ${rmStatusTarget?.name ?? ""} makes this raw material available again.`
        }
        confirmLabel={rmStatusTarget?.active ? "Deactivate" : "Reactivate"}
        variant={rmStatusTarget?.active ? "danger" : "default"}
        loading={setRawMaterialActive.isPending}
      />

      <SupplierFormDialog
        open={supplierDialogOpen}
        onClose={() => {
          setSupplierDialogOpen(false);
          setEditingSupplier(null);
        }}
        supplier={editingSupplier}
        onSubmitValues={handleSupplierFormSubmit}
        submitting={createSupplier.isPending || updateSupplier.isPending}
      />

      <ConfirmDialog
        open={Boolean(supplierStatusTarget)}
        onClose={() => setSupplierStatusTarget(null)}
        onConfirm={async () => {
          if (!supplierStatusTarget) return;
          try {
            await setSupplierActive.mutateAsync({
              id: supplierStatusTarget.id,
              active: !supplierStatusTarget.active,
            });
            setSupplierStatusTarget(null);
          } catch {
            // Toast shown by hook
          }
        }}
        title={
          supplierStatusTarget?.active
            ? "Deactivate supplier?"
            : "Reactivate supplier?"
        }
        description={
          supplierStatusTarget?.active
            ? `Deactivating ${supplierStatusTarget.name} keeps all past purchase records intact.`
            : `Reactivating ${supplierStatusTarget?.name ?? ""} makes this supplier available for new purchases.`
        }
        confirmLabel={
          supplierStatusTarget?.active ? "Deactivate" : "Reactivate"
        }
        variant={supplierStatusTarget?.active ? "danger" : "default"}
        loading={setSupplierActive.isPending}
      />

      <PurchaseEntryDialog
        open={purchaseDialogOpen}
        onClose={() => setPurchaseDialogOpen(false)}
        suppliers={suppliers}
        materials={materials}
        onSubmitValues={handlePurchaseSubmit}
        submitting={createPurchase.isPending}
      />

      <StockAdjustDialog
        open={adjustDialogOpen}
        onClose={() => {
          setAdjustDialogOpen(false);
          setAdjustMaterialId(null);
        }}
        materials={materials}
        initialMaterialId={adjustMaterialId}
        onSubmitValues={handleAdjustSubmit}
        submitting={adjustStock.isPending}
      />

      <OpeningStockDialog
        open={openingDialogOpen}
        onClose={() => {
          setOpeningDialogOpen(false);
          setOpeningMaterialId(null);
        }}
        materials={materials}
        initialMaterialId={openingMaterialId}
        onSubmitValues={handleOpeningSubmit}
        submitting={setOpeningStock.isPending}
      />
    </div>
  );
}
