import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type {
  CloseDayRecycleFormValues,
  PlanItemValues,
  RecordBatchFormValues,
} from "./schemas";

export const productionKeys = {
  products: ["production", "products"] as const,
  recipes: ["production", "recipes"] as const,
  dailyOrders: (date: string) => ["production", "daily-orders", date] as const,
  plan: (date: string) => ["production", "plan", date] as const,
  plansAll: ["production", "plan"] as const,
  unclosedPlans: (beforeDate: string) =>
    ["production", "unclosed-plans", beforeDate] as const,
  planItems: (planId: number) =>
    ["production", "plan-items", planId] as const,
  batches: ["production", "batches"] as const,
  batchMaterials: (batchId: number) =>
    ["production", "batch-materials", batchId] as const,
  finishedGoodsStock: ["production", "finished-goods-stock"] as const,
  rawMaterialStock: ["production", "raw-material-stock"] as const,
  recycledStock: ["production", "recycled-stock"] as const,
  wastageReport: ["production", "wastage-report"] as const,
};

export function useProductionProducts(enabled = true) {
  return useQuery({
    queryKey: productionKeys.products,
    queryFn: api.listProducts,
    enabled,
  });
}

export function useActiveRecipes(enabled = true) {
  return useQuery({
    queryKey: productionKeys.recipes,
    queryFn: api.listActiveRecipes,
    enabled,
  });
}

export function useDailyOrderSummary(date: string, enabled = true) {
  return useQuery({
    queryKey: productionKeys.dailyOrders(date),
    queryFn: () => api.listDailyOrderSummary(date),
    enabled: enabled && Boolean(date),
  });
}

export function useProductionPlan(date: string, enabled = true) {
  return useQuery({
    queryKey: productionKeys.plan(date),
    queryFn: () => api.getProductionPlanByDate(date),
    enabled: enabled && Boolean(date),
  });
}

export function useUnclosedPreviousPlans(beforeDate: string, enabled = true) {
  return useQuery({
    queryKey: productionKeys.unclosedPlans(beforeDate),
    queryFn: () => api.listUnclosedPreviousPlans(beforeDate),
    enabled: enabled && Boolean(beforeDate),
  });
}

export function useProductionPlanItems(planId: number | null, enabled = true) {
  return useQuery({
    queryKey: productionKeys.planItems(planId ?? 0),
    queryFn: () => api.listProductionPlanItems(planId as number),
    enabled: enabled && planId !== null && planId > 0,
  });
}

export function useProductionBatches(enabled = true) {
  return useQuery({
    queryKey: productionKeys.batches,
    queryFn: () => api.listProductionBatches(50),
    enabled,
  });
}

export function useBatchMaterials(batchId: number | null, enabled = true) {
  return useQuery({
    queryKey: productionKeys.batchMaterials(batchId ?? 0),
    queryFn: () => api.listBatchMaterials(batchId as number),
    enabled: enabled && batchId !== null && batchId > 0,
  });
}

export function useFinishedGoodsStock(enabled = true) {
  return useQuery({
    queryKey: productionKeys.finishedGoodsStock,
    queryFn: api.listFinishedGoodsStock,
    enabled,
  });
}

export function useRawMaterialStock(enabled = true) {
  return useQuery({
    queryKey: productionKeys.rawMaterialStock,
    queryFn: api.listRawMaterialStock,
    enabled,
  });
}

export function useRecycledStock(enabled = true) {
  return useQuery({
    queryKey: productionKeys.recycledStock,
    queryFn: api.listRecycledStock,
    enabled,
  });
}

export function useWastageReport(enabled = true) {
  return useQuery({
    queryKey: productionKeys.wastageReport,
    queryFn: () => api.listWastageReport(100),
    enabled,
  });
}

export function useCreateProductionPlan() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (planDate: string) => api.createProductionPlan(planDate),
    onSuccess: (_planId, planDate) => {
      void queryClient.invalidateQueries({
        queryKey: productionKeys.plan(planDate),
      });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.dailyOrders(planDate),
      });
      void queryClient.invalidateQueries({
        queryKey: ["production", "plan-items"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["production", "unclosed-plans"],
      });
      toast({
        title: "Production plan ready",
        description: "Synced with orders for the selected date.",
        variant: "success",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create production plan",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateProductionPlanItem(planId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: PlanItemValues) =>
      api.updateProductionPlanItem(planId, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: productionKeys.planItems(planId),
      });
      toast({
        title: "Planned quantity updated",
        variant: "success",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update planned quantity",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useRecordBatch() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: RecordBatchFormValues;
      clientRequestId: string;
    }) => api.recordBatch(values, clientRequestId),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: productionKeys.batches });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.rawMaterialStock,
      });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.finishedGoodsStock,
      });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.recycledStock,
      });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.wastageReport,
      });
      void queryClient.invalidateQueries({
        queryKey: ["stock", "raw-materials"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["stock", "movements"],
      });
      toast({
        title: `Batch ${result.batch_no} recorded`,
        variant: "success",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not record batch",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useRecycleStock() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      clientRequestId,
    }: {
      values: CloseDayRecycleFormValues;
      clientRequestId: string;
    }) => api.recycleStock(values, clientRequestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: productionKeys.finishedGoodsStock,
      });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.recycledStock,
      });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.wastageReport,
      });
      void queryClient.invalidateQueries({
        queryKey: productionKeys.plansAll,
      });
      void queryClient.invalidateQueries({
        queryKey: ["production", "unclosed-plans"],
      });
      toast({
        title: "Day stock closed to recycled stock",
        variant: "success",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not close day stock",
        description: err.message,
        variant: "error",
      });
    },
  });
}
