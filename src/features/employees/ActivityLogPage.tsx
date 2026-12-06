import { ChevronLeft, ChevronRight, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "../../app/auth";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { formatDateTimeIN, todayIST } from "../../lib/format";
import { useActivityLog, useEmployees } from "./hooks";
import { ACTIVITY_LOG_ENTITIES, USER_ROLE_LABELS } from "./schemas";

const PAGE_SIZE = 20;

function sanitizeChangesText(changes: unknown): string {
  if (changes === null || changes === undefined) {
    return "—";
  }
  if (typeof changes !== "object" || Array.isArray(changes)) {
    return String(changes);
  }

  const entries = Object.entries(changes as Record<string, unknown>).filter(
    ([key]) => !key.toLowerCase().includes("password"),
  );

  if (entries.length === 0) {
    return "—";
  }

  return entries
    .map(([key, value]) => {
      if (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        "old" in value &&
        "new" in value
      ) {
        const diff = value as { old: unknown; new: unknown };
        return `${key}: ${String(diff.old ?? "null")} → ${String(diff.new ?? "null")}`;
      }
      return `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`;
    })
    .join(" · ");
}

export function ActivityLogPage() {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";

  const [page, setPage] = useState(1);
  const [userIdFilter, setUserIdFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  const employeesQuery = useEmployees(isOwner);
  const activityQuery = useActivityLog(
    {
      page,
      pageSize: PAGE_SIZE,
      userId: userIdFilter || undefined,
      entity: entityFilter || undefined,
      date: dateFilter || undefined,
    },
    isOwner,
  );

  const userMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employeesQuery.data ?? []) {
      if (emp.user_id) {
        const roleLabel = emp.role ? ` (${USER_ROLE_LABELS[emp.role]})` : "";
        map.set(emp.user_id, `${emp.name}${roleLabel}`);
      }
    }
    return map;
  }, [employeesQuery.data]);

  const userOptions = useMemo(
    () => (employeesQuery.data ?? []).filter((emp) => Boolean(emp.user_id)),
    [employeesQuery.data],
  );

  if (!isOwner) {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-700" />
        <h2 className="mt-3 text-base font-semibold text-stone-900">
          Owner Access Required
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Only the business owner can view the system activity log.
        </p>
      </div>
    );
  }

  const rows = activityQuery.data?.rows ?? [];
  const totalCount = activityQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const startIndex = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(page * PAGE_SIZE, totalCount);

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Activity Log</h2>
          <p className="text-sm text-stone-500">
            Read-only audit trail of changes across the system (EMP-3). All
            times shown in Asia/Kolkata (IST).
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-lg border border-stone-200 bg-white p-3 sm:grid-cols-4">
        <div>
          <label
            htmlFor="activity-filter-user"
            className="block text-xs font-medium text-stone-600"
          >
            User
          </label>
          <select
            id="activity-filter-user"
            value={userIdFilter}
            onChange={(e) => {
              setUserIdFilter(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="">All users</option>
            {userOptions.map((emp) => (
              <option key={emp.user_id!} value={emp.user_id!}>
                {emp.name}
                {emp.role ? ` (${USER_ROLE_LABELS[emp.role]})` : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="activity-filter-entity"
            className="block text-xs font-medium text-stone-600"
          >
            Entity
          </label>
          <select
            id="activity-filter-entity"
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="">All entities</option>
            {ACTIVITY_LOG_ENTITIES.map((entity) => (
              <option key={entity} value={entity}>
                {entity}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="activity-filter-date"
            className="block text-xs font-medium text-stone-600"
          >
            Business Date (IST)
          </label>
          <input
            id="activity-filter-date"
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          />
        </div>

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => {
              setDateFilter(todayIST());
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            Today (IST)
          </button>
          <button
            type="button"
            onClick={() => {
              setUserIdFilter("");
              setEntityFilter("");
              setDateFilter("");
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            Clear
          </button>
        </div>
      </div>

      {activityQuery.isLoading ? (
        <LoadingState label="Loading activity log..." />
      ) : activityQuery.isError ? (
        <ErrorState
          message={activityQuery.error.message}
          onRetry={() => void activityQuery.refetch()}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Time (IST)</th>
                  <th className="px-4 py-3 whitespace-nowrap">User</th>
                  <th className="px-4 py-3 whitespace-nowrap">Action</th>
                  <th className="px-4 py-3 whitespace-nowrap">Entity</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-stone-500"
                    >
                      No activity log entries match the current filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((entry) => (
                    <tr key={entry.id} className="bg-white">
                      <td className="px-4 py-3 whitespace-nowrap text-stone-700">
                        {formatDateTimeIN(entry.at)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-stone-800">
                        {entry.user_id
                          ? (userMap.get(entry.user_id) ??
                            entry.user_id.slice(0, 8))
                          : "System"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex rounded bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-800">
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-stone-700">
                        {entry.entity} #{entry.entity_id}
                      </td>
                      <td className="max-w-md truncate px-4 py-3 text-xs text-stone-600">
                        {sanitizeChangesText(entry.changes)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-center justify-between gap-2 text-xs text-stone-600 sm:flex-row">
            <span>
              Showing {startIndex}–{endIndex} of {totalCount} record
              {totalCount === 1 ? "" : "s"} · Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || activityQuery.isFetching}
                className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || activityQuery.isFetching}
                className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
