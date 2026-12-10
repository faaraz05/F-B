import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import { useToast } from "../../components/Toast";
import type { ExpenseCategoryRow } from "./api";
import {
  useCreateExpenseCategory,
  useUpdateExpenseCategory,
} from "./hooks";
import {
  ExpenseCategorySchema,
  type ExpenseCategoryInput,
  type ExpenseCategoryValues,
} from "./schemas";

interface ExpenseCategoryDialogProps {
  open: boolean;
  onClose: () => void;
  category?: ExpenseCategoryRow | null;
}

export function ExpenseCategoryDialog({
  open,
  onClose,
  category,
}: ExpenseCategoryDialogProps) {
  const isEdit = Boolean(category);
  const { toast } = useToast();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const createCategory = useCreateExpenseCategory();
  const updateCategory = useUpdateExpenseCategory();
  const isSaving = createCategory.isPending || updateCategory.isPending;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ExpenseCategoryInput, unknown, ExpenseCategoryValues>({
    resolver: zodResolver(ExpenseCategorySchema),
    defaultValues: {
      name: "",
      active: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    reset({
      name: category?.name ?? "",
      active: category?.active ?? true,
    });
  }, [open, category, reset]);

  const onSubmit = async (values: ExpenseCategoryValues) => {
    setSubmitError(null);
    try {
      if (category) {
        await updateCategory.mutateAsync({ id: category.id, values });
        toast({
          title: "Category updated",
          description: `${values.name} saved.`,
          variant: "success",
        });
      } else {
        await createCategory.mutateAsync(values);
        toast({
          title: "Category added",
          description: `${values.name} is ready to use.`,
          variant: "success",
        });
      }
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not save category.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={isSaving ? () => {} : onClose}
      title={isEdit ? "Edit Expense Category" : "New Expense Category"}
      description="Categories help group daily operating expenses like Wages, Gas, Transport, and Rent."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="expense-category-form"
            disabled={isSaving}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {isSaving ? "Saving..." : isEdit ? "Save Changes" : "Add Category"}
          </button>
        </>
      }
    >
      <form
        id="expense-category-form"
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        {submitError ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {submitError}
          </div>
        ) : null}

        <div>
          <label
            htmlFor="category-name"
            className="mb-1 block text-sm font-medium text-stone-700"
          >
            Category Name <span className="text-red-600">*</span>
          </label>
          <input
            id="category-name"
            type="text"
            placeholder="e.g. Wages, Gas, Packaging"
            {...register("name")}
            className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.name ? (
            <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
          ) : null}
        </div>

        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            {...register("active")}
            className="h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
          />
          Active (available for new expense entries)
        </label>
      </form>
    </FormDialog>
  );
}
