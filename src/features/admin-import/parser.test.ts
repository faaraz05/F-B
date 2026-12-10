import { describe, expect, it } from "vitest";
import {
  buildErrorReportRows,
  parseImportWorkbookBuffer,
  sanitizeSpreadsheetCell,
} from "./parser";
import { buildTemplateWorkbook } from "./template";

async function buildBufferFromSheets(
  sheets: Record<string, (string | number | boolean)[][]>,
): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Uint8Array;
}

describe("admin-import template & parser", () => {
  it("builds template workbook with all 6 required sheets and parses cleanly", async () => {
    const XLSX = await import("xlsx");
    const built = buildTemplateWorkbook(XLSX);
    expect(built.SheetNames).toEqual([
      "README",
      "Customers",
      "Products",
      "Suppliers",
      "Employees",
      "RawMaterials",
    ]);

    const fileBytes = XLSX.write(built, {
      type: "buffer",
      bookType: "xlsx",
    }) as Uint8Array;
    const parsed = await parseImportWorkbookBuffer(fileBytes, {
      existingRoutes: [],
    });

    expect(parsed.errors).toEqual([]);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.canImport).toBe(true);
    expect(parsed.totalRows).toBe(5);
  });

  it("parses a clean workbook with header aliases and canonicalizes payloads for 011_excel_import.sql", async () => {
    const buffer = await buildBufferFromSheets({
      README: [["Notes"], ["Ignored"]],
      Customers: [
        [
          "name",
          "type",
          "contact",
          "address",
          "route",
          "gst",
          "payment_terms",
          "credit_limit",
          "opening balance",
        ],
        [
          "Malabar Bakery",
          "Retailer",
          9876543210,
          "MG Road, Kochi",
          "north route",
          "32aabcu9603r1zm",
          "Weekly",
          15000,
          1200.5,
        ],
      ],
      Products: [
        ["name", "shelf life", "recyclable", "price"],
        ["Chapathi", 2, "yes", 6.5],
      ],
      Suppliers: [
        ["name", "phone", "gst", "address"],
        ["Kerala Flour Mills", "9876500001", "32AABCU9603R1ZM", "Ernakulam"],
      ],
      Employees: [
        ["name", "job title", "phone"],
        ["Raju Nair", "Delivery Staff", "9876500002"],
      ],
      RawMaterials: [
        ["name", "unit", "reorder level", "opening stock"],
        ["Whole Wheat Flour", "kg", 50, 125.25],
      ],
    });

    const parsed = await parseImportWorkbookBuffer(buffer, {
      existingRoutes: [{ id: 1, name: "North Route", active: true }],
    });

    expect(parsed.errors).toEqual([]);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.canImport).toBe(true);
    expect(parsed.totalRows).toBe(5);

    expect(parsed.sheets.Customers.validPayloads).toEqual([
      {
        name: "Malabar Bakery",
        type: "retailer",
        contact: "9876543210",
        delivery_address: "MG Road, Kochi",
        route_name: "north route",
        gst_no: "32AABCU9603R1ZM",
        payment_terms: "Weekly",
        credit_limit: 15000,
        opening_bal: 1200.5,
      },
    ]);
    expect(parsed.sheets.Products.validPayloads).toEqual([
      {
        name: "Chapathi",
        shelf_life_days: 2,
        recyclable: true,
        price: 6.5,
      },
    ]);
    expect(parsed.sheets.RawMaterials.validPayloads).toEqual([
      {
        name: "Whole Wheat Flour",
        unit: "kg",
        reorder_level: 50,
        opening_stock: 125.25,
      },
    ]);
  });

  it("reports exact 5 errors with sheet, row, column, and message for 5 deliberate errors", async () => {
    const buffer = await buildBufferFromSheets({
      Customers: [
        [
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
        [
          "Customer Unknown Route",
          "retailer",
          "9000000001",
          "Addr 1",
          "Ghost Route",
          "",
          "Cash",
          1000,
          0,
        ],
        [
          "Customer Text Number",
          "hotel",
          "9000000002",
          "Addr 2",
          "North Route",
          "",
          "Credit",
          "abc",
          0,
        ],
        [
          "Customer Bad Type",
          "supermarket",
          "9000000003",
          "Addr 3",
          "North Route",
          "",
          "Credit",
          2000,
          0,
        ],
      ],
      Products: [
        ["name", "shelf_life_days", "recyclable", "price"],
        ["Chapathi", 2, true, 6],
        ["chapathi", 2, true, 6],
      ],
      Suppliers: [
        ["name", "phone", "gst_no", "address"],
        ["Bad GST Supplier", "9000000004", "INVALIDGST", "Thrissur"],
      ],
    });

    const parsed = await parseImportWorkbookBuffer(buffer, {
      existingRoutes: [{ id: 1, name: "North Route", active: true }],
    });

    expect(parsed.canImport).toBe(false);
    expect(parsed.errors).toHaveLength(5);

    expect(parsed.errors).toEqual([
      expect.objectContaining({
        sheet: "Customers",
        row: 2,
        column: "route_name",
        severity: "error",
      }),
      expect.objectContaining({
        sheet: "Customers",
        row: 3,
        column: "credit_limit",
        severity: "error",
      }),
      expect.objectContaining({
        sheet: "Customers",
        row: 4,
        column: "type",
        severity: "error",
      }),
      expect.objectContaining({
        sheet: "Products",
        row: 3,
        column: "name",
        severity: "error",
      }),
      expect.objectContaining({
        sheet: "Suppliers",
        row: 2,
        column: "gst_no",
        severity: "error",
      }),
    ]);

    expect(parsed.errors[0].message).toContain("Ghost Route");
    expect(parsed.errors[1].message).toContain("number");
    expect(parsed.errors[2].message).toContain("supermarket");
    expect(parsed.errors[3].message).toContain("Duplicate");
    expect(parsed.errors[4].message).toContain("GSTIN");
  });

  it("checks natural key duplicates for customers, employees, suppliers, and raw materials and emits warnings", async () => {
    const buffer = await buildBufferFromSheets({
      Customers: [
        ["name", "type", "contact"],
        ["Alpha Store", "retailer", "9999911111"],
        ["alpha store", "retailer", "9999911111"],
        ["Alpha Store", "retailer", "9999922222"],
        ["No Contact Store", "canteen", ""],
      ],
      Employees: [
        ["name", "job_title", "phone"],
        ["Suresh", "Baker", ""],
        ["suresh", "Helper", ""],
      ],
      RawMaterials: [
        ["name", "unit", "reorder_level", "opening_stock"],
        ["Salt", "kg", 5, 0],
      ],
    });

    const parsed = await parseImportWorkbookBuffer(buffer, {
      existingRoutes: [],
    });

    expect(parsed.errors).toHaveLength(2);
    expect(parsed.errors[0]).toMatchObject({
      sheet: "Customers",
      row: 3,
      column: "name",
      severity: "error",
    });
    expect(parsed.errors[1]).toMatchObject({
      sheet: "Employees",
      row: 3,
      column: "name",
      severity: "error",
    });

    expect(parsed.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sheet: "Customers",
          row: 5,
          column: "contact",
          severity: "warning",
        }),
        expect.objectContaining({
          sheet: "RawMaterials",
          row: 2,
          column: "opening_stock",
          severity: "warning",
        }),
      ]),
    );
  });

  it("sanitizes formula injection prefixes in downloadable error report rows", () => {
    expect(sanitizeSpreadsheetCell("=CMD()")).toBe("'=CMD()");
    expect(sanitizeSpreadsheetCell("+1+1")).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell("-SUM(A1)")).toBe("'-SUM(A1)");
    expect(sanitizeSpreadsheetCell("@SUM")).toBe("'@SUM");
    expect(sanitizeSpreadsheetCell("\t=1")).toBe("'\t=1");

    const rows = buildErrorReportRows([
      {
        sheet: "Customers",
        row: 2,
        column: "name",
        severity: "error",
        message: "=HYPERLINK(\"bad\")",
      },
    ]);

    expect(rows).toEqual([
      ["Sheet", "Row", "Column", "Severity", "Message"],
      ["Customers", 2, "name", "error", "'=HYPERLINK(\"bad\")"],
    ]);
  });
});
