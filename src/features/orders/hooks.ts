import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type {
  CancelOrderValues,
  EditOrderValues,
  OrderFormValues,
  RepeatOrderValues,
  TemplateFormValues,
} from "./schemas";

export const orderKeys = {
  all: ["orders"] as const,
  list: (filters?: api.OrderListFilters) => ["orders", "list", filters] as const,
  values: ["orders", "values"] as const,
  detail: (id: number) => ["orders", "detail", id] as const,
  items: (id: number) => ["orders", "detail", id, "items"] as const,
  value: (id: number) => ["orders", "detail", id, "value"] as const,
  templates: ["orders", "templates"] as const,
  dailySummary: (date: string) => ["orders", "daily-summary", date] as const,
  customers: ["orders", "customers"] as const,
  routes: ["orders", "routes"] as const,
  products: ["orders", "products"] as const,
  customerPrices: (customerId: number) =>
    ["orders", "customer-prices", customerId] as const,
};

export function useOrders(filters?: api.OrderListFilters) {
  return useQuery({
    queryKey: orderKeys.list(filters),
    queryFn: () => api.listOrders(filters),
  });
}

export function useOrderValues() {
  return useQuery({
    queryKey: orderKeys.values,
    queryFn: api.listOrderValues,
  });
}

export function useOrder(orderId: number) {
  return useQuery({
    queryKey: orderKeys.detail(orderId),
    queryFn: () => api.getOrder(orderId),
    enabled: Number.isInteger(orderId) && orderId > 0,
  });
}

export function useOrderItems(orderId: number) {
  return useQuery({
    queryKey: orderKeys.items(orderId),
    queryFn: () => api.listOrderItems(orderId),
    enabled: Number.isInteger(orderId) && orderId > 0,
  });
}

export function useOrderValue(orderId: number) {
  return useQuery({
    queryKey: orderKeys.value(orderId),
    queryFn: () => api.getOrderValue(orderId),
    enabled: Number.isInteger(orderId) && orderId > 0,
  });
}

export function useOrderTemplates() {
  return useQuery({
    queryKey: orderKeys.templates,
    queryFn: api.listOrderTemplates,
  });
}

export function useDailyOrderSummary(deliveryDate: string) {
  return useQuery({
    queryKey: orderKeys.dailySummary(deliveryDate),
    queryFn: () => api.listDailyOrderSummary(deliveryDate),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(deliveryDate),
  });
}

export function useOrderCustomers() {
  return useQuery({
    queryKey: orderKeys.customers,
    queryFn: api.listCustomers,
  });
}

export function useOrderRoutes() {
  return useQuery({
    queryKey: orderKeys.routes,
    queryFn: api.listRoutes,
  });
}

export function useOrderProducts() {
  return useQuery({
    queryKey: orderKeys.products,
    queryFn: api.listProducts,
  });
}

export function useCustomerPricesForOrder(customerId: number) {
  return useQuery({
    queryKey: orderKeys.customerPrices(customerId),
    queryFn: () => api.listCustomerPrices(customerId),
    enabled: Number.isInteger(customerId) && customerId > 0,
  });
}

export function useCreateOrder() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: OrderFormValues;
      clientRequestId: string;
    }) => api.createOrder(values, clientRequestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.all });
      toast({ title: "Order created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create order",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useEditOrder(orderId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: EditOrderValues) => api.editOrder(orderId, values),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.all });
      void queryClient.invalidateQueries({
        queryKey: orderKeys.detail(orderId),
      });
      void queryClient.invalidateQueries({
        queryKey: orderKeys.items(orderId),
      });
      void queryClient.invalidateQueries({
        queryKey: orderKeys.value(orderId),
      });
      if (result.plan_warning) {
        toast({
          title: "Order updated (Production plan exists)",
          description:
            "A production plan already exists for this delivery date. Notify production of the change.",
          variant: "info",
          durationMs: 7000,
        });
      } else {
        toast({ title: "Order updated", variant: "success" });
      }
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update order",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useCancelOrder(orderId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: CancelOrderValues) => api.cancelOrder(orderId, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.all });
      void queryClient.invalidateQueries({
        queryKey: orderKeys.detail(orderId),
      });
      void queryClient.invalidateQueries({
        queryKey: orderKeys.value(orderId),
      });
      toast({ title: "Order cancelled", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not cancel order",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useRepeatOrder() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: RepeatOrderValues;
      clientRequestId: string;
    }) => api.repeatOrder(values, clientRequestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.all });
      toast({ title: "Repeat order created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not repeat order",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSaveOrderTemplate() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: TemplateFormValues) => api.saveOrderTemplate(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.templates });
      toast({ title: "Order template saved", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not save template",
        description: err.message,
        variant: "error",
      });
    },
  });
}
