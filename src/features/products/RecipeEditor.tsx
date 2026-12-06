import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useAuth } from "../../app/auth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ErrorState";
import { FormDialog } from "../../components/FormDialog";
import { LoadingState } from "../../components/LoadingState";
import { cn } from "../../lib/cn";
import { formatINR } from "../../lib/format";
import type { RawMaterialRow, RecipeItemRow } from "./api";
import {
  calculateEstimatedMargin,
  calculateRecipeCost,
  type CostRecipeItemInput,
} from "./cost";
import {
  useAddRecipeItem,
  useDeleteRecipeItem,
  useLatestRates,
  useProductRecipe,
  useRawMaterials,
  useUpdateRecipeItem,
  useUpdateRecipeNotes,
} from "./hooks";
import {
  RecipeItemSchema,
  type RecipeItemFormInput,
  type RecipeItemFormValues,
} from "./schemas";

interface RecipeEditorProps {
  productId: number;
  productName: string;
  productPrice: number;
}

export function RecipeEditor({
  productId,
  productName,
  productPrice,
}: RecipeEditorProps) {
  const { profile } = useAuth();
  const canAccessRecipes =
    profile?.role === "owner" || profile?.role === "accountant";

  const recipeQuery = useProductRecipe(productId, canAccessRecipes);
  const materialsQuery = useRawMaterials(canAccessRecipes);

  const recipeItems = useMemo(
    () => recipeQuery.data?.recipe_items ?? [],
    [recipeQuery.data],
  );

  const materialIds = useMemo(
    () => recipeItems.map((item) => item.material_id),
    [recipeItems],
  );
  const ratesQuery = useLatestRates(materialIds, canAccessRecipes);

  const addRecipeItem = useAddRecipeItem(productId);
  const updateRecipeItem = useUpdateRecipeItem(productId);
  const deleteRecipeItem = useDeleteRecipeItem(productId);
  const updateRecipeNotes = useUpdateRecipeNotes(productId);

  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RecipeItemRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecipeItemRow | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [notesDirty, setNotesDirty] = useState(false);

  useEffect(() => {
    setNotesDraft(recipeQuery.data?.notes ?? "");
    setNotesDirty(false);
  }, [recipeQuery.data?.notes]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<RecipeItemFormInput, unknown, RecipeItemFormValues>({
    resolver: zodResolver(RecipeItemSchema),
    defaultValues: {
      material_id: 0,
      qty_per_100_pieces: 1,
    },
  });

  const materialMap = useMemo(() => {
    const map = new Map<number, RawMaterialRow>();
    for (const mat of materialsQuery.data ?? []) {
      map.set(mat.id, mat);
    }
    return map;
  }, [materialsQuery.data]);

  const usedMaterialIds = useMemo(
    () =>
      new Set(
        recipeItems
          .filter((item) => !editingItem || item.id !== editingItem.id)
          .map((item) => item.material_id),
      ),
    [recipeItems, editingItem],
  );

  const availableMaterials = useMemo(() => {
    return (materialsQuery.data ?? []).filter((mat) => {
      if (editingItem && mat.id === editingItem.material_id) return true;
      return mat.active && !usedMaterialIds.has(mat.id);
    });
  }, [materialsQuery.data, editingItem, usedMaterialIds]);

  const selectedMaterialId = Number(watch("material_id"));
  const selectedMaterial = materialMap.get(selectedMaterialId);

  const costInputs = useMemo<CostRecipeItemInput[]>(() => {
    return recipeItems.map((item) => {
      const mat = materialMap.get(item.material_id);
      return {
        material_id: item.material_id,
        qty_per_100_pieces: item.qty_per_100_pieces,
        material_name: mat?.name ?? `Material #${item.material_id}`,
        unit: mat?.unit ?? "",
      };
    });
  }, [recipeItems, materialMap]);

  const costSummary = useMemo(
    () => calculateRecipeCost(costInputs, ratesQuery.data ?? {}),
    [costInputs, ratesQuery.data],
  );

  const marginSummary = useMemo(
    () => calculateEstimatedMargin(productPrice, costSummary),
    [productPrice, costSummary],
  );

  // Defense-in-depth: Sales must never see recipes
  if (!canAccessRecipes) {
    return null;
  }

  if (recipeQuery.isLoading || materialsQuery.isLoading) {
    return <LoadingState label="Loading recipe..." />;
  }

  if (recipeQuery.isError) {
    return (
      <ErrorState
        message={recipeQuery.error.message}
        onRetry={() => void recipeQuery.refetch()}
      />
    );
  }

  if (materialsQuery.isError) {
    return (
      <ErrorState
        message={materialsQuery.error.message}
        onRetry={() => void materialsQuery.refetch()}
      />
    );
  }

  const openAddDialog = () => {
    setEditingItem(null);
    const firstAvailable = (materialsQuery.data ?? []).find(
      (mat) => mat.active && !recipeItems.some((ri) => ri.material_id === mat.id),
    );
    reset({
      material_id: firstAvailable?.id ?? 0,
      qty_per_100_pieces: 1,
    });
    setItemDialogOpen(true);
  };

  const openEditDialog = (item: RecipeItemRow) => {
    setEditingItem(item);
    reset({
      material_id: item.material_id,
      qty_per_100_pieces: item.qty_per_100_pieces,
    });
    setItemDialogOpen(true);
  };

  const handleSaveItem = async (values: RecipeItemFormValues) => {
    if (editingItem) {
      await updateRecipeItem.mutateAsync({ itemId: editingItem.id, values });
    } else {
      await addRecipeItem.mutateAsync(values);
    }
    setItemDialogOpen(false);
    setEditingItem(null);
  };

  const missingMaterialNames = costSummary.missing_rate_material_ids.map(
    (id) => materialMap.get(id)?.name ?? `Material #${id}`,
  );

  return (
    <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-4 sm:p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-base font-semibold text-stone-900">
            Recipe (Bill of Materials) — {productName}
          </h3>
          <p className="text-xs text-stone-500">
            Quantities per 100 pieces. Cost uses latest raw material purchase
            rates.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddDialog}
          disabled={availableMaterials.length === 0}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add Ingredient
        </button>
      </div>

      {/* Cost & Margin Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
          <p className="text-xs text-stone-500">Est. Recipe Cost / 100 pcs</p>
          {!costSummary.has_items ? (
            <p className="mt-1 text-sm font-medium text-stone-500">
              No recipe items yet
            </p>
          ) : ratesQuery.isLoading ? (
            <p className="mt-1 text-sm font-medium text-stone-500">
              Calculating rates...
            </p>
          ) : costSummary.total_cost_per_100_pieces !== null ? (
            <>
              <p className="mt-1 text-lg font-bold text-stone-900">
                {formatINR(costSummary.total_cost_per_100_pieces)}
              </p>
              <p className="text-xs text-stone-500">
                {formatINR(costSummary.cost_per_piece)} per piece
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm font-semibold text-amber-800">
                Incomplete (missing rate)
              </p>
              <p className="text-xs text-stone-600">
                Known partial: {formatINR(costSummary.known_cost_per_100_pieces)}
              </p>
            </>
          )}
        </div>

        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
          <p className="text-xs text-stone-500">Selling Value / 100 pcs</p>
          <p className="mt-1 text-lg font-bold text-stone-900">
            {formatINR(marginSummary.revenue_per_100_pieces)}
          </p>
          <p className="text-xs text-stone-500">
            {formatINR(productPrice)} per piece
          </p>
        </div>

        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
          <p className="text-xs text-stone-500">Est. Gross Margin / 100 pcs</p>
          {marginSummary.estimated_margin_per_100_pieces !== null ? (
            <>
              <p
                className={cn(
                  "mt-1 text-lg font-bold",
                  marginSummary.estimated_margin_per_100_pieces >= 0
                    ? "text-emerald-700"
                    : "text-red-700",
                )}
              >
                {formatINR(marginSummary.estimated_margin_per_100_pieces)}
              </p>
              <p className="text-xs text-stone-600">
                {formatINR(marginSummary.estimated_margin_per_piece)} / pc
                {marginSummary.estimated_margin_pct !== null
                  ? ` (${marginSummary.estimated_margin_pct.toFixed(2)}%)`
                  : ""}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm font-medium text-stone-500">
              {costSummary.has_items
                ? "Needs all purchase rates"
                : "Add ingredients to estimate"}
            </p>
          )}
        </div>
      </div>

      {ratesQuery.isError ? (
        <ErrorState
          title="Could not load latest purchase rates"
          message={ratesQuery.error.message}
          onRetry={() => void ratesQuery.refetch()}
        />
      ) : null}

      {costSummary.has_items &&
      !ratesQuery.isLoading &&
      !ratesQuery.isError &&
      missingMaterialNames.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              Missing purchase rate for:{" "}
              {missingMaterialNames.join(", ")}
            </p>
            <p className="mt-0.5 text-amber-800">
              Record a raw material purchase to calculate complete recipe cost
              and estimated margin.
            </p>
          </div>
        </div>
      ) : null}

      {/* Recipe Items Table */}
      {recipeItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-6 text-center text-sm text-stone-600">
          No ingredients added to this product&apos;s recipe yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-stone-200">
          <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
            <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
              <tr>
                <th className="px-4 py-2.5">Raw Material</th>
                <th className="px-4 py-2.5">Unit</th>
                <th className="px-4 py-2.5">Qty / 100 pcs</th>
                <th className="px-4 py-2.5">Latest Rate</th>
                <th className="px-4 py-2.5">Est. Cost / 100 pcs</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 bg-white">
              {recipeItems.map((item) => {
                const mat = materialMap.get(item.material_id);
                const costLine = costSummary.lines.find(
                  (line) => line.material_id === item.material_id,
                );
                return (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5 font-medium text-stone-900">
                      {mat?.name ?? `Material #${item.material_id}`}
                      {mat && !mat.active ? (
                        <span className="ml-2 rounded bg-stone-200 px-1.5 py-0.5 text-xs font-normal text-stone-700">
                          Inactive
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-stone-600">
                      {mat?.unit ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-stone-900">
                      {Number(item.qty_per_100_pieces)}
                    </td>
                    <td className="px-4 py-2.5 text-stone-700">
                      {ratesQuery.isLoading ? (
                        <span className="text-xs text-stone-400">Loading...</span>
                      ) : costLine && !costLine.missing_rate && costLine.rate !== null ? (
                        <span>
                          {formatINR(costLine.rate)}
                          {mat?.unit ? ` / ${mat.unit}` : ""}
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                          No purchase rate
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-stone-900">
                      {costLine && costLine.cost_per_100_pieces !== null
                        ? formatINR(costLine.cost_per_100_pieces)
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditDialog(item)}
                          className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Optional Recipe Notes */}
      <div className="border-t border-stone-200 pt-3">
        <label
          htmlFor="recipe-notes"
          className="block text-xs font-medium text-stone-600"
        >
          Recipe Notes
        </label>
        <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
          <input
            id="recipe-notes"
            type="text"
            value={notesDraft}
            onChange={(e) => {
              setNotesDraft(e.target.value);
              setNotesDirty(true);
            }}
            placeholder="Optional mixing or batch notes..."
            className="min-w-0 flex-1 rounded-md border border-stone-300 px-3 py-1.5 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          <button
            type="button"
            disabled={!notesDirty || updateRecipeNotes.isPending}
            onClick={async () => {
              await updateRecipeNotes.mutateAsync(notesDraft);
              setNotesDirty(false);
            }}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            {updateRecipeNotes.isPending ? "Saving..." : "Save Notes"}
          </button>
        </div>
      </div>

      {/* Add / Edit Recipe Item Dialog */}
      <FormDialog
        open={itemDialogOpen}
        onClose={() => {
          if (addRecipeItem.isPending || updateRecipeItem.isPending) return;
          setItemDialogOpen(false);
          setEditingItem(null);
        }}
        title={editingItem ? "Edit Ingredient" : "Add Ingredient"}
        description="Specify raw material quantity required per 100 pieces."
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setItemDialogOpen(false);
                setEditingItem(null);
              }}
              disabled={addRecipeItem.isPending || updateRecipeItem.isPending}
              className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="recipe-item-form"
              disabled={addRecipeItem.isPending || updateRecipeItem.isPending}
              className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {addRecipeItem.isPending || updateRecipeItem.isPending
                ? "Saving..."
                : editingItem
                  ? "Save Changes"
                  : "Add Ingredient"}
            </button>
          </>
        }
      >
        <form
          id="recipe-item-form"
          onSubmit={handleSubmit(handleSaveItem)}
          className="space-y-4"
          noValidate
        >
          <div>
            <label
              htmlFor="recipe-material"
              className="block text-sm font-medium text-stone-700"
            >
              Raw Material *
            </label>
            <select
              id="recipe-material"
              {...register("material_id")}
              disabled={Boolean(editingItem)}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none disabled:bg-stone-100"
            >
              <option value={0}>Select raw material...</option>
              {availableMaterials.map((mat) => (
                <option key={mat.id} value={mat.id}>
                  {mat.name} ({mat.unit})
                  {mat.active ? "" : " - Inactive"}
                </option>
              ))}
            </select>
            {errors.material_id ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.material_id.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="recipe-qty"
              className="block text-sm font-medium text-stone-700"
            >
              Quantity per 100 pieces
              {selectedMaterial ? ` (${selectedMaterial.unit})` : ""} *
            </label>
            <input
              id="recipe-qty"
              type="number"
              step="0.001"
              min="0.001"
              {...register("qty_per_100_pieces")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.qty_per_100_pieces ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.qty_per_100_pieces.message}
              </p>
            ) : null}
          </div>
        </form>
      </FormDialog>

      {/* Confirm Remove Ingredient */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteRecipeItem.mutateAsync(deleteTarget.id);
          setDeleteTarget(null);
        }}
        title="Remove ingredient from recipe?"
        description={`Remove ${
          deleteTarget
            ? (materialMap.get(deleteTarget.material_id)?.name ??
              `Material #${deleteTarget.material_id}`)
            : ""
        } from ${productName}'s recipe? Existing production batches are not affected.`}
        confirmLabel="Remove"
        variant="danger"
        loading={deleteRecipeItem.isPending}
      />
    </div>
  );
}
