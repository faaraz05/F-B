import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type { ProductFormValues, RecipeItemFormValues } from "./schemas";

export const productKeys = {
  all: ["products"] as const,
  detail: (id: number) => ["products", "detail", id] as const,
  prices: (id: number) => ["products", "prices", id] as const,
  recipe: (id: number) => ["products", "recipe", id] as const,
  rawMaterials: ["raw_materials"] as const,
  latestRates: (materialIds: number[]) =>
    ["latest_rates", ...[...materialIds].sort((a, b) => a - b)] as const,
};

export function useProducts() {
  return useQuery({
    queryKey: productKeys.all,
    queryFn: api.listProducts,
  });
}

export function useProduct(id: number) {
  return useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => api.getProduct(id),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useProductPrices(productId: number) {
  return useQuery({
    queryKey: productKeys.prices(productId),
    queryFn: () => api.listProductPrices(productId),
    enabled: Number.isInteger(productId) && productId > 0,
  });
}

export function useRawMaterials(enabled: boolean) {
  return useQuery({
    queryKey: productKeys.rawMaterials,
    queryFn: api.listRawMaterials,
    enabled,
  });
}

export function useProductRecipe(productId: number, enabled: boolean) {
  return useQuery({
    queryKey: productKeys.recipe(productId),
    queryFn: () => api.getProductRecipe(productId),
    enabled: enabled && Number.isInteger(productId) && productId > 0,
  });
}

export function useLatestRates(materialIds: number[], enabled: boolean) {
  const uniqueSortedIds = Array.from(
    new Set(materialIds.filter((id) => Number.isInteger(id) && id > 0)),
  ).sort((a, b) => a - b);

  return useQuery({
    queryKey: productKeys.latestRates(uniqueSortedIds),
    queryFn: () => api.getLatestRatesForMaterials(uniqueSortedIds),
    enabled: enabled && uniqueSortedIds.length > 0,
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: ProductFormValues) => api.createProduct(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
      toast({ title: "Product created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create product",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateProduct(id: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      values,
      previousPrice,
    }: {
      values: ProductFormValues;
      previousPrice?: number;
    }) => api.updateProduct(id, values, previousPrice),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
      void queryClient.invalidateQueries({ queryKey: productKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: productKeys.prices(id) });
      toast({ title: "Product updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update product",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetProductActive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      api.setProductActive(id, active),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
      void queryClient.invalidateQueries({
        queryKey: productKeys.detail(variables.id),
      });
      toast({
        title: variables.active ? "Product reactivated" : "Product deactivated",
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

export function useChangePrice(productId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (price: number) => api.changePrice(productId, price),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
      void queryClient.invalidateQueries({
        queryKey: productKeys.detail(productId),
      });
      void queryClient.invalidateQueries({
        queryKey: productKeys.prices(productId),
      });
      toast({ title: "Price updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update price",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateRecipeNotes(productId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (notes: string) => api.updateRecipeNotes(productId, notes),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: productKeys.recipe(productId),
      });
      toast({ title: "Recipe notes saved", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not save recipe notes",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useAddRecipeItem(productId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: RecipeItemFormValues) =>
      api.addRecipeItem(productId, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: productKeys.recipe(productId),
      });
      toast({ title: "Ingredient added to recipe", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not add ingredient",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useUpdateRecipeItem(productId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({
      itemId,
      values,
    }: {
      itemId: number;
      values: RecipeItemFormValues;
    }) => api.updateRecipeItem(itemId, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: productKeys.recipe(productId),
      });
      toast({ title: "Recipe item updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update ingredient",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useDeleteRecipeItem(productId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (itemId: number) => api.deleteRecipeItem(itemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: productKeys.recipe(productId),
      });
      toast({ title: "Ingredient removed", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not remove ingredient",
        description: err.message,
        variant: "error",
      });
    },
  });
}
