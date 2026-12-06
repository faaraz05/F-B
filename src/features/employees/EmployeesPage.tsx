import type { ColumnDef } from "@tanstack/react-table";
import { KeyRound, Plus, Power, ShieldAlert, UserCog } from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "../../app/auth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { DataTable } from "../../components/DataTable";
import { ErrorState } from "../../components/ErrorState";
import { LoadingState } from "../../components/LoadingState";
import { ChangeRoleDialog } from "./ChangeRoleDialog";
import { CreateEmployeeDialog } from "./CreateEmployeeDialog";
import { ResetPasswordDialog } from "./ResetPasswordDialog";
import { countActiveOwners, type EmployeeWithProfile } from "./api";
import {
  useCreateEmployee,
  useEmployees,
  useResetEmployeePassword,
  useSetEmployeeActive,
  useSetEmployeeRole,
} from "./hooks";
import {
  USER_ROLES,
  USER_ROLE_LABELS,
  type CreateEmployeeFormValues,
  type ResetPasswordFormValues,
  type SetRoleFormValues,
  type UserRole,
} from "./schemas";

export function EmployeesPage() {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";

  const employeesQuery = useEmployees(isOwner);
  const createEmployee = useCreateEmployee();
  const setEmployeeRole = useSetEmployeeRole();
  const setEmployeeActive = useSetEmployeeActive();
  const resetEmployeePassword = useResetEmployeePassword();

  const [roleFilter, setRoleFilter] = useState<"all" | UserRole>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [roleTarget, setRoleTarget] = useState<EmployeeWithProfile | null>(
    null,
  );
  const [passwordTarget, setPasswordTarget] =
    useState<EmployeeWithProfile | null>(null);
  const [statusTarget, setStatusTarget] =
    useState<EmployeeWithProfile | null>(null);

  const employees = useMemo(
    () => employeesQuery.data ?? [],
    [employeesQuery.data],
  );
  const activeOwnerCount = useMemo(
    () => countActiveOwners(employees),
    [employees],
  );

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (roleFilter !== "all" && emp.role !== roleFilter) return false;
      if (statusFilter === "active" && !emp.active) return false;
      if (statusFilter === "inactive" && emp.active) return false;
      return true;
    });
  }, [employees, roleFilter, statusFilter]);

  const handleCreateSubmit = async (values: CreateEmployeeFormValues) => {
    try {
      await createEmployee.mutateAsync(values);
      setCreateOpen(false);
    } catch {
      // Error toast is handled by useCreateEmployee.
    }
  };

  const handleRoleSubmit = async (values: SetRoleFormValues) => {
    try {
      await setEmployeeRole.mutateAsync(values);
      setRoleTarget(null);
    } catch {
      // Error toast is handled by useSetEmployeeRole.
    }
  };

  const handlePasswordSubmit = async (values: ResetPasswordFormValues) => {
    try {
      await resetEmployeePassword.mutateAsync(values);
      setPasswordTarget(null);
    } catch {
      // Error toast is handled by useResetEmployeePassword.
    }
  };

  const columns = useMemo<ColumnDef<EmployeeWithProfile, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Employee",
        cell: ({ row }) => {
          const emp = row.original;
          const isSelf = Boolean(
            emp.user_id && profile?.userId && emp.user_id === profile.userId,
          );
          const isLastActiveOwner = Boolean(
            emp.role === "owner" && emp.active && activeOwnerCount <= 1,
          );

          return (
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-stone-900">{emp.name}</span>
                {isSelf ? (
                  <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                    You
                  </span>
                ) : null}
                {isLastActiveOwner ? (
                  <span className="inline-flex rounded-full bg-stone-800 px-2 py-0.5 text-[11px] font-medium text-white">
                    Last active owner
                  </span>
                ) : null}
              </div>
              {emp.job_title || emp.phone ? (
                <p className="text-xs text-stone-500">
                  {[emp.job_title, emp.phone].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "role",
        accessorFn: (row) => (row.role ? USER_ROLE_LABELS[row.role] : "No login"),
        header: "Role",
        cell: ({ row }) => {
          const role = row.original.role;
          if (!role) {
            return <span className="text-xs text-stone-400">No login</span>;
          }
          return (
            <span className="inline-flex rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs font-medium text-stone-700">
              {USER_ROLE_LABELS[role]}
            </span>
          );
        },
      },
      {
        accessorKey: "active",
        header: "Status",
        cell: ({ row }) => (
          <span
            className={
              row.original.active
                ? "inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"
                : "inline-flex rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700"
            }
          >
            {row.original.active ? "Active" : "Inactive"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => {
          const emp = row.original;
          const hasLogin = Boolean(emp.user_id);
          const isSelf = Boolean(
            emp.user_id && profile?.userId && emp.user_id === profile.userId,
          );
          const isLastActiveOwner = Boolean(
            emp.role === "owner" && emp.active && activeOwnerCount <= 1,
          );

          const disableDemote = !hasLogin || isSelf || isLastActiveOwner;
          const demoteTitle = !hasLogin
            ? "No login linked to this employee"
            : isSelf
              ? "You cannot demote your own role"
              : isLastActiveOwner
                ? "Cannot demote the last active owner"
                : undefined;

          const disableDeactivate =
            !hasLogin || (emp.active && (isSelf || isLastActiveOwner));
          const deactivateTitle = !hasLogin
            ? "No login linked to this employee"
            : emp.active && isSelf
              ? "You cannot deactivate your own account"
              : emp.active && isLastActiveOwner
                ? "Cannot deactivate the last active owner"
                : undefined;

          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={disableDemote}
                title={demoteTitle}
                onClick={() => setRoleTarget(emp)}
                className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <UserCog className="h-3.5 w-3.5" />
                Change Role
              </button>
              <button
                type="button"
                disabled={!hasLogin}
                title={!hasLogin ? "No login linked to this employee" : undefined}
                onClick={() => setPasswordTarget(emp)}
                className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Reset Password
              </button>
              <button
                type="button"
                disabled={disableDeactivate}
                title={deactivateTitle}
                onClick={() => setStatusTarget(emp)}
                className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Power className="h-3.5 w-3.5" />
                {emp.active ? "Deactivate" : "Reactivate"}
              </button>
            </div>
          );
        },
      },
    ],
    [activeOwnerCount, profile?.userId],
  );

  if (!isOwner) {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-700" />
        <h2 className="mt-3 text-base font-semibold text-stone-900">
          Owner Access Required
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Only the business owner can view and manage employee accounts.
        </p>
      </div>
    );
  }

  if (employeesQuery.isLoading) {
    return <LoadingState label="Loading employees..." />;
  }

  if (employeesQuery.isError) {
    return (
      <ErrorState
        message={employeesQuery.error.message}
        onRetry={() => void employeesQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Employees</h2>
          <p className="text-sm text-stone-500">
            Manage employee records, linked logins, and access roles (EMP-1,
            EMP-2).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
        >
          <Plus className="h-4 w-4" />
          New Employee
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700">
        <span>
          Active owners:{" "}
          <strong className="font-semibold text-stone-900">
            {activeOwnerCount}
          </strong>
        </span>
        {activeOwnerCount <= 1 ? (
          <span className="text-amber-900">
            Last active owner protection enabled: deactivation and demotion are
            disabled for the sole active owner.
          </span>
        ) : null}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-lg border border-stone-200 bg-white p-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="employee-filter-role"
            className="block text-xs font-medium text-stone-600"
          >
            Role
          </label>
          <select
            id="employee-filter-role"
            value={roleFilter}
            onChange={(e) =>
              setRoleFilter(e.target.value as "all" | UserRole)
            }
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="all">All roles</option>
            {USER_ROLES.map((r) => (
              <option key={r} value={r}>
                {USER_ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="employee-filter-status"
            className="block text-xs font-medium text-stone-600"
          >
            Status
          </label>
          <select
            id="employee-filter-status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "active" | "inactive")
            }
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </div>
      </div>

      <DataTable
        data={filteredEmployees}
        columns={columns}
        searchPlaceholder="Search by name, title, phone, role..."
        emptyMessage="No employees match the current filters."
      />

      <CreateEmployeeDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmitValues={handleCreateSubmit}
        submitting={createEmployee.isPending}
      />

      <ChangeRoleDialog
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        employee={roleTarget}
        currentUserId={profile?.userId}
        activeOwnerCount={activeOwnerCount}
        onSubmitValues={handleRoleSubmit}
        submitting={setEmployeeRole.isPending}
      />

      <ResetPasswordDialog
        open={Boolean(passwordTarget)}
        onClose={() => setPasswordTarget(null)}
        employee={passwordTarget}
        onSubmitValues={handlePasswordSubmit}
        submitting={resetEmployeePassword.isPending}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={async () => {
          if (!statusTarget?.user_id) return;
          try {
            await setEmployeeActive.mutateAsync({
              user_id: statusTarget.user_id,
              active: !statusTarget.active,
            });
            setStatusTarget(null);
          } catch {
            // Error toast is handled by useSetEmployeeActive.
          }
        }}
        title={
          statusTarget?.active ? "Deactivate employee?" : "Reactivate employee?"
        }
        description={
          statusTarget?.active
            ? `Deactivating ${statusTarget.name} revokes their login access while keeping historical records intact.`
            : `Reactivating ${statusTarget?.name ?? ""} restores their login access.`
        }
        confirmLabel={statusTarget?.active ? "Deactivate" : "Reactivate"}
        variant={statusTarget?.active ? "danger" : "default"}
        loading={setEmployeeActive.isPending}
      />
    </div>
  );
}
