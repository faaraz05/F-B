import type { ZodTypeAny } from "zod";
import { formatDateIN } from "../../lib/format";
import {
  CustomerImportRowSchema,
  EmployeeImportRowSchema,
  IMPORT_DATA_SHEETS,
  ProductImportRowSchema,
  RawMaterialImportRowSchema,
  SHEET_HEADER_ALIASES,
  SHEET_REQUIRED_COLUMNS,
  SupplierImportRowSchema,
  normalizeHeaderKey,
  type CustomerImportRow,
  type EmployeeImportRow,
  type ImportDataSheetName,
  type ImportIssue,
  type ProductImportRow,
  type RawMaterialImportRow,
  type SupplierImportRow,
} from "./schemas";
import type { SheetJSModule } from "./template";

export interface ExistingRouteRef {
  id?: number;
  name: string;
  active?: boolean;
}

export interface ParseImportOptions {
  existingRoutes?: ExistingRouteRef[];
}

export interface ParsedPreviewRow<T> {
  rowNumber: number;
  raw: Record<string, unknown>;
  parsed: T | null;
  errors: ImportIssue[];
  warnings: ImportIssue[];
}

export interface ParsedSheetResult<T> {
  sheet: ImportDataSheetName;
  present: boolean;
  rows: ParsedPreviewRow<T>[];
  validPayloads: Partial<T>[];
}

export interface ParsedImportWorkbook {
  sheets: {
    Customers: ParsedSheetResult<CustomerImportRow>;
    Products: ParsedSheetResult<ProductImportRow>;
    Suppliers: ParsedSheetResult<SupplierImportRow>;
    Employees: ParsedSheetResult<EmployeeImportRow>;
    RawMaterials: ParsedSheetResult<RawMaterialImportRow>;
  };
  issues: ImportIssue[];
  errors: ImportIssue[];
  warnings: ImportIssue[];
  totalRows: number;
  canImport: boolean;
}

const SHEET_NAME_ALIASES: Record<string, ImportDataSheetName | "README"> = {
  readme: "README",
  "read me": "README",
  customers: "Customers",
  customer: "Customers",
  products: "Products",
  product: "Products",
  suppliers: "Suppliers",
  supplier: "Suppliers",
  employees: "Employees",
  employee: "Employees",
  rawmaterials: "RawMaterials",
  "raw materials": "RawMaterials",
  "raw material": "RawMaterials",
};

const SHEET_SCHEMAS: Record<ImportDataSheetName, ZodTypeAny> = {
  Customers: CustomerImportRowSchema,
  Products: ProductImportRowSchema,
  Suppliers: SupplierImportRowSchema,
  Employees: EmployeeImportRowSchema,
  RawMaterials: RawMaterialImportRowSchema,
};

function isBlankValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "")
  );
}

function normalizeSheetName(
  sheetName: string,
): ImportDataSheetName | "README" | null {
  const normalized = sheetName.trim().toLowerCase().replace(/[_-]+/g, " ");
  return SHEET_NAME_ALIASES[normalized] ?? null;
}

function extractNaturalKey(
  sheet: ImportDataSheetName,
  row: Record<string, unknown>,
): { key: string; label: string } | null {
  const rawName = row.name;
  if (typeof rawName !== "string" || !rawName.trim()) {
    return null;
  }
  const nameLower = rawName.trim().toLowerCase();

  if (sheet === "Customers") {
    const rawContact = row.contact;
    const contact =
      typeof rawContact === "string"
        ? rawContact.trim()
        : typeof rawContact === "number" && Number.isFinite(rawContact)
          ? String(rawContact)
          : "";
    return {
      key: `${nameLower}::${contact}`,
      label: rawName.trim(),
    };
  }

  if (sheet === "Employees") {
    const rawPhone = row.phone;
    const phone =
      typeof rawPhone === "string"
        ? rawPhone.trim()
        : typeof rawPhone === "number" && Number.isFinite(rawPhone)
          ? String(rawPhone)
          : "";
    return {
      key: `${nameLower}::${phone}`,
      label: rawName.trim(),
    };
  }

  return {
    key: nameLower,
    label: rawName.trim(),
  };
}

function pickPresentPayload<T extends Record<string, unknown>>(
  parsed: T,
  presentColumns: Set<string>,
  requiredColumns: readonly string[],
): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (presentColumns.has(key) || requiredColumns.includes(key)) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}

