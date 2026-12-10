import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type { PosSaleValues, VoidPosSaleValues } from "./schemas";

export const posKeys = {
  all: ["pos"] as const,
  products: ["pos", "products"] as const,
  customers: ["pos", "customers"] as const,
  customerPrices: (customerId: number) =>
    ["pos", "customer-prices", customerId] as const,
  customerBalances: ["pos", "customer-balances"] as const,
  sales: ["pos", "sales"] as const,
  cashClosings: ["pos", "cash-closings"] as const,
  creditCheck: (customerId: number, extraAmount: number) =>
    ["pos", "credit-check", customerId, extraAmount] as const,
};

export function usePosProducts(enabled = true) {
  return useQuery({
    queryKey: posKeys.products,
    queryFn: api.listPosProducts,
    enabled,
  });
}

export function usePosCustomers(enabled = true) {
  return useQuery({
    queryKey: posKeys.customers,
    queryFn: api.listPosCustomers,
    enabled,
  });
}

export function usePosCustomerPrices(customerId: number | null, enabled = true) {
  return useQuery({
    queryKey: posKeys.customerPrices(customerId ?? 0),
    queryFn: () => api.listPosCustomerPrices(customerId as number),
    enabled: enabled && customerId !== null && customerId > 0,
  });
}

export function usePosCustomerBalances(enabled = true) {
  return useQuery({
    queryKey: posKeys.customerBalances,
    queryFn: api.listPosCustomerBalances,
    enabled,
  });
}

export function usePosSales(enabled = true) {
  return useQuery({
    queryKey: posKeys.sales,
    queryFn: api.listPosSales,
    enabled,
  });
}

export function usePosCashClosings(enabled = true) {
  return useQuery({
    queryKey: posKeys.cashClosings,
    queryFn: api.listCashClosings,
    enabled,
  });
}

export function usePosCheckCredit(
  customerId: number | null,
  extraAmount: number,
  enabled = true,
) {
  return useQuery({
    queryKey: posKeys.creditCheck(customerId ?? 0, extraAmount),
    queryFn: () => api.checkCustomerCredit(customerId as number, extraAmount),
    enabled: enabled && customerId !== null && customerId > 0,
  });
}

export function useCreatePosSale() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: PosSaleValues;
      clientRequestId: string;
    }) => api.createPosSale(values, clientRequestId),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: posKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["production"] });
      void queryClient.invalidateQueries({ queryKey: ["cash"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });

      if (result.credit_warning) {
        toast({
          title: `Bill ${result.bill_no} saved (Credit limit exceeded)`,
          description:
            "Sale recorded. Customer balance is now above their credit limit.",
          variant: "info",
          durationMs: 6000,
        });
      } else {
        toast({
          title: `Bill ${result.bill_no} completed`,
          variant: "success",
        });
      }
    },
    onError: (err: Error) => {
      toast({
        title: "Could not complete sale",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useVoidPosSale() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: VoidPosSaleValues) => api.voidPosSale(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: posKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["production"] });
      void queryClient.invalidateQueries({ queryKey: ["cash"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });

      toast({ title: "Bill voided", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not void bill",
        description: err.message,
        variant: "error",
      });
    },
  });
}
