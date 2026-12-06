import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Phone,
  Plus,
  Truck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import { CreateDeliveryDialog } from "./CreateDeliveryDialog";
import { DeliveryConfirmPanel } from "./DeliveryConfirmPanel";
import {
  buildMapsHref,
  buildTelHref,
  formatDriverDisplay,
  groupDeliveryStops,
  type ConfirmDeliveryInput,
  type DeliveryStatus,
  type DeliveryWithItems,
  type DriverOption,
} from "./api";
import {
  useAssignableOrderItems,
  useConfirmDelivery,
  useCreateDelivery,
  useDeliveries,
  useDeliveryRoutes,
  useDrivers,
} from "./hooks";
import { computeLineValue, type CreateDeliveryValues } from "./schemas";

export function DeliveryPage() {
  const { profile } = useAuth();
  const isSales = profile?.role === "sales";
  const canCreateDelivery =
    profile?.role === "owner" || profile?.role === "sales";

  const [selectedDate, setSelectedDate] = useState<string>(todayIST());
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<"all" | DeliveryStatus>(
    "all",
  );
  const [driverFilter, setDriverFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [expandedStopKey, setExpandedStopKey] = useState<string | null>(null);

  const queryDate = showAllDates ? undefined : selectedDate || undefined;
  const deliveriesQuery = useDeliveries(queryDate);
  const routesQuery = useDeliveryRoutes();
  const driversQuery = useDrivers();
  const assignableQuery = useAssignableOrderItems(createOpen);

  const createDeliveryMutation = useCreateDelivery();
  const confirmDeliveryMutation = useConfirmDelivery();

  const driverMap = useMemo(() => {
    const map = new Map<string, DriverOption>();
    for (const driver of driversQuery.data ?? []) {
      map.set(driver.user_id, driver);
    }
    return map;
  }, [driversQuery.data]);

  const visibleDeliveries = useMemo<DeliveryWithItems[]>(() => {
    const raw = deliveriesQuery.data ?? [];
    return raw.filter((delivery) => {
      // Defensive client-side enforcement: Sales sees own deliveries only
      if (isSales && profile?.userId && delivery.driver_id !== profile.userId) {
        return false;
      }
      if (statusFilter !== "all" && delivery.status !== statusFilter) {
        return false;
      }
      if (
        !isSales &&
        driverFilter !== "all" &&
        delivery.driver_id !== driverFilter
      ) {
        return false;
      }
      return true;
    });
  }, [deliveriesQuery.data, isSales, profile?.userId, statusFilter, driverFilter]);

  const distinctDriversForFilter = useMemo(() => {
    const options = new Map<string, string>();
    for (const driver of driversQuery.data ?? []) {
      options.set(driver.user_id, driver.name);
    }
    for (const delivery of deliveriesQuery.data ?? []) {
      if (!options.has(delivery.driver_id)) {
        options.set(
          delivery.driver_id,
          formatDriverDisplay(delivery.driver_id, driverMap, profile),
        );
      }
    }
    return Array.from(options.entries()).map(([userId, name]) => ({
      userId,
      name,
    }));
  }, [driversQuery.data, deliveriesQuery.data, driverMap, profile]);

  const handleCreateDelivery = async (
    values: CreateDeliveryValues,
    clientRequestId: string,
  ) => {
    await createDeliveryMutation.mutateAsync({ values, clientRequestId });
    setCreateOpen(false);
    if (values.delivered_on !== selectedDate && !showAllDates) {
      setSelectedDate(values.delivered_on);
    }
  };

  const handleConfirmStop = async (input: ConfirmDeliveryInput) => {
    await confirmDeliveryMutation.mutateAsync(input);
  };

  if (deliveriesQuery.isLoading) {
    return <LoadingState label="Loading deliveries..." />;
  }

  if (deliveriesQuery.isError) {
    return (
      <ErrorState
        message={deliveriesQuery.error.message}
        onRetry={() => void deliveriesQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-4 pb-8">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-stone-900">Deliveries</h2>
            {isSales ? (
              <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                My Deliveries
              </span>
            ) : null}
          </div>
          <p className="text-sm text-stone-600">
            {isSales
              ? "View your route stops, call or navigate, and confirm delivered quantities."
              : "Assign orders to drivers and monitor route delivery confirmations."}
          </p>
        </div>

        {canCreateDelivery ? (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-amber-800 active:bg-amber-900"
          >
            <Plus className="h-5 w-5" />
            New Delivery
          </button>
        ) : null}
      </div>

      {/* Mobile-first Filter Bar */}
      <div className="grid gap-3 rounded-xl border border-stone-200 bg-white p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label
            htmlFor="delivery-date-filter"
            className="block text-xs font-semibold text-stone-700"
          >
            Delivery Date
          </label>
          <div className="mt-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="delivery-date-filter"
                type="date"
                disabled={showAllDates}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white pr-2 pl-9 text-sm font-medium text-stone-900 disabled:bg-stone-100 disabled:text-stone-400"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAllDates(false);
                setSelectedDate(todayIST());
              }}
              className="min-h-[44px] rounded-lg border border-stone-300 bg-stone-50 px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              Today
            </button>
          </div>
        </div>

        <div className="flex items-end">
          <label className="flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-lg border border-stone-200 bg-stone-50 px-3 text-sm font-medium text-stone-800">
            <input
              type="checkbox"
              checked={showAllDates}
              onChange={(e) => setShowAllDates(e.target.checked)}
              className="h-5 w-5 rounded accent-amber-700"
            />
            Show all dates
          </label>
        </div>

        <div>
          <label
            htmlFor="delivery-status-filter"
            className="block text-xs font-semibold text-stone-700"
          >
            Status
          </label>
          <select
            id="delivery-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | DeliveryStatus)
            }
            className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900"
          >
            <option value="all">All statuses</option>
            <option value="Pending">Pending</option>
            <option value="Completed">Completed</option>
          </select>
        </div>

        {!isSales ? (
          <div>
            <label
              htmlFor="delivery-driver-filter"
              className="block text-xs font-semibold text-stone-700"
            >
              Driver
            </label>
            <select
              id="delivery-driver-filter"
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900"
            >
              <option value="all">All drivers</option>
              {distinctDriversForFilter.map((driver) => (
                <option key={driver.userId} value={driver.userId}>
                  {driver.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {/* Deliveries & Stop Cards */}
      {visibleDeliveries.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white px-4 py-10 text-center">
          <Truck className="mx-auto h-8 w-8 text-stone-400" />
          <p className="mt-2 text-base font-semibold text-stone-800">
            No deliveries found
          </p>
          <p className="mt-1 text-sm text-stone-500">
            {showAllDates
              ? "No deliveries match the selected filters."
              : `No deliveries scheduled for ${formatDateIN(selectedDate)}.`}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleDeliveries.map((delivery) => {
            const stops = groupDeliveryStops(delivery.items);
            const driverLabel = formatDriverDisplay(
              delivery.driver_id,
              driverMap,
              profile,
            );
            const canConfirmThisDelivery =
              profile?.role === "owner" ||
              profile?.role === "accountant" ||
              (profile?.role === "sales" &&
                delivery.driver_id === profile.userId);

            return (
              <section
                key={delivery.id}
                aria-label={`Delivery #${delivery.id}`}
                className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs"
              >
                {/* Delivery Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-stone-900">
                        Delivery #{delivery.id}
                      </span>
                      <span className="rounded-md bg-stone-200 px-2 py-0.5 text-xs font-semibold text-stone-800">
                        {delivery.route_name ?? "No route"}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold",
                          delivery.status === "Completed"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-900",
                        )}
                      >
                        {delivery.status === "Completed" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {delivery.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-stone-600">
                      Driver: <span className="text-stone-900">{driverLabel}</span>{" "}
                      · {formatDateIN(delivery.delivered_on)} · {stops.length}{" "}
                      stop{stops.length === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>

                {/* Customer Stop Cards */}
                {stops.length === 0 ? (
                  <p className="p-4 text-sm text-stone-500">
                    No items in this delivery.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200">
                    {stops.map((stop) => {
                      const stopKey = `${delivery.id}:${stop.key}`;
                      const isExpanded = expandedStopKey === stopKey;
                      const telHref = buildTelHref(stop.customer_contact);
                      const mapsHref = buildMapsHref(
                        stop.delivery_address,
                        stop.customer_name,
                      );

                      const stopTotalValue = stop.items.reduce((sum, item) => {
                        const qty = item.confirmed_at
                          ? item.delivered
                          : item.ordered_qty;
                        return sum + computeLineValue(qty, item.unit_price);
                      }, 0);

                      return (
                        <article
                          key={stopKey}
                          className="p-4"
                          data-testid={`stop-card-${delivery.id}-${stop.customer_id}`}
                        >
                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-bold text-stone-900">
                                  {stop.customer_name}
                                </h3>
                                <span
                                  className={cn(
                                    "rounded-full px-2.5 py-0.5 text-xs font-bold",
                                    stop.allConfirmed
                                      ? "bg-emerald-100 text-emerald-900"
                                      : "bg-amber-100 text-amber-900",
                                  )}
                                >
                                  {stop.allConfirmed ? "Confirmed" : "Pending"}
                                </span>
                              </div>
                              <p className="mt-1 text-sm text-stone-700">
                                {stop.delivery_address ||
                                  "No delivery address on file"}
                              </p>
                              <p className="mt-0.5 text-xs font-medium text-stone-500">
                                Stop Total: {formatINR(stopTotalValue)}
                              </p>
                            </div>

                            {/* One-handed Call & Maps Action Links (>= 44px touch targets) */}
                            <div className="flex flex-wrap items-center gap-2">
                              {telHref ? (
                                <a
                                  href={telHref}
                                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold text-emerald-900 hover:bg-emerald-100 active:bg-emerald-200"
                                >
                                  <Phone className="h-4 w-4" />
                                  Call
                                </a>
                              ) : null}
                              {mapsHref ? (
                                <a
                                  href={mapsHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-3.5 text-sm font-bold text-sky-900 hover:bg-sky-100 active:bg-sky-200"
                                >
                                  <MapPin className="h-4 w-4" />
                                  Directions
                                </a>
                              ) : null}
                            </div>
                          </div>

                          {/* Line items summary */}
                          <ul className="mt-3 space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2.5">
                            {stop.items.map((item) => {
                              const confirmed = Boolean(item.confirmed_at);
                              const effectiveQty = confirmed
                                ? item.delivered
                                : item.ordered_qty;
                              return (
                                <li
                                  key={item.delivery_item_id}
                                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                                >
                                  <div className="min-w-0">
                                    <span className="font-semibold text-stone-900">
                                      {item.product_name}
                                    </span>{" "}
                                    <span className="text-xs text-stone-500">
                                      (Order #{item.order_id})
                                    </span>
                                    {confirmed ? (
                                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                                        <span className="font-semibold text-emerald-800">
                                          Delivered: {item.delivered} pcs
                                        </span>
                                        {item.returned > 0 ? (
                                          <span className="font-semibold text-red-700">
                                            · Returned: {item.returned} pcs
                                            {item.reason
                                              ? ` (${item.reason})`
                                              : ""}
                                          </span>
                                        ) : null}
                                        {item.over_delivered ? (
                                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-900">
                                            Over-delivered
                                          </span>
                                        ) : null}
                                      </div>
                                    ) : (
                                      <p className="text-xs text-stone-600">
                                        Ordered: {item.ordered_qty} pcs @{" "}
                                        {formatINR(item.unit_price)}
                                      </p>
                                    )}
                                  </div>
                                  <span className="font-bold text-stone-900">
                                    {formatINR(
                                      computeLineValue(
                                        effectiveQty,
                                        item.unit_price,
                                      ),
                                    )}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>

                          {/* Confirm Stop Trigger & Expandable Line-by-line Confirmation UI */}
                          {!stop.allConfirmed && canConfirmThisDelivery ? (
                            <div className="mt-3">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedStopKey(isExpanded ? null : stopKey)
                                }
                                aria-expanded={isExpanded}
                                className={cn(
                                  "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold sm:w-auto",
                                  isExpanded
                                    ? "border border-stone-300 bg-stone-100 text-stone-800 hover:bg-stone-200"
                                    : "bg-amber-700 text-white hover:bg-amber-800",
                                )}
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="h-4 w-4" />
                                    Hide Confirmation
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="h-4 w-4" />
                                    Confirm Stop ({stop.pendingCount} item
                                    {stop.pendingCount === 1 ? "" : "s"})
                                  </>
                                )}
                              </button>

                              {isExpanded ? (
                                <DeliveryConfirmPanel
                                  deliveryId={delivery.id}
                                  items={stop.items}
                                  isSubmitting={
                                    confirmDeliveryMutation.isPending
                                  }
                                  onConfirm={handleConfirmStop}
                                  onCancel={() => setExpandedStopKey(null)}
                                  onConfirmed={() => setExpandedStopKey(null)}
                                />
                              ) : null}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {canCreateDelivery ? (
        <CreateDeliveryDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          routes={routesQuery.data ?? []}
          drivers={driversQuery.data ?? []}
          assignableItems={assignableQuery.data ?? []}
          loadingItems={assignableQuery.isLoading}
          defaultDriverId={isSales ? profile?.userId : undefined}
          lockDriver={isSales}
          submitting={createDeliveryMutation.isPending}
          onSubmitValues={handleCreateDelivery}
        />
      ) : null}
    </div>
  );
}
