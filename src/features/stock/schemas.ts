import { z } from "zod";

// Standard Indian 15-character GSTIN format
export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const RawMaterialSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Material name is required")
    .max(120, "Material name is too long"),
  unit: z
    .string()
    .trim()
    .min(1, "Unit is required")
    .max(40, "Unit is too long"),
  reorder_level: z.coerce
    .number({ invalid_type_error: "Enter a valid reorder level" })
    .finite("Enter a valid reorder level")
    .min(0, "Reorder level cannot be negative"),
  active: z.boolean().default(true),
});

export type RawMaterialFormInput = z.input<typeof RawMaterialSchema>;
export type RawMaterialFormValues = z.output<typeof RawMaterialSchema>;

export const SupplierSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Supplier name is required")
    .max(120, "Supplier name is too long"),
  phone: z
    .string()
    .trim()
    .max(40, "Phone number is too long")
    .default(""),
  gst_no: z
    .string()
    .trim()
    .default("")
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => value === "" || GSTIN_REGEX.test(value),
      "Enter a valid 15-character GSTIN (e.g. 32AABCU9603R1ZM)",
    ),
  address: z
    .string()
    .trim()
    .max(300, "Address is too long")
    .default(""),
  active: z.boolean().default(true),
});

export type SupplierFormInput = z.input<typeof SupplierSchema>;
export type SupplierFormValues = z.output<typeof SupplierSchema>;

export const PurchaseItemSchema = z.object({
  material_id: z.coerce
    .number({ invalid_type_error: "Select a material" })
    .int("Select a material")
    .positive("Select a material"),
  qty: z.coerce
    .number({ invalid_type_error: "Enter a valid quantity" })
    .finite("Enter a valid quantity")
    .gt(0, "Quantity must be greater than zero"),
  rate: z.coerce
    .number({ invalid_type_error: "Enter a valid rate" })
    .finite("Enter a valid rate")
    .min(0, "Rate cannot be negative"),
});

export type PurchaseItemInput = z.input<typeof PurchaseItemSchema>;
export type PurchaseItemValues = z.output<typeof PurchaseItemSchema>;

export const PurchaseSchema = z.object({
  supplier_id: z.coerce
    .number({ invalid_type_error: "Select a supplier" })
    .int("Select a supplier")
    .positive("Select a supplier"),
  bill_no: z
    .string()
    .trim()
    .min(1, "Bill number is required")
    .max(80, "Bill number is too long"),
  purchase_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid purchase date"),
  notes: z
    .string()
    .trim()
    .max(500, "Notes are too long")
    .default(""),
  items: z
    .array(PurchaseItemSchema)
    .min(1, "Add at least one purchase item"),
});

export type PurchaseFormInput = z.input<typeof PurchaseSchema>;
export type PurchaseFormValues = z.output<typeof PurchaseSchema>;

export const StockAdjustmentSchema = z.object({
  material_id: z.coerce
    .number({ invalid_type_error: "Select a material" })
    .int("Select a material")
    .positive("Select a material"),
  qty: z.coerce
    .number({ invalid_type_error: "Enter a valid quantity" })
    .finite("Enter a valid quantity")
    .refine((value) => value !== 0, "Adjustment quantity cannot be zero"),
  reason: z
    .string()
    .trim()
    .min(1, "Reason is mandatory for stock adjustments")
    .max(300, "Reason is too long"),
});

export type StockAdjustmentFormInput = z.input<typeof StockAdjustmentSchema>;
export type StockAdjustmentFormValues = z.output<typeof StockAdjustmentSchema>;

export const OpeningStockSchema = z.object({
  material_id: z.coerce
    .number({ invalid_type_error: "Select a material" })
    .int("Select a material")
    .positive("Select a material"),
  qty: z.coerce
    .number({ invalid_type_error: "Enter a valid quantity" })
    .finite("Enter a valid quantity")
    .gt(0, "Opening stock must be greater than zero"),
});

export type OpeningStockFormInput = z.input<typeof OpeningStockSchema>;
export type OpeningStockFormValues = z.output<typeof OpeningStockSchema>;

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

export function computeLineTotal(qty: number, rate: number): number {
  if (!Number.isFinite(qty) || !Number.isFinite(rate) || qty < 0 || rate < 0) {
    return 0;
  }
  return roundMoney(qty * rate);
}

export function computePurchaseTotal(
  items: ReadonlyArray<{ qty: number; rate: number }>,
): number {
  let sum = 0;
  for (const item of items) {
    sum += computeLineTotal(item.qty, item.rate);
  }
  return roundMoney(sum);
}
