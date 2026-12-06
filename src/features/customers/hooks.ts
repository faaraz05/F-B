import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type { CustomerFormValues, RouteFormValues } from "./schemas";

export const customerKeys = {
  all: ["customers"] as const,
  detail: (id: number) => ["customers", "detail", id] as const,
  routes: ["routes"] as const,
  products: ["products"] as const,
  prices: (customerId: number) => ["customers", customerId, "prices"] as const,
  priceHistory: (customerId: number, priceIds: number[]) =>
    ["customers", customerId, "price-history", priceIds] as const,
};

export function useCustomers() {
  return useQuery({
    queryKey: customerKeys.all,
    queryFn: api.listCustomers,
  });
}

export function useCustomer(id: number) {
  return useQuery({
    queryKey: customerKeys.detail(id),
    queryFn: () => api.getCustomer(id),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useRoutes() {
  return useQuery({
    queryKey: customerKeys.routes,
    queryFn: api.listRoutes,
  });
}

export function useProducts() {
  return useQuery({
    queryKey: customerKeys.products,
    queryFn: api.listProducts,
  });
}

export function useCustomerPrices(customerId: number) {
  return useQuery({
    queryKey: customerKeys.prices(customerId),
    queryFn: () => api.listCustomerPrices(customerId),
    enabled: Number.isInteger(customerId) && customerId > 0,
  });
}

export function useCustomerPriceHistory(
  customerId: number,
  priceIds: number[],
  enabled: boolean,
) {
  return useQuery({
    queryKey: customerKeys.priceHistory(customerId, priceIds),
    queryFn: () => api.listCustomerPriceHistory(priceIds),
    enabled: enabled && priceIds.length > 0,
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: CustomerFormValues) => api.createCustomer(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.all });
      toast({ title: "Customer created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create customer",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateCustomer(id: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: CustomerFormValues) => api.updateCustomer(id, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.all });
      void queryClient.invalidateQueries({ queryKey: customerKeys.detail(id) });
      toast({ title: "Customer updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update customer",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetCustomerActive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      api.setCustomerActive(id, active),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.all });
      void queryClient.invalidateQueries({
        queryKey: customerKeys.detail(variables.id),
      });
      toast({
        title: variables.active
          ? "Customer reactivated"
          : "Customer deactivated",
        variant: "success",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Status update failed",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useCreateRoute() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: RouteFormValues) => api.createRoute(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.routes });
      toast({ title: "Route created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create route",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateRoute() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      id,
      name,
      active,
    }: {
      id: number;
      name: string;
      active?: boolean;
    }) => api.updateRoute(id, { name, active }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.routes });
      void queryClient.invalidateQueries({ queryKey: customerKeys.all });
      toast({ title: "Route updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update route",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetCustomerPrice(customerId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (input: { productId: number; price: number; active: boolean }) =>
      api.setCustomerPrice({ customerId, ...input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: customerKeys.prices(customerId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["customers", customerId, "price-history"],
      });
      toast({ title: "Customer price saved", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not save price",
        description: err.message,
        variant: "error",
      });
    },
  });
}
