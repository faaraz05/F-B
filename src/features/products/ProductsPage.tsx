import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Pencil, Plus, Power, Recycle } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { DataTable } from "../../components/DataTable";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { formatINR } from "../../lib/format";
import { ProductFormDialog } from "./ProductFormDialog";
import type { ProductRow } from "./api";
import {
  useCreateProduct,
  useProducts,
  useSetProductActive,
  useUpdateProduct,
} from "./hooks";
import type { ProductFormValues } from "./schemas";

export function ProductsPage() {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";

  const productsQuery = useProducts();
  const createProduct = useCreateProduct();
  const setProductActive = useSetProductActive();

  const [activeFilter, setActiveFilter] = useState<
    "active" | "inactive" | "all"
  >("active");
  const [recyclableFilter, setRecyclableFilter] = useState<
    "all" | "recyclable" | "standard"
  >("all");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [statusTarget, setStatusTarget] = useState<ProductRow | null>(null);

  const updateProduct = useUpdateProduct(editingProduct?.id ?? 0);

  const filteredProducts = useMemo(() => {
    const items = productsQuery.data ?? [];
    return items.filter((item) => {
      if (activeFilter === "active" && !item.active) return false;
      if (activeFilter === "inactive" && item.active) return false;
      if (recyclableFilter === "recyclable" && !item.recyclable) return false;
      if (recyclableFilter === "standard" && item.recyclable) return false;
      return true;
    });
  }, [productsQuery.data, activeFilter, recyclableFilter]);

  const handleFormSubmit = async (values: ProductFormValues) => {
    if (editingProduct) {
      await updateProduct.mutateAsync({
        values,
        previousPrice: editingProduct.price,
      });
    } else {
      await createProduct.mutateAsync(values);
    }
    setDialogOpen(false);
    setEditingProduct(null);
  };

  const columns = useMemo<ColumnDef<ProductRow, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Product",
        cell: ({ row }) => (
          <div>
            <Link
              to={`/products/${row.original.id}`}
              className="font-medium text-amber-800 hover:underline"
            >
              {row.original.name}
            </Link>
            <p className="text-xs text-stone-500">Sold per piece</p>
          </div>
        ),
      },
      {
        accessorKey: "price",
        header: "Current Price",
        cell: ({ row }) => (
          <span className="font-semibold text-stone-900">
            {formatINR(row.original.price)}
          </span>
        ),
      },
      {
        accessorKey: "shelf_life_days",
        header: "Shelf Life",
        cell: ({ row }) =>
          `${row.original.shelf_life_days} ${
            row.original.shelf_life_days === 1 ? "day" : "days"
          }`,
      },
      {
        accessorKey: "recyclable",
        header: "Recyclable",
        cell: ({ row }) =>
          row.original.recyclable ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-medium text-teal-800">
              <Recycle className="h-3 w-3" />
              Recyclable
            </span>
          ) : (
            <span className="inline-flex rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600">
              No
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
            <Link
              to={`/products/${row.original.id}`}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Eye className="h-3.5 w-3.5" />
              View
            </Link>
            {isOwner ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(row.original);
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
    [isOwner],
  );

  if (productsQuery.isLoading) {
    return <LoadingState label="Loading products..." />;
  }

  if (productsQuery.isError) {
    return (
      <ErrorState
        message={productsQuery.error.message}
        onRetry={() => void productsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Products</h2>
          <p className="text-sm text-stone-500">
            Standard price list, shelf life, and recycling rules (pieces only).
          </p>
        </div>
        {isOwner ? (
          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setDialogOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
          >
            <Plus className="h-4 w-4" />
            New Product
          </button>
        ) : null}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-lg border border-stone-200 bg-white p-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="filter-product-active"
            className="block text-xs font-medium text-stone-600"
          >
            Status
          </label>
          <select
            id="filter-product-active"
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

        <div>
          <label
            htmlFor="filter-product-recyclable"
            className="block text-xs font-medium text-stone-600"
          >
            Recyclable
          </label>
          <select
            id="filter-product-recyclable"
            value={recyclableFilter}
            onChange={(e) =>
              setRecyclableFilter(
                e.target.value as "all" | "recyclable" | "standard",
              )
            }
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="all">All products</option>
            <option value="recyclable">Recyclable only</option>
            <option value="standard">Non-recyclable only</option>
          </select>
        </div>
      </div>

      <DataTable
        data={filteredProducts}
        columns={columns}
        searchPlaceholder="Search products..."
        emptyMessage="No products match the current filters."
      />

      {isOwner ? (
        <>
          <ProductFormDialog
            open={dialogOpen}
            onClose={() => {
              setDialogOpen(false);
              setEditingProduct(null);
            }}
            product={editingProduct}
            onSubmitValues={handleFormSubmit}
            submitting={createProduct.isPending || updateProduct.isPending}
          />

          <ConfirmDialog
            open={Boolean(statusTarget)}
            onClose={() => setStatusTarget(null)}
            onConfirm={async () => {
              if (!statusTarget) return;
              await setProductActive.mutateAsync({
                id: statusTarget.id,
                active: !statusTarget.active,
              });
              setStatusTarget(null);
            }}
            title={
              statusTarget?.active
                ? "Deactivate product?"
                : "Reactivate product?"
            }
            description={
              statusTarget?.active
                ? `Deactivating ${statusTarget.name} preserves all historical orders, batches, and price records while hiding it from new sales.`
                : `Reactivating ${statusTarget?.name ?? ""} makes this product available again.`
            }
            confirmLabel={statusTarget?.active ? "Deactivate" : "Reactivate"}
            variant={statusTarget?.active ? "danger" : "default"}
            loading={setProductActive.isPending}
          />
        </>
      ) : null}
    </div>
  );
}
