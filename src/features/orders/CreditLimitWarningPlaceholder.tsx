import { AlertTriangle, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { formatINR } from "../../lib/format";

export interface CreditLimitWarningPlaceholderProps {
  customerId?: number;
  customerName?: string;
  creditLimit: number;
  orderTotal: number;
}

interface CreditCheckState {
  customerId: number;
  orderTotal: number;
  would_exceed: boolean;
  balance: number;
  limit: number;
}

export function CreditLimitWarningPlaceholder({
  customerId,
  customerName,
  creditLimit,
  orderTotal,
}: CreditLimitWarningPlaceholderProps) {
  const [creditCheck, setCreditCheck] = useState<CreditCheckState | null>(null);

  useEffect(() => {
    if (!customerId || !Number.isInteger(customerId) || customerId <= 0) {
      setCreditCheck(null);
      return;
    }

    let cancelled = false;

    const runCheck = async () => {
      try {
        const mod = await import("../../lib/supabase");
        if (typeof mod?.supabase?.rpc !== "function") return;

        const { data, error } = await mod.supabase.rpc("check_credit", {
          p_customer_id: customerId,
          p_extra_amount: orderTotal,
        });

        if (cancelled || error || !data || typeof data !== "object") {
          return;
        }

        const result = data as Record<string, unknown>;
        setCreditCheck({
          customerId,
          orderTotal,
          would_exceed: Boolean(result.would_exceed),
          balance: Number(result.balance ?? 0),
          limit: Number(result.limit ?? creditLimit),
        });
      } catch {
        // Safely fall back when rendered in unit tests without Supabase env/mock.
      }
    };

    void runCheck();

    return () => {
      cancelled = true;
    };
  }, [customerId, orderTotal, creditLimit]);

  const activeCheck =
    creditCheck &&
    creditCheck.customerId === customerId &&
    creditCheck.orderTotal === orderTotal
      ? creditCheck
      : null;

  const effectiveLimit =
    activeCheck && activeCheck.limit > 0 ? activeCheck.limit : creditLimit;

  if (!customerName || effectiveLimit <= 0) {
    return null;
  }

  if (activeCheck) {
    const projectedBalance = activeCheck.balance + orderTotal;

    if (activeCheck.would_exceed) {
      return (
        <div
          role="status"
          data-testid="credit-limit-warning"
          className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              Balance ({formatINR(activeCheck.balance)}) + order (
              {formatINR(orderTotal)}) = {formatINR(projectedBalance)},
              exceeding {customerName}&apos;s credit limit (
              {formatINR(effectiveLimit)}).
            </p>
            <p className="mt-0.5 text-amber-800">
              Credit limit is a soft warning only — you can still save this
              order.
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
          Current balance for {customerName}:{" "}
          <strong className="text-stone-800">
            {formatINR(activeCheck.balance)}
          </strong>{" "}
          · Credit limit:{" "}
          <strong className="text-stone-800">
            {formatINR(effectiveLimit)}
          </strong>
        </span>
      </div>
    );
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
            order.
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
        <strong className="text-stone-800">{formatINR(creditLimit)}</strong>
      </span>
    </div>
  );
}
