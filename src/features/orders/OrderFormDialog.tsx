import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import { formatINR, todayIST } from "../../lib/format";
import { CreditLimitWarningPlaceholder } from "./CreditLimitWarningPlaceholder";
import type {
  CustomerPriceRow,
  CustomerRow,
  OrderItemDetail,
  OrderListRecord,
  ProductRow,
  RouteRow,
} from "./api";
import {
  computeOrderLineTotal,
  computeOrderTotal,
  createIdempotencyKey,
  EditOrderSchema,
  OrderFormSchema,
  resolveCustomerOrStandardPrice,
  type EditOrderValues,
  type OrderFormInput,
  type OrderFormValues,
} from "./schemas";

export interface OrderFormDialogProps {
  open: boolean;
  onClose: () => void;
  mode?: "create" | "edit";
  order?: OrderListRecord | null;
  orderItems?: OrderItemDetail[];
  customers: CustomerRow[];
  routes: RouteRow[];
  products: ProductRow[];
  customerPrices: CustomerPriceRow[];
  loadingCustomerPrices?: boolean;
  onCustomerChange?: (customerId: number) => void;
  onCreateOrder?: (
    values: OrderFormValues,
    clientRequestId: string,
  ) => Promise<void>;
  onEditOrder?: (values: EditOrderValues) => Promise<void>;
  submitting?: boolean;
  planWarningNote?: boolean;
}

