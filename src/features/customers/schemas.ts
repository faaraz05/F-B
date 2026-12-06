import { z } from "zod";

export const CUSTOMER_TYPES = [
  "retailer",
  "hotel",
  "canteen",
  "distributor",
] as const;

export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  retailer: "Retailer",
  hotel: "Hotel",
  canteen: "Canteen",
  distributor: "Distributor",
};

// Standard Indian 15-character GSTIN format
export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const CustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Customer name is required")
    .max(120, "Customer name is too long"),
  type: z.enum(CUSTOMER_TYPES, {
    errorMap: () => ({ message: "Select a valid customer type" }),
  }),
  contact: z.string().trim().max(40, "Contact is too long").default(""),
  delivery_address: z
    .string()
    .trim()
    .max(300, "Delivery address is too long")
    .default(""),
  route_id: z
    .union([z.number().int().positive(), z.null()])
    .optional()
    .default(null),
  gst_no: z
    .string()
    .trim()
    .default("")
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => value === "" || GSTIN_REGEX.test(value),
      "Enter a valid 15-character GSTIN (e.g. 32AABCU9603R1ZM)",
    ),
  payment_terms: z
    .string()
    .trim()
    .max(100, "Payment terms is too long")
    .default(""),
  credit_limit: z.coerce
    .number({ invalid_type_error: "Enter a valid credit limit" })
    .finite("Enter a valid credit limit")
    .min(0, "Credit limit cannot be negative"),
  opening_bal: z.coerce
    .number({ invalid_type_error: "Enter a valid opening balance" })
    .finite("Enter a valid opening balance"),
});

export type CustomerFormInput = z.input<typeof CustomerSchema>;
export type CustomerFormValues = z.output<typeof CustomerSchema>;

export const RouteSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Route name is required")
    .max(80, "Route name is too long"),
});

export type RouteFormValues = z.infer<typeof RouteSchema>;

export const CustomerPriceSchema = z.object({
  product_id: z.coerce
    .number({ invalid_type_error: "Select a product" })
    .int()
    .positive("Select a product"),
  price: z.coerce
    .number({ invalid_type_error: "Enter a valid price" })
    .finite("Enter a valid price")
    .min(0, "Price cannot be negative"),
  active: z.boolean().default(true),
});

export type CustomerPriceFormValues = z.infer<typeof CustomerPriceSchema>;
