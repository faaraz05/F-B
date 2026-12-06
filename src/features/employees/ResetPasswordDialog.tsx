import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { EmployeeWithProfile } from "./api";
import { ResetPasswordSchema, type ResetPasswordFormValues } from "./schemas";

interface ResetPasswordDialogProps {
  open: boolean;
  onClose: () => void;
  employee: EmployeeWithProfile | null;
  onSubmitValues: (values: ResetPasswordFormValues) => Promise<void>;
  submitting?: boolean;
}

export function ResetPasswordDialog({
  open,
  onClose,
  employee,
  onSubmitValues,
  submitting = false,
}: ResetPasswordDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(ResetPasswordSchema),
    defaultValues: {
      user_id: "",
      new_password: "",
    },
  });

  useEffect(() => {
    reset({
      user_id: open && employee?.user_id ? employee.user_id : "",
      new_password: "",
    });
  }, [open, employee, reset]);

  const handleClose = () => {
    if (submitting) return;
    reset({ user_id: "", new_password: "" });
    onClose();
  };

  const handleFormSubmit = async (values: ResetPasswordFormValues) => {
    try {
      await onSubmitValues(values);
    } finally {
      setValue("new_password", "");
    }
  };

  return (
    <FormDialog
      open={open && Boolean(employee?.user_id)}
      onClose={handleClose}
      title="Reset Password"
      description={
        employee
          ? `Set a new login password for ${employee.name}.`
          : "Set a new login password."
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
            form="reset-password-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Updating..." : "Reset Password"}
          </button>
        </>
      }
    >
      <form
        id="reset-password-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-3.5"
        autoComplete="off"
        noValidate
      >
        <input type="hidden" {...register("user_id")} />

        <div>
          <label
            htmlFor="reset-new-password"
            className="block text-sm font-medium text-stone-700"
          >
            New Password *
          </label>
          <input
            id="reset-new-password"
            type="password"
            autoComplete="new-password"
            placeholder="Minimum 10 characters"
            {...register("new_password")}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.new_password ? (
            <p className="mt-1 text-xs text-red-600">
              {errors.new_password.message}
            </p>
          ) : null}
          <p className="mt-1.5 text-xs text-stone-500">
            Passwords are sent securely and are never stored, shown, or logged.
          </p>
        </div>
      </form>
    </FormDialog>
  );
}
