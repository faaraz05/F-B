import { z } from "zod";
import {
  CUSTOMER_TYPES,
  GSTIN_REGEX,
  type CustomerType,
} from "../customers/schemas";

export { CUSTOMER_TYPES, GSTIN_REGEX, type CustomerType };

export const IMPORT_MODES = ["skip", "update"] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

export const IMPORT_DATA_SHEETS = [
  "Customers",
  "Products",
  "Suppliers",
  "Employees",
  "RawMaterials",
] as const;

export type ImportDataSheetName = (typeof IMPORT_DATA_SHEETS)[number];
export type ImportIssueSeverity = "error" | "warning";

export interface ImportIssue {
  sheet: string;
  row: number;
  column: string;
  message: string;
  severity: ImportIssueSeverity;
}

export function normalizeHeaderKey(header: unknown): string {
  if (typeof header !== "string") {
    return "";
  }
  return header.trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

function isBlankCell(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "")
  );
}

function coerceOptionalText(
  value: unknown,
  fieldLabel: string,
  maxLength: number,
  allowNumericPhone = false,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (isBlankCell(value)) {
    return { ok: true, value: null };
  }
  let text: string;
  if (typeof value === "string") {
    text = value.trim();
  } else if (
    allowNumericPhone &&
    typeof value === "number" &&
    Number.isFinite(value)
  ) {
    text = Number.isInteger(value) ? String(value) : String(value);
  } else {
    return { ok: false, message: `${fieldLabel} must be text` };
  }

  if (text.length === 0) {
    return { ok: true, value: null };
  }
  if (text.length > maxLength) {
    return {
      ok: false,
      message: `${fieldLabel} must be at most ${maxLength} characters`,
    };
  }
  return { ok: true, value: text };
}

function strictRequiredText(fieldLabel: string, maxLength: number) {
  return z
    .unknown()
    .transform((value, ctx): string => {
      if (isBlankCell(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldLabel} is required`,
        });
        return z.NEVER;
      }
      if (typeof value !== "string") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldLabel} must be text`,
        });
        return z.NEVER;
      }
      const trimmed = value.trim();
      if (!trimmed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldLabel} is required`,
        });
        return z.NEVER;
      }
      if (trimmed.length > maxLength) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldLabel} must be at most ${maxLength} characters`,
        });
        return z.NEVER;
      }
      return trimmed;
    });
}

function strictOptionalText(
  fieldLabel: string,
  maxLength: number,
  allowNumericPhone = false,
) {
  return z.unknown().transform((value, ctx): string | null => {
    const parsed = coerceOptionalText(
      value,
      fieldLabel,
      maxLength,
      allowNumericPhone,
    );
    if (!parsed.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: parsed.message,
      });
      return z.NEVER;
    }
    return parsed.value;
  });
}

function strictOptionalGstin() {
  return z.unknown().transform((value, ctx): string | null => {
    if (isBlankCell(value)) {
      return null;
    }
    if (typeof value !== "string") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "GSTIN must be a 15-character string (e.g. 32AABCU9603R1ZM)",
      });
      return z.NEVER;
    }
    const upper = value.trim().toUpperCase();
    if (!upper) {
      return null;
    }
    if (!GSTIN_REGEX.test(upper)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid 15-character GSTIN (e.g. 32AABCU9603R1ZM)",
      });
      return z.NEVER;
    }
    return upper;
  });
}

