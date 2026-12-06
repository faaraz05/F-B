import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { ErrorState } from "../../components/ErrorState";
import { FormDialog } from "../../components/FormDialog";
import { LoadingState } from "../../components/LoadingState";
import { formatDateTimeIN, formatINR } from "../../lib/format";
import {
  useCustomer,
  useCustomerPriceHistory,
  useCustomerPrices,
  useProducts,
  useSetCustomerPrice,
} from "./hooks";
import { CustomerPriceSchema, type CustomerPriceFormValues } from "./schemas";

export function CustomerPricesPage() {
  const { id } = useParams();
  const customerId = Number(id);

  const customerQuery = useCustomer(customerId);
  const productsQuery = useProducts();
  const pricesQuery = useCustomerPrices(customerId);
  const setCustomerPrice = useSetCustomerPrice(customerId);

  const priceIds = useMemo(
    () => (pricesQuery.data ?? []).map((row) => row.id),
    [pricesQuery.data],
  );
  const historyQuery = useCustomerPriceHistory(
    customerId,
    priceIds,
    priceIds.length > 0,
  );

  const [editingProductId, setEditingProductId] = useState<number | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<
    { product_id: number; price: number; active?: boolean },
    unknown,
    CustomerPriceFormValues
  >({
    resolver: zodResolver(CustomerPriceSchema),
  });

  if (
    customerQuery.isLoading ||
    productsQuery.isLoading ||
    pricesQuery.isLoading
  ) {
    return <LoadingState label="Loading customer prices..." />;
  }

  if (customerQuery.isError || !customerQuery.data) {
    return (
      <ErrorState
        message={
          customerQuery.error?.message ?? "Customer could not be loaded."
        }
        onRetry={() => void customerQuery.refetch()}
      />
    );
  }

  const priceByProductId = new Map(
    (pricesQuery.data ?? []).map((row) => [row.product_id, row]),
  );
  const productById = new Map(
    (productsQuery.data ?? []).map((p) => [p.id, p]),
  );
  const productByPriceId = new Map(
    (pricesQuery.data ?? []).map((row) => [
      String(row.id),
      productById.get(row.product_id)?.name ?? `Product #${row.product_id}`,
    ]),
  );

  const openEditor = (productId: number, defaultPrice: number) => {
    const existing = priceByProductId.get(productId);
    reset({
      product_id: productId,
      price: existing ? existing.price : defaultPrice,
      active: existing ? existing.active : true,
    });
    setEditingProductId(productId);
  };

  const handleSave = async (values: CustomerPriceFormValues) => {
    await setCustomerPrice.mutateAsync({
      productId: values.product_id,
      price: values.price,
      active: values.active,
    });
    setEditingProductId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`/customers/${customerId}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {customerQuery.data.name}
        </Link>
        <h2 className="mt-1 text-xl font-bold text-stone-900">
          Customer Prices — {customerQuery.data.name}
        </h2>
        <p className="text-sm text-stone-500">
          Owner-only overrides for standard product prices (CUS-4).
        </p>
      </div>

      {productsQuery.data && productsQuery.data.length === 0 ? (
        <div className="rounded-lg border border-stone-200 bg-white p-6 text-center text-sm text-stone-600">
          No products exist yet. Add products first to assign customer-specific
          prices.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
            <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Standard Price</th>
                <th className="px-4 py-3">Customer Price</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {(productsQuery.data ?? []).map((product) => {
                const override = priceByProductId.get(product.id);
                return (
                  <tr key={product.id}>
                    <td className="px-4 py-3 font-medium text-stone-900">
                      {product.name}
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {formatINR(product.price)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-stone-900">
                      {override ? formatINR(override.price) : "Standard"}
                    </td>
                    <td className="px-4 py-3">
                      {override ? (
                        <span
                          className={
                            override.active
                              ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"
                              : "rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700"
                          }
                        >
                          {override.active ? "Active" : "Inactive"}
                        </span>
                      ) : (
                        <span className="text-xs text-stone-400">Default</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEditor(product.id, product.price)}
                        className="inline-flex items-center gap-1 rounded border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {override ? "Update" : "Set Price"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Price History from activity_log */}
      <div className="space-y-2">
        <h3 className="text-base font-semibold text-stone-900">
          Price History
        </h3>
        {historyQuery.isError ? (
          <ErrorState message={historyQuery.error.message} />
        ) : (historyQuery.data ?? []).length === 0 ? (
          <div className="rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-500">
            No customer-specific price changes recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-2.5">When</th>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(historyQuery.data ?? []).map((entry) => {
                  const changes = (entry.changes ?? {}) as Record<
                    string,
                    unknown
                  >;
                  const priceChange = changes.price as
                    | { old?: number; new?: number }
                    | number
                    | undefined;
                  let summary = "Updated";
                  if (typeof priceChange === "number") {
                    summary = `Set to ${formatINR(priceChange)}`;
                  } else if (priceChange && typeof priceChange === "object") {
                    summary = `${formatINR(priceChange.old ?? 0)} → ${formatINR(priceChange.new ?? 0)}`;
                  }
                  return (
                    <tr key={entry.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-stone-600">
                        {formatDateTimeIN(entry.at)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-stone-900">
                        {productByPriceId.get(entry.entity_id) ??
                          `#${entry.entity_id}`}
                      </td>
                      <td className="px-4 py-2.5 text-stone-600">
                        {entry.action}
                      </td>
                      <td className="px-4 py-2.5 text-stone-900">{summary}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormDialog
        open={editingProductId !== null}
        onClose={() => setEditingProductId(null)}
        title={`Set Price — ${editingProductId ? (productById.get(editingProductId)?.name ?? "") : ""}`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingProductId(null)}
              className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="customer-price-form"
              disabled={setCustomerPrice.isPending}
              className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {setCustomerPrice.isPending ? "Saving..." : "Save Price"}
            </button>
          </>
        }
      >
        <form
          id="customer-price-form"
          onSubmit={handleSubmit(handleSave)}
          className="space-y-4"
        >
          <input type="hidden" {...register("product_id")} />
          <div>
            <label
              htmlFor="override-price"
              className="block text-sm font-medium text-stone-700"
            >
              Customer Price (INR)
            </label>
            <input
              id="override-price"
              type="number"
              step="0.01"
              {...register("price")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
            />
            {errors.price ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.price.message}
              </p>
            ) : null}
          </div>
          <label className="flex items-center gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              {...register("active")}
              className="h-4 w-4 rounded border-stone-300 text-amber-700"
            />
            Override active
          </label>
        </form>
      </FormDialog>
    </div>
  );
}
