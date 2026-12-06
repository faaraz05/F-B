import { ArrowLeft, IndianRupee, Pencil, Power, Recycle } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { formatDateIN, formatDateTimeIN, formatINR } from "../../lib/format";
import { ChangePriceDialog } from "./ChangePriceDialog";
import { ProductFormDialog } from "./ProductFormDialog";
import { RecipeEditor } from "./RecipeEditor";
import {
  useChangePrice,
  useProduct,
  useProductPrices,
  useSetProductActive,
  useUpdateProduct,
} from "./hooks";
import type { ChangePriceFormValues, ProductFormValues } from "./schemas";

export function ProductDetailPage() {
  const { id } = useParams();
  const productId = Number(id);
  const { profile } = useAuth();

  const isOwner = profile?.role === "owner";
  const canSeeRecipes =
    profile?.role === "owner" || profile?.role === "accountant";

  const productQuery = useProduct(productId);
  const priceHistoryQuery = useProductPrices(productId);
  const updateProduct = useUpdateProduct(productId);
  const changePrice = useChangePrice(productId);
  const setProductActive = useSetProductActive();

  const [editOpen, setEditOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [confirmActiveOpen, setConfirmActiveOpen] = useState(false);

  if (productQuery.isLoading) {
    return <LoadingState label="Loading product..." />;
  }

  if (productQuery.isError || !productQuery.data) {
    return (
      <ErrorState
        message={
          productQuery.error?.message ?? "Product record could not be loaded."
        }
        onRetry={() => void productQuery.refetch()}
      />
    );
  }

  const product = productQuery.data;

  const handleEditSubmit = async (values: ProductFormValues) => {
    await updateProduct.mutateAsync({
      values,
      previousPrice: product.price,
    });
    setEditOpen(false);
  };

  const handlePriceSubmit = async (values: ChangePriceFormValues) => {
    await changePrice.mutateAsync(values.price);
    setPriceOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            to="/products"
            className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Products
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-stone-900">{product.name}</h2>
            <span
              className={
                product.active
                  ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
                  : "rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-medium text-stone-700"
              }
            >
              {product.active ? "Active" : "Inactive"}
            </span>
            {product.recyclable ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                <Recycle className="h-3 w-3" />
                Recyclable
              </span>
            ) : null}
          </div>
        </div>

        {isOwner ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPriceOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              <IndianRupee className="h-4 w-4" />
              Change Price
            </button>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-800"
            >
              <Pencil className="h-4 w-4" />
              Edit Product
            </button>
            <button
              type="button"
              onClick={() => setConfirmActiveOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              <Power className="h-4 w-4" />
              {product.active ? "Deactivate" : "Reactivate"}
            </button>
          </div>
        ) : null}
      </div>

      {/* Product Summary Card */}
      <div className="grid gap-4 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-stone-500">Current Standard Price</p>
          <p className="mt-0.5 text-lg font-bold text-stone-900">
            {formatINR(product.price)}
            <span className="ml-1 text-xs font-normal text-stone-500">
              / piece
            </span>
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Shelf Life</p>
          <p className="mt-0.5 text-sm font-semibold text-stone-900">
            {product.shelf_life_days}{" "}
            {product.shelf_life_days === 1 ? "day" : "days"}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Selling Unit</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            Piece count only
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Created On</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {formatDateIN(product.created_at)}
          </p>
        </div>
      </div>

      {/* Price History Table */}
      <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-semibold text-stone-900">
              Price History
            </h3>
            <p className="text-xs text-stone-500">
              {isOwner
                ? "Standard price changes recorded for this product."
                : "Read-only price history. Only the Owner can change prices."}
            </p>
          </div>
        </div>

        {priceHistoryQuery.isLoading ? (
          <LoadingState label="Loading price history..." />
        ) : priceHistoryQuery.isError ? (
          <ErrorState
            message={priceHistoryQuery.error.message}
            onRetry={() => void priceHistoryQuery.refetch()}
          />
        ) : (priceHistoryQuery.data ?? []).length === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">
            No price history entries recorded yet. Current price:{" "}
            {formatINR(product.price)}.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Effective From</th>
                  <th className="px-4 py-2.5">Price / Piece</th>
                  <th className="px-4 py-2.5">Changed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 bg-white">
                {(priceHistoryQuery.data ?? []).map((entry, idx) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-stone-700">
                      {formatDateTimeIN(entry.effective_from)}
                      {idx === 0 ? (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                          Current
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-stone-900">
                      {formatINR(entry.price)}
                    </td>
                    <td
                      className="px-4 py-2.5 font-mono text-xs text-stone-600"
                      title={entry.changed_by ?? undefined}
                    >
                      {entry.changed_by ? `${entry.changed_by.slice(0, 8)}…` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recipe Editor — Owner & Accountant ONLY (Sales must never see recipes) */}
      {canSeeRecipes ? (
        <RecipeEditor
          productId={product.id}
          productName={product.name}
          productPrice={product.price}
        />
      ) : null}

      {/* Owner-only Dialogs */}
      {isOwner ? (
        <>
          <ProductFormDialog
            open={editOpen}
            onClose={() => setEditOpen(false)}
            product={product}
            onSubmitValues={handleEditSubmit}
            submitting={updateProduct.isPending}
          />

          <ChangePriceDialog
            open={priceOpen}
            onClose={() => setPriceOpen(false)}
            productName={product.name}
            currentPrice={product.price}
            onSubmitPrice={handlePriceSubmit}
            submitting={changePrice.isPending}
          />

          <ConfirmDialog
            open={confirmActiveOpen}
            onClose={() => setConfirmActiveOpen(false)}
            onConfirm={async () => {
              await setProductActive.mutateAsync({
                id: product.id,
                active: !product.active,
              });
              setConfirmActiveOpen(false);
            }}
            title={
              product.active ? "Deactivate product?" : "Reactivate product?"
            }
            description={
              product.active
                ? `Deactivating ${product.name} keeps all historical orders, batches, and price records intact while hiding it from new sales.`
                : `Reactivating ${product.name} makes this product available again.`
            }
            confirmLabel={product.active ? "Deactivate" : "Reactivate"}
            variant={product.active ? "danger" : "default"}
            loading={setProductActive.isPending}
          />
        </>
      ) : null}
    </div>
  );
}
