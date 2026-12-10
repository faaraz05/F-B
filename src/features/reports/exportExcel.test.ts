import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  INR_EXCEL_FORMAT,
  buildCustomerCreditWorkbook,
  buildSalesSummaryWorkbook,
  exportCustomerCreditExcel,
  exportSalesSummaryExcel,
  getCustomerCreditFilename,
  getSalesSummaryFilename,
  sanitizeSpreadsheetCell,
} from "./exportExcel";
import type { CustomerCreditRow, SalesSummaryRow } from "./schemas";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sanitizeSpreadsheetCell", () => {
  it("prefixes formula injection payloads starting with =, +, -, @, \\t, or \\r", () => {
    expect(sanitizeSpreadsheetCell("=CMD()")).toBe("'=CMD()");
    expect(sanitizeSpreadsheetCell("+1+1")).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell("-SUM(A1)")).toBe("'-SUM(A1)");
    expect(sanitizeSpreadsheetCell("@SUM")).toBe("'@SUM");
    expect(sanitizeSpreadsheetCell("\t=1")).toBe("'\t=1");
    expect(sanitizeSpreadsheetCell("\r=1")).toBe("'\r=1");
  });

  it("leaves safe strings and nullish values safe", () => {
    expect(sanitizeSpreadsheetCell("Hotel Sagar")).toBe("Hotel Sagar");
    expect(sanitizeSpreadsheetCell("A+B Foods")).toBe("A+B Foods");
    expect(sanitizeSpreadsheetCell("")).toBe("");
    expect(sanitizeSpreadsheetCell(null)).toBe("");
    expect(sanitizeSpreadsheetCell(undefined)).toBe("");
  });
});

describe("Excel filenames", () => {
  it("formats customer credit and sales summary filenames with DD-MM-YYYY dates", () => {
    expect(getCustomerCreditFilename("2026-12-10")).toBe(
      "kairali-customer-credit_10-12-2026.xlsx",
    );
    expect(getSalesSummaryFilename("2026-12-01", "2026-12-31")).toBe(
      "kairali-sales-summary_01-12-2026_to_31-12-2026.xlsx",
    );
  });
});

describe("SheetJS lazy-loading", () => {
  it("never imports xlsx statically at module top-level", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/features/reports/exportExcel.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/^\s*import\s+[\s\S]*?from\s+["']xlsx["']/m);
    expect(source).toContain('await import("xlsx")');
  });
});

describe("buildCustomerCreditWorkbook", () => {
  it("writes sanitized strings, DD-MM-YYYY dates, numeric INR currency cells, and totals row", async () => {
    const XLSX = await import("xlsx");
    const rows: CustomerCreditRow[] = [
      {
        customer_id: 1,
        customer_name: "=CMD()",
        customer_type: "hotel",
        credit_limit: 5000,
        paid: 1200.5,
        outstanding: 6500.75,
        bucket_0_7: 2000,
        bucket_8_15: 1500,
        bucket_16_30: 1000.75,
        bucket_30_plus: 2000,
        over_limit: true,
      },
      {
        customer_id: 2,
        customer_name: "+1+1",
        customer_type: "retailer",
        credit_limit: 3000,
        paid: 500,
        outstanding: 1000,
        bucket_0_7: 1000,
        bucket_8_15: 0,
        bucket_16_30: 0,
        bucket_30_plus: 0,
        over_limit: false,
      },
    ];

    const { workbook, filename } = await buildCustomerCreditWorkbook({
      rows,
      asOf: "2026-12-10",
      customerType: "all",
      overLimitOnly: false,
    });

    expect(filename).toBe("kairali-customer-credit_10-12-2026.xlsx");

    const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    const parsed = XLSX.read(bytes, { type: "buffer", cellNF: true });
    const ws = parsed.Sheets["Customer Credit"];
    expect(ws).toBeDefined();

    // Metadata date in DD-MM-YYYY
    expect(ws["B2"]?.v).toBe("10-12-2026");

    // Sanitized formula injection payloads stored as string without formula
    expect(ws["A5"]?.t).toBe("s");
    expect(ws["A5"]?.v).toBe("'=CMD()");
    expect(ws["A5"]?.f).toBeUndefined();
    expect(ws["A6"]?.t).toBe("s");
    expect(ws["A6"]?.v).toBe("'+1+1");
    expect(ws["A6"]?.f).toBeUndefined();

    // Numeric currency cells with INR Excel number format
    expect(ws["C5"]?.t).toBe("n");
    expect(ws["C5"]?.v).toBe(5000);
    expect(ws["C5"]?.z).toBe(INR_EXCEL_FORMAT);

    expect(ws["E5"]?.t).toBe("n");
    expect(ws["E5"]?.v).toBe(6500.75);
    expect(ws["E5"]?.z).toBe(INR_EXCEL_FORMAT);

    // Totals row (row 7: index 6)
    expect(ws["A7"]?.v).toBe("Total");
    expect(ws["C7"]?.t).toBe("n");
    expect(ws["C7"]?.v).toBe(8000);
    expect(ws["C7"]?.z).toBe(INR_EXCEL_FORMAT);
    expect(ws["D7"]?.v).toBe(1700.5);
    expect(ws["E7"]?.v).toBe(7500.75);
    expect(ws["J7"]?.v).toBe("1 over limit");
  });

  it("handles empty dataset gracefully without crashing", async () => {
    const XLSX = await import("xlsx");
    const { workbook, filename } = await buildCustomerCreditWorkbook({
      rows: [],
      asOf: "2026-12-10",
      customerType: "hotel",
      overLimitOnly: true,
    });

    expect(filename).toBe("kairali-customer-credit_10-12-2026.xlsx");
    const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    const parsed = XLSX.read(bytes, { type: "buffer", cellNF: true });
    const ws = parsed.Sheets["Customer Credit"];

    expect(ws["A4"]?.v).toBe("Customer");
    expect(ws["A5"]?.v).toBe("Total");
    expect(ws["E5"]?.t).toBe("n");
    expect(ws["E5"]?.v).toBe(0);
    expect(ws["E5"]?.z).toBe(INR_EXCEL_FORMAT);
  });
});