function parseSingleSheet<T extends Record<string, unknown>>(
  XLSX: SheetJSModule,
  worksheet: import("xlsx").WorkSheet,
  sheetName: ImportDataSheetName,
  routeLookup: Map<string, ExistingRouteRef>,
  globalIssues: ImportIssue[],
): ParsedSheetResult<T> {
  if (!worksheet["!ref"]) {
    return {
      sheet: sheetName,
      present: true,
      rows: [],
      validPayloads: [],
    };
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: true,
    blankrows: true,
    range: 0,
  });

  if (matrix.length === 0) {
    return {
      sheet: sheetName,
      present: true,
      rows: [],
      validPayloads: [],
    };
  }

  const headerRow = matrix[0] ?? [];
  const hasAnyHeader = headerRow.some((cell) => !isBlankValue(cell));
  const hasAnyData = matrix
    .slice(1)
    .some((row) => Array.isArray(row) && row.some((cell) => !isBlankValue(cell)));

  if (!hasAnyHeader && !hasAnyData) {
    return {
      sheet: sheetName,
      present: true,
      rows: [],
      validPayloads: [],
    };
  }

  if (!hasAnyHeader && hasAnyData) {
    globalIssues.push({
      sheet: sheetName,
      row: 1,
      column: "",
      message: "Missing header row in row 1",
      severity: "error",
    });
    return {
      sheet: sheetName,
      present: true,
      rows: [],
      validPayloads: [],
    };
  }

  const aliasMap = SHEET_HEADER_ALIASES[sheetName];
  const columnMap = new Map<number, string>();
  const presentColumns = new Set<string>();

  headerRow.forEach((cell, colIdx) => {
    const normalized = normalizeHeaderKey(cell);
    if (!normalized) {
      return;
    }
    const canonical = aliasMap[normalized];
    if (!canonical) {
      globalIssues.push({
        sheet: sheetName,
        row: 1,
        column: String(cell).trim(),
        message: `Unrecognized column "${String(cell).trim()}" will be ignored`,
        severity: "warning",
      });
      return;
    }
    if (presentColumns.has(canonical)) {
      globalIssues.push({
        sheet: sheetName,
        row: 1,
        column: canonical,
        message: `Duplicate column header "${String(cell).trim()}" for "${canonical}"`,
        severity: "error",
      });
      return;
    }
    presentColumns.add(canonical);
    columnMap.set(colIdx, canonical);
  });

  const requiredColumns = SHEET_REQUIRED_COLUMNS[sheetName];
  if (hasAnyData) {
    for (const reqCol of requiredColumns) {
      if (!presentColumns.has(reqCol)) {
        globalIssues.push({
          sheet: sheetName,
          row: 1,
          column: reqCol,
          message: `Missing required column "${reqCol}"`,
          severity: "error",
        });
      }
    }
  }

  const schema = SHEET_SCHEMAS[sheetName];
  const seenNaturalKeys = new Map<string, number>();
  const previewRows: ParsedPreviewRow<T>[] = [];
  const validPayloads: Partial<T>[] = [];

  for (let rowIdx = 1; rowIdx < matrix.length; rowIdx += 1) {
    const rowValues = matrix[rowIdx];
    if (
      !Array.isArray(rowValues) ||
      rowValues.every((cell) => isBlankValue(cell))
    ) {
      continue;
    }

    const excelRow = rowIdx + 1;
    const rawObj: Record<string, unknown> = {};
    for (const [colIdx, canonicalCol] of columnMap.entries()) {
      rawObj[canonicalCol] = rowValues[colIdx];
    }

    const rowErrors: ImportIssue[] = [];
    const rowWarnings: ImportIssue[] = [];

    const parsedResult = schema.safeParse(rawObj);
    let parsedData: T | null = null;

    if (parsedResult.success) {
      parsedData = parsedResult.data as T;
    } else {
      for (const issue of parsedResult.error.issues) {
        const col = String(issue.path[0] ?? "");
        rowErrors.push({
          sheet: sheetName,
          row: excelRow,
          column: col,
          message: issue.message,
          severity: "error",
        });
      }
    }

    // Cross-row duplicate natural key check within the sheet
    const natKeySource = parsedData ?? rawObj;
    const natKey = extractNaturalKey(sheetName, natKeySource);
    if (natKey) {
      const firstRow = seenNaturalKeys.get(natKey.key);
      if (firstRow !== undefined) {
        rowErrors.push({
          sheet: sheetName,
          row: excelRow,
          column: "name",
          message: `Duplicate ${sheetName.slice(0, -1).toLowerCase()} "${natKey.label}" in ${sheetName} (first seen at row ${firstRow})`,
          severity: "error",
        });
      } else {
        seenNaturalKeys.set(natKey.key, excelRow);
      }
    }

    // Route existence validation against DB routes for Customers
    if (sheetName === "Customers") {
      const routeValue = parsedData
        ? (parsedData as unknown as CustomerImportRow).route_name
        : typeof rawObj.route_name === "string"
          ? rawObj.route_name.trim() || null
          : null;

      if (routeValue) {
        const matched = routeLookup.get(routeValue.toLowerCase());
        if (!matched) {
          rowErrors.push({
            sheet: sheetName,
            row: excelRow,
            column: "route_name",
            message: `Unknown route "${routeValue}" (must match an existing route)`,
            severity: "error",
          });
        } else if (matched.active === false) {
          rowWarnings.push({
            sheet: sheetName,
            row: excelRow,
            column: "route_name",
            message: `Route "${matched.name}" is currently inactive`,
            severity: "warning",
          });
        }
      }

      const contactVal = parsedData
        ? (parsedData as unknown as CustomerImportRow).contact
        : null;
      if (parsedData && !contactVal) {
        rowWarnings.push({
          sheet: sheetName,
          row: excelRow,
          column: "contact",
          message: "Missing optional contact number",
          severity: "warning",
        });
      }
    }

    if (sheetName === "Suppliers" && parsedData) {
      const phoneVal = (parsedData as unknown as SupplierImportRow).phone;
      if (!phoneVal) {
        rowWarnings.push({
          sheet: sheetName,
          row: excelRow,
          column: "phone",
          message: "Missing optional phone number",
          severity: "warning",
        });
      }
    }

    if (sheetName === "Employees" && parsedData) {
      const phoneVal = (parsedData as unknown as EmployeeImportRow).phone;
      if (!phoneVal) {
        rowWarnings.push({
          sheet: sheetName,
          row: excelRow,
          column: "phone",
          message: "Missing optional phone number",
          severity: "warning",
        });
      }
    }

    if (sheetName === "RawMaterials" && parsedData) {
      const openingStock = (parsedData as unknown as RawMaterialImportRow)
        .opening_stock;
      if (openingStock === 0) {
        rowWarnings.push({
          sheet: sheetName,
          row: excelRow,
          column: "opening_stock",
          message: "Opening stock is 0 (no opening movement will be created)",
          severity: "warning",
        });
      }
    }

    globalIssues.push(...rowErrors, ...rowWarnings);

    if (parsedData && rowErrors.length === 0) {
      validPayloads.push(
        pickPresentPayload(parsedData, presentColumns, requiredColumns),
      );
    }

    previewRows.push({
      rowNumber: excelRow,
      raw: rawObj,
      parsed: parsedData,
      errors: rowErrors,
      warnings: rowWarnings,
    });
  }

  return {
    sheet: sheetName,
    present: true,
    rows: previewRows,
    validPayloads,
  };
}

