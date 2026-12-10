import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Power } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import type { UserProfile } from "../../app/auth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { DataTable } from "../../components/DataTable";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { useToast } from "../../components/Toast";
import { formatDateIN, formatINR, todayIST } from "../../lib/format";
import {
  formatClosedByDisplay,
  type ExpenseCategoryRow,
  type ExpenseWithCategory,
} from "./api";
import { ExpenseCategoryDialog } from "./ExpenseCategoryDialog";
import {
  useExpenseCategories,
  useExpenses,
  useRecordExpense,
  useSetExpenseCategoryActive,
} from "./hooks";
import {
  createIdempotencyKey,
  EXPENSE_PAYMENT_MODES,
  ExpenseSchema,
  type ExpenseInput,
  type ExpensePaymentMode,
  type ExpenseValues,
} from "./schemas";

interface ExpensesTabProps {
  staffMap: Map<string, string>;
  currentProfile: UserProfile | null;
}

const PAYMENT_MODE_STYLES: Record<ExpensePaymentMode, string> = {
  cash: "bg-amber-100 text-amber-900",
  UPI: "bg-indigo-100 text-indigo-800",
  bank: "bg-sky-100 text-sky-800",
};

export function ExpensesTab({ staffMap, currentProfile }: ExpensesTabProps) {
  const { toast } = useToast();
  const today = todayIST();

  const [filterDate, setFilterDate] = useState<string>("");
  const [filterMode, setFilterMode] = useState<string>("all");
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] =
    useState<ExpenseCategoryRow | null>(null);
  const [toggleTarget, setToggleTarget] = useState<ExpenseCategoryRow | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);

  const clientRequestIdRef = useRef<string>(createIdempotencyKey());

  const categoriesQuery = useExpenseCategories(Boolean(currentProfile));
  const expensesQuery = useExpenses(
    filterDate ? { spentOn: filterDate } : undefined,
    Boolean(currentProfile),
  );
  const recordExpenseMutation = useRecordExpense();
  const setCategoryActiveMutation = useSetExpenseCategoryActive();

  const categories = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  );
  const activeCategories = useMemo(
    () => categories.filter((c) => c.active),
    [categories],
  );

  const filteredExpenses = useMemo(() => {
    const rows = expensesQuery.data ?? [];
    if (filterMode === "all") return rows;
    return rows.filter((row) => row.payment_mode === filterMode);
  }, [expensesQuery.data, filterMode]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ExpenseInput, unknown, ExpenseValues>({
    resolver: zodResolver(ExpenseSchema),
    defaultValues: {
      category_id: "",
      amount: "",
      payment_mode: "cash",
      spent_on: today,
      note: "",
    } as unknown as ExpenseInput,
  });

  const onRecordExpense = async (values: ExpenseValues) => {
    setSubmitError(null);
    try {
      await recordExpenseMutation.mutateAsync({
        ...values,
        client_request_id: clientRequestIdRef.current,
      });
      clientRequestIdRef.current = createIdempotencyKey();
      reset({
        category_id: "",
        amount: "",
        payment_mode: "cash",
        spent_on: values.spent_on,
        note: "",
      } as unknown as ExpenseInput);
      toast({
        title: "Expense recorded",
        description: `${formatINR(values.amount)} (${values.payment_mode}) saved.`,
        variant: "success",
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to record expense.";
      setSubmitError(message);
      toast({
        title: "Could not record expense",
        description: message,
        variant: "error",
      });
    }
  };

  const handleToggleCategoryConfirm = async () => {
    if (!toggleTarget) return;
    try {
      await setCategoryActiveMutation.mutateAsync({
        id: toggleTarget.id,
        active: !toggleTarget.active,
      });
      toast({
        title: toggleTarget.active
          ? "Category deactivated"
          : "Category activated",
        description: `${toggleTarget.name} updated.`,
        variant: "success",
      });
      setToggleTarget(null);
    } catch (err) {
      toast({
        title: "Update failed",
        description:
          err instanceof Error ? err.message : "Could not update category.",
        variant: "error",
      });
    }
  };

  const expenseColumns = useMemo<ColumnDef<ExpenseWithCategory, unknown>[]>(
    () => [
      {
        accessorKey: "spent_on",
        header: "Date",
        cell: ({ row }) => formatDateIN(row.original.spent_on),
      },
      {
        id: "category_name",
        accessorFn: (row) => row.expense_categories?.name ?? "Unknown",
        header: "Category",
        cell: ({ row }) => (
          <span className="font-medium text-stone-900">
            {row.original.expense_categories?.name ?? `#${row.original.category_id}`}
          </span>
        ),
      },
      {
        accessorKey: "payment_mode",
        header: "Mode",
        cell: ({ row }) => {
          const mode = row.original.payment_mode;
          return (
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${PAYMENT_MODE_STYLES[mode] ?? "bg-stone-100 text-stone-800"}`}
            >
              {mode}
            </span>
          );
        },
      },
      {
        accessorKey: "amount",
        header: "Amount",
        cell: ({ row }) => (
          <span className="font-semibold text-stone-900">
            {formatINR(row.original.amount)}
          </span>
        ),
      },
      {
        accessorKey: "note",
        header: "Note",
        cell: ({ row }) => (
          <span className="max-w-xs truncate text-stone-600">
            {row.original.note || "—"}
          </span>
        ),
      },
      {
        id: "recorded_by",
        header: "Recorded By",
        cell: ({ row }) =>
          formatClosedByDisplay(
            row.original.user_id,
            staffMap,
            currentProfile,
          ),
      },
    ],
    [staffMap, currentProfile],
  );

  if (categoriesQuery.isLoading || expensesQuery.isLoading) {
    return <LoadingState label="Loading expenses and categories..." />;
  }

  if (categoriesQuery.isError) {
    return (
      <ErrorState
        message={
          categoriesQuery.error instanceof Error
            ? categoriesQuery.error.message
            : "Failed to load expense categories."
        }
        onRetry={() => void categoriesQuery.refetch()}
      />
    );
  }

  if (expensesQuery.isError) {
    return (
      <ErrorState
        message={
          expensesQuery.error instanceof Error
            ? expensesQuery.error.message
            : "Failed to load expenses."
        }
        onRetry={() => void expensesQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Record Expense Form */}
        <div className="rounded-lg border border-stone-200 bg-white p-5 lg:col-span-4">
          <h2 className="text-base font-semibold text-stone-900">
            Record Expense
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Cash expenses reduce expected drawer cash for that business date.
          </p>

          <form
            onSubmit={handleSubmit(onRecordExpense)}
            className="mt-4 space-y-3.5"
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
                htmlFor="expense-category"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Category <span className="text-red-600">*</span>
              </label>
              <select
                id="expense-category"
                {...register("category_id")}
                className="min-h-[42px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              >
                <option value="">Select category...</option>
                {activeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              {errors.category_id ? (
                <p className="mt-1 text-xs text-red-600">
                  {errors.category_id.message}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="expense-amount"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Amount (INR) <span className="text-red-600">*</span>
              </label>
              <input
                id="expense-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                {...register("amount")}
                className="min-h-[42px] w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {errors.amount ? (
                <p className="mt-1 text-xs text-red-600">
                  {errors.amount.message}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="expense-payment-mode"
                  className="mb-1 block text-sm font-medium text-stone-700"
                >
                  Payment Mode
                </label>
                <select
                  id="expense-payment-mode"
                  {...register("payment_mode")}
                  className="min-h-[42px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                >
                  {EXPENSE_PAYMENT_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
                {errors.payment_mode ? (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.payment_mode.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="expense-spent-on"
                  className="mb-1 block text-sm font-medium text-stone-700"
                >
                  Date
                </label>
                <input
                  id="expense-spent-on"
                  type="date"
                  {...register("spent_on")}
                  className="min-h-[42px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
                />
                {errors.spent_on ? (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.spent_on.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div>
              <label
                htmlFor="expense-note"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Note
              </label>
              <input
                id="expense-note"
                type="text"
                placeholder="Optional details (e.g. cylinder refill)"
                {...register("note")}
                className="min-h-[42px] w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
              />
              {errors.note ? (
                <p className="mt-1 text-xs text-red-600">
                  {errors.note.message}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={
                recordExpenseMutation.isPending || activeCategories.length === 0
              }
              className="min-h-[44px] w-full rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {recordExpenseMutation.isPending
                ? "Recording..."
                : "Record Expense"}
            </button>
          </form>
        </div>

        {/* Expense List */}
        <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-stone-900">
              Expense Entries
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Filter expenses by date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
              />
              {filterDate ? (
                <button
                  type="button"
                  onClick={() => setFilterDate("")}
                  className="rounded-md border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
                >
                  All Dates
                </button>
              ) : null}
              <select
                aria-label="Filter expenses by payment mode"
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value)}
                className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
              >
                <option value="all">All Modes</option>
                {EXPENSE_PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataTable
            data={filteredExpenses}
            columns={expenseColumns}
            searchPlaceholder="Search expenses..."
            emptyMessage="No expenses recorded for the selected filters."
          />
        </div>
      </div>

      {/* Expense Categories Manager */}
      <div className="rounded-lg border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Expense Categories
            </h2>
            <p className="text-xs text-stone-500">
              Manage categories such as Wages, Gas, Transport, and Rent.
              Categories are deactivated rather than deleted so history stays
              intact.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingCategory(null);
              setCategoryDialogOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-stone-800"
          >
            <Plus className="h-4 w-4" />
            New Category
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/70 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-stone-900">
                  {cat.name}
                </p>
                <span
                  className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    cat.active
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-stone-200 text-stone-600"
                  }`}
                >
                  {cat.active ? "Active" : "Inactive"}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(cat);
                    setCategoryDialogOpen(true);
                  }}
                  aria-label={`Edit ${cat.name}`}
                  className="rounded p-1.5 text-stone-500 hover:bg-stone-200 hover:text-stone-900"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setToggleTarget(cat)}
                  aria-label={`${cat.active ? "Deactivate" : "Activate"} ${cat.name}`}
                  className="rounded p-1.5 text-stone-500 hover:bg-stone-200 hover:text-stone-900"
                >
                  <Power className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <ExpenseCategoryDialog
        open={categoryDialogOpen}
        onClose={() => setCategoryDialogOpen(false)}
        category={editingCategory}
      />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleCategoryConfirm}
        loading={setCategoryActiveMutation.isPending}
        title={
          toggleTarget?.active
            ? "Deactivate Expense Category?"
            : "Activate Expense Category?"
        }
        description={
          toggleTarget?.active
            ? `"${toggleTarget.name}" will be hidden from new expense entries, while existing expense records remain intact.`
            : `"${toggleTarget?.name ?? ""}" will become available again for new expense entries.`
        }
        confirmLabel={toggleTarget?.active ? "Deactivate" : "Activate"}
        variant={toggleTarget?.active ? "danger" : "default"}
      />
    </div>
  );
}