describe("buildSalesSummaryWorkbook", () => {
  it("writes sanitized group labels, numeric INR cells, DD-MM-YYYY dates, and totals", async () => {
    const XLSX = await import("xlsx");
    const rows: SalesSummaryRow[] = [
      {
        group_key: "1",
        group_label: "-SUM(A1)",
        order_qty: 120,
        order_sales: 1800,
        pos_qty: 30,
        pos_sales: 450,
        total_qty: 150,
        total_sales: 2250,
      },
      {
        group_key: "2",
        group_label: "@SUM",
        order_qty: 0,
        order_sales: 0,
        pos_qty: 40,
        pos_sales: 600.25,
        total_qty: 40,
        total_sales: 600.25,
      },
      {
        group_key: "3",
        group_label: "\t=1",
        order_qty: 10,
        order_sales: 150,
        pos_qty: 0,
        pos_sales: 0,
        total_qty: 10,
        total_sales: 150,
      },
    ];

    const { workbook, filename } = await buildSalesSummaryWorkbook({
      rows,
      fromDate: "2026-12-01",
      toDate: "2026-12-31",
      groupBy: "customer",
    });

    expect(filename).toBe("kairali-sales-summary_01-12-2026_to_31-12-2026.xlsx");

    const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    const parsed = XLSX.read(bytes, { type: "buffer", cellNF: true });
    const ws = parsed.Sheets["Sales Summary"];

    expect(ws["B2"]?.v).toBe("01-12-2026");
    expect(ws["D2"]?.v).toBe("31-12-2026");

    // Formula payloads sanitized
    expect(ws["A5"]?.v).toBe("'-SUM(A1)");
    expect(ws["A6"]?.v).toBe("'@SUM");
    expect(ws["A7"]?.v).toBe("'\t=1");

    // Numeric currency and qty cells
    expect(ws["B5"]?.t).toBe("n");
    expect(ws["B5"]?.v).toBe(120);
    expect(ws["C5"]?.t).toBe("n");
    expect(ws["C5"]?.v).toBe(1800);
    expect(ws["C5"]?.z).toBe(INR_EXCEL_FORMAT);

    // Totals row (row 8)
    expect(ws["A8"]?.v).toBe("Total");
    expect(ws["B8"]?.v).toBe(130);
    expect(ws["C8"]?.v).toBe(1950);
    expect(ws["C8"]?.z).toBe(INR_EXCEL_FORMAT);
    expect(ws["D8"]?.v).toBe(70);
    expect(ws["E8"]?.v).toBe(1050.25);
    expect(ws["F8"]?.v).toBe(200);
    expect(ws["G8"]?.v).toBe(3000.25);
    expect(ws["G8"]?.z).toBe(INR_EXCEL_FORMAT);
  });

  it("handles empty sales summary dataset gracefully", async () => {
    const XLSX = await import("xlsx");
    const { workbook, filename } = await buildSalesSummaryWorkbook({
      rows: [],
      fromDate: "2026-12-01",
      toDate: "2026-12-31",
      groupBy: "product",
    });

    expect(filename).toBe("kairali-sales-summary_01-12-2026_to_31-12-2026.xlsx");
    const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    const parsed = XLSX.read(bytes, { type: "buffer", cellNF: true });
    const ws = parsed.Sheets["Sales Summary"];

    expect(ws["A4"]?.v).toBe("Product");
    expect(ws["A5"]?.v).toBe("Total");
    expect(ws["G5"]?.t).toBe("n");
    expect(ws["G5"]?.v).toBe(0);
    expect(ws["G5"]?.z).toBe(INR_EXCEL_FORMAT);
  });
});

describe("export download wrappers", () => {
  it("creates and revokes download anchor for customer credit and sales summary", async () => {
    const clickMock = vi.fn();
    const anchorMock = {
      href: "",
      download: "",
      click: clickMock,
    } as unknown as HTMLAnchorElement;

    const createObjectURL = vi.fn().mockReturnValue("blob:mock-url");
    const revokeObjectURL = vi.fn();

    vi.stubGlobal("URL", {
      createObjectURL,
      revokeObjectURL,
    });
    vi.stubGlobal("document", {
      createElement: vi.fn().mockReturnValue(anchorMock),
      body: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
    });

    const creditName = await exportCustomerCreditExcel({
      rows: [],
      asOf: "2026-12-10",
      customerType: "all",
      overLimitOnly: false,
    });
    expect(creditName).toBe("kairali-customer-credit_10-12-2026.xlsx");
    expect(anchorMock.download).toBe("kairali-customer-credit_10-12-2026.xlsx");
    expect(clickMock).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");

    const salesName = await exportSalesSummaryExcel({
      rows: [],
      fromDate: "2026-12-01",
      toDate: "2026-12-31",
      groupBy: "channel",
    });
    expect(salesName).toBe(
      "kairali-sales-summary_01-12-2026_to_31-12-2026.xlsx",
    );
    expect(anchorMock.download).toBe(
      "kairali-sales-summary_01-12-2026_to_31-12-2026.xlsx",
    );
    expect(clickMock).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
  });
});
