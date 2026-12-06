import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type {
  OpeningStockFormValues,
  PurchaseFormValues,
  RawMaterialFormValues,
  StockAdjustmentFormValues,
  SupplierFormValues,
} from "./schemas";

export const stockKeys = {
  materialsStock: ["stock", "raw-materials"] as const,
  suppliers: ["stock", "suppliers"] as const,
  purchases: ["stock", "purchases"] as const,
  purchaseItems: (purchaseId: number) =>
    ["stock", "purchases", purchaseId, "items"] as const,
  movements: (materialId: number | null) =>
    ["stock", "movements", materialId ?? "all"] as const,
  movementsAll: ["stock", "movements"] as const,
};

export function useRawMaterialStock(enabled = true) {
  return useQuery({
    queryKey: stockKeys.materialsStock,
    queryFn: api.listRawMaterialStock,
    enabled,
  });
}

export function useSuppliers(enabled = true) {
  return useQuery({
    queryKey: stockKeys.suppliers,
    queryFn: api.listSuppliers,
    enabled,
  });
}

export function usePurchases(enabled = true) {
  return useQuery({
    queryKey: stockKeys.purchases,
    queryFn: api.listPurchases,
    enabled,
  });
}

export function usePurchaseItems(purchaseId: number, enabled = true) {
  return useQuery({
    queryKey: stockKeys.purchaseItems(purchaseId),
    queryFn: () => api.listPurchaseItems(purchaseId),
    enabled: enabled && Number.isInteger(purchaseId) && purchaseId > 0,
  });
}

export function useRawMaterialMovements(
  materialId: number | null = null,
  enabled = true,
) {
  return useQuery({
    queryKey: stockKeys.movements(materialId),
    queryFn: () => api.listRawMaterialMovements(materialId),
    enabled,
  });
}

export function useCreateRawMaterial() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: RawMaterialFormValues) =>
      api.createRawMaterial(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.materialsStock });
      toast({ title: "Raw material created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create raw material",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateRawMaterial(id: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: RawMaterialFormValues) =>
      api.updateRawMaterial(id, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.materialsStock });
      toast({ title: "Raw material updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update raw material",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetRawMaterialActive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      api.setRawMaterialActive(id, active),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.materialsStock });
      toast({
        title: variables.active
          ? "Raw material reactivated"
          : "Raw material deactivated",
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

export function useCreateSupplier() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: SupplierFormValues) => api.createSupplier(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.suppliers });
      toast({ title: "Supplier created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create supplier",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateSupplier(id: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: SupplierFormValues) => api.updateSupplier(id, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.suppliers });
      toast({ title: "Supplier updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update supplier",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetSupplierActive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      api.setSupplierActive(id, active),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.suppliers });
      toast({
        title: variables.active
          ? "Supplier reactivated"
          : "Supplier deactivated",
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

export function useCreatePurchase() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: PurchaseFormValues;
      clientRequestId: string;
    }) => api.createPurchase(values, clientRequestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.purchases });
      void queryClient.invalidateQueries({ queryKey: stockKeys.materialsStock });
      void queryClient.invalidateQueries({ queryKey: stockKeys.movementsAll });
      toast({ title: "Purchase recorded", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not record purchase",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useAdjustStock() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: StockAdjustmentFormValues;
      clientRequestId: string;
    }) => api.adjustStock(values, clientRequestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.materialsStock });
      void queryClient.invalidateQueries({ queryKey: stockKeys.movementsAll });
      toast({ title: "Stock adjusted", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not adjust stock",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetOpeningStock() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: OpeningStockFormValues;
      clientRequestId: string;
    }) => api.setOpeningStock(values, clientRequestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.materialsStock });
      void queryClient.invalidateQueries({ queryKey: stockKeys.movementsAll });
      toast({ title: "Opening stock recorded", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not set opening stock",
        description: err.message,
        variant: "error",
      });
    },
  });
}
