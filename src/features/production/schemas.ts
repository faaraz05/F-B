import { z } from "zod";

export const PlanItemSchema = z.object({
  plan_id: z.coerce
    .number({ invalid_type_error: "Invalid plan ID" })
    .int("Invalid plan ID")
    .positive("Invalid plan ID")
    .optional(),
  product_id: z.coerce
    .number({ invalid_type_error: "Select a product" })
    .int("Select a product")
    .positive("Select a product"),
  planned_qty: z.coerce
    .number({ invalid_type_error: "Enter a valid planned quantity" })
    .finite("Enter a valid planned quantity")
    .int("Planned quantity must be a whole number")
    .min(0, "Planned quantity cannot be negative"),
});

export type PlanItemInput = z.input<typeof PlanItemSchema>;
export type PlanItemValues = z.output<typeof PlanItemSchema>;

export const BatchMaterialOverrideSchema = z.object({
  material_id: z.coerce
    .number({ invalid_type_error: "Invalid material" })
    .int("Invalid material")
    .positive("Invalid material"),
  qty_used: z.coerce
    .number({ invalid_type_error: "Enter a valid quantity" })
    .finite("Enter a valid quantity")
    .min(0, "Quantity used cannot be negative"),
});

export type BatchMaterialOverrideInput = z.input<
  typeof BatchMaterialOverrideSchema
>;
export type BatchMaterialOverrideValues = z.output<
  typeof BatchMaterialOverrideSchema
>;

export const RecordBatchSchema = z
  .object({
    product_id: z.coerce
      .number({ invalid_type_error: "Select a product" })
      .int("Select a product")
      .positive("Select a product"),
    production_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid production date"),
    qty_produced: z.coerce
      .number({ invalid_type_error: "Enter a valid quantity produced" })
      .finite("Enter a valid quantity produced")
      .int("Quantity produced must be a whole number")
      .gt(0, "Quantity produced must be greater than zero"),
    wastage_qty: z.coerce
      .number({ invalid_type_error: "Enter a valid wastage quantity" })
      .finite("Enter a valid wastage quantity")
      .int("Wastage quantity must be a whole number")
      .min(0, "Wastage quantity cannot be negative")
      .default(0),
    wastage_reason: z
      .union([z.string(), z.null()])
      .optional()
      .transform((value) => (value ?? "").trim())
      .refine((value) => value.length <= 300, "Wastage reason is too long"),
    overrides: z.array(BatchMaterialOverrideSchema).default([]),
    recycled_used: z.coerce
      .number({ invalid_type_error: "Enter a valid recycled quantity" })
      .finite("Enter a valid recycled quantity")
      .min(0, "Recycled quantity cannot be negative")
      .default(0),
    allow_negative: z.boolean().default(false),
    negative_reason: z
      .union([z.string(), z.null()])
      .optional()
      .transform((value) => (value ?? "").trim())
      .refine(
        (value) => value.length <= 300,
        "Negative stock reason is too long",
      ),
  })
  .superRefine((data, ctx) => {
    if (data.wastage_qty > 0 && !data.wastage_reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["wastage_reason"],
        message: "Wastage reason is required when wastage quantity > 0",
      });
    }
    if (data.allow_negative && !data.negative_reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["negative_reason"],
        message:
          "Reason is mandatory when allowing negative raw material stock",
      });
    }
  });

export type RecordBatchFormInput = z.input<typeof RecordBatchSchema>;
export type RecordBatchFormValues = z.output<typeof RecordBatchSchema>;

export const CloseDayRecycleSchema = z.object({
  product_id: z.coerce
    .number({ invalid_type_error: "Select a recyclable product" })
    .int("Select a recyclable product")
    .positive("Select a recyclable product"),
  qty: z.coerce
    .number({ invalid_type_error: "Enter a valid closing stock quantity" })
    .finite("Enter a valid closing stock quantity")
    .int("Closing stock quantity must be a whole number")
    .gt(0, "Quantity must be greater than zero"),
  loss_pct: z.coerce
    .number({ invalid_type_error: "Enter a valid loss percentage" })
    .finite("Enter a valid loss percentage")
    .min(20, "Loss percentage must be between 20% and 30%")
    .max(30, "Loss percentage must be between 20% and 30%")
    .default(25),
  entry_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid business date")
    .optional(),
});

export type CloseDayRecycleFormInput = z.input<typeof CloseDayRecycleSchema>;
export type CloseDayRecycleFormValues = z.output<typeof CloseDayRecycleSchema>;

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

export function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const nudge = value >= 0 ? 1e-9 : -1e-9;
  return Math.round((value + nudge) * 1000) / 1000;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const nudge = value >= 0 ? 1e-9 : -1e-9;
  return Math.round((value + nudge) * 100) / 100;
}

export function computePlannedMaterialQty(
  qtyPer100Pieces: number,
  qtyProduced: number,
): number {
  if (
    !Number.isFinite(qtyPer100Pieces) ||
    !Number.isFinite(qtyProduced) ||
    qtyPer100Pieces < 0 ||
    qtyProduced <= 0
  ) {
    return 0;
  }
  return round3((qtyPer100Pieces * qtyProduced) / 100);
}

export function computeRecycleLossPreview(
  qty: number,
  lossPct: number,
): { lossQty: number; usableQty: number } {
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(lossPct)) {
    return { lossQty: 0, usableQty: 0 };
  }
  const normalizedQty = round3(qty);
  const normalizedLossPct = round2(lossPct);
  const lossQty = round3((normalizedQty * normalizedLossPct) / 100);
  const usableQty = round3(Math.max(0, normalizedQty - lossQty));
  return { lossQty, usableQty };
}

export function formatQty(value: number): string {
  const rounded = round3(value);
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(3).replace(/\.?0+$/, "");
}