export function parseWorkbookObject(
  XLSX: SheetJSModule,
  workbook: import("xlsx").WorkBook,
  options: ParseImportOptions = {},
): ParsedImportWorkbook {
  const routeLookup = new Map<string, ExistingRouteRef>();
  for (const route of options.existingRoutes ?? []) {
    const key = route.name.trim().toLowerCase();
    if (key && !routeLookup.has(key)) {
      routeLookup.set(key, route);
    }
  }

  const issues: ImportIssue[] = [];

  const sheets: ParsedImportWorkbook["sheets"] = {
    Customers: {
      sheet: "Customers",
      present: false,
      rows: [],
      validPayloads: [],
    },
    Products: {
      sheet: "Products",
      present: false,
      rows: [],
      validPayloads: [],
    },
    Suppliers: {
      sheet: "Suppliers",
      present: false,
      rows: [],
      validPayloads: [],
    },
    Employees: {
      sheet: "Employees",
      present: false,
      rows: [],
      validPayloads: [],
    },
    RawMaterials: {
      sheet: "RawMaterials",
      present: false,
      rows: [],
      validPayloads: [],
    },
  };

  const seenCanonicalSheets = new Set<ImportDataSheetName>();

  for (const rawSheetName of workbook.SheetNames) {
    const canonical = normalizeSheetName(rawSheetName);
    if (canonical === "README") {
      continue;
    }
    if (!canonical) {
      issues.push({
        sheet: rawSheetName,
        row: 1,
        column: "",
        message: `Unrecognized sheet "${rawSheetName}" was ignored`,
        severity: "warning",
      });
      continue;
    }
    if (seenCanonicalSheets.has(canonical)) {
      issues.push({
        sheet: rawSheetName,
        row: 1,
        column: "",
        message: `Duplicate sheet for "${canonical}" found ("${rawSheetName}")`,
        severity: "error",
      });
      continue;
    }
    seenCanonicalSheets.add(canonical);

    const ws = workbook.Sheets[rawSheetName];
    if (!ws) continue;

    if (canonical === "Customers") {
      sheets.Customers = parseSingleSheet<CustomerImportRow>(
        XLSX,
        ws,
        canonical,
        routeLookup,
        issues,
      );
    } else if (canonical === "Products") {
      sheets.Products = parseSingleSheet<ProductImportRow>(
        XLSX,
        ws,
        canonical,
        routeLookup,
        issues,
      );
    } else if (canonical === "Suppliers") {
      sheets.Suppliers = parseSingleSheet<SupplierImportRow>(
        XLSX,
        ws,
        canonical,
        routeLookup,
        issues,
      );
    } else if (canonical === "Employees") {
      sheets.Employees = parseSingleSheet<EmployeeImportRow>(
        XLSX,
        ws,
        canonical,
        routeLookup,
        issues,
      );
    } else if (canonical === "RawMaterials") {
      sheets.RawMaterials = parseSingleSheet<RawMaterialImportRow>(
        XLSX,
        ws,
        canonical,
        routeLookup,
        issues,
      );
    }
  }

  const totalRows = IMPORT_DATA_SHEETS.reduce(
    (sum, name) => sum + sheets[name].rows.length,
    0,
  );

  if (totalRows === 0) {
    issues.push({
      sheet: "Workbook",
      row: 0,
      column: "",
      message:
        "No importable rows found in Customers, Products, Suppliers, Employees, or RawMaterials sheets.",
      severity: "error",
    });
  }

  const errors = issues.filter((item) => item.severity === "error");
  const warnings = issues.filter((item) => item.severity === "warning");

  return {
    sheets,
    issues,
    errors,
    warnings,
    totalRows,
    canImport: errors.length === 0 && totalRows > 0,
  };
}

