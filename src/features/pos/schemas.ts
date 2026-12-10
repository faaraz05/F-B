import { z } from "zod";
import type { UserRole } from "../../app/auth";

export const POS_PAYMENT_MODES = ["cash", "UPI"] as const;
export type PosPaymentMode = (typeof POS_PAYMENT_MODES)[number];

export const POS_PAY_STATUSES = ["paid", "partial", "unpaid", "void"] as const;
export type PosPayStatus = (typeof POS_PAY_STATUSES)[number];

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const nudge = value >= 0 ? 1e-9 : -1e-9;
  return Math.round((value + nudge) * 100) / 100;
}

const nullableCustomerIdSchema = z.preprocess(
  (value) => {
    if (value === "" || value === null || value === undefined) return null;
    const num = Number(value);
    if (num === 0) return null;
    return Number.isFinite(num) ? num : value;
  },
  z
    .number({ invalid_type_error: "Select a valid customer" })
    .int("Select a valid customer")
    .positive("Select a valid customer")
    .nullable(),
);

export const PosSaleItemSchema = z.object({
  product_id: z.coerce
    .number({ invalid_type_error: "Select a product" })
    .int("Select a product")
    .positive("Select a product"),
  qty: z.coerce
    .number({ invalid_type_error: "Enter quantity" })
    .int("Quantity must be a whole number")
    .positive("Quantity must be greater than zero"),
  unit_price: z.coerce
    .number({ invalid_type_error: "Enter unit price" })
    .min(0, "Unit price cannot be negative"),
});

export type PosSaleItemInput = z.input<typeof PosSaleItemSchema>;
export type PosSaleItemValues = z.output<typeof PosSaleItemSchema>;

export const PosPaymentSchema = z.object({
  mode: z.enum(POS_PAYMENT_MODES, {
    errorMap: () => ({ message: "Payment mode must be cash or UPI" }),
  }),
  amount: z.coerce
    .number({ invalid_type_error: "Enter payment amount" })
    .positive("Payment amount must be greater than zero"),
});

export type PosPaymentInput = z.input<typeof PosPaymentSchema>;
export type PosPaymentValues = z.output<typeof PosPaymentSchema>;

export function computePosLineTotal(qty: number, unitPrice: number): number {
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

export function computePosTotal(
  items: ReadonlyArray<{ qty: number; unit_price: number }>,
): number {
  let sum = 0;
  for (const item of items) {
    sum += computePosLineTotal(item.qty, item.unit_price);
  }
  return roundMoney(sum);
}

export function computePaymentsTotal(
  payments: ReadonlyArray<{ amount: number }>,
): number {
  let sum = 0;
  for (const payment of payments) {
    if (Number.isFinite(payment.amount) && payment.amount > 0) {
      sum += roundMoney(payment.amount);
    }
  }
  return roundMoney(sum);
}

export const PosSaleSchema = z
  .object({
    customer_id: nullableCustomerIdSchema,
    items: z.array(PosSaleItemSchema).min(1, "Add at least one product"),
    payments: z.array(PosPaymentSchema).default([]),
  })
  .superRefine((data, ctx) => {
    const total = computePosTotal(data.items);
    const paid = computePaymentsTotal(data.payments);
    const upiPaid = computePaymentsTotal(
      data.payments.filter((p) => p.mode === "UPI"),
    );

    if (data.customer_id === null && paid < total) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["payments"],
        message: "Walk-in sales must be paid in full",
      });
    }

    if (upiPaid > total) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["payments"],
        message: "UPI payment cannot exceed bill total",
      });
    }
  });

export type PosSaleInput = z.input<typeof PosSaleSchema>;
export type PosSaleValues = z.output<typeof PosSaleSchema>;

export const VoidPosSaleSchema = z.object({
  sale_id: z.coerce
    .number({ invalid_type_error: "Select a valid bill" })
    .int("Select a valid bill")
    .positive("Select a valid bill"),
  reason: z
    .string()
    .trim()
    .min(1, "Void reason is mandatory")
    .max(300, "Void reason is too long"),
});

export type VoidPosSaleInput = z.input<typeof VoidPosSaleSchema>;
export type VoidPosSaleValues = z.output<typeof VoidPosSaleSchema>;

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

export interface CustomerPriceLike {
  product_id: number;
  price: number;
  active: boolean;
}

export interface ResolvedProductPrice {
  unitPrice: number;
  source: "customer" | "standard";
}

export function resolveCustomerOrStandardPrice(params: {
  productId: number;
  standardPrice: number;
  customerPrices: ReadonlyArray<CustomerPriceLike>;
  hasCustomer: boolean;
}): ResolvedProductPrice {
  if (params.hasCustomer) {
    const match = params.customerPrices.find(
      (cp) => cp.product_id === params.productId && cp.active,
    );
    if (match) {
      return {
        unitPrice: roundMoney(Number(match.price)),
        source: "customer",
      };
    }
  }
  return {
    unitPrice: roundMoney(Number(params.standardPrice)),
    source: "standard",
  };
}

/**
 * Normalizes UI payment rows for the create_pos_sale RPC:
 * When cash tendered exceeds bill total (cash change returned to customer),
 * deducts change from cash rows so recorded payments never exceed bill total.
 */
export function normalizePaymentsForRpc(
  payments: ReadonlyArray<PosPaymentValues>,
  billTotal: number,
): PosPaymentValues[] {
  const totalPaid = computePaymentsTotal(payments);
  let excess = roundMoney(Math.max(totalPaid - billTotal, 0));

  const result: PosPaymentValues[] = [];
  for (const row of payments) {
    let amt = roundMoney(row.amount);
    if (amt <= 0) continue;
    if (excess > 0 && row.mode === "cash") {
      const deduct = Math.min(amt, excess);
      amt = roundMoney(amt - deduct);
      excess = roundMoney(excess - deduct);
    }
    if (amt > 0) {
      result.push({ mode: row.mode, amount: amt });
    }
  }
  return result;
}

export function canAccessPos(role?: UserRole | null): boolean {
  return role === "owner" || role === "accountant";
}

/**
 * D-05 void eligibility rules:
 * - Only Owner and Accountant can void bills.
 * - Already voided bills cannot be voided again.
 * - Owner can void bills from any date (including closed days).
 * - Accountant can ONLY void bills from today's open (unclosed) day.
 */
export function canVoidPosSale(params: {
  role?: UserRole | null;
  saleDate: string;
  payStatus: string;
  today: string;
  isSaleDateClosed: boolean;
}): boolean {
  if (!canAccessPos(params.role)) return false;
  if (params.payStatus === "void") return false;
  if (params.role === "owner") return true;
  return params.saleDate === params.today && !params.isSaleDateClosed;
}
