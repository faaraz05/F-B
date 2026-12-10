import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserProfile } from "../../app/auth";
import {
  closeCash,
  createExpenseCategory,
  getDayCashSummary,
  listCashClosings,
  listDayCashSummaries,
  listExpenseCategories,
  listExpenses,
  listStaffNameMap,
  recordExpense,
  setExpenseCategoryActive,
  updateExpenseCategory,
  type ListExpensesFilters,
  type RecordExpensePayload,
} from "./api";
import type { CloseCashValues, ExpenseCategoryValues } from "./schemas";

export const cashKeys = {
  all: ["cash"] as const,
  summaries: () => [...cashKeys.all, "summaries"] as const,
  summary: (date: string) => [...cashKeys.all, "summary", date] as const,
  closings: () => [...cashKeys.all, "closings"] as const,
  staff: (userId: string | null, role: string | null) =>
    [...cashKeys.all, "staff", userId, role] as const,
  categories: () => [...cashKeys.all, "categories"] as const,
  expenses: (filters?: ListExpensesFilters) =>
    [...cashKeys.all, "expenses", filters ?? {}] as const,
};

export function useDayCashSummary(date: string, enabled = true) {
  return useQuery({
    queryKey: cashKeys.summary(date),
    queryFn: () => getDayCashSummary(date),
    enabled: enabled && Boolean(date),
  });
}

export function useDayCashSummaries(enabled = true) {
  return useQuery({
    queryKey: cashKeys.summaries(),
    queryFn: listDayCashSummaries,
    enabled,
  });
}

export function useCashClosings(enabled = true) {
  return useQuery({
    queryKey: cashKeys.closings(),
    queryFn: listCashClosings,
    enabled,
  });
}

export function useStaffNameMap(
  currentProfile: Pick<UserProfile, "userId" | "employeeName" | "role"> | null,
  enabled = true,
) {
  return useQuery({
    queryKey: cashKeys.staff(
      currentProfile?.userId ?? null,
      currentProfile?.role ?? null,
    ),
    queryFn: () => listStaffNameMap(currentProfile),
    enabled: enabled && Boolean(currentProfile),
  });
}

export function useExpenseCategories(enabled = true) {
  return useQuery({
    queryKey: cashKeys.categories(),
    queryFn: listExpenseCategories,
    enabled,
  });
}

export function useExpenses(filters?: ListExpensesFilters, enabled = true) {
  return useQuery({
    queryKey: cashKeys.expenses(filters),
    queryFn: () => listExpenses(filters),
    enabled,
  });
}

export function useCloseCash() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      values: Pick<
        CloseCashValues,
        "closing_date" | "opening_float" | "actual_cash" | "float_change_reason"
      >,
    ) => closeCash(values),
    onSuccess: (_id, variables) => {
      void queryClient.invalidateQueries({
        queryKey: cashKeys.summary(variables.closing_date),
      });
      void queryClient.invalidateQueries({ queryKey: cashKeys.summaries() });
      void queryClient.invalidateQueries({ queryKey: cashKeys.closings() });
    },
  });
}

export function useRecordExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RecordExpensePayload) => recordExpense(payload),
    onSuccess: (_id, variables) => {
      void queryClient.invalidateQueries({ queryKey: cashKeys.all });
      void queryClient.invalidateQueries({
        queryKey: cashKeys.summary(variables.spent_on),
      });
    },
  });
}

export function useCreateExpenseCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ExpenseCategoryValues) => createExpenseCategory(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cashKeys.categories() });
    },
  });
}

export function useUpdateExpenseCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id: number;
      values: ExpenseCategoryValues;
    }) => updateExpenseCategory(id, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cashKeys.categories() });
      void queryClient.invalidateQueries({
        queryKey: [...cashKeys.all, "expenses"],
      });
    },
  });
}

export function useSetExpenseCategoryActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      setExpenseCategoryActive(id, active),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cashKeys.categories() });
    },
  });
}
