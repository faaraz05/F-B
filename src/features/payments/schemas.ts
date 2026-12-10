import { z } from "zod";
import type { UserRole } from "../../app/auth";

export const PAYMENT_MODES = ["cash", "bank", "UPI"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  cash: "Cash",
  bank: "Bank Transfer",
  UPI: "UPI",
};

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const nudge = value >= 0 ? 1e-9 : -1e-9;
  return Math.round((value + nudge) * 100) / 100;
}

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

export const PaymentAllocationItemSchema = z
  .object({
    order_id: z.coerce
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .default(null),
    pos_sale_id: z.coerce
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .default(null),
    amount: z.coerce
      .number({ invalid_type_error: "Enter allocation amount" })
      .positive("Allocation amount must be greater than zero")
      .refine(Number.isFinite, "Enter a valid allocation amount"),
  })
  .superRefine((val, ctx) => {
    const hasOrder = val.order_id !== null && val.order_id !== undefined;
    const hasPos = val.pos_sale_id !== null && val.pos_sale_id !== undefined;
    if (hasOrder === hasPos) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Allocation must reference either an order or a POS sale",
      });
    }
  });

export type PaymentAllocationItemInput = z.input<
  typeof PaymentAllocationItemSchema
>;
export type PaymentAllocationItemValues = z.output<
  typeof PaymentAllocationItemSchema
>;

export function computeAllocationsTotal(
  allocations: ReadonlyArray<{ amount: number }>,
): number {
  let sum = 0;
  for (const item of allocations) {
    if (Number.isFinite(item.amount) && item.amount > 0) {
      sum += item.amount;
    }
  }
  return roundMoney(sum);
}

export function computeUnallocatedAmount(
  paymentAmount: number,
  allocatedAmount: number,
): number {
  return roundMoney(Math.max(paymentAmount - allocatedAmount, 0));
}

function hasDuplicateAllocationTargets(
  allocations: ReadonlyArray<{
    order_id?: number | null;
    pos_sale_id?: number | null;
  }>,
): boolean {
  const seen = new Set<string>();
  for (const item of allocations) {
    const key =
      item.order_id != null
        ? `order:${item.order_id}`
        : item.pos_sale_id != null
          ? `pos:${item.pos_sale_id}`
          : "";
    if (!key) continue;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

export const RecordPaymentSchema = z
  .object({
    customer_id: z.coerce
      .number({ invalid_type_error: "Select a customer" })
      .int("Select a customer")
      .positive("Select a customer"),
    amount: z.coerce
      .number({ invalid_type_error: "Enter payment amount" })
      .positive("Payment amount must be greater than zero")
      .refine(Number.isFinite, "Enter a valid payment amount"),
    mode: z.enum(PAYMENT_MODES, {
      errorMap: () => ({ message: "Select a valid payment mode" }),
    }),
    paid_on: z
      .string()
      .trim()
      .regex(DATE_REGEX, "Select a valid payment date"),
    reference: z
      .string()
      .trim()
      .max(200, "Reference is too long")
      .default(""),
    allocations: z.array(PaymentAllocationItemSchema).default([]),
  })
  .superRefine((val, ctx) => {
    if (hasDuplicateAllocationTargets(val.allocations)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allocations"],
        message: "Duplicate allocation target selected",
      });
    }
    const allocTotal = computeAllocationsTotal(val.allocations);
    const paymentAmount = roundMoney(val.amount);
    if (allocTotal > paymentAmount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allocations"],
        message: "Total allocated amount cannot exceed payment amount",
      });
    }
  });

export type RecordPaymentInput = z.input<typeof RecordPaymentSchema>;
export type RecordPaymentValues = z.output<typeof RecordPaymentSchema>;

export const AllocatePaymentSchema = z
  .object({
    payment_id: z.coerce
      .number({ invalid_type_error: "Select a payment" })
      .int("Select a payment")
      .positive("Select a payment"),
    allocations: z
      .array(PaymentAllocationItemSchema)
      .min(1, "Add at least one allocation"),
  })
  .superRefine((val, ctx) => {
    if (hasDuplicateAllocationTargets(val.allocations)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allocations"],
        message: "Duplicate allocation target selected",
      });
    }
  });

export type AllocatePaymentInput = z.input<typeof AllocatePaymentSchema>;
export type AllocatePaymentValues = z.output<typeof AllocatePaymentSchema>;

export const OpeningBalanceSchema = z.object({
  customer_id: z.coerce
    .number({ invalid_type_error: "Select a customer" })
    .int("Select a customer")
    .positive("Select a customer"),
  amount: z.coerce
    .number({ invalid_type_error: "Enter opening balance" })
    .refine(Number.isFinite, "Enter a valid amount"),
  reason: z
    .string()
    .trim()
    .min(1, "Reason is mandatory")
    .max(300, "Reason is too long"),
});

export type OpeningBalanceInput = z.input<typeof OpeningBalanceSchema>;
export type OpeningBalanceValues = z.output<typeof OpeningBalanceSchema>;

export function getAllowedPaymentModes(
  role?: UserRole | null,
): readonly PaymentMode[] {
  if (role === "sales") {
    return ["cash"];
  }
  return PAYMENT_MODES;
}

export function validatePaymentModeForRole(
  mode: PaymentMode,
  role?: UserRole | null,
): string | null {
  if (role === "sales" && mode !== "cash") {
    return "Sales staff may record cash payments only.";
  }
  return null;
}

export function canManageLedgerAndAgeing(role?: UserRole | null): boolean {
  return role === "owner" || role === "accountant";
}
