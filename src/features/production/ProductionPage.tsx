import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Eye,
  Factory,
  Package,
  Plus,
  Recycle,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "../../app/auth";
import { DataTable } from "../../components/DataTable";
import { ErrorState } from "../../components/ErrorState";
import { FormDialog } from "../../components/FormDialog";
import { LoadingState } from "../../components/LoadingState";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import { BatchEntryDialog } from "./BatchEntryDialog";
import { CloseDayStockDialog } from "./CloseDayStockDialog";
import type {
  FinishedGoodsStockRow,
  ProductionBatchWithDetails,
  RecordBatchResult,
  RecycledStockRow,
  WastageReportRow,
} from "./api";
import {
  useActiveRecipes,
  useCreateProductionPlan,
  useDailyOrderSummary,
  useFinishedGoodsStock,
  useProductionBatches,
  useProductionPlan,
  useProductionPlanItems,
  useProductionProducts,
  useRawMaterialStock,
  useRecordBatch,
  useRecycleStock,
  useRecycledStock,
  useUnclosedPreviousPlans,
  useUpdateProductionPlanItem,
  useWastageReport,
} from "./hooks";
import {
  formatQty,
  PlanItemSchema,
  type CloseDayRecycleFormValues,
  type RecordBatchFormValues,
} from "./schemas";

type ProductionTab = "plan" | "batches" | "finished-goods";

interface PlanItemRowView {
  product_id: number;
  product_name: string;
  recyclable: boolean;
  ordered_qty: number;
  planned_qty: number;
  in_plan: boolean;
}

