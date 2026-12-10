import { useQuery } from "@tanstack/react-query";
import { fetchDashboardSummary } from "./api";
import type { DateRangeInput } from "./schemas";

export const dashboardKeys = {
  all: ["dashboard"] as const,
  summary: (fromDate: string, toDate: string) =>
    [...dashboardKeys.all, "summary", fromDate, toDate] as const,
};

export function useDashboardSummary(
  range: DateRangeInput,
  options: { enabled?: boolean; isValidRange?: boolean } = {},
) {
  const { enabled = true, isValidRange = true } = options;

  return useQuery({
    queryKey: dashboardKeys.summary(range.from_date, range.to_date),
    queryFn: () => fetchDashboardSummary(range),
    enabled:
      enabled &&
      isValidRange &&
      Boolean(range.from_date) &&
      Boolean(range.to_date),
  });
}
