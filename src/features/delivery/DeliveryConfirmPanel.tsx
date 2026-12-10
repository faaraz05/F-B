import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { formatINR } from "../../lib/format";
import type { ConfirmDeliveryInput, DeliveryStopItem } from "./api";
import {
  ConfirmDeliveryLineSchema,
  computeLineValue,
  computeStopValues,
  generateClientRequestId,
  isOverDeliveredLine,
} from "./schemas";

interface LineDraft {
  delivery_item_id: number;
  order_item_id: number;
  order_id: number;
  product_name: string;
  recyclable: boolean;
  ordered_qty: number;
  unit_price: number;
  delivered: string;
  returned: string;
  reason: string;
  over_delivered: boolean;
}

interface DeliveryConfirmPanelProps {
  deliveryId: number;
  items: DeliveryStopItem[];
  onConfirm: (input: ConfirmDeliveryInput) => Promise<void>;
  isSubmitting?: boolean;
  onCancel?: () => void;
  onConfirmed?: () => void;
}

const QUICK_RETURN_REASONS = [
  "Damaged",
  "Customer rejected",
  "Short supply",
  "Excess stock",
];

function buildInitialDrafts(items: DeliveryStopItem[]): LineDraft[] {
  return items
    .filter((item) => !item.confirmed_at)
    .map((item) => ({
      delivery_item_id: item.delivery_item_id,
      order_item_id: item.order_item_id,
      order_id: item.order_id,
      product_name: item.product_name,
      recyclable: item.recyclable,
      ordered_qty: item.ordered_qty,
      unit_price: item.unit_price,
      delivered: String(item.ordered_qty),
      returned: "0",
      reason: item.reason ?? "",
      over_delivered: item.over_delivered,
    }));
}

