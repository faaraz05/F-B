import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import * as api from "./api";
import type {
  CreateEmployeeFormValues,
  ResetPasswordFormValues,
  SetActiveValues,
  SetRoleFormValues,
} from "./schemas";

export const employeeKeys = {
  all: ["employees"] as const,
  activityLog: (params: api.ActivityLogQueryParams) =>
    ["activity_log", params] as const,
};

export function useEmployees(enabled = true) {
  return useQuery({
    queryKey: employeeKeys.all,
    queryFn: api.listEmployees,
    enabled,
  });
}

export function useCreateEmployee() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: CreateEmployeeFormValues) =>
      api.createEmployeeWithLogin(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: employeeKeys.all });
      toast({ title: "Employee and login created", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not create employee",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetEmployeeRole() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: SetRoleFormValues) => api.setEmployeeRole(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: employeeKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["activity_log"] });
      toast({ title: "Role updated", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not update role",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useSetEmployeeActive() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: SetActiveValues) => api.setEmployeeActive(values),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: employeeKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["activity_log"] });
      toast({
        title: variables.active
          ? "Employee reactivated"
          : "Employee deactivated",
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

export function useResetEmployeePassword() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (values: ResetPasswordFormValues) =>
      api.resetEmployeePassword(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activity_log"] });
      toast({ title: "Password reset successfully", variant: "success" });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not reset password",
        description: err.message,
        variant: "error",
      });
    },
  });
}

export function useActivityLog(
  params: api.ActivityLogQueryParams,
  enabled = true,
) {
  return useQuery({
    queryKey: employeeKeys.activityLog(params),
    queryFn: () => api.listActivityLog(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}
