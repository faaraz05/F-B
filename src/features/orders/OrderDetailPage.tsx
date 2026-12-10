import {
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  Copy,
  Info,
  Lock,
  Pencil,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { formatDateIN, formatDateTimeIN, formatINR } from "../../lib/format";
import { CancelOrderDialog } from "./CancelOrderDialog";
import { OrderFormDialog } from "./OrderFormDialog";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { RepeatOrderDialog } from "./RepeatOrderDialog";
import { SaveTemplateDialog } from "./SaveTemplateDialog";
import {
  useCancelOrder,
  useCustomerPricesForOrder,
  useEditOrder,
  useOrder,
  useOrderCustomers,
  useOrderItems,
  useOrderProducts,
  useOrderRoutes,
  useOrderValue,
  useRepeatOrder,
  useSaveOrderTemplate,
} from "./hooks";
import {
  canCancelOrder,
  canEditOrder,
  canMutateOrders,
  computeOrderLineTotal,
  type CancelOrderValues,
  type EditOrderValues,
  type RepeatOrderValues,
  type TemplateFormValues,
} from "./schemas";

export function OrderDetailPage() {
  const { id } = useParams();
  const orderId = Number(id);
  const navigate = useNavigate();
  const { profile } = useAuth();

  const canMutate = canMutateOrders(profile?.role);

  const orderQuery = useOrder(orderId);
  const itemsQuery = useOrderItems(orderId);
  const valueQuery = useOrderValue(orderId);
  const customersQuery = useOrderCustomers();
  const routesQuery = useOrderRoutes();
  const productsQuery = useOrderProducts();
  const customerPricesQuery = useCustomerPricesForOrder(
    orderQuery.data?.customer_id ?? 0,
  );

  const editOrder = useEditOrder(orderId);
  const cancelOrder = useCancelOrder(orderId);
  const repeatOrder = useRepeatOrder();
  const saveTemplate = useSaveOrderTemplate();

  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [planWarningShown, setPlanWarningShown] = useState(false);

  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data]);

  const hasConfirmedDeliveryLine = useMemo(
    () => items.some((item) => Boolean(item.delivery_items?.confirmed_at)),
    [items],
  );

  if (orderQuery.isLoading || itemsQuery.isLoading) {
    return <LoadingState label="Loading order details..." />;
  }

  if (orderQuery.isError || !orderQuery.data) {
    return (
      <ErrorState
        message={orderQuery.error?.message ?? "Order could not be loaded."}
        onRetry={() => {
          void orderQuery.refetch();
          void itemsQuery.refetch();
        }}
      />
    );
  }

  const order = orderQuery.data;
  const allowEdit = canEditOrder({
    status: order.status,
    hasConfirmedDeliveryLine,
    role: profile?.role,
  });
  const allowCancel = canCancelOrder({
    status: order.status,
    hasConfirmedDeliveryLine,
    role: profile?.role,
  });

  const handleEditOrder = async (values: EditOrderValues) => {
    const res = await editOrder.mutateAsync(values);
    setEditOpen(false);
    if (res.plan_warning) {
      setPlanWarningShown(true);
    }
  };

  const handleCancelOrder = async (values: CancelOrderValues) => {
    await cancelOrder.mutateAsync(values);
    setCancelOpen(false);
  };

  const handleRepeatOrder = async (
    values: RepeatOrderValues,
    clientRequestId: string,
  ) => {
    const newId = await repeatOrder.mutateAsync({ values, clientRequestId });
    setRepeatOpen(false);
    navigate(`/orders/${newId}`);
  };

  const handleSaveTemplate = async (values: TemplateFormValues) => {
    await saveTemplate.mutateAsync(values);
    setTemplateOpen(false);
  };

  const orderedValue = Number(valueQuery.data?.ordered_value ?? 0);
  const effectiveValue = Number(valueQuery.data?.effective_value ?? 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            to="/orders"
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Orders
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-stone-900">
              Order #{order.id}
            </h2>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="mt-0.5 text-sm text-stone-500">
            {order.customers?.name ?? `Customer #${order.customer_id}`}
          </p>
        </div>

        {canMutate ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRepeatOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              <Copy className="h-4 w-4" />
              Repeat Order
            </button>

            <button
              type="button"
              onClick={() => setTemplateOpen(true)}
              disabled={items.length === 0}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <BookmarkPlus className="h-4 w-4" />
              Save as Template
            </button>

            {allowEdit ? (
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-800"
              >
                <Pencil className="h-4 w-4" />
                Edit Order
              </button>
            ) : null}

            {allowCancel ? (
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                <XCircle className="h-4 w-4" />
                Cancel Order
              </button>
            ) : null}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">
            <Lock className="h-3.5 w-3.5" />
            Read-only access
          </span>
        )}
      </div>

      {/* D-02 Plan Warning after Edit */}
      {planWarningShown ? (
        <div
          role="alert"
          data-testid="order-plan-warning"
          className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Production Plan Warning (D-02)</p>
            <p className="mt-0.5 text-xs text-amber-900">
              A production plan already exists for this delivery date. Your
              changes were saved and logged; please coordinate with production.
            </p>
          </div>
        </div>
      ) : null}

      {/* D-02 Status Info Banners */}
      {order.status === "Pending" && !hasConfirmedDeliveryLine ? (
        <div
          role="status"
          data-testid="order-pending-banner"
          className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            This order is <strong>Pending</strong> (in production planning or
            assigned for delivery). You can still edit or cancel it until a
            delivery line is confirmed; any changes are logged.
          </span>
        </div>
      ) : null}

      {order.status === "Pending" && hasConfirmedDeliveryLine ? (
        <div
          role="status"
          data-testid="order-locked-banner"
          className="flex items-start gap-2.5 rounded-lg border border-stone-300 bg-stone-100 p-3 text-xs text-stone-800"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-stone-600" />
          <span>
            Delivery confirmation has started for this order. Per D-02, it can
            no longer be edited or cancelled.
          </span>
        </div>
      ) : null}

      {order.status === "Delivered" ? (
        <div
          role="status"
          data-testid="order-delivered-banner"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            This order is <strong>Delivered</strong> and read-only. Effective
            order value reflects confirmed delivered quantities.
          </span>
        </div>
      ) : null}

      {order.status === "Cancelled" ? (
        <div
          role="status"
          data-testid="order-cancelled-banner"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Order Cancelled</p>
            <p className="mt-0.5">
              Reason: {order.cancel_reason ?? "No reason recorded"}
            </p>
          </div>
        </div>
      ) : null}

      {/* Summary Grid */}
      <div className="grid gap-4 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-stone-500">Order Date</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {formatDateIN(order.order_date)}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Delivery Date</p>
          <p className="mt-0.5 text-sm font-semibold text-stone-900">
            {formatDateIN(order.delivery_date)}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Route</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {order.routes?.name ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Customer Contact</p>
          <p className="mt-0.5 text-sm font-medium text-stone-900">
            {order.customers?.contact ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Ordered Value</p>
          <p
            data-testid="order-ordered-value"
            className="mt-0.5 text-sm font-semibold text-stone-900"
          >
            {formatINR(orderedValue)}
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Effective Value (Billed)</p>
          <p
            data-testid="order-effective-value"
            className="mt-0.5 text-base font-bold text-amber-800"
          >
            {formatINR(effectiveValue)}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-xs text-stone-500">Notes</p>
          <p className="mt-0.5 text-sm text-stone-900">{order.notes || "—"}</p>
        </div>
      </div>

      {/* Line Items */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="border-b border-stone-200 px-4 py-3">
          <h3 className="text-sm font-semibold text-stone-900">
            Order Line Items ({items.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
            <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3 text-right">Ordered Qty</th>
                <th className="px-4 py-3 text-right">Unit Price</th>
                <th className="px-4 py-3 text-right">Line Total</th>
                <th className="px-4 py-3">Delivery</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-center text-sm text-stone-500"
                  >
                    No line items found.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const di = item.delivery_items;
                  const lineTotal = computeOrderLineTotal(
                    item.qty,
                    Number(item.unit_price),
                  );
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium text-stone-900">
                        {item.products?.name ?? `Product #${item.product_id}`}
                      </td>
                      <td className="px-4 py-3 text-right text-stone-800">
                        {item.qty} pcs
                      </td>
                      <td className="px-4 py-3 text-right text-stone-800">
                        {formatINR(item.unit_price)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-stone-900">
                        {formatINR(lineTotal)}
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-600">
                        {di?.confirmed_at ? (
                          <div>
                            <span className="font-semibold text-emerald-800">
                              Delivered: {di.delivered}
                            </span>
                            {di.returned > 0 ? (
                              <span className="ml-2 text-amber-800">
                                Returned: {di.returned}
                              </span>
                            ) : null}
                            <p className="text-[11px] text-stone-500">
                              {formatDateTimeIN(di.confirmed_at)}
                            </p>
                          </div>
                        ) : di ? (
                          <span className="text-amber-800">
                            Assigned to delivery (pending)
                          </span>
                        ) : (
                          <span className="text-stone-400">Not assigned</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dialogs */}
      {canMutate && allowEdit ? (
        <OrderFormDialog
          open={editOpen}
          onClose={() => setEditOpen(false)}
          mode="edit"
          order={order}
          orderItems={items}
          customers={customersQuery.data ?? []}
          routes={routesQuery.data ?? []}
          products={productsQuery.data ?? []}
          customerPrices={customerPricesQuery.data ?? []}
          onEditOrder={handleEditOrder}
          submitting={editOrder.isPending}
          planWarningNote={order.status === "Pending"}
        />
      ) : null}

      {canMutate && allowCancel ? (
        <CancelOrderDialog
          open={cancelOpen}
          onClose={() => setCancelOpen(false)}
          orderId={order.id}
          customerName={order.customers?.name}
          onConfirmCancel={handleCancelOrder}
          submitting={cancelOrder.isPending}
        />
      ) : null}

      {canMutate ? (
        <>
          <RepeatOrderDialog
            open={repeatOpen}
            onClose={() => setRepeatOpen(false)}
            sourceType="order"
            sourceId={order.id}
            sourceLabel={`Order #${order.id} (${order.customers?.name ?? "Customer"})`}
            onRepeatOrder={handleRepeatOrder}
            submitting={repeatOrder.isPending}
          />
          <SaveTemplateDialog
            open={templateOpen}
            onClose={() => setTemplateOpen(false)}
            defaultName={`${order.customers?.name ?? "Customer"} Standing Order`}
            customerId={order.customer_id}
            routeId={order.route_id}
            notes={order.notes ?? ""}
            items={items.map((item) => ({
              product_id: item.product_id,
              qty: item.qty,
            }))}
            onSaveTemplate={handleSaveTemplate}
            submitting={saveTemplate.isPending}
          />
        </>
      ) : null}
    </div>
  );
}