export async function parseImportWorkbookBuffer(
  buffer: ArrayBuffer | Uint8Array,
  options: ParseImportOptions = {},
): Promise<ParsedImportWorkbook> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array" });
  return parseWorkbookObject(XLSX, workbook, options);
}

export async function parseImportWorkbookFile(
  file: File,
  options: ParseImportOptions = {},
): Promise<ParsedImportWorkbook> {
  const buffer = await file.arrayBuffer();
  return parseImportWorkbookBuffer(buffer, options);
}

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

export function sanitizeSpreadsheetCell(value: string): string {
  if (FORMULA_PREFIX_REGEX.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function buildErrorReportRows(
  issues: ImportIssue[],
): (string | number)[][] {
  const header: (string | number)[] = [
    "Sheet",
    "Row",
    "Column",
    "Severity",
    "Message",
  ];
  const body = issues.map((issue) => [
    sanitizeSpreadsheetCell(issue.sheet),
    issue.row,
    sanitizeSpreadsheetCell(issue.column),
    sanitizeSpreadsheetCell(issue.severity),
    sanitizeSpreadsheetCell(issue.message),
  ]);
  return [header, ...body];
}

export async function downloadErrorReport(
  issues: ImportIssue[],
  now: Date = new Date(),
): Promise<string> {
  const XLSX = await import("xlsx");
  const rows = buildErrorReportRows(issues);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [
    { wch: 16 },
    { wch: 8 },
    { wch: 18 },
    { wch: 12 },
    { wch: 64 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Import Errors");
  const filename = `kairali-import-errors_${formatDateIN(now)}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}
