import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { FormDialog } from "../../components/FormDialog";
import { formatDateIN, formatINR } from "../../lib/format";
import type { PosSaleRecord } from "./api";
import { VoidPosSaleSchema, type VoidPosSaleValues } from "./schemas";

export interface VoidSaleDialogProps {
  sale: PosSaleRecord | null;
  today: string;
  isSaleDateClosed: boolean;
  onClose: () => void;
  onConfirmVoid: (values: VoidPosSaleValues) => Promise<void>;
  submitting?: boolean;
}

export function VoidSaleDialog({
  sale,
  today,
  isSaleDateClosed,
  onClose,
  onConfirmVoid,
  submitting = false,
}: VoidSaleDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sale) {
      setReason("");
      setError(null);
    }
  }, [sale]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sale) return;
    setError(null);

    const parsed = VoidPosSaleSchema.safeParse({
      sale_id: sale.id,
      reason,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Void reason is mandatory.");
      return;
    }

    try {
      await onConfirmVoid(parsed.data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not void bill.");
    }
  };

  const isClosedOrPast =
    Boolean(sale) && (isSaleDateClosed || sale?.sale_date !== today);

  return (
    <FormDialog
      open={Boolean(sale)}
      onClose={submitting ? () => {} : onClose}
      title={sale ? `Void Bill ${sale.bill_no}` : "Void Bill"}
      description="Voiding reverses finished goods stock and payment effects with an audit log entry."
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
            form="void-pos-sale-form"
            disabled={submitting}
            className="min-h-[44px] rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? "Voiding..." : "Confirm Void"}
          </button>
        </>
      }
    >
      {sale ? (
        <form
          id="void-pos-sale-form"
          onSubmit={handleSubmit}
          className="space-y-4"
          noValidate
        >
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-stone-900">
                {sale.bill_no}
              </span>
              <span className="font-bold text-stone-900">
                {formatINR(sale.total)}
              </span>
            </div>
            <p className="mt-1 text-xs text-stone-600">
              Date: {formatDateIN(sale.sale_date)} · Customer:{" "}
              {sale.customers?.name ?? "Walk-in"}
            </p>
          </div>

          {isClosedOrPast ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                This bill is from{" "}
                {isSaleDateClosed ? "a closed day" : "an earlier date"} (
                {formatDateIN(sale.sale_date)}). Its stored cash closing row
                will not change; the refund posts on today&apos;s date (
                {formatDateIN(today)}).
              </span>
            </div>
          ) : null}

          <div>
            <label
              htmlFor="void-sale-reason"
              className="block text-sm font-medium text-stone-700"
            >
              Void Reason *
            </label>
            <textarea
              id="void-sale-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Wrong item count entered, customer cancelled at counter"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-red-600 focus:ring-1 focus:ring-red-600 focus:outline-none"
            />
            {error ? (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {error}
              </p>
            ) : null}
          </div>
        </form>
      ) : null}
    </FormDialog>
  );
}
