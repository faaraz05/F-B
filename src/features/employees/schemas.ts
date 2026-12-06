import { z } from "zod";

export const USER_ROLES = ["owner", "accountant", "sales"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner",
  accountant: "Accountant / Production",
  sales: "Sales / Dispatch",
};

export const CreateEmployeeSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .max(120, "Full name is too long"),
  job_title: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value ?? "").trim())
    .refine((value) => value.length <= 100, "Job title is too long"),
  phone: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value ?? "").trim())
    .refine((value) => value.length <= 40, "Phone number is too long"),
  email: z.string().trim().email("Enter a valid email address"),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters"),
  role: z.enum(USER_ROLES, {
    errorMap: () => ({ message: "Select a valid role" }),
  }),
});

export type CreateEmployeeFormInput = z.input<typeof CreateEmployeeSchema>;
export type CreateEmployeeFormValues = z.output<typeof CreateEmployeeSchema>;

export const SetRoleSchema = z.object({
  user_id: z.string().uuid("Invalid user ID"),
  role: z.enum(USER_ROLES, {
    errorMap: () => ({ message: "Select a valid role" }),
  }),
});

export type SetRoleFormValues = z.infer<typeof SetRoleSchema>;

export const ResetPasswordSchema = z.object({
  user_id: z.string().uuid("Invalid user ID"),
  new_password: z
    .string()
    .min(10, "Password must be at least 10 characters"),
});

export type ResetPasswordFormValues = z.infer<typeof ResetPasswordSchema>;

export const SetActiveSchema = z.object({
  user_id: z.string().uuid("Invalid user ID"),
  active: z.boolean(),
});

export type SetActiveValues = z.infer<typeof SetActiveSchema>;

export const ACTIVITY_LOG_ENTITIES = [
  "profiles",
  "employees",
  "customers",
  "customer_prices",
  "products",
  "product_prices",
  "purchases",
  "raw_material_movements",
  "finished_goods_movements",
  "orders",
  "deliveries",
  "pos_sales",
  "payments",
  "expenses",
  "cash_closings",
] as const;