function parseNonNegInt(raw: string): number {
  if (raw.trim() === "") return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

export function DeliveryConfirmPanel({
  deliveryId,
  items,
  onConfirm,
  isSubmitting = false,
  onCancel,
  onConfirmed,
}: DeliveryConfirmPanelProps) {
  const pendingKey = items
    .filter((i) => !i.confirmed_at)
    .map((i) => i.delivery_item_id)
    .join(",");

  const [drafts, setDrafts] = useState<LineDraft[]>(() =>
    buildInitialDrafts(items),
  );
  const [lineErrors, setLineErrors] = useState<
    Record<number, { delivered?: string; returned?: string; reason?: string; over_delivered?: string }>
  >({});
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);

  // Stable idempotency UUID per confirmation attempt: kept identical across retries on flaky connection
  const clientRequestIdRef = useRef<string>(generateClientRequestId());

  useEffect(() => {
    setDrafts(buildInitialDrafts(items));
    setLineErrors({});
    setNetworkError(null);
    clientRequestIdRef.current = generateClientRequestId();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deliveryId, pendingKey]);

  const stopTotals = useMemo(
    () =>
      computeStopValues(
        drafts.map((d) => ({
          orderedQty: d.ordered_qty,
          delivered: parseNonNegInt(d.delivered),
          returned: parseNonNegInt(d.returned),
          unitPrice: d.unit_price,
        })),
      ),
    [drafts],
  );

  const updateDraft = (
    orderItemId: number,
    updater: (prev: LineDraft) => LineDraft,
  ) => {
    setDrafts((prev) =>
      prev.map((d) => (d.order_item_id === orderItemId ? updater(d) : d)),
    );
    setLineErrors((prev) => {
      if (!prev[orderItemId]) return prev;
      const next = { ...prev };
      delete next[orderItemId];
      return next;
    });
  };

  const stepField = (
    orderItemId: number,
    field: "delivered" | "returned",
    delta: number,
  ) => {
    updateDraft(orderItemId, (prev) => {
      const current = parseNonNegInt(prev[field]);
      const nextVal = Math.max(0, current + delta);
      const nextDelivered =
        field === "delivered" ? nextVal : parseNonNegInt(prev.delivered);
      const nextReturned =
        field === "returned" ? nextVal : parseNonNegInt(prev.returned);
      const stillOver = isOverDeliveredLine(
        nextDelivered,
        nextReturned,
        prev.ordered_qty,
      );
      return {
        ...prev,
        [field]: String(nextVal),
        over_delivered: stillOver ? prev.over_delivered : false,
      };
    });
  };

  const submitConfirmation = async () => {
    if (isSubmitting || localSubmitting || drafts.length === 0) return;

    const nextErrors: Record<
      number,
      {
        delivered?: string;
        returned?: string;
        reason?: string;
        over_delivered?: string;
      }
    > = {};
    const validatedLines: ConfirmDeliveryInput["lines"] = [];

    for (const draft of drafts) {
      const deliveredNum =
        draft.delivered.trim() === "" ? NaN : Number(draft.delivered);
      const returnedNum =
        draft.returned.trim() === "" ? 0 : Number(draft.returned);

      const parsed = ConfirmDeliveryLineSchema.safeParse({
        delivery_item_id: draft.delivery_item_id,
        order_item_id: draft.order_item_id,
        ordered_qty: draft.ordered_qty,
        delivered: deliveredNum,
        returned: returnedNum,
        reason: draft.reason,
        over_delivered: draft.over_delivered,
      });

      if (!parsed.success) {
        const errs: {
          delivered?: string;
          returned?: string;
          reason?: string;
          over_delivered?: string;
        } = {};
        for (const issue of parsed.error.issues) {
          const field = String(issue.path[0] ?? "delivered") as
            | "delivered"
            | "returned"
            | "reason"
            | "over_delivered";
          if (!errs[field]) {
            errs[field] = issue.message;
          }
        }
        nextErrors[draft.order_item_id] = errs;
      } else {
        validatedLines.push({
          delivery_item_id: draft.delivery_item_id,
          order_item_id: parsed.data.order_item_id,
          delivered: parsed.data.delivered,
          returned: parsed.data.returned,
          reason: parsed.data.reason ? parsed.data.reason : null,
          over_delivered: parsed.data.over_delivered,
        });
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setLineErrors(nextErrors);
      return;
    }

    setLineErrors({});
    setNetworkError(null);
    setLocalSubmitting(true);

    try {
      await onConfirm({
        delivery_id: deliveryId,
        lines: validatedLines,
        client_request_id: clientRequestIdRef.current,
      });
      // Generate a fresh key only after a successful confirmation
      clientRequestIdRef.current = generateClientRequestId();
      onConfirmed?.();
    } catch (err) {
      // Keep clientRequestIdRef.current intact so retry is idempotent!
      setNetworkError(
        err instanceof Error
          ? err.message
          : "Network error while confirming delivery. Please retry.",
      );
    } finally {
      setLocalSubmitting(false);
    }
  };

  if (drafts.length === 0) {
    return null;
  }

  const busy = isSubmitting || localSubmitting;

  return (
    <div
      className="mt-3 space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3 sm:p-4"
      data-testid={`confirm-panel-${deliveryId}`}
    >
      {networkError ? (
        <div
          role="alert"
          className="rounded-lg border-2 border-red-300 bg-red-50 p-3 text-red-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">
                Delivery confirmation not saved
              </p>
              <p className="mt-0.5 text-sm text-red-800">{networkError}</p>
              <p className="mt-1 text-xs text-red-700">
                Retrying safely reuses the same request ID so items will not be
                double-recorded.
              </p>
              <button
                type="button"
                onClick={() => void submitConfirmation()}
                disabled={busy}
                className="mt-2.5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />
                {busy ? "Retrying..." : "Retry Confirmation"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        {drafts.map((draft) => {
          const deliveredNum = parseNonNegInt(draft.delivered);
          const returnedNum = parseNonNegInt(draft.returned);
          const overByQty = deliveredNum > draft.ordered_qty;
          const overCombined = isOverDeliveredLine(
            deliveredNum,
            returnedNum,
            draft.ordered_qty,
          );
          const lineValue = computeLineValue(deliveredNum, draft.unit_price);
          const orderedLineValue = computeLineValue(
            draft.ordered_qty,
            draft.unit_price,
          );
          const errs = lineErrors[draft.order_item_id] ?? {};

          return (
            <div
              key={draft.order_item_id}
              className="space-y-3 rounded-lg border border-stone-200 bg-white p-3 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-base font-bold text-stone-900">
                      {draft.product_name}
                    </h4>
                    {overByQty || overCombined ? (
                      <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                        Over-delivered
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs font-medium text-stone-600">
                    Order #{draft.order_id} · Ordered:{" "}
                    <span className="font-bold text-stone-900">
                      {draft.ordered_qty} pcs
                    </span>{" "}
                    @ {formatINR(draft.unit_price)}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs font-medium text-stone-500">
                    Line Value
                  </p>
                  <p
                    className="text-base font-bold text-stone-900"
                    data-testid={`line-value-${draft.order_item_id}`}
                  >
                    {formatINR(lineValue)}
                  </p>
                  {lineValue !== orderedLineValue ? (
                    <p className="text-xs text-stone-500">
                      Ordered: {formatINR(orderedLineValue)}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Delivered & Returned large one-handed steppers */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`delivered-${draft.order_item_id}`}
                    className="block text-xs font-semibold text-stone-700"
                  >
                    Delivered Qty ({draft.product_name})
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease delivered ${draft.product_name}`}
                      onClick={() =>
                        stepField(draft.order_item_id, "delivered", -1)
                      }
                      disabled={busy || deliveredNum <= 0}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-stone-300 bg-stone-100 text-stone-900 active:bg-stone-200 disabled:opacity-40"
                    >
                      <Minus className="h-5 w-5" />
                    </button>
                    <input
                      id={`delivered-${draft.order_item_id}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={draft.delivered}
                      disabled={busy}
                      onChange={(e) => {
                        const val = e.target.value;
                        const num = parseNonNegInt(val);
                        updateDraft(draft.order_item_id, (prev) => {
                          const ret = parseNonNegInt(prev.returned);
                          const stillOver = isOverDeliveredLine(
                            num,
                            ret,
                            prev.ordered_qty,
                          );
                          return {
                            ...prev,
                            delivered: val,
                            over_delivered: stillOver
                              ? prev.over_delivered
                              : false,
                          };
                        });
                      }}
                      className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-center text-lg font-bold text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={`Increase delivered ${draft.product_name}`}
                      onClick={() =>
                        stepField(draft.order_item_id, "delivered", 1)
                      }
                      disabled={busy}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-stone-300 bg-stone-100 text-stone-900 active:bg-stone-200 disabled:opacity-40"
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>
                  {errs.delivered ? (
                    <p className="mt-1 text-xs font-medium text-red-700">
                      {errs.delivered}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor={`returned-${draft.order_item_id}`}
                    className="block text-xs font-semibold text-stone-700"
                  >
                    Returned Qty ({draft.product_name})
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease returned ${draft.product_name}`}
                      onClick={() =>
                        stepField(draft.order_item_id, "returned", -1)
                      }
                      disabled={busy || returnedNum <= 0}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-stone-300 bg-stone-100 text-stone-900 active:bg-stone-200 disabled:opacity-40"
                    >
                      <Minus className="h-5 w-5" />
                    </button>
                    <input
                      id={`returned-${draft.order_item_id}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={draft.returned}
                      disabled={busy}
                      onChange={(e) => {
                        const val = e.target.value;
                        const num = parseNonNegInt(val);
                        updateDraft(draft.order_item_id, (prev) => {
                          const del = parseNonNegInt(prev.delivered);
                          const stillOver = isOverDeliveredLine(
                            del,
                            num,
                            prev.ordered_qty,
                          );
                          return {
                            ...prev,
                            returned: val,
                            over_delivered: stillOver
                              ? prev.over_delivered
                              : false,
                          };
                        });
                      }}
                      className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-center text-lg font-bold text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={`Increase returned ${draft.product_name}`}
                      onClick={() =>
                        stepField(draft.order_item_id, "returned", 1)
                      }
                      disabled={busy}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-stone-300 bg-stone-100 text-stone-900 active:bg-stone-200 disabled:opacity-40"
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>
                  {errs.returned ? (
                    <p className="mt-1 text-xs font-medium text-red-700">
                      {errs.returned}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Reason input (mandatory when returned > 0) */}
              {(returnedNum > 0 || draft.reason.trim() !== "") && (
                <div className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <label
                      htmlFor={`reason-${draft.order_item_id}`}
                      className="text-xs font-semibold text-stone-800"
                    >
                      Return Reason {returnedNum > 0 ? "*" : ""}
                    </label>
                    <span className="text-[11px] font-medium text-stone-500">
                      {draft.recyclable
                        ? "Recyclable (to recycled stock)"
                        : "Non-recyclable (booked as wastage)"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_RETURN_REASONS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        aria-pressed={draft.reason === chip}
                        disabled={busy}
                        onClick={() =>
                          updateDraft(draft.order_item_id, (prev) => ({
                            ...prev,
                            reason: chip,
                          }))
                        }
                        className={cn(
                          "min-h-[44px] rounded-full border px-3.5 text-xs font-medium",
                          draft.reason === chip
                            ? "border-amber-700 bg-amber-100 text-amber-950"
                            : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100",
                        )}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                  <input
                    id={`reason-${draft.order_item_id}`}
                    type="text"
                    value={draft.reason}
                    disabled={busy}
                    onChange={(e) =>
                      updateDraft(draft.order_item_id, (prev) => ({
                        ...prev,
                        reason: e.target.value,
                      }))
                    }
                    placeholder="Enter reason for returned/damaged goods"
                    className="min-h-[44px] w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
                  />
                  {errs.reason ? (
                    <p className="text-xs font-medium text-red-700">
                      {errs.reason}
                    </p>
                  ) : null}
                </div>
              )}

              {/* Explicit Over-Delivery Confirmation per D-06 */}
              {overCombined ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5">
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={draft.over_delivered}
                      disabled={busy}
                      onChange={(e) =>
                        updateDraft(draft.order_item_id, (prev) => ({
                          ...prev,
                          over_delivered: e.target.checked,
                        }))
                      }
                      className="mt-1 h-5 w-5 shrink-0 rounded accent-amber-700"
                    />
                    <span className="text-sm font-medium text-amber-950">
                      Confirm over-delivery ({draft.product_name}): delivered (
                      {deliveredNum}) + returned ({returnedNum}) exceeds ordered
                      qty ({draft.ordered_qty}). Order quantity will be updated
                      for billing.
                    </span>
                  </label>
                  {errs.over_delivered ? (
                    <p className="mt-1 text-xs font-semibold text-red-700">
                      {errs.over_delivered}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Live recalculated order value summary (DEL-3) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3.5 py-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
            Recalculated Value (DEL-3)
          </p>
          <p className="text-xs text-stone-600">
            Ordered: {formatINR(stopTotals.orderedTotal)}
            {stopTotals.returnedReduction > 0
              ? ` · Returns reduce due by ${formatINR(stopTotals.returnedReduction)}`
              : ""}
          </p>
        </div>
        <p
          className="text-xl font-extrabold text-stone-900"
          data-testid={`recalculated-total-${deliveryId}`}
        >
          {formatINR(stopTotals.deliveredTotal)}
        </p>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[48px] rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void submitConfirmation()}
          disabled={busy}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-700 px-5 text-base font-bold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
        >
          <CheckCircle2 className="h-5 w-5" />
          {busy ? "Confirming..." : "Confirm Delivery"}
        </button>
      </div>
    </div>
  );
}