export function OrderFormDialog({
  open,
  onClose,
  mode = "create",
  order = null,
  orderItems = [],
  customers,
  routes,
  products,
  customerPrices,
  loadingCustomerPrices = false,
  onCustomerChange,
  onCreateOrder,
  onEditOrder,
  submitting = false,
  planWarningNote = false,
}: OrderFormDialogProps) {
  const attemptIdRef = useRef<string>(createIdempotencyKey());
  const wasOpenRef = useRef<boolean>(open);
  const [customerSearch, setCustomerSearch] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isEdit = mode === "edit" && Boolean(order);

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.active),
    [customers],
  );
  const activeProducts = useMemo(
    () => products.filter((p) => p.active),
    [products],
  );

  const firstProductId = activeProducts[0]?.id ?? products[0]?.id ?? 0;

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const list = activeCustomers.length > 0 ? activeCustomers : customers;
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.contact ?? "").toLowerCase().includes(q),
    );
  }, [activeCustomers, customers, customerSearch]);

  const initialValues = useMemo<OrderFormInput>(() => {
    if (isEdit && order) {
      return {
        customer_id: order.customer_id,
        delivery_date: order.delivery_date,
        route_id: order.route_id ?? null,
        notes: order.notes ?? "",
        items:
          orderItems.length > 0
            ? orderItems.map((item) => ({
                product_id: item.product_id,
                qty: item.qty,
              }))
            : [{ product_id: firstProductId, qty: 1 }],
      };
    }

    return {
      customer_id: 0,
      delivery_date: todayIST(),
      route_id: null,
      notes: "",
      items: [{ product_id: firstProductId, qty: 1 }],
    };
  }, [isEdit, order, orderItems, firstProductId]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<OrderFormInput, unknown, OrderFormValues>({
    resolver: zodResolver(OrderFormSchema),
    defaultValues: initialValues,
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      attemptIdRef.current = createIdempotencyKey();
      setCustomerSearch("");
      setSubmitError(null);
      reset(initialValues);
    }
    wasOpenRef.current = open;
  }, [open, reset, initialValues]);

  const watchedCustomerId = Number(
    useWatch({ control, name: "customer_id" }) ?? 0,
  );
  const watchedItems = useWatch({ control, name: "items" });

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === watchedCustomerId) ?? null,
    [customers, watchedCustomerId],
  );

  useEffect(() => {
    if (!open || isEdit) return;
    onCustomerChange?.(watchedCustomerId);
  }, [open, isEdit, watchedCustomerId, onCustomerChange]);

  const productById = useMemo(() => {
    const map = new Map<number, ProductRow>();
    for (const p of products) {
      map.set(p.id, p);
    }
    return map;
  }, [products]);

  const resolvedLines = useMemo(() => {
    return (watchedItems ?? []).map((item) => {
      const productId = Number(item?.product_id ?? 0);
      const qty = Number(item?.qty ?? 0);
      const product = productById.get(productId);
      const existingOrderItem = isEdit
        ? orderItems.find((oi) => oi.product_id === productId)
        : undefined;

      // In edit mode, existing order lines keep their captured unit_price per edit_order RPC.
      const priceInfo = existingOrderItem
        ? {
            unitPrice: Number(existingOrderItem.unit_price),
            source: "customer" as const,
          }
        : resolveCustomerOrStandardPrice({
            productId,
            standardPrice: Number(product?.price ?? 0),
            customerPrices,
          });

      const lineTotal = computeOrderLineTotal(qty, priceInfo.unitPrice);

      return {
        productId,
        qty,
        unitPrice: priceInfo.unitPrice,
        priceSource: existingOrderItem ? ("locked" as const) : priceInfo.source,
        lineTotal,
      };
    });
  }, [watchedItems, productById, customerPrices, isEdit, orderItems]);

  const orderTotal = useMemo(
    () =>
      computeOrderTotal(
        resolvedLines.map((l) => ({ qty: l.qty, unitPrice: l.unitPrice })),
      ),
    [resolvedLines],
  );

  const handleCustomerSelectChange = (newCustomerIdValue: string) => {
    const newId = Number(newCustomerIdValue);
    setValue("customer_id", newId, { shouldValidate: true });
    if (!isEdit) {
      const cust = customers.find((c) => c.id === newId);
      setValue("route_id", cust?.route_id ?? null, { shouldValidate: true });
      onCustomerChange?.(newId);
    }
  };

  const handleAddItem = () => {
    const usedIds = new Set(
      (watchedItems ?? []).map((i) => Number(i?.product_id ?? 0)),
    );
    const nextProduct =
      activeProducts.find((p) => !usedIds.has(p.id)) ?? activeProducts[0];
    append({
      product_id: nextProduct?.id ?? 0,
      qty: 1,
    });
  };

  const handleFormSubmit = async (values: OrderFormValues) => {
    setSubmitError(null);
    try {
      if (isEdit) {
        if (!onEditOrder) return;
        const editParsed = EditOrderSchema.parse({
          delivery_date: values.delivery_date,
          route_id: values.route_id,
          notes: values.notes,
          items: values.items,
        });
        await onEditOrder(editParsed);
      } else {
        if (!onCreateOrder) return;
        await onCreateOrder(values, attemptIdRef.current);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not save order.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={isEdit ? `Edit Order #${order?.id}` : "New Order"}
      description={
        isEdit
          ? "Update delivery date, route, or product quantities."
          : "Fast order entry with customer-specific pricing."
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="order-form"
            disabled={submitting}
            className="min-h-[44px] rounded-md bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : isEdit
                ? "Save Changes"
                : "Create Order"}
          </button>
        </>
      }
    >
      <form
        id="order-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-4"
        noValidate
      >
        {isEdit && planWarningNote ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              This order is <strong>Pending</strong>. If a production plan
              exists for the delivery date, changes will trigger a production
              plan warning.
            </span>
          </div>
        ) : null}

        {isEdit && order ? (
          <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5">
            <p className="text-xs text-stone-500">Customer</p>
            <p className="text-sm font-semibold text-stone-900">
              {order.customers?.name ?? `Customer #${order.customer_id}`}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <label
              htmlFor="order-customer-search"
              className="block text-sm font-medium text-stone-700"
            >
              Customer *
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="order-customer-search"
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Quick search customer name or phone..."
                className="min-h-[44px] w-full rounded-md border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
            </div>
            <select
              id="order-customer"
              aria-label="Select Customer *"
              {...register("customer_id")}
              onChange={(e) => handleCustomerSelectChange(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              <option value={0}>Select customer</option>
              {filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.contact ? ` (${c.contact})` : ""}
                </option>
              ))}
            </select>
            {errors.customer_id ? (
              <p className="text-xs text-red-600">
                {errors.customer_id.message}
              </p>
            ) : null}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="order-delivery-date"
              className="block text-sm font-medium text-stone-700"
            >
              Delivery Date *
            </label>
            <input
              id="order-delivery-date"
              type="date"
              {...register("delivery_date")}
              className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.delivery_date ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.delivery_date.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="order-route"
              className="block text-sm font-medium text-stone-700"
            >
              Route
            </label>
            <select
              id="order-route"
              {...register("route_id")}
              className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              <option value="">No route / Default</option>
              {routes
                .filter((r) => r.active || r.id === order?.route_id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
            {errors.route_id ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.route_id.message}
              </p>
            ) : null}
          </div>
        </div>

        {/* Products & Piece Counts */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-stone-800">
                Order Items *
              </h3>
              {loadingCustomerPrices ? (
                <p className="text-xs text-stone-500">
                  Loading customer prices...
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={handleAddItem}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product
            </button>
          </div>

          {typeof errors.items?.message === "string" ? (
            <p role="alert" className="text-xs text-red-600">
              {errors.items.message}
            </p>
          ) : null}
          {typeof errors.items?.root?.message === "string" ? (
            <p role="alert" className="text-xs text-red-600">
              {errors.items.root.message}
            </p>
          ) : null}

          <div className="space-y-2.5">
            {fields.map((field, index) => {
              const itemErrors = errors.items?.[index];
              const line = resolvedLines[index];

              return (
                <div
                  key={field.id}
                  className="rounded-lg border border-stone-200 bg-stone-50 p-3"
                >
                  <div className="grid gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label
                        htmlFor={`order-item-product-${index}`}
                        className="block text-xs font-medium text-stone-600"
                      >
                        Product *
                      </label>
                      <select
                        id={`order-item-product-${index}`}
                        {...register(`items.${index}.product_id`)}
                        className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
                      >
                        <option value={0}>Select product</option>
                        {products
                          .filter(
                            (p) =>
                              p.active ||
                              orderItems.some((oi) => oi.product_id === p.id),
                          )
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                      {itemErrors?.product_id ? (
                        <p className="mt-1 text-xs text-red-600">
                          {itemErrors.product_id.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="sm:col-span-4">
                      <label
                        htmlFor={`order-item-qty-${index}`}
                        className="block text-xs font-medium text-stone-600"
                      >
                        Pieces *
                      </label>
                      <input
                        id={`order-item-qty-${index}`}
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        {...register(`items.${index}.qty`)}
                        className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
                      />
                      {itemErrors?.qty ? (
                        <p className="mt-1 text-xs text-red-600">
                          {itemErrors.qty.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-end justify-end sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        disabled={fields.length <= 1}
                        aria-label={`Remove item ${index + 1}`}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md p-2 text-stone-600 hover:bg-stone-200 hover:text-red-700 disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
                    <div className="flex items-center gap-1.5">
                      <span>Unit price:</span>
                      <span
                        data-testid={`order-item-price-${index}`}
                        className="font-semibold text-stone-900"
                      >
                        {formatINR(line?.unitPrice ?? 0)}
                      </span>
                      <span
                        data-testid={`order-item-price-source-${index}`}
                        className={
                          line?.priceSource === "customer"
                            ? "rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                            : line?.priceSource === "locked"
                              ? "rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700"
                              : "rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-medium text-stone-700"
                        }
                      >
                        {line?.priceSource === "customer"
                          ? "Customer price"
                          : line?.priceSource === "locked"
                            ? "Order price"
                            : "Standard price"}
                      </span>
                    </div>
                    <div>
                      Line total:{" "}
                      <span
                        data-testid={`order-item-total-${index}`}
                        className="font-semibold text-stone-900"
                      >
                        {formatINR(line?.lineTotal ?? 0)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Total */}
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3">
          <span className="text-sm font-medium text-stone-700">
            Estimated Order Total
          </span>
          <span
            data-testid="order-live-total"
            className="text-base font-bold text-stone-900"
          >
            {formatINR(orderTotal)}
          </span>
        </div>

        <CreditLimitWarningPlaceholder
          customerId={selectedCustomer?.id}
          customerName={selectedCustomer?.name}
          creditLimit={Number(selectedCustomer?.credit_limit ?? 0)}
          orderTotal={orderTotal}
        />

        <div>
          <label
            htmlFor="order-notes"
            className="block text-sm font-medium text-stone-700"
          >
            Notes
          </label>
          <textarea
            id="order-notes"
            rows={2}
            placeholder="Delivery instructions or remarks (optional)"
            {...register("notes")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.notes ? (
            <p className="mt-1 text-xs text-red-600">{errors.notes.message}</p>
          ) : null}
        </div>

        {submitError ? (
          <p role="alert" className="text-xs text-red-600">
            {submitError}
          </p>
        ) : null}
      </form>
    </FormDialog>
  );
}
