import { AlertTriangle, Info } from "lucide-react";
import { formatINR } from "../../lib/format";

export interface CreditLimitWarningPlaceholderProps {
  customerName?: string;
  creditLimit: number;
  orderTotal: number;
}

// TODO: Week 4 - wire live customer balance once payments & ledger views exist
export function CreditLimitWarningPlaceholder({
  customerName,
  creditLimit,
  orderTotal,
}: CreditLimitWarningPlaceholderProps) {
  if (!customerName || creditLimit <= 0) {
    return null;
  }

  const orderExceedsLimit = orderTotal > creditLimit;

  if (orderExceedsLimit) {
    return (
      <div
        role="status"
        data-testid="credit-limit-warning"
        className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">
            Order total ({formatINR(orderTotal)}) exceeds {customerName}&apos;s
            credit limit ({formatINR(creditLimit)}).
          </p>
          <p className="mt-0.5 text-amber-800">
            Credit limit is a soft warning only — you can still save this
            order. Live balance checks will appear once Week 4 payments &amp;
            ledger views are connected.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="credit-limit-info"
      className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600"
    >
      <Info className="h-3.5 w-3.5 shrink-0 text-stone-500" />
      <span>
        Credit limit for {customerName}:{" "}
        <strong className="text-stone-800">{formatINR(creditLimit)}</strong>{" "}
        (live balance check pending Week 4 ledger).
      </span>
    </div>
  );
}
