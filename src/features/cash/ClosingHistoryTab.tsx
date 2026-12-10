import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import type { UserProfile } from "../../app/auth";
import { DataTable } from "../../components/DataTable";
import { formatDateIN, formatINR } from "../../lib/format";
import { formatClosedByDisplay, type CashClosingRow } from "./api";

interface ClosingHistoryTabProps {
  closings: CashClosingRow[];
  staffMap: Map<string, string>;
  currentProfile: UserProfile | null;
  onSelectDate?: (closingDate: string) => void;
}

export function ClosingHistoryTab({
  closings,
  staffMap,
  currentProfile,
  onSelectDate,
}: ClosingHistoryTabProps) {
  const columns = useMemo<ColumnDef<CashClosingRow, unknown>[]>(
    () => [
      {
        accessorKey: "closing_date",
        header: "Closing Date",
        cell: ({ row }) => (
          <span className="font-medium text-stone-900">
            {formatDateIN(row.original.closing_date)}
          </span>
        ),
      },
      {
        accessorKey: "opening_float",
        header: "Opening Float",
        cell: ({ row }) => formatINR(row.original.opening_float),
      },
      {
        accessorKey: "expected_cash",
        header: "Expected Cash",
        cell: ({ row }) => formatINR(row.original.expected_cash),
      },
      {
        accessorKey: "actual_cash",
        header: "Actual Cash",
        cell: ({ row }) => (
          <span className="font-semibold text-stone-900">
            {formatINR(row.original.actual_cash)}
          </span>
        ),
      },
      {
        accessorKey: "diff",
        header: "Diff",
        cell: ({ row }) => {
          const diff = Number(row.original.diff);
          const color =
            diff === 0
              ? "text-emerald-700"
              : diff > 0
                ? "text-blue-700"
                : "text-red-700";
          return (
            <span className={`font-semibold ${color}`}>{formatINR(diff)}</span>
          );
        },
      },
      {
        accessorKey: "float_change_reason",
        header: "Float Change Reason",
        cell: ({ row }) => (
          <span className="max-w-xs truncate text-stone-600">
            {row.original.float_change_reason || "—"}
          </span>
        ),
      },
      {
        accessorKey: "closed_by",
        header: "Closed By",
        cell: ({ row }) => (
          <span title={row.original.closed_by}>
            {formatClosedByDisplay(
              row.original.closed_by,
              staffMap,
              currentProfile,
            )}
          </span>
        ),
      },
    ],
    [staffMap, currentProfile],
  );

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-5">
      <div className="mb-3">
        <h2 className="text-base font-semibold text-stone-900">
          Closing History
        </h2>
        <p className="text-xs text-stone-500">
          Immutable log of closed business days. Click a row to inspect its
          read-only cash breakdown.
        </p>
      </div>

      <DataTable
        data={closings}
        columns={columns}
        searchPlaceholder="Search by date, reason, or user..."
        emptyMessage="No cash closings recorded yet."
        onRowClick={
          onSelectDate ? (row) => onSelectDate(row.closing_date) : undefined
        }
      />
    </div>
  );
}
