import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { EmployeeWithProfile } from "./api";
import {
  SetRoleSchema,
  USER_ROLES,
  USER_ROLE_LABELS,
  type SetRoleFormValues,
} from "./schemas";

interface ChangeRoleDialogProps {
  open: boolean;
  onClose: () => void;
  employee: EmployeeWithProfile | null;
  currentUserId?: string | null;
  activeOwnerCount: number;
  onSubmitValues: (values: SetRoleFormValues) => Promise<void>;
  submitting?: boolean;
}

export function ChangeRoleDialog({
  open,
  onClose,
  employee,
  currentUserId,
  activeOwnerCount,
  onSubmitValues,
  submitting = false,
}: ChangeRoleDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<SetRoleFormValues>({
    resolver: zodResolver(SetRoleSchema),
    defaultValues: {
      user_id: "",
      role: "sales",
    },
  });

  useEffect(() => {
    if (!open || !employee?.user_id) return;
    reset({
      user_id: employee.user_id,
      role: employee.role ?? "sales",
    });
  }, [open, employee, reset]);

  const selectedRole = watch("role");
  const isSelf = Boolean(
    employee?.user_id && currentUserId && employee.user_id === currentUserId,
  );
  const isLastActiveOwner = Boolean(
    employee?.role === "owner" && employee.active && activeOwnerCount <= 1,
  );
  const isDemotingBlocked =
    selectedRole !== "owner" && (isSelf || isLastActiveOwner);

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  return (
    <FormDialog
      open={open && Boolean(employee?.user_id)}
      onClose={handleClose}
      title="Change Role"
      description={
        employee
          ? `Update system role for ${employee.name}.`
          : "Update system role."
      }
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="change-role-form"
            disabled={submitting || isDemotingBlocked}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Updating..." : "Save Role"}
          </button>
        </>
      }
    >
      <form
        id="change-role-form"
        onSubmit={handleSubmit(onSubmitValues)}
        className="space-y-3.5"
        noValidate
      >
        <input type="hidden" {...register("user_id")} />

        <div>
          <label
            htmlFor="change-role-select"
            className="block text-sm font-medium text-stone-700"
          >
            Role *
          </label>
          <select
            id="change-role-select"
            {...register("role")}
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          >
            {USER_ROLES.map((r) => (
              <option
                key={r}
                value={r}
                disabled={r !== "owner" && (isSelf || isLastActiveOwner)}
              >
                {USER_ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          {errors.role ? (
            <p className="mt-1 text-xs text-red-600">{errors.role.message}</p>
          ) : null}
        </div>

        {isSelf ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            You cannot demote your own role.
          </p>
        ) : isLastActiveOwner ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            This is the last active owner and cannot be demoted.
          </p>
        ) : null}
      </form>
    </FormDialog>
  );
}
