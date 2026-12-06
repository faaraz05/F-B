import { cn } from "../../lib/cn";
import type { OrderStatus } from "./schemas";

const STATUS_STYLES: Record<OrderStatus, string> = {
  New: "bg-sky-100 text-sky-800",
  Pending: "bg-amber-100 text-amber-900",
  Delivered: "bg-emerald-100 text-emerald-800",
  Cancelled: "bg-red-100 text-red-800",
};

export function OrderStatusBadge({ status }: { status: string }) {
  const style =
    STATUS_STYLES[status as OrderStatus] ?? "bg-stone-100 text-stone-700";

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        style,
      )}
    >
      {status}
    </span>
  );
}