export function ProductionPage() {
  const { profile } = useAuth();
  const hasAccess =
    profile?.role === "owner" || profile?.role === "accountant";

  const today = todayIST();
  const [activeTab, setActiveTab] = useState<ProductionTab>("plan");
  const [planDate, setPlanDate] = useState<string>(today);
  const [draftPlannedQtys, setDraftPlannedQtys] = useState<
    Record<number, string>
  >({});
  const [planItemError, setPlanItemError] = useState<string | null>(null);
  const [addProductId, setAddProductId] = useState<number>(0);

  // Dialogs & transient state
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [batchDefaultProductId, setBatchDefaultProductId] = useState<
    number | undefined
  >(undefined);
  const [batchDefaultDate, setBatchDefaultDate] = useState<string | undefined>(
    undefined,
  );
  const [lastRecordedBatch, setLastRecordedBatch] =
    useState<RecordBatchResult | null>(null);
  const [inspectedBatch, setInspectedBatch] =
    useState<ProductionBatchWithDetails | null>(null);

  const [closeDayDialogOpen, setCloseDayDialogOpen] = useState(false);
  const [closeDayDefaultDate, setCloseDayDefaultDate] = useState<
    string | undefined
  >(undefined);

  // Queries
  const productsQuery = useProductionProducts(hasAccess);
  const recipesQuery = useActiveRecipes(hasAccess);
  const dailyOrdersQuery = useDailyOrderSummary(planDate, hasAccess);
  const planQuery = useProductionPlan(planDate, hasAccess);
  const unclosedPlansQuery = useUnclosedPreviousPlans(today, hasAccess);
  const planId = planQuery.data?.id ?? null;
  const planItemsQuery = useProductionPlanItems(planId, hasAccess);
  const batchesQuery = useProductionBatches(hasAccess);
  const finishedGoodsQuery = useFinishedGoodsStock(hasAccess);
  const rawMaterialStockQuery = useRawMaterialStock(hasAccess);
  const recycledStockQuery = useRecycledStock(hasAccess);
  const wastageReportQuery = useWastageReport(hasAccess);

  // Mutations
  const createPlan = useCreateProductionPlan();
  const updatePlanItem = useUpdateProductionPlanItem(planId ?? 0);
  const recordBatch = useRecordBatch();
  const recycleStock = useRecycleStock();

  const products = useMemo(
    () => productsQuery.data ?? [],
    [productsQuery.data],
  );
  const recipes = useMemo(() => recipesQuery.data ?? [], [recipesQuery.data]);
  const dailyOrders = useMemo(
    () => dailyOrdersQuery.data ?? [],
    [dailyOrdersQuery.data],
  );
  const planItems = useMemo(
    () => planItemsQuery.data ?? [],
    [planItemsQuery.data],
  );
  const batches = useMemo(() => batchesQuery.data ?? [], [batchesQuery.data]);
  const finishedGoodsStock = useMemo(
    () => finishedGoodsQuery.data ?? [],
    [finishedGoodsQuery.data],
  );
  const rawMaterialStock = useMemo(
    () => rawMaterialStockQuery.data ?? [],
    [rawMaterialStockQuery.data],
  );
  const recycledStock = useMemo(
    () => recycledStockQuery.data ?? [],
    [recycledStockQuery.data],
  );
  const wastageReport = useMemo(
    () => wastageReportQuery.data ?? [],
    [wastageReportQuery.data],
  );
  const unclosedPreviousPlans = useMemo(
    () => unclosedPlansQuery.data ?? [],
    [unclosedPlansQuery.data],
  );

  // Unclosed previous day recyclable stock reminder (D-04)
  const recyclableStockOnHand = useMemo(
    () => finishedGoodsStock.filter((p) => p.recyclable && p.stock_qty > 0),
    [finishedGoodsStock],
  );
  const latestUnclosedPlan = unclosedPreviousPlans[0] ?? null;
  const showUnclosedReminder =
    latestUnclosedPlan !== null && recyclableStockOnHand.length > 0;

  // Aggregate daily orders by product for comparison with plan
  const orderedTotalsByProduct = useMemo(() => {
    const map = new Map<
      number,
      { product_name: string; total_qty: number; routes: string[] }
    >();
    for (const row of dailyOrders) {
      const existing = map.get(row.product_id);
      const routeLabel = row.route_name
        ? `${row.route_name}: ${row.total_qty}`
        : `Direct: ${row.total_qty}`;
      if (existing) {
        existing.total_qty += row.total_qty;
        existing.routes.push(routeLabel);
      } else {
        map.set(row.product_id, {
          product_name: row.product_name,
          total_qty: row.total_qty,
          routes: [routeLabel],
        });
      }
    }
    return map;
  }, [dailyOrders]);

  // Combined plan rows
  const planRows = useMemo<PlanItemRowView[]>(() => {
    const map = new Map<number, PlanItemRowView>();

    for (const item of planItems) {
      const orderInfo = orderedTotalsByProduct.get(item.product_id);
      map.set(item.product_id, {
        product_id: item.product_id,
        product_name:
          item.products?.name ??
          orderInfo?.product_name ??
          `Product #${item.product_id}`,
        recyclable: Boolean(item.products?.recyclable),
        ordered_qty: orderInfo?.total_qty ?? item.ordered_qty,
        planned_qty: item.planned_qty,
        in_plan: true,
      });
    }

    for (const [productId, orderInfo] of orderedTotalsByProduct.entries()) {
      if (!map.has(productId)) {
        const product = products.find((p) => p.id === productId);
        map.set(productId, {
          product_id: productId,
          product_name: product?.name ?? orderInfo.product_name,
          recyclable: Boolean(product?.recyclable),
          ordered_qty: orderInfo.total_qty,
          planned_qty: orderInfo.total_qty,
          in_plan: false,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.product_name.localeCompare(b.product_name),
    );
  }, [planItems, orderedTotalsByProduct, products]);

  const unaddedActiveProducts = useMemo(() => {
    const existingIds = new Set(planRows.map((r) => r.product_id));
    return products.filter((p) => p.active && !existingIds.has(p.id));
  }, [products, planRows]);

  // Latest expiry date per product from production batches (D-01)
  const latestExpiryByProduct = useMemo(() => {
    const map = new Map<number, { batch_no: string; expiry_date: string }>();
    for (const batch of batches) {
      if (!map.has(batch.product_id)) {
        map.set(batch.product_id, {
          batch_no: batch.batch_no,
          expiry_date: batch.expiry_date,
        });
      }
    }
    return map;
  }, [batches]);

  const openBatchDialog = (productId?: number, date?: string) => {
    setBatchDefaultProductId(productId);
    setBatchDefaultDate(date ?? today);
    setBatchDialogOpen(true);
  };

  const openCloseDayDialog = (entryDate?: string) => {
    setCloseDayDefaultDate(entryDate ?? latestUnclosedPlan?.plan_date ?? today);
    setCloseDayDialogOpen(true);
  };

  const handleSavePlannedQty = async (row: PlanItemRowView) => {
    if (!planId) return;
    setPlanItemError(null);
    const rawValue =
      draftPlannedQtys[row.product_id] ?? String(row.planned_qty);
    const parsed = PlanItemSchema.safeParse({
      plan_id: planId,
      product_id: row.product_id,
      planned_qty: rawValue,
    });
    if (!parsed.success) {
      setPlanItemError(
        parsed.error.issues[0]?.message ?? "Enter a valid planned quantity.",
      );
      return;
    }
    try {
      await updatePlanItem.mutateAsync(parsed.data);
      setDraftPlannedQtys((prev) => {
        const next = { ...prev };
        delete next[row.product_id];
        return next;
      });
    } catch {
      // Error toast displayed by mutation hook
    }
  };

  const handleAddProductToPlan = async () => {
    if (!planId || !addProductId) return;
    setPlanItemError(null);
    const parsed = PlanItemSchema.safeParse({
      plan_id: planId,
      product_id: addProductId,
      planned_qty: 0,
    });
    if (!parsed.success) {
      setPlanItemError(parsed.error.issues[0]?.message ?? "Select a product.");
      return;
    }
    try {
      await updatePlanItem.mutateAsync(parsed.data);
      setAddProductId(0);
    } catch {
      // Error toast displayed by mutation hook
    }
  };

  const handleRecordBatchSubmit = async (
    values: RecordBatchFormValues,
    clientRequestId: string,
  ): Promise<RecordBatchResult> => {
    const result = await recordBatch.mutateAsync({ values, clientRequestId });
    setLastRecordedBatch(result);
    return result;
  };

  const handleCloseDaySubmit = async (
    values: CloseDayRecycleFormValues,
    clientRequestId: string,
  ) => {
    await recycleStock.mutateAsync({ values, clientRequestId });
    setCloseDayDialogOpen(false);
  };

  const batchColumns = useMemo<ColumnDef<ProductionBatchWithDetails, unknown>[]>(
    () => [
      {
        accessorKey: "batch_no",
        header: "Batch No",
        cell: ({ row }) => {
          const hasOverride = (row.original.batch_materials ?? []).some(
            (m) => m.is_overridden,
          );
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-semibold text-stone-900">
                {row.original.batch_no}
              </span>
              {hasOverride ? (
                <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                  Overridden
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "product_name",
        header: "Product",
        accessorFn: (row) => row.products?.name ?? `Product #${row.product_id}`,
        cell: ({ row }) => (
          <span className="font-medium text-stone-900">
            {row.original.products?.name ?? `Product #${row.original.product_id}`}
          </span>
        ),
      },
      {
        accessorKey: "production_date",
        header: "Production Date",
        cell: ({ row }) => formatDateIN(row.original.production_date),
      },
      {
        accessorKey: "expiry_date",
        header: "Expiry Date",
        cell: ({ row }) => formatDateIN(row.original.expiry_date),
      },
      {
        accessorKey: "qty_produced",
        header: "Qty Produced",
        cell: ({ row }) => (
          <span className="font-semibold text-stone-900">
            {row.original.qty_produced} pcs
          </span>
        ),
      },
      {
        accessorKey: "wastage_qty",
        header: "Wastage",
        cell: ({ row }) =>
          row.original.wastage_qty > 0 ? (
            <div>
              <span className="font-medium text-red-700">
                {row.original.wastage_qty} pcs
              </span>
              {row.original.wastage_reason ? (
                <p className="text-xs text-stone-500">
                  {row.original.wastage_reason}
                </p>
              ) : null}
            </div>
          ) : (
            <span className="text-stone-400">—</span>
          ),
      },
      {
        accessorKey: "recycled_used",
        header: "Recycled Used",
        cell: ({ row }) =>
          row.original.recycled_used > 0 ? (
            <span>{formatQty(row.original.recycled_used)}</span>
          ) : (
            <span className="text-stone-400">—</span>
          ),
      },
      {
        id: "actions",
        header: "Materials",
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setInspectedBatch(row.original)}
            className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <Eye className="h-3.5 w-3.5" />
            Materials ({row.original.batch_materials?.length ?? 0})
          </button>
        ),
      },
    ],
    [],
  );

  const finishedGoodsColumns = useMemo<
    ColumnDef<FinishedGoodsStockRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "name",
        header: "Product",
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-stone-900">
              {row.original.name}
            </span>
            {row.original.recyclable ? (
              <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                Recyclable
              </span>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "shelf_life_days",
        header: "Shelf Life",
        cell: ({ row }) => `${row.original.shelf_life_days} days`,
      },
      {
        accessorKey: "stock_qty",
        header: "Stock on Hand",
        cell: ({ row }) => (
          <span
            className={
              row.original.stock_qty < 0
                ? "font-semibold text-red-700"
                : "font-semibold text-stone-900"
            }
          >
            {row.original.stock_qty} pcs
          </span>
        ),
      },
      {
        id: "latest_expiry",
        header: "Latest Batch Expiry",
        enableSorting: false,
        cell: ({ row }) => {
          const latest = latestExpiryByProduct.get(row.original.product_id);
          return latest ? (
            <div>
              <span className="font-medium text-stone-800">
                {formatDateIN(latest.expiry_date)}
              </span>
              <p className="font-mono text-xs text-stone-500">
                {latest.batch_no}
              </p>
            </div>
          ) : (
            <span className="text-stone-400">No batches</span>
          );
        },
      },
    ],
    [latestExpiryByProduct],
  );

  const recycledColumns = useMemo<ColumnDef<RecycledStockRow, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Recyclable Product",
        cell: ({ row }) => (
          <span className="font-medium text-stone-900">
            {row.original.name}
          </span>
        ),
      },
      {
        accessorKey: "stock_qty",
        header: "Usable Recycled Stock",
        cell: ({ row }) => (
          <span className="font-semibold text-emerald-800">
            {formatQty(row.original.stock_qty)}
          </span>
        ),
      },
    ],
    [],
  );

  const wastageColumns = useMemo<ColumnDef<WastageReportRow, unknown>[]>(
    () => [
      {
        accessorKey: "report_date",
        header: "Date",
        cell: ({ row }) => formatDateIN(row.original.report_date),
      },
      {
        accessorKey: "product_name",
        header: "Product",
        cell: ({ row }) => (
          <span className="font-medium text-stone-900">
            {row.original.product_name}
          </span>
        ),
      },
      {
        accessorKey: "wastage_qty",
        header: "Wastage Qty",
        cell: ({ row }) => `${formatQty(row.original.wastage_qty)} pcs`,
      },
      {
        accessorKey: "wastage_value",
        header: "Wastage Value",
        cell: ({ row }) => formatINR(row.original.wastage_value),
      },
      {
        accessorKey: "recycle_loss_qty",
        header: "Recycle Loss Qty",
        cell: ({ row }) => `${formatQty(row.original.recycle_loss_qty)} pcs`,
      },
      {
        accessorKey: "recycle_loss_value",
        header: "Damaged Expense",
        cell: ({ row }) => formatINR(row.original.recycle_loss_value),
      },
      {
        accessorKey: "total_loss_value",
        header: "Total Loss Value",
        cell: ({ row }) => (
          <span className="font-semibold text-red-700">
            {formatINR(row.original.total_loss_value)}
          </span>
        ),
      },
    ],
    [],
  );

  if (!hasAccess) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <h1 className="text-base font-semibold">Access Restricted</h1>
            <p className="mt-1 text-sm text-amber-900">
              Production planning, batch recording, and day-end recycling are
              accessible to Owner and Accountant roles only.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const initialLoading =
    productsQuery.isLoading ||
    recipesQuery.isLoading ||
    finishedGoodsQuery.isLoading ||
    rawMaterialStockQuery.isLoading;

  const primaryError =
    productsQuery.error ??
    recipesQuery.error ??
    finishedGoodsQuery.error ??
    rawMaterialStockQuery.error;

  if (initialLoading) {
    return <LoadingState label="Loading production workspace..." />;
  }

  if (primaryError) {
    return (
      <ErrorState
        message={
          primaryError instanceof Error
            ? primaryError.message
            : "Could not load production data."
        }
        onRetry={() => {
          void productsQuery.refetch();
          void recipesQuery.refetch();
          void finishedGoodsQuery.refetch();
          void rawMaterialStockQuery.refetch();
        }}
      />
    );
  }

  const recyclableStockRows = recycledStock.filter((r) => r.recyclable);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">
            Production &amp; Recycling
          </h1>
          <p className="mt-0.5 text-sm text-stone-600">
            Daily production plans, batch consumption with recipe auto-fill,
            finished goods stock, and day-end recycling.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openCloseDayDialog()}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            <Recycle className="h-4 w-4 text-emerald-700" />
            Close Day Stock
          </button>
          <button
            type="button"
            onClick={() => openBatchDialog()}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-800"
          >
            <Plus className="h-4 w-4" />
            Record Batch
          </button>
        </div>
      </div>

      {/* Previous Day Unclosed Recyclable Stock Reminder Banner (D-04) */}
      {showUnclosedReminder ? (
        <div
          role="status"
          data-testid="unclosed-day-reminder"
          className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="text-sm">
              <p className="font-semibold">
                Previous day stock not closed (
                {formatDateIN(latestUnclosedPlan.plan_date)})
              </p>
              <p className="mt-0.5 text-xs text-amber-900">
                Unsold recyclable finished goods on hand:{" "}
                {recyclableStockOnHand
                  .map((p) => `${p.name} (${p.stock_qty} pcs)`)
                  .join(", ")}
                . Close day stock to move unsold pieces into recycled stock.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openCloseDayDialog(latestUnclosedPlan.plan_date)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            <Recycle className="h-3.5 w-3.5" />
            Close {formatDateIN(latestUnclosedPlan.plan_date)} Stock
          </button>
        </div>
      ) : null}

      {/* Immediate Raw Material Remaining Banner after Batch Save (PRO-3) */}
      {lastRecordedBatch ? (
        <div
          data-testid="last-batch-remaining-banner"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div>
                <p className="text-sm font-semibold">
                  Batch {lastRecordedBatch.batch_no} saved · Expiry:{" "}
                  {formatDateIN(lastRecordedBatch.expiry_date)}
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Raw material remaining immediately after batch:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastRecordedBatch(null)}
              className="text-xs font-medium text-emerald-800 underline hover:text-emerald-950"
            >
              Dismiss
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {lastRecordedBatch.remaining_materials.map((mat) => (
              <span
                key={mat.material_id}
                className={
                  mat.stock_qty < 0
                    ? "inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800"
                    : "inline-flex items-center rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-900"
                }
              >
                {mat.name}: {formatQty(mat.stock_qty)} {mat.unit}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Tabs */}
      <div className="border-b border-stone-200">
        <nav className="-mb-px flex flex-wrap gap-2" aria-label="Production tabs">
          <button
            type="button"
            onClick={() => setActiveTab("plan")}
            className={
              activeTab === "plan"
                ? "inline-flex items-center gap-2 border-b-2 border-amber-700 px-3 py-2.5 text-sm font-semibold text-amber-800"
                : "inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-stone-600 hover:border-stone-300 hover:text-stone-900"
            }
          >
            <ClipboardList className="h-4 w-4" />
            Daily Production Plan
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("batches")}
            className={
              activeTab === "batches"
                ? "inline-flex items-center gap-2 border-b-2 border-amber-700 px-3 py-2.5 text-sm font-semibold text-amber-800"
                : "inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-stone-600 hover:border-stone-300 hover:text-stone-900"
            }
          >
            <Factory className="h-4 w-4" />
            Batch Entry &amp; Batches ({batches.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("finished-goods")}
            className={
              activeTab === "finished-goods"
                ? "inline-flex items-center gap-2 border-b-2 border-amber-700 px-3 py-2.5 text-sm font-semibold text-amber-800"
                : "inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-stone-600 hover:border-stone-300 hover:text-stone-900"
            }
          >
            <Package className="h-4 w-4" />
            Finished Goods &amp; Close Day Stock
          </button>
        </nav>
      </div>

      {/* Tab 1: Daily Production Plan */}
      {activeTab === "plan" ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="production-plan-date"
                  className="block text-xs font-semibold tracking-wide text-stone-600 uppercase"
                >
                  Production / Delivery Date
                </label>
                <div className="relative mt-1">
                  <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    id="production-plan-date"
                    type="date"
                    value={planDate}
                    onChange={(e) => {
                      setPlanDate(e.target.value);
                      setDraftPlannedQtys({});
                      setPlanItemError(null);
                    }}
                    className="rounded-md border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pb-1">
                {planQuery.data ? (
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                    Plan Created ({formatDateIN(planQuery.data.plan_date)})
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700">
                    No Plan Created Yet
                  </span>
                )}
                {planQuery.data?.day_closed_at ? (
                  <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-800">
                    Day Closed
                  </span>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => createPlan.mutate(planDate)}
              disabled={createPlan.isPending || !planDate}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
            >
              <RefreshCw
                className={
                  createPlan.isPending ? "h-4 w-4 animate-spin" : "h-4 w-4"
                }
              />
              {planQuery.data
                ? "Sync Orders to Plan"
                : "Create Production Plan"}
            </button>
          </div>

          {planItemError ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {planItemError}
            </div>
          ) : null}

          {/* Order Summary vs Plan Items */}
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Route Breakdown (Orders)</th>
                  <th className="px-4 py-3 text-right">Ordered Qty</th>
                  <th className="px-4 py-3 text-right">Planned Qty</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {planRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-stone-500"
                    >
                      No orders or planned items for {formatDateIN(planDate)}.
                      Create a plan to add products manually.
                    </td>
                  </tr>
                ) : (
                  planRows.map((row) => {
                    const orderInfo = orderedTotalsByProduct.get(
                      row.product_id,
                    );
                    const draftValue =
                      draftPlannedQtys[row.product_id] ??
                      String(row.planned_qty);
                    const isDirty =
                      Object.prototype.hasOwnProperty.call(
                        draftPlannedQtys,
                        row.product_id,
                      ) && Number(draftValue) !== row.planned_qty;

                    return (
                      <tr key={row.product_id} className="bg-white">
                        <td className="px-4 py-3 font-medium text-stone-900">
                          {row.product_name}
                        </td>
                        <td className="px-4 py-3 text-xs text-stone-600">
                          {orderInfo?.routes.length
                            ? orderInfo.routes.join(" · ")
                            : "No active orders"}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-stone-800">
                          {row.ordered_qty} pcs
                        </td>
                        <td className="px-4 py-3 text-right">
                          {planId ? (
                            <div className="inline-flex items-center justify-end gap-2">
                              <input
                                type="number"
                                min={0}
                                step={1}
                                aria-label={`Planned qty for ${row.product_name}`}
                                value={draftValue}
                                onChange={(e) =>
                                  setDraftPlannedQtys((prev) => ({
                                    ...prev,
                                    [row.product_id]: e.target.value,
                                  }))
                                }
                                className="w-24 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-right text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSavePlannedQty(row)}
                                disabled={
                                  updatePlanItem.isPending ||
                                  (!isDirty && row.in_plan)
                                }
                                className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <span className="text-stone-500">
                              {row.planned_qty} pcs (unsynced)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              openBatchDialog(row.product_id, planDate)
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-200"
                          >
                            <Factory className="h-3.5 w-3.5" />
                            Record Batch
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {planId && unaddedActiveProducts.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
              <label
                htmlFor="add-plan-product"
                className="text-xs font-medium text-stone-700"
              >
                Add product to plan:
              </label>
              <select
                id="add-plan-product"
                value={addProductId}
                onChange={(e) => setAddProductId(Number(e.target.value))}
                className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
              >
                <option value={0}>Select product...</option>
                {unaddedActiveProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddProductToPlan}
                disabled={!addProductId || updatePlanItem.isPending}
                className="rounded-md bg-stone-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-900 disabled:opacity-40"
              >
                Add to Plan
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Tab 2: Batch Entry & Batches */}
      {activeTab === "batches" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                Recent Production Batches
              </h2>
              <p className="text-xs text-stone-500">
                Tracks batch number, production date, expiry date, raw material
                overrides, and wastage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openBatchDialog()}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-800"
            >
              <Plus className="h-4 w-4" />
              Record Batch
            </button>
          </div>

          {batchesQuery.isLoading ? (
            <LoadingState label="Loading batches..." />
          ) : batchesQuery.error ? (
            <ErrorState
              message={
                batchesQuery.error instanceof Error
                  ? batchesQuery.error.message
                  : "Could not load batches."
              }
              onRetry={() => void batchesQuery.refetch()}
            />
          ) : (
            <DataTable
              data={batches}
              columns={batchColumns}
              searchPlaceholder="Search batch no or product..."
              emptyMessage="No production batches recorded yet."
            />
          )}
        </div>
      ) : null}

      {/* Tab 3: Finished Goods & Close Day Stock */}
      {activeTab === "finished-goods" ? (
        <div className="space-y-6">
          {/* Finished Goods Stock */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-stone-900">
                  Finished Goods Stock &amp; Expiry Dates
                </h2>
                <p className="text-xs text-stone-500">
                  Derived from production outputs, deliveries, POS sales, and
                  day-end recycling.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCloseDayDialog()}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-800"
              >
                <Recycle className="h-4 w-4" />
                Close Day Stock
              </button>
            </div>

            <DataTable
              data={finishedGoodsStock}
              columns={finishedGoodsColumns}
              searchPlaceholder="Search finished goods..."
              emptyMessage="No finished goods found."
            />
          </section>

          {/* Recycled Stock */}
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                Recycled Stock Available
              </h2>
              <p className="text-xs text-stone-500">
                Usable recycled dough/stock from delivery returns and closed
                day stock (recyclable products only).
              </p>
            </div>
            <DataTable
              data={recyclableStockRows}
              columns={recycledColumns}
              searchPlaceholder="Search recyclable products..."
              emptyMessage="No recyclable products found."
            />
          </section>

          {/* Wastage & Recycle Loss Report */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-red-600" />
              <div>
                <h2 className="text-base font-semibold text-stone-900">
                  Wastage &amp; Recycle Loss Report
                </h2>
                <p className="text-xs text-stone-500">
                  Valued at recipe cost using latest raw material purchase
                  rates.
                </p>
              </div>
            </div>
            {wastageReportQuery.isLoading ? (
              <LoadingState label="Loading wastage report..." />
            ) : wastageReportQuery.error ? (
              <ErrorState
                message={
                  wastageReportQuery.error instanceof Error
                    ? wastageReportQuery.error.message
                    : "Could not load wastage report."
                }
                onRetry={() => void wastageReportQuery.refetch()}
              />
            ) : (
              <DataTable
                data={wastageReport}
                columns={wastageColumns}
                searchPlaceholder="Filter wastage report..."
                emptyMessage="No wastage or recycle loss recorded yet."
              />
            )}
          </section>
        </div>
      ) : null}

      {/* Batch Entry Dialog */}
      <BatchEntryDialog
        open={batchDialogOpen}
        onClose={() => setBatchDialogOpen(false)}
        products={products}
        recipes={recipes}
        rawMaterialStock={rawMaterialStock}
        recycledStock={recycledStock}
        defaultProductId={batchDefaultProductId}
        defaultDate={batchDefaultDate}
        onSubmitValues={handleRecordBatchSubmit}
        submitting={recordBatch.isPending}
      />

      {/* Close Day Stock Dialog */}
      <CloseDayStockDialog
        open={closeDayDialogOpen}
        onClose={() => setCloseDayDialogOpen(false)}
        finishedGoodsStock={finishedGoodsStock}
        defaultEntryDate={closeDayDefaultDate}
        defaultProductId={recyclableStockOnHand[0]?.product_id}
        onSubmitValues={handleCloseDaySubmit}
        submitting={recycleStock.isPending}
      />

      {/* Batch Materials Detail Modal */}
      <FormDialog
        open={inspectedBatch !== null}
        onClose={() => setInspectedBatch(null)}
        title={
          inspectedBatch
            ? `Batch ${inspectedBatch.batch_no} — Materials`
            : "Batch Materials"
        }
        description={
          inspectedBatch
            ? `${inspectedBatch.products?.name ?? "Product"} · Produced ${inspectedBatch.qty_produced} pcs on ${formatDateIN(inspectedBatch.production_date)} (Exp: ${formatDateIN(inspectedBatch.expiry_date)})`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setInspectedBatch(null)}
            className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Close
          </button>
        }
      >
        {inspectedBatch ? (
          <div className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Material</th>
                  <th className="px-3 py-2 text-right">Planned</th>
                  <th className="px-3 py-2 text-right">Used</th>
                  <th className="px-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 bg-white">
                {(inspectedBatch.batch_materials ?? []).map((bm) => (
                  <tr key={bm.id}>
                    <td className="px-3 py-2 font-medium text-stone-900">
                      {bm.raw_materials?.name ?? `Material #${bm.material_id}`}
                    </td>
                    <td className="px-3 py-2 text-right text-stone-600">
                      {formatQty(bm.planned_qty)} {bm.raw_materials?.unit ?? ""}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-stone-900">
                      {formatQty(bm.qty_used)} {bm.raw_materials?.unit ?? ""}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {bm.is_overridden ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                          Overridden
                        </span>
                      ) : (
                        <span className="text-xs text-stone-500">Recipe</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </FormDialog>
    </div>
  );
}
