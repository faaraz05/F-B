import { z } from "zod";

export const ProductSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Product name is required")
    .max(120, "Product name is too long"),
  price: z.coerce
    .number({ invalid_type_error: "Enter a valid price" })
    .finite("Enter a valid price")
    .min(0, "Price cannot be negative"),
  shelf_life_days: z.coerce
    .number({ invalid_type_error: "Enter a valid shelf life" })
    .finite("Enter a valid shelf life")
    .int("Shelf life must be a whole number of days")
    .positive("Shelf life must be greater than 0"),
  recyclable: z.boolean().default(false),
  active: z.boolean().default(true),
});

export type ProductFormInput = z.input<typeof ProductSchema>;
export type ProductFormValues = z.output<typeof ProductSchema>;

export const ChangePriceSchema = z.object({
  price: z.coerce
    .number({ invalid_type_error: "Enter a valid price" })
    .finite("Enter a valid price")
    .min(0, "Price cannot be negative"),
});

export type ChangePriceFormInput = z.input<typeof ChangePriceSchema>;
export type ChangePriceFormValues = z.output<typeof ChangePriceSchema>;

export const RecipeItemSchema = z.object({
  material_id: z.coerce
    .number({ invalid_type_error: "Select a raw material" })
    .int("Select a raw material")
    .positive("Select a raw material"),
  qty_per_100_pieces: z.coerce
    .number({ invalid_type_error: "Enter a valid quantity" })
    .finite("Enter a valid quantity")
    .positive("Quantity per 100 pieces must be greater than 0"),
});

export type RecipeItemFormInput = z.input<typeof RecipeItemSchema>;
export type RecipeItemFormValues = z.output<typeof RecipeItemSchema>;
