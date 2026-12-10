import { AlertTriangle, CheckSquare, Search, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FormDialog } from "../../components/FormDialog";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import type { AssignableOrderItem, DriverOption, RouteRow } from "./api";
import {
  CreateDeliverySchema,
  generateClientRequestId,
  type CreateDeliveryValues,
} from "./schemas";

interface CreateDeliveryDialogProps {
  open: boolean;
  onClose: () => void;
  routes: RouteRow[];
  drivers: DriverOption[];
  assignableItems: AssignableOrderItem[];
  loadingItems?: boolean;
  defaultDriverId?: string;
  lockDriver?: boolean;
  submitting?: boolean;
  onSubmitValues: (
    values: CreateDeliveryValues,
    clientRequestId: string,
  ) => Promise<void>;
}

interface OrderGroup {
  order_id: number;
  customer_id: number;
  customer_name: string;
  delivery_date: string;
  order_status: string;
  route_id: number | null;
  route_name: string | null;
  items: AssignableOrderItem[];
}

export function CreateDeliveryDialog({
  open,
  onClose,
  routes,
  drivers,
  assignableItems,
  loadingItems = false,
  defaultDriverId = "",
  lockDriver = false,
  submitting = false,
  onSubmitValues,
}: CreateDeliveryDialogProps) {
  const [routeId, setRouteId] = useState<string>("");
  const [driverId, setDriverId] = useState<string>(defaultDriverId);
  const [deliveredOn, setDeliveredOn] = useState<string>(todayIST());
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([]);
  const [filterByRoute, setFilterByRoute] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);

  const clientRequestIdRef = useRef<string>(generateClientRequestId());

  useEffect(() => {
    if (!open) return;
    clientRequestIdRef.current = generateClientRequestId();
    setRouteId(routes[0] ? String(routes[0].id) : "");
    setDriverId(defaultDriverId || drivers[0]?.user_id || "");
    setDeliveredOn(todayIST());
    setSelectedItemIds([]);
    setFilterByRoute(true);
    setSearchQuery("");
    setFormErrors({});
    setSubmitError(null);
  }, [open, routes, drivers, defaultDriverId]);

  const selectedRouteNum = routeId ? Number(routeId) : null;

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignableItems.filter((item) => {
      if (filterByRoute && selectedRouteNum && item.route_id !== selectedRouteNum) {
        return false;
      }
      if (q) {
        const haystack = [
          item.customer_name,
          item.product_name,
          item.route_name ?? "",
          `#${item.order_id}`,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [assignableItems, filterByRoute, selectedRouteNum, searchQuery]);

  const groupedOrders = useMemo<OrderGroup[]>(() => {
    const map = new Map<number, OrderGroup>();
    for (const item of visibleItems) {
      const existing = map.get(item.order_id);
      if (!existing) {
        map.set(item.order_id, {
          order_id: item.order_id,
          customer_id: item.customer_id,
          customer_name: item.customer_name,
          delivery_date: item.delivery_date,
          order_status: item.order_status,
          route_id: item.route_id,
          route_name: item.route_name,
          items: [item],
        });
      } else {
        existing.items.push(item);
      }
    }
    return Array.from(map.values());
  }, [visibleItems]);

  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);

  const selectedSummary = useMemo(() => {
    let pieces = 0;
    let value = 0;
    const orderIds = new Set<number>();
    for (const item of assignableItems) {
      if (selectedSet.has(item.order_item_id)) {
        pieces += item.qty;
        value += item.qty * item.unit_price;
        orderIds.add(item.order_id);
      }
    }
    return {
      itemCount: selectedSet.size,
      orderCount: orderIds.size,
      pieces,
      value,
    };
  }, [assignableItems, selectedSet]);

  const toggleItem = (orderItemId: number) => {
    setSelectedItemIds((prev) =>
      prev.includes(orderItemId)
        ? prev.filter((id) => id !== orderItemId)
        : [...prev, orderItemId],
    );
    setFormErrors((prev) => {
      if (!prev.order_item_ids) return prev;
      const next = { ...prev };
      delete next.order_item_ids;
      return next;
    });
  };

  const toggleOrderGroup = (group: OrderGroup) => {
    const groupIds = group.items.map((item) => item.order_item_id);
    const allSelected = groupIds.every((id) => selectedSet.has(id));
    setSelectedItemIds((prev) => {
      if (allSelected) {
        return prev.filter((id) => !groupIds.includes(id));
      }
      const next = new Set(prev);
      for (const id of groupIds) next.add(id);
      return Array.from(next);
    });
  };

  const selectAllVisible = () => {
    const next = new Set(selectedItemIds);
    for (const item of visibleItems) {
      next.add(item.order_item_id);
    }
    setSelectedItemIds(Array.from(next));
  };

  const clearSelection = () => {
    setSelectedItemIds([]);
  };

  const isBusy = submitting || localSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    const parsed = CreateDeliverySchema.safeParse({
      route_id: routeId,
      driver_id: driverId,
      delivered_on: deliveredOn,
      order_item_ids: selectedItemIds,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFormErrors(nextErrors);
      return;
    }

    setFormErrors({});
    setSubmitError(null);
    setLocalSubmitting(true);
    try {
      await onSubmitValues(parsed.data, clientRequestIdRef.current);
      clientRequestIdRef.current = generateClientRequestId();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not create delivery.",
      );
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={isBusy ? () => {} : onClose}
      title="Create Delivery"
      description="Assign pending order items across one or more orders to a route and driver."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="min-h-[44px] rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="create-delivery-form"
            disabled={isBusy}
            className="min-h-[44px] rounded-lg bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {isBusy
              ? "Creating..."
              : `Create Delivery (${selectedSummary.itemCount})`}
          </button>
        </>
      }
    >
      <form
        id="create-delivery-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        noValidate
      >
        {submitError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{submitError}</span>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-delivery-route"
              className="block text-xs font-semibold text-stone-700"
            >
              Route *
            </label>
            <select
              id="create-delivery-route"
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-base text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              <option value="">Select route</option>
              {routes.map((route) => (
                <option key={route.id} value={String(route.id)}>
                  {route.name}
                </option>
              ))}
            </select>
            {formErrors.route_id ? (
              <p className="mt-1 text-xs font-medium text-red-700">
                {formErrors.route_id}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="create-delivery-date"
              className="block text-xs font-semibold text-stone-700"
            >
              Delivery Date *
            </label>
            <input
              id="create-delivery-date"
              type="date"
              value={deliveredOn}
              onChange={(e) => setDeliveredOn(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-base text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {formErrors.delivered_on ? (
              <p className="mt-1 text-xs font-medium text-red-700">
                {formErrors.delivered_on}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label
            htmlFor="create-delivery-driver"
            className="block text-xs font-semibold text-stone-700"
          >
            Driver / Salesperson *
          </label>
          <select
            id="create-delivery-driver"
            value={driverId}
            disabled={lockDriver}
            onChange={(e) => setDriverId(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-base text-stone-900 disabled:bg-stone-100 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          >
            <option value="">Select driver</option>
            {drivers.map((driver) => (
              <option key={driver.user_id} value={driver.user_id}>
                {driver.name} ({driver.role})
              </option>
            ))}
          </select>
          {formErrors.driver_id ? (
            <p className="mt-1 text-xs font-medium text-red-700">
              {formErrors.driver_id}
            </p>
          ) : null}
        </div>

        <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-stone-700 uppercase">
              Assignable Order Items
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllVisible}
                disabled={visibleItems.length === 0}
                className="min-h-[44px] rounded-md border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={clearSelection}
                disabled={selectedItemIds.length === 0}
                className="min-h-[44px] rounded-md border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                aria-label="Search assignable order items"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, product, order #..."
                className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
              />
            </div>
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700">
              <input
                type="checkbox"
                checked={!filterByRoute}
                onChange={(e) => setFilterByRoute(!e.target.checked)}
                className="h-4 w-4 accent-amber-700"
              />
              Show all routes
            </label>
          </div>

          {formErrors.order_item_ids ? (
            <p className="text-xs font-medium text-red-700">
              {formErrors.order_item_ids}
            </p>
          ) : null}

          <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
            {loadingItems ? (
              <p className="py-6 text-center text-sm text-stone-500">
                Loading assignable orders...
              </p>
            ) : groupedOrders.length === 0 ? (
              <p className="py-6 text-center text-sm text-stone-500">
                No unassigned New/Pending order items match the current filter.
              </p>
            ) : (
              groupedOrders.map((group) => {
                const groupAllSelected = group.items.every((item) =>
                  selectedSet.has(item.order_item_id),
                );
                return (
                  <div
                    key={group.order_id}
                    className="overflow-hidden rounded-lg border border-stone-200 bg-white"
                  >
                    <button
                      type="button"
                      aria-pressed={groupAllSelected}
                      onClick={() => toggleOrderGroup(group)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 bg-stone-100/80 px-3 py-2 text-left hover:bg-stone-100"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-stone-900">
                            {group.customer_name}
                          </span>
                          <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[11px] font-medium text-stone-700">
                            Order #{group.order_id}
                          </span>
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                            {group.order_status}
                          </span>
                        </div>
                        <p className="text-xs text-stone-500">
                          {group.route_name ?? "No route"} · Due{" "}
                          {formatDateIN(group.delivery_date)}
                        </p>
                      </div>
                      {groupAllSelected ? (
                        <CheckSquare className="h-5 w-5 shrink-0 text-amber-700" />
                      ) : (
                        <Square className="h-5 w-5 shrink-0 text-stone-400" />
                      )}
                    </button>

                    <div className="divide-y divide-stone-100">
                      {group.items.map((item) => {
                        const checked = selectedSet.has(item.order_item_id);
                        return (
                          <label
                            key={item.order_item_id}
                            className={cn(
                              "flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-3 py-2",
                              checked ? "bg-amber-50/70" : "hover:bg-stone-50",
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleItem(item.order_item_id)}
                                className="h-5 w-5 rounded accent-amber-700"
                              />
                              <div>
                                <p className="text-sm font-medium text-stone-900">
                                  {item.product_name}
                                </p>
                                <p className="text-xs text-stone-500">
                                  {item.qty} pcs × {formatINR(item.unit_price)}
                                </p>
                              </div>
                            </div>
                            <span className="text-sm font-semibold text-stone-900">
                              {formatINR(item.qty * item.unit_price)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-stone-200 pt-2 text-xs font-medium text-stone-700">
            <span>
              Selected: {selectedSummary.itemCount} item(s) across{" "}
              {selectedSummary.orderCount} order(s)
            </span>
            <span className="font-semibold text-stone-900">
              {selectedSummary.pieces} pcs · {formatINR(selectedSummary.value)}
            </span>
          </div>
        </div>
      </form>
    </FormDialog>
  );
}
