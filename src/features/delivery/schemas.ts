import { z } from "zod";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_REGEX.test(dateStr)) return false;
  const [year, month, day] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export const CreateDeliverySchema = z.object({
  route_id: z.coerce
    .number({ invalid_type_error: "Select a route" })
    .int("Select a route")
    .positive("Select a route"),
  driver_id: z
    .string({ required_error: "Select a driver" })
    .uuid("Select a valid driver"),
  delivered_on: z
    .string({ required_error: "Delivery date is required" })
    .refine(isValidCalendarDate, "Enter a valid delivery date (YYYY-MM-DD)"),
  order_item_ids: z
    .array(
      z.coerce
        .number({ invalid_type_error: "Invalid order item" })
        .int()
        .positive(),
    )
    .min(1, "Select at least one order item"),
});

export type CreateDeliveryInput = z.input<typeof CreateDeliverySchema>;
export type CreateDeliveryValues = z.output<typeof CreateDeliverySchema>;

export function isOverDeliveredLine(
  delivered: number,
  returned: number,
  orderedQty: number,
): boolean {
  return delivered > orderedQty || delivered + returned > orderedQty;
}

export const ConfirmDeliveryLineSchema = z
  .object({
    delivery_item_id: z.coerce.number().int().positive().optional(),
    order_item_id: z.coerce
      .number({ invalid_type_error: "Order item ID is required" })
      .int("Order item ID must be an integer")
      .positive("Order item ID is required"),
    ordered_qty: z.coerce
      .number({ invalid_type_error: "Ordered quantity must be a number" })
      .int("Ordered quantity must be a whole number")
      .positive("Ordered quantity must be greater than zero")
      .optional(),
    delivered: z.coerce
      .number({ invalid_type_error: "Enter a valid delivered quantity" })
      .int("Delivered quantity must be a whole number")
      .min(0, "Delivered quantity cannot be negative"),
    returned: z.coerce
      .number({ invalid_type_error: "Enter a valid returned quantity" })
      .int("Returned quantity must be a whole number")
      .min(0, "Returned quantity cannot be negative")
      .default(0),
    reason: z.string().trim().max(300, "Reason is too long").default(""),
    over_delivered: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.returned > 0 && val.reason.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Reason is required when returned quantity is greater than 0",
      });
    }

    if (
      val.ordered_qty !== undefined &&
      isOverDeliveredLine(val.delivered, val.returned, val.ordered_qty) &&
      !val.over_delivered
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["over_delivered"],
        message:
          "Confirm over-delivery when delivered + returned exceeds ordered quantity",
      });
    }
  });

export type ConfirmDeliveryLineInput = z.input<typeof ConfirmDeliveryLineSchema>;
export type ConfirmDeliveryLineValues = z.output<
  typeof ConfirmDeliveryLineSchema
>;

export const ConfirmDeliverySchema = z.object({
  delivery_id: z.coerce.number().int().positive("Delivery ID is required"),
  lines: z
    .array(ConfirmDeliveryLineSchema)
    .min(1, "At least one delivery line is required"),
});

export type ConfirmDeliveryValues = z.output<typeof ConfirmDeliverySchema>;

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeLineValue(delivered: number, unitPrice: number): number {
  const safeDelivered = Number.isFinite(delivered) && delivered > 0 ? delivered : 0;
  const safePrice = Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : 0;
  return roundMoney(safeDelivered * safePrice);
}

export function computeStopValues(
  lines: Array<{
    orderedQty: number;
    delivered: number;
    returned: number;
    unitPrice: number;
  }>,
): {
  orderedTotal: number;
  deliveredTotal: number;
  returnedReduction: number;
  deltaFromOrdered: number;
} {
  let orderedTotal = 0;
  let deliveredTotal = 0;
  let returnedReduction = 0;

  for (const line of lines) {
    const price = Number.isFinite(line.unitPrice) && line.unitPrice > 0 ? line.unitPrice : 0;
    const ordered = Number.isFinite(line.orderedQty) && line.orderedQty > 0 ? line.orderedQty : 0;
    const delivered = Number.isFinite(line.delivered) && line.delivered > 0 ? line.delivered : 0;
    const returned = Number.isFinite(line.returned) && line.returned > 0 ? line.returned : 0;

    orderedTotal += ordered * price;
    deliveredTotal += delivered * price;
    returnedReduction += returned * price;
  }

  const roundedOrdered = roundMoney(orderedTotal);
  const roundedDelivered = roundMoney(deliveredTotal);

  return {
    orderedTotal: roundedOrdered,
    deliveredTotal: roundedDelivered,
    returnedReduction: roundMoney(returnedReduction),
    deltaFromOrdered: roundMoney(roundedDelivered - roundedOrdered),
  };
}

export function generateClientRequestId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const r = Math.floor(Math.random() * 16);
    const v = char === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
