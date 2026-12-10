import { useQuery } from "@tanstack/react-query";
import { fetchCustomerCreditReport, fetchSalesSummaryReport } from "./api";
import type { SalesGroupBy } from "./schemas";

export const reportKeys = {
  all: ["reports"] as const,
  customerCredit: (asOf: string) =>
    [...reportKeys.all, "customer-credit", asOf] as const,
  salesSummary: (fromDate: string, toDate: string, groupBy: SalesGroupBy) =>
    [...reportKeys.all, "sales-summary", fromDate, toDate, groupBy] as const,
};

export function useCustomerCreditReport(asOf: string, enabled = true) {
  return useQuery({
    queryKey: reportKeys.customerCredit(asOf),
    queryFn: () => fetchCustomerCreditReport(asOf),
    enabled: enabled && Boolean(asOf),
  });
}

export function useSalesSummaryReport(
  fromDate: string,
  toDate: string,
  groupBy: SalesGroupBy,
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.salesSummary(fromDate, toDate, groupBy),
    queryFn: () => fetchSalesSummaryReport(fromDate, toDate, groupBy),
    enabled:
      enabled && Boolean(fromDate) && Boolean(toDate) && fromDate <= toDate,
  });
}
