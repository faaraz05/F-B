import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserRole } from "../../app/auth";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type {
  AllocatePaymentValues,
  OpeningBalanceValues,
  RecordPaymentValues,
} from "./schemas";

export const paymentKeys = {
  all: ["payments"] as const,
  list: (customerId?: number, role?: UserRole, userId?: string) =>
    ["payments", "list", customerId ?? "all", role ?? "anon", userId ?? ""] as const,
  customers: ["payments", "customers"] as const,
  targets: (customerId: number, role?: UserRole) =>
    ["payments", "targets", customerId, role ?? "anon"] as const,
  balances: (role?: UserRole) => ["payments", "balances", role ?? "anon"] as const,
  customerBalance: (customerId: number, role?: UserRole) =>
    ["payments", "balance", customerId, role ?? "anon"] as const,
  ageing: ["payments", "ageing"] as const,
  creditReport: ["payments", "credit-report"] as const,
  handovers: ["payments", "handovers"] as const,
  ledger: (customerId: number) => ["payments", "ledger", customerId] as const,
  customerOrders: (customerId: number) =>
    ["payments", "customer-orders", customerId] as const,
};

export function usePaymentCustomers() {
  return useQuery({
    queryKey: paymentKeys.customers,
    queryFn: api.listPaymentCustomers,
  });
}

export function usePayments(params?: {
  customerId?: number;
  role?: UserRole;
  currentUserId?: string;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: paymentKeys.list(
      params?.customerId,
      params?.role,
      params?.currentUserId,
    ),
    queryFn: () =>
      api.listPayments({
        customerId: params?.customerId,
        role: params?.role,
        currentUserId: params?.currentUserId,
      }),
    enabled: params?.enabled ?? true,
  });
}

export function useOpenAllocationTargets(
  customerId: number,
  role?: UserRole,
  enabled = true,
) {
  return useQuery({
    queryKey: paymentKeys.targets(customerId, role),
    queryFn: () => api.listOpenAllocationTargets({ customerId, role }),
    enabled: enabled && Number.isInteger(customerId) && customerId > 0,
  });
}

export function useCustomerBalances(role?: UserRole, enabled = true) {
  return useQuery({
    queryKey: paymentKeys.balances(role),
    queryFn: () => api.listCustomerBalances(role),
    enabled,
  });
}

export function useCustomerBalance(
  customerId: number,
  role?: UserRole,
  enabled = true,
) {
  return useQuery({
    queryKey: paymentKeys.customerBalance(customerId, role),
    queryFn: () => api.getCustomerBalance(customerId, role),
    enabled: enabled && Number.isInteger(customerId) && customerId > 0,
  });
}

export function useCustomerAgeing(enabled = true) {
  return useQuery({
    queryKey: paymentKeys.ageing,
    queryFn: api.listCustomerAgeing,
    enabled,
  });
}

export function useCreditReport(enabled = true) {
  return useQuery({
    queryKey: paymentKeys.creditReport,
    queryFn: api.listCreditReport,
    enabled,
  });
}

export function useUnhandedOverCash(enabled = true) {
  return useQuery({
    queryKey: paymentKeys.handovers,
    queryFn: api.listUnhandedOverCashPayments,
    enabled,
  });
}

export function useCustomerLedger(customerId: number, enabled = true) {
  return useQuery({
    queryKey: paymentKeys.ledger(customerId),
    queryFn: () => api.listCustomerLedger(customerId),
    enabled: enabled && Number.isInteger(customerId) && customerId > 0,
  });
}

export function useCustomerOrderHistory(customerId: number, enabled = true) {
  return useQuery({
    queryKey: paymentKeys.customerOrders(customerId),
    queryFn: () => api.listCustomerOrderHistory(customerId),
    enabled: enabled && Number.isInteger(customerId) && customerId > 0,
  });
}

function invalidatePaymentDomain(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: paymentKeys.all });
  void queryClient.invalidateQueries({ queryKey: ["orders"] });
  void queryClient.invalidateQueries({ queryKey: ["customers"] });
}

export function useRecordPayment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: RecordPaymentValues;
      clientRequestId: string;
    }) => api.recordPayment(values, clientRequestId),
    onSuccess: () => {
      invalidatePaymentDomain(queryClient);
      toast({ title: "Payment recorded", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not record payment",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useAllocatePayment() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: AllocatePaymentValues) => api.allocatePayment(values),
    onSuccess: () => {
      invalidatePaymentDomain(queryClient);
      toast({ title: "Payment allocated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Allocation failed",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useReceiveCashHandover() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (paymentIds: number[]) => api.receiveCashHandover(paymentIds),
    onSuccess: (count) => {
      invalidatePaymentDomain(queryClient);
      toast({
        title: "Cash handover received",
        description:
          count === 1
            ? "1 cash receipt marked as handed over."
            : `${count} cash receipts marked as handed over.`,
        variant: "success",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not receive cash handover",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetOpeningBalance() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: OpeningBalanceValues) => api.setOpeningBalance(values),
    onSuccess: () => {
      invalidatePaymentDomain(queryClient);
      toast({ title: "Opening balance updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update opening balance",
        description: err.message,
        variant: "error",
      });
    },
  });
}
