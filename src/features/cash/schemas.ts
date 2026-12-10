import { z } from "zod";

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function createIdempotencyKey(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export interface ExpectedCashInputs {
  opening_float: number;
  cash_pos_sales: number;
  handed_over_cash_collections: number;
  cash_expenses: number;
  cash_voids_on_date: number;
}

/**
 * PRD §5 rule 8 + D-05 / D-07 / D-09:
 * expected = opening_float + cash_pos_sales + handed_over_cash_collections - cash_expenses - cash_voids_on_date
 */
export function computeExpectedCash(inputs: ExpectedCashInputs): number {
  return roundMoney(
    inputs.opening_float +
      inputs.cash_pos_sales +
      inputs.handed_over_cash_collections -
      inputs.cash_expenses -
      inputs.cash_voids_on_date,
  );
}

/**
 * PRD §5 rule 8: diff = actual_cash - expected_cash
 */
export function computeCashDifference(
  actualCash: number,
  expectedCash: number,
): number {
  return roundMoney(actualCash - expectedCash);
}

export function doesFloatDifferFromPrevious(
  openingFloat: number,
  previousActualCash: number | null | undefined,
): boolean {
  if (previousActualCash === null || previousActualCash === undefined) {
    return false;
  }
  if (!Number.isFinite(openingFloat) || !Number.isFinite(previousActualCash)) {
    return false;
  }
  return roundMoney(openingFloat) !== roundMoney(previousActualCash);
}

export const CloseCashSchema = z
  .object({
    closing_date: z
      .string()
      .trim()
      .regex(DATE_ONLY_REGEX, "Select a valid closing date"),
    opening_float: z.coerce
      .number({ invalid_type_error: "Enter a valid opening float" })
      .finite("Enter a valid opening float")
      .min(0, "Opening float cannot be negative"),
    actual_cash: z.coerce
      .number({ invalid_type_error: "Enter a valid counted cash amount" })
      .finite("Enter a valid counted cash amount")
      .min(0, "Actual cash cannot be negative"),
    float_change_reason: z
      .union([z.string(), z.null()])
      .optional()
      .transform((value) => {
        const trimmed = (value ?? "").trim();
        return trimmed === "" ? null : trimmed;
      })
      .refine(
        (value) => value === null || value.length <= 300,
        "Reason must be 300 characters or fewer",
      ),
    previous_actual_cash: z
      .union([z.number().finite().min(0), z.null()])
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      doesFloatDifferFromPrevious(
        data.opening_float,
        data.previous_actual_cash,
      ) &&
      !data.float_change_reason
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["float_change_reason"],
        message:
          "Reason is required when opening float differs from previous closing actual cash",
      });
    }
  });

export type CloseCashInput = z.input<typeof CloseCashSchema>;
export type CloseCashValues = z.output<typeof CloseCashSchema>;

export const EXPENSE_PAYMENT_MODES = ["cash", "UPI", "bank"] as const;
export type ExpensePaymentMode = (typeof EXPENSE_PAYMENT_MODES)[number];

export const ExpensePaymentModeSchema = z.enum(EXPENSE_PAYMENT_MODES, {
  errorMap: () => ({ message: "Select cash, UPI, or bank" }),
});

export const ExpenseSchema = z.object({
  category_id: z.coerce
    .number({ invalid_type_error: "Select an expense category" })
    .int("Select an expense category")
    .positive("Select an expense category"),
  amount: z.coerce
    .number({ invalid_type_error: "Enter a valid expense amount" })
    .finite("Enter a valid expense amount")
    .gt(0, "Amount must be greater than zero"),
  payment_mode: ExpensePaymentModeSchema.default("cash"),
  spent_on: z
    .string()
    .trim()
    .regex(DATE_ONLY_REGEX, "Select a valid expense date"),
  note: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => {
      const trimmed = (value ?? "").trim();
      return trimmed === "" ? null : trimmed;
    })
    .refine(
      (value) => value === null || value.length <= 300,
      "Note must be 300 characters or fewer",
    ),
});

export type ExpenseInput = z.input<typeof ExpenseSchema>;
export type ExpenseValues = z.output<typeof ExpenseSchema>;

export const ExpenseCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Category name is required")
    .max(80, "Category name must be 80 characters or fewer"),
  active: z.boolean().default(true),
});

export type ExpenseCategoryInput = z.input<typeof ExpenseCategorySchema>;
export type ExpenseCategoryValues = z.output<typeof ExpenseCategorySchema>;
