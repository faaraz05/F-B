import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import {
  TemplateSchema,
  type TemplateFormInput,
  type TemplateFormValues,
} from "./schemas";

export interface SaveTemplateDialogProps {
  open: boolean;
  onClose: () => void;
  defaultName: string;
  customerId: number;
  routeId: number | null;
  notes: string;
  items: Array<{ product_id: number; qty: number }>;
  onSaveTemplate: (values: TemplateFormValues) => Promise<void>;
  submitting?: boolean;
}

export function SaveTemplateDialog({
  open,
  onClose,
  defaultName,
  customerId,
  routeId,
  notes,
  items,
  onSaveTemplate,
  submitting = false,
}: SaveTemplateDialogProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TemplateFormInput, unknown, TemplateFormValues>({
    resolver: zodResolver(TemplateSchema),
    defaultValues: {
      name: defaultName,
      customer_id: customerId,
      route_id: routeId,
      notes,
      items,
    },
  });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({
        name: defaultName,
        customer_id: customerId,
        route_id: routeId,
        notes,
        items,
      });
    }
  }, [open, reset, defaultName, customerId, routeId, notes, items]);

  const handleFormSubmit = async (values: TemplateFormValues) => {
    setSubmitError(null);
    try {
      await onSaveTemplate(values);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not save template.",
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Save as Order Template"
      description="Save these items without a date for one-click repeat orders."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="save-template-form"
            disabled={submitting}
            className="min-h-[44px] rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Save Template"}
          </button>
        </>
      }
    >
      <form
        id="save-template-form"
        onSubmit={handleSubmit(handleFormSubmit)}
        className="space-y-3"
        noValidate
      >
        <div>
          <label
            htmlFor="template-name"
            className="block text-sm font-medium text-stone-700"
          >
            Template Name *
          </label>
          <input
            id="template-name"
            type="text"
            placeholder="e.g. Hotel Sagar Daily Standing"
            {...register("name")}
            className="mt-1 min-h-[44px] w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
          />
          {errors.name ? (
            <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
          ) : null}
        </div>
        {submitError ? (
          <p role="alert" className="text-xs text-red-600">
            {submitError}
          </p>
        ) : null}
      </form>
    </FormDialog>
  );
}
