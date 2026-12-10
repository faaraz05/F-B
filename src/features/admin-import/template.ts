import {
  CUSTOMER_TYPES,
  SHEET_CANONICAL_HEADERS,
  type ImportDataSheetName,
} from "./schemas";

export type SheetJSModule = typeof import("xlsx");

export const TEMPLATE_FILENAME = "kairali-import-template.xlsx";

export const README_ROWS: (string | number | boolean)[][] = [
  ["Kairali Foods ERP — One-Time Master Data Import Template"],
  [],
  ["General Rules & Notes"],
  [
    "1. Sheets",
    "Keep sheet names exact: Customers, Products, Suppliers, Employees, RawMaterials. This README sheet is ignored during import.",
  ],
  [
    "2. Headers",
    "Row 1 must contain column headers. Standard headers and common aliases (e.g. address, route, gst, opening balance, shelf life, reorder level, opening stock, job title) are accepted.",
  ],
  [
    "3. Re-runs & Modes",
    "Skip mode (default) skips records matching existing natural keys. Update mode updates matching records.",
  ],
  [
    "4. Natural Keys",
    "Customers: name + contact | Products: name | Suppliers: name | Employees: name + phone | RawMaterials: name.",
  ],
  [
    "5. Employee Records Only",
    "Employees sheet creates master employee records ONLY (no user logins or profiles). Create system logins separately on the Employees screen.",
  ],
  [
    "6. Customer Types",
    `Allowed values for Customers.type: ${CUSTOMER_TYPES.join(", ")}.`,
  ],
  [
    "7. Routes",
    "Customers.route_name is optional, but when filled it must match an existing Route already saved in the ERP.",
  ],
  [
    "8. GSTIN Format",
    "gst_no is optional. When provided, it must match the 15-character Indian GSTIN format (e.g. 32AABCU9603R1ZM).",
  ],
  [
    "9. Numbers",
    "Numeric fields (credit_limit, opening_bal, shelf_life_days, price, reorder_level, opening_stock) must be numeric cells, not text.",
  ],
  [
    "10. Opening Stock",
    "RawMaterials.opening_stock > 0 records an initial adjustment movement on insert (not re-applied in update mode).",
  ],
  [],
  ["Sheet", "Column", "Required / Optional", "Rules & Allowed Values", "Example"],
  ["Customers", "name", "Required", "Text (max 120 chars); part of natural key", "Example Bakery"],
  [
    "Customers",
    "type",
    "Required",
    `One of: ${CUSTOMER_TYPES.join(", ")}`,
    "retailer",
  ],
  [
    "Customers",
    "contact",
    "Optional",
    "Phone/contact (max 40 chars); part of natural key",
    "9876543210",
  ],
  ["Customers", "delivery_address", "Optional", "Delivery address (max 300 chars)", "MG Road, Kochi"],
  ["Customers", "route_name", "Optional", "Must match an existing route in ERP", "North Route"],
  ["Customers", "gst_no", "Optional", "15-char Indian GSTIN", "32AABCU9603R1ZM"],
  ["Customers", "payment_terms", "Optional", "Text (max 100 chars)", "Weekly"],
  ["Customers", "credit_limit", "Optional", "Number >= 0 (default 0)", 15000],
  ["Customers", "opening_bal", "Optional", "Number (default 0; negative = advance)", 0],
  ["Products", "name", "Required", "Unique product name (max 120 chars)", "Chapathi"],
  ["Products", "shelf_life_days", "Required", "Whole number > 0 (days)", 2],
  ["Products", "recyclable", "Optional", "TRUE/FALSE or yes/no (default FALSE)", true],
  ["Products", "price", "Required", "Number >= 0 (INR per piece)", 6],
  ["Suppliers", "name", "Required", "Unique supplier name (max 120 chars)", "Kerala Flour Mills"],
  ["Suppliers", "phone", "Optional", "Phone number (max 40 chars)", "9876500001"],
  ["Suppliers", "gst_no", "Optional", "15-char Indian GSTIN", "32AABCU9603R1ZM"],
  ["Suppliers", "address", "Optional", "Address (max 300 chars)", "Ernakulam"],
  ["Employees", "name", "Required", "Employee name (max 120 chars); no login created", "Raju Nair"],
  ["Employees", "job_title", "Optional", "Job title (max 100 chars)", "Delivery Staff"],
  ["Employees", "phone", "Optional", "Phone number (max 40 chars); part of natural key", "9876500002"],
  ["RawMaterials", "name", "Required", "Unique material name (max 120 chars)", "Whole Wheat Flour"],
  ["RawMaterials", "unit", "Required", "Unit of measure (e.g. kg, L, pcs)", "kg"],
  ["RawMaterials", "reorder_level", "Optional", "Number >= 0 (default 0)", 50],
  ["RawMaterials", "opening_stock", "Optional", "Number >= 0 (default 0); initial adjustment on insert", 100],
];

export const TEMPLATE_SAMPLE_ROWS: Record<
  ImportDataSheetName,
  (string | number | boolean)[][]
> = {
  Customers: [
    [
      "Example Bakery",
      "retailer",
      "9876543210",
      "MG Road, Kochi",
      "",
      "32AABCU9603R1ZM",
      "Weekly",
      15000,
      0,
    ],
  ],
  Products: [["Chapathi", 2, true, 6]],
  Suppliers: [
    ["Kerala Flour Mills", "9876500001", "32AABCU9603R1ZM", "Ernakulam"],
  ],
  Employees: [["Raju Nair", "Delivery Staff", "9876500002"]],
  RawMaterials: [["Whole Wheat Flour", "kg", 50, 100]],
};

export function buildTemplateWorkbook(XLSX: SheetJSModule) {
  const wb = XLSX.utils.book_new();

  const readmeSheet = XLSX.utils.aoa_to_sheet(README_ROWS);
  readmeSheet["!cols"] = [
    { wch: 18 },
    { wch: 20 },
    { wch: 20 },
    { wch: 62 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, readmeSheet, "README");

  const sheetOrder: ImportDataSheetName[] = [
    "Customers",
    "Products",
    "Suppliers",
    "Employees",
    "RawMaterials",
  ];

  for (const sheetName of sheetOrder) {
    const headers = [...SHEET_CANONICAL_HEADERS[sheetName]];
    const rows = [headers, ...TEMPLATE_SAMPLE_ROWS[sheetName]];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = headers.map((h) => ({ wch: Math.max(h.length + 4, 16) }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  return wb;
}

export async function downloadImportTemplate(): Promise<void> {
  const XLSX = await import("xlsx");
  const workbook = buildTemplateWorkbook(XLSX);
  XLSX.writeFile(workbook, TEMPLATE_FILENAME);
}