function strictRequiredNumber(
  fieldLabel: string,
  options: {
    min?: number;
    positive?: boolean;
    integer?: boolean;
    decimals?: number;
  } = {},
) {
  return z.unknown().transform((value, ctx): number => {
    if (isBlankCell(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} is required`,
      });
      return z.NEVER;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} must be a number`,
      });
      return z.NEVER;
    }
    if (options.integer && !Number.isInteger(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} must be a whole number`,
      });
      return z.NEVER;
    }
    if (options.positive && value <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} must be greater than 0`,
      });
      return z.NEVER;
    }
    if (options.min !== undefined && value < options.min) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} cannot be less than ${options.min}`,
      });
      return z.NEVER;
    }
    if (options.decimals !== undefined) {
      return Number(value.toFixed(options.decimals));
    }
    return value;
  });
}

function strictOptionalNumber(
  fieldLabel: string,
  defaultValue: number,
  options: {
    min?: number;
    decimals?: number;
  } = {},
) {
  return z.unknown().transform((value, ctx): number => {
    if (isBlankCell(value)) {
      return defaultValue;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} must be a number`,
      });
      return z.NEVER;
    }
    if (options.min !== undefined && value < options.min) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} cannot be less than ${options.min}`,
      });
      return z.NEVER;
    }
    if (options.decimals !== undefined) {
      return Number(value.toFixed(options.decimals));
    }
    return value;
  });
}

function excelOptionalBoolean(fieldLabel: string, defaultValue = false) {
  return z.unknown().transform((value, ctx): boolean => {
    if (isBlankCell(value)) {
      return defaultValue;
    }
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value === "number") {
      if (value === 1) return true;
      if (value === 0) return false;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} must be true/false or yes/no`,
      });
      return z.NEVER;
    }
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "true" || normalized === "yes" || normalized === "y" || normalized === "1") {
        return true;
      }
      if (normalized === "false" || normalized === "no" || normalized === "n" || normalized === "0") {
        return false;
      }
    }
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${fieldLabel} must be true/false or yes/no`,
    });
    return z.NEVER;
  });
}

const strictCustomerType = z.unknown().transform((value, ctx): CustomerType => {
  if (isBlankCell(value)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Customer type is required (${CUSTOMER_TYPES.join(", ")})`,
    });
    return z.NEVER;
  }
  if (typeof value !== "string") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Customer type must be one of: ${CUSTOMER_TYPES.join(", ")}`,
    });
    return z.NEVER;
  }
  const normalized = value.trim().toLowerCase();
  if ((CUSTOMER_TYPES as readonly string[]).includes(normalized)) {
    return normalized as CustomerType;
  }
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    message: `Invalid customer type "${value.trim()}"; must be retailer, hotel, canteen, or distributor`,
  });
  return z.NEVER;
});

export const CustomerImportRowSchema = z.object({
  name: strictRequiredText("Customer name", 120),
  type: strictCustomerType,
  contact: strictOptionalText("Contact", 40, true),
  delivery_address: strictOptionalText("Delivery address", 300),
  route_name: strictOptionalText("Route", 80),
  gst_no: strictOptionalGstin(),
  payment_terms: strictOptionalText("Payment terms", 100),
  credit_limit: strictOptionalNumber("Credit limit", 0, { min: 0, decimals: 2 }),
  opening_bal: strictOptionalNumber("Opening balance", 0, { decimals: 2 }),
});

export type CustomerImportRow = z.output<typeof CustomerImportRowSchema>;

export const ProductImportRowSchema = z.object({
  name: strictRequiredText("Product name", 120),
  shelf_life_days: strictRequiredNumber("Shelf life (days)", {
    integer: true,
    positive: true,
  }),
  recyclable: excelOptionalBoolean("Recyclable", false),
  price: strictRequiredNumber("Price", { min: 0, decimals: 2 }),
});

export type ProductImportRow = z.output<typeof ProductImportRowSchema>;

export const SupplierImportRowSchema = z.object({
  name: strictRequiredText("Supplier name", 120),
  phone: strictOptionalText("Phone", 40, true),
  gst_no: strictOptionalGstin(),
  address: strictOptionalText("Address", 300),
});

export type SupplierImportRow = z.output<typeof SupplierImportRowSchema>;

export const EmployeeImportRowSchema = z.object({
  name: strictRequiredText("Employee name", 120),
  job_title: strictOptionalText("Job title", 100),
  phone: strictOptionalText("Phone", 40, true),
});

export type EmployeeImportRow = z.output<typeof EmployeeImportRowSchema>;

export const RawMaterialImportRowSchema = z.object({
  name: strictRequiredText("Raw material name", 120),
  unit: strictRequiredText("Unit", 40),
  reorder_level: strictOptionalNumber("Reorder level", 0, {
    min: 0,
    decimals: 3,
  }),
  opening_stock: strictOptionalNumber("Opening stock", 0, {
    min: 0,
    decimals: 3,
  }),
});

export type RawMaterialImportRow = z.output<typeof RawMaterialImportRowSchema>;

export const SHEET_CANONICAL_HEADERS: Record<
  ImportDataSheetName,
  readonly string[]
> = {
  Customers: [
    "name",
    "type",
    "contact",
    "delivery_address",
    "route_name",
    "gst_no",
    "payment_terms",
    "credit_limit",
    "opening_bal",
  ],
  Products: ["name", "shelf_life_days", "recyclable", "price"],
  Suppliers: ["name", "phone", "gst_no", "address"],
  Employees: ["name", "job_title", "phone"],
  RawMaterials: ["name", "unit", "reorder_level", "opening_stock"],
};

export const SHEET_HEADER_ALIASES: Record<
  ImportDataSheetName,
  Record<string, string>
> = {
  Customers: {
    name: "name",
    "customer name": "name",
    type: "type",
    "customer type": "type",
    contact: "contact",
    phone: "contact",
    mobile: "contact",
    "contact no": "contact",
    "contact number": "contact",
    "delivery address": "delivery_address",
    address: "delivery_address",
    "route name": "route_name",
    route: "route_name",
    "gst no": "gst_no",
    gst: "gst_no",
    gstin: "gst_no",
    "gst number": "gst_no",
    "gstin no": "gst_no",
    "payment terms": "payment_terms",
    terms: "payment_terms",
    "credit limit": "credit_limit",
    "opening bal": "opening_bal",
    "opening balance": "opening_bal",
  },
  Products: {
    name: "name",
    "product name": "name",
    "shelf life days": "shelf_life_days",
    "shelf life": "shelf_life_days",
    recyclable: "recyclable",
    "is recyclable": "recyclable",
    price: "price",
    "unit price": "price",
    "selling price": "price",
    "standard price": "price",
  },
  Suppliers: {
    name: "name",
    "supplier name": "name",
    phone: "phone",
    contact: "phone",
    mobile: "phone",
    "phone no": "phone",
    "phone number": "phone",
    "gst no": "gst_no",
    gst: "gst_no",
    gstin: "gst_no",
    "gst number": "gst_no",
    address: "address",
    "supplier address": "address",
  },
  Employees: {
    name: "name",
    "employee name": "name",
    "full name": "name",
    "job title": "job_title",
    title: "job_title",
    designation: "job_title",
    role: "job_title",
    phone: "phone",
    contact: "phone",
    mobile: "phone",
    "phone no": "phone",
    "phone number": "phone",
  },
  RawMaterials: {
    name: "name",
    "material name": "name",
    "raw material": "name",
    "raw material name": "name",
    unit: "unit",
    uom: "unit",
    "unit of measure": "unit",
    "reorder level": "reorder_level",
    reorder: "reorder_level",
    "opening stock": "opening_stock",
    "opening qty": "opening_stock",
  },
};

export const SHEET_REQUIRED_COLUMNS: Record<
  ImportDataSheetName,
  readonly string[]
> = {
  Customers: ["name", "type"],
  Products: ["name", "shelf_life_days", "price"],
  Suppliers: ["name"],
  Employees: ["name"],
  RawMaterials: ["name", "unit"],
};
