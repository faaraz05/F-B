import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../app/auth";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type { CreateDeliveryValues } from "./schemas";

export const deliveryKeys = {
  all: ["deliveries"] as const,
  list: (deliveredOn: string | undefined, role: string | undefined, userId: string | undefined) =>
    ["deliveries", "list", deliveredOn ?? "all", role ?? "none", userId ?? "none"] as const,
  routes: ["delivery-routes"] as const,
  drivers: (role: string | undefined, userId: string | undefined) =>
    ["delivery-drivers", role ?? "none", userId ?? "none"] as const,
  assignableItems: ["delivery-assignable-items"] as const,
};

export function useDeliveryRoutes() {
  return useQuery({
    queryKey: deliveryKeys.routes,
    queryFn: api.listRoutes,
  });
}

export function useDrivers() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: deliveryKeys.drivers(profile?.role, profile?.userId),
    queryFn: () => api.listDrivers(profile),
    enabled: Boolean(profile),
  });
}

export function useDeliveries(deliveredOn?: string) {
  const { profile } = useAuth();
  return useQuery({
    queryKey: deliveryKeys.list(deliveredOn, profile?.role, profile?.userId),
    queryFn: () =>
      api.listDeliveries({
        deliveredOn,
        role: profile?.role,
        currentUserId: profile?.userId,
      }),
    enabled: Boolean(profile),
  });
}

export function useAssignableOrderItems(enabled: boolean) {
  return useQuery({
    queryKey: deliveryKeys.assignableItems,
    queryFn: api.listAssignableOrderItems,
    enabled,
  });
}

export function useCreateDelivery() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: CreateDeliveryValues;
      clientRequestId: string;
    }) => api.createDelivery(values, clientRequestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: deliveryKeys.all });
      void queryClient.invalidateQueries({
        queryKey: deliveryKeys.assignableItems,
      });
      toast({ title: "Delivery created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create delivery",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useConfirmDelivery() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (input: api.ConfirmDeliveryInput) =>
      api.confirmDelivery(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: deliveryKeys.all });
      void queryClient.invalidateQueries({
        queryKey: deliveryKeys.assignableItems,
      });
      toast({ title: "Delivery confirmed", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Confirmation failed",
        description: err.message,
        variant: "error",
      });
    },
  });
}
