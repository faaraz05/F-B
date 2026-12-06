import { z } from "zod";
import type { UserRole } from "../../app/auth";

export const ORDER_STATUSES = [
  "New",
  "Pending",
  "Delivered",
  "Cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const nullableRouteIdSchema = z.preprocess(
  (value) => {
    if (value === "" || value === null || value === undefined) return null;
    const num = Number(value);
    if (num === 0) return null;
    return Number.isFinite(num) ? num : value;
  },
  z
    .number({ invalid_type_error: "Select a valid route" })
    .int("Select a valid route")
    .positive("Select a valid route")
    .nullable(),
);

export const OrderItemInputSchema = z.object({
  product_id: z.coerce
    .number({ invalid_type_error: "Select a product" })
    .int("Select a product")
    .positive("Select a product"),
  qty: z.coerce
    .number({ invalid_type_error: "Enter piece count" })
    .int("Piece count must be a whole number")
    .positive("Piece count must be greater than zero"),
});

export type OrderItemInput = z.input<typeof OrderItemInputSchema>;
export type OrderItemValues = z.output<typeof OrderItemInputSchema>;

function hasUniqueProducts(items: ReadonlyArray<{ product_id: number }>): boolean {
  const seen = new Set<number>();
  for (const item of items) {
    if (seen.has(item.product_id)) {
      return false;
    }
    seen.add(item.product_id);
  }
  return true;
}

const orderItemsArraySchema = z
  .array(OrderItemInputSchema)
  .min(1, "Add at least one product")
  .refine(hasUniqueProducts, {
    message: "Each product can only appear once per order",
  });

export const OrderFormSchema = z.object({
  customer_id: z.coerce
    .number({ invalid_type_error: "Select a customer" })
    .int("Select a customer")
    .positive("Select a customer"),
  delivery_date: z
    .string()
    .trim()
    .regex(DATE_REGEX, "Select a valid delivery date"),
  route_id: nullableRouteIdSchema,
  notes: z
    .string()
    .trim()
    .max(500, "Notes are too long")
    .default(""),
  items: orderItemsArraySchema,
});

export type OrderFormInput = z.input<typeof OrderFormSchema>;
export type OrderFormValues = z.output<typeof OrderFormSchema>;

export const EditOrderSchema = z.object({
  delivery_date: z
    .string()
    .trim()
    .regex(DATE_REGEX, "Select a valid delivery date"),
  route_id: nullableRouteIdSchema,
  notes: z
    .string()
    .trim()
    .max(500, "Notes are too long")
    .default(""),
  items: orderItemsArraySchema,
});

export type EditOrderInput = z.input<typeof EditOrderSchema>;
export type EditOrderValues = z.output<typeof EditOrderSchema>;

export const CancelOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Cancel reason is mandatory")
    .max(300, "Cancel reason is too long"),
});

export type CancelOrderInput = z.input<typeof CancelOrderSchema>;
export type CancelOrderValues = z.output<typeof CancelOrderSchema>;

export const TemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Template name is required")
    .max(120, "Template name is too long"),
  customer_id: z.coerce
    .number({ invalid_type_error: "Select a customer" })
    .int("Select a customer")
    .positive("Select a customer"),
  route_id: nullableRouteIdSchema,
  notes: z
    .string()
    .trim()
    .max(500, "Notes are too long")
    .default(""),
  items: orderItemsArraySchema,
});

export type TemplateFormInput = z.input<typeof TemplateSchema>;
export type TemplateFormValues = z.output<typeof TemplateSchema>;

export const RepeatOrderSchema = z.object({
  source_type: z.enum(["order", "template"]),
  source_id: z.coerce
    .number({ invalid_type_error: "Select an order or template" })
    .int("Select an order or template")
    .positive("Select an order or template"),
  new_delivery_date: z
    .string()
    .trim()
    .regex(DATE_REGEX, "Select a valid delivery date"),
});

export type RepeatOrderInput = z.input<typeof RepeatOrderSchema>;
export type RepeatOrderValues = z.output<typeof RepeatOrderSchema>;

export function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const nudge = value >= 0 ? 1e-9 : -1e-9;
  return Math.round((value + nudge) * 100) / 100;
}

export interface CustomerPriceLike {
  product_id: number;
  price: number;
  active: boolean;
}

export interface ResolvedProductPrice {
  unitPrice: number;
  source: "customer" | "standard";
}

/**
 * Resolves the unit price for an order item per ORD-2:
 * active customer-specific price if present, else standard product price.
 */
export function resolveCustomerOrStandardPrice(params: {
  productId: number;
  standardPrice: number;
  customerPrices: ReadonlyArray<CustomerPriceLike>;
}): ResolvedProductPrice {
  const match = params.customerPrices.find(
    (cp) => cp.product_id === params.productId && cp.active,
  );
  if (match) {
    return {
      unitPrice: roundMoney(Number(match.price)),
      source: "customer",
    };
  }
  return {
    unitPrice: roundMoney(Number(params.standardPrice)),
    source: "standard",
  };
}

export function computeOrderLineTotal(qty: number, unitPrice: number): number {
  if (
    !Number.isFinite(qty) ||
    !Number.isFinite(unitPrice) ||
    qty < 0 ||
    unitPrice < 0
  ) {
    return 0;
  }
  return roundMoney(qty * unitPrice);
}

export function computeOrderTotal(
  items: ReadonlyArray<{ qty: number; unitPrice: number }>,
): number {
  let sum = 0;
  for (const item of items) {
    sum += computeOrderLineTotal(item.qty, item.unitPrice);
  }
  return roundMoney(sum);
}

export function canMutateOrders(role?: UserRole | null): boolean {
  return role === "owner" || role === "sales";
}

/**
 * D-02 editability rules:
 * - Owner and Sales can mutate; Accountant is strictly read-only.
 * - New: editable.
 * - Pending: editable until any delivery line is confirmed.
 * - Delivered / Cancelled: read-only.
 */
export function canEditOrder(params: {
  status: string;
  hasConfirmedDeliveryLine: boolean;
  role?: UserRole | null;
}): boolean {
  if (!canMutateOrders(params.role)) return false;
  if (params.status === "New") return true;
  if (params.status === "Pending") return !params.hasConfirmedDeliveryLine;
  return false;
}

/**
 * D-02 cancellation rules:
 * - Owner and Sales can cancel; Accountant is strictly read-only.
 * - New: cancellable (with mandatory reason).
 * - Pending: cancellable (with mandatory reason) until any delivery line is confirmed.
 * - Delivered / Cancelled: not cancellable.
 */
export function canCancelOrder(params: {
  status: string;
  hasConfirmedDeliveryLine: boolean;
  role?: UserRole | null;
}): boolean {
  if (!canMutateOrders(params.role)) return false;
  if (params.status === "New") return true;
  if (params.status === "Pending") return !params.hasConfirmedDeliveryLine;
  return false;
}
