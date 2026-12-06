import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "../../components/FormDialog";
import type { CustomerWithRoute, RouteRow } from "./api";
import {
  CUSTOMER_TYPES,
  CUSTOMER_TYPE_LABELS,
  CustomerSchema,
  RouteSchema,
  type CustomerFormInput,
  type CustomerFormValues,
  type RouteFormValues,
} from "./schemas";

interface CustomerFormDialogProps {
  open: boolean;
  onClose: () => void;
  customer?: CustomerWithRoute | null;
  routes: RouteRow[];
  canManageRoutes: boolean;
  onSubmitValues: (values: CustomerFormValues) => Promise<void>;
  onCreateRoute: (values: RouteFormValues) => Promise<RouteRow>;
  onUpdateRoute: (input: {
    id: number;
    name: string;
    active?: boolean;
  }) => Promise<RouteRow>;
  submitting?: boolean;
}

export function CustomerFormDialog({
  open,
  onClose,
  customer,
  routes,
  canManageRoutes,
  onSubmitValues,
  onCreateRoute,
  onUpdateRoute,
  submitting = false,
}: CustomerFormDialogProps) {
  const [routeMode, setRouteMode] = useState<"none" | "create" | "edit">("none");
  const [routeDraft, setRouteDraft] = useState("");
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CustomerFormInput, unknown, CustomerFormValues>({
    resolver: zodResolver(CustomerSchema),
    defaultValues: {
      name: "",
      type: "retailer",
      contact: "",
      delivery_address: "",
      route_id: null,
      gst_no: "",
      payment_terms: "",
      credit_limit: 0,
      opening_bal: 0,
    },
  });

  useEffect(() => {
    if (!open) return;
    setRouteMode("none");
    setRouteDraft("");
    setRouteError(null);
    if (customer) {
      reset({
        name: customer.name,
        type: customer.type,
        contact: customer.contact ?? "",
        delivery_address: customer.delivery_address ?? "",
        route_id: customer.route_id ?? null,
        gst_no: customer.gst_no ?? "",
        payment_terms: customer.payment_terms ?? "",
        credit_limit: customer.credit_limit,
        opening_bal: customer.opening_bal,
      });
    } else {
      reset({
        name: "",
        type: "retailer",
        contact: "",
        delivery_address: "",
        route_id: null,
        gst_no: "",
        payment_terms: "",
        credit_limit: 0,
        opening_bal: 0,
      });
    }
  }, [open, customer, reset]);

  const selectedRouteId = watch("route_id");
  const selectedRoute = routes.find((r) => r.id === selectedRouteId) ?? null;

  const handleSaveInlineRoute = async () => {
    const parsed = RouteSchema.safeParse({ name: routeDraft });
    if (!parsed.success) {
      setRouteError(parsed.error.issues[0]?.message ?? "Invalid route name");
      return;
    }

    setRouteBusy(true);
    setRouteError(null);
    try {
      if (routeMode === "create") {
        const created = await onCreateRoute(parsed.data);
        setValue("route_id", created.id, { shouldDirty: true });
      } else if (routeMode === "edit" && selectedRoute) {
        await onUpdateRoute({ id: selectedRoute.id, name: parsed.data.name });
      }
      setRouteMode("none");
      setRouteDraft("");
    } catch (err) {
      setRouteError(
        err instanceof Error ? err.message : "Could not save route",
      );
    } finally {
      setRouteBusy(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={customer ? "Edit Customer" : "New Customer"}
      description={
        customer
          ? "Update customer master details."
          : "Add a retailer, hotel, canteen, or distributor."
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="customer-form"
            disabled={submitting}
            className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : customer
                ? "Save Changes"
                : "Create Customer"}
          </button>
        </>
      }
    >
      <form
        id="customer-form"
        onSubmit={handleSubmit(onSubmitValues)}
        className="space-y-3.5"
        noValidate
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="customer-name"
              className="block text-sm font-medium text-stone-700"
            >
              Name *
            </label>
            <input
              id="customer-name"
              type="text"
              {...register("name")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.name ? (
              <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="customer-type"
              className="block text-sm font-medium text-stone-700"
            >
              Type *
            </label>
            <select
              id="customer-type"
              {...register("type")}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {CUSTOMER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            {errors.type ? (
              <p className="mt-1 text-xs text-red-600">{errors.type.message}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="customer-contact"
              className="block text-sm font-medium text-stone-700"
            >
              Contact
            </label>
            <input
              id="customer-contact"
              type="text"
              {...register("contact")}
              placeholder="Phone or contact person"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.contact ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.contact.message}
              </p>
            ) : null}
          </div>

          <div className="sm:col-span-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="customer-route"
                className="block text-sm font-medium text-stone-700"
              >
                Route
              </label>
              {canManageRoutes ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRouteMode("create");
                      setRouteDraft("");
                      setRouteError(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline"
                  >
                    <Plus className="h-3 w-3" />
                    New route
                  </button>
                  {selectedRoute ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRouteMode("edit");
                        setRouteDraft(selectedRoute.name);
                        setRouteError(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:underline"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit route
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            <select
              id="customer-route"
              value={selectedRouteId ?? ""}
              onChange={(e) => {
                const raw = e.target.value;
                setValue("route_id", raw === "" ? null : Number(raw), {
                  shouldDirty: true,
                });
              }}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            >
              <option value="">No route assigned</option>
              {routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                  {route.active ? "" : " (Inactive)"}
                </option>
              ))}
            </select>

            {canManageRoutes && routeMode !== "none" ? (
              <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2.5">
                <p className="text-xs font-medium text-stone-800">
                  {routeMode === "create"
                    ? "Create new route"
                    : "Rename selected route"}
                </p>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    aria-label="Route name"
                    value={routeDraft}
                    onChange={(e) => setRouteDraft(e.target.value)}
                    placeholder="e.g. North Route"
                    className="min-w-0 flex-1 rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={routeBusy}
                    onClick={() => void handleSaveInlineRoute()}
                    className="rounded bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                  >
                    {routeBusy ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRouteMode("none");
                      setRouteError(null);
                    }}
                    className="rounded border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-700"
                  >
                    Cancel
                  </button>
                </div>
                {routeError ? (
                  <p className="mt-1 text-xs text-red-600">{routeError}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="customer-address"
              className="block text-sm font-medium text-stone-700"
            >
              Delivery Address
            </label>
            <textarea
              id="customer-address"
              rows={2}
              {...register("delivery_address")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="customer-gst"
              className="block text-sm font-medium text-stone-700"
            >
              GST Number
            </label>
            <input
              id="customer-gst"
              type="text"
              {...register("gst_no")}
              placeholder="32AABCU9603R1ZM"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm uppercase text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.gst_no ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.gst_no.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="customer-terms"
              className="block text-sm font-medium text-stone-700"
            >
              Payment Terms
            </label>
            <input
              id="customer-terms"
              type="text"
              {...register("payment_terms")}
              placeholder="e.g. Weekly, Cash on delivery"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="customer-credit-limit"
              className="block text-sm font-medium text-stone-700"
            >
              Credit Limit (INR)
            </label>
            <input
              id="customer-credit-limit"
              type="number"
              step="0.01"
              {...register("credit_limit")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.credit_limit ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.credit_limit.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="customer-opening-bal"
              className="block text-sm font-medium text-stone-700"
            >
              Opening Balance (INR)
            </label>
            <input
              id="customer-opening-bal"
              type="number"
              step="0.01"
              {...register("opening_bal")}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 focus:outline-none"
            />
            {errors.opening_bal ? (
              <p className="mt-1 text-xs text-red-600">
                {errors.opening_bal.message}
              </p>
            ) : null}
          </div>
        </div>
      </form>
    </FormDialog>
  );
}
