import { formatDateIN } from "../../lib/format";
import {
  computeCustomerCreditTotals,
  computeSalesSummaryTotals,
  formatCustomerTypeLabel,
  SALES_GROUP_BY_LABELS,
  type CustomerCreditRow,
  type CustomerTypeFilter,
  type SalesGroupBy,
  type SalesSummaryRow,
} from "./schemas";

export const INR_EXCEL_FORMAT = '"₹"#,##0.00';
export const QTY_EXCEL_FORMAT = "#,##0";

const FORMULA_INJECTION_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel DDE & formula payloads)
 * by prefixing any string starting with =, +, -, @, \t, or \r with a single apostrophe.
 */
export function sanitizeSpreadsheetCell(
  value: string | null | undefined,
): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (FORMULA_INJECTION_PREFIX_REGEX.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function getCustomerCreditFilename(asOf: string): string {
  const formatted = formatDateIN(asOf) || asOf;
  return `kairali-customer-credit_${formatted}.xlsx`;
}

export function getSalesSummaryFilename(
  fromDate: string,
  toDate: string,
): string {
  const fromFormatted = formatDateIN(fromDate) || fromDate;
  const toFormatted = formatDateIN(toDate) || toDate;
  return `kairali-sales-summary_${fromFormatted}_to_${toFormatted}.xlsx`;
}

export interface CustomerCreditExportInput {
  rows: CustomerCreditRow[];
  asOf: string;
  customerType: CustomerTypeFilter;
  overLimitOnly: boolean;
}

export interface SalesSummaryExportInput {
  rows: SalesSummaryRow[];
  fromDate: string;
  toDate: string;
  groupBy: SalesGroupBy;
}

function setNumericFormat(
  XLSX: Awaited<typeof import("xlsx")>,
  ws: import("xlsx").WorkSheet,
  rowIndex: number,
  colIndices: number[],
  numFmt: string,
): void {
  for (const colIndex of colIndices) {
    const addr = XLSX.utils.encode_cell({ r: rowIndex, c: colIndex });
    const cell = ws[addr];
    if (cell) {
      const numericVal = typeof cell.v === "number" ? cell.v : Number(cell.v ?? 0);
      cell.t = "n";
      cell.v = Number.isFinite(numericVal) ? numericVal : 0;
      cell.z = numFmt;
    }
  }
}

export async function buildCustomerCreditWorkbook(
  input: CustomerCreditExportInput,
): Promise<{ workbook: import("xlsx").WorkBook; filename: string }> {
  const XLSX = await import("xlsx");

  const asOfDisplay = formatDateIN(input.asOf) || input.asOf;
  const typeLabel = formatCustomerTypeLabel(input.customerType);
  const totals = computeCustomerCreditTotals(input.rows);

  const headerRow = [
    "Customer",
    "Type",
    "Credit Limit (INR)",
    "Paid (INR)",
    "Outstanding (INR)",
    "0-7 Days (INR)",
    "8-15 Days (INR)",
    "16-30 Days (INR)",
    "30+ Days (INR)",
    "Status",
  ].map((h) => sanitizeSpreadsheetCell(h));

  const dataRows = input.rows.map((row) => [
    sanitizeSpreadsheetCell(row.customer_name),
    sanitizeSpreadsheetCell(formatCustomerTypeLabel(row.customer_type)),
    row.credit_limit,
    row.paid,
    row.outstanding,
    row.bucket_0_7,
    row.bucket_8_15,
    row.bucket_16_30,
    row.bucket_30_plus,
    sanitizeSpreadsheetCell(row.over_limit ? "OVER LIMIT" : "Within Limit"),
  ]);

  const totalsRow = [
    "Total",
    `${input.rows.length} customer${input.rows.length === 1 ? "" : "s"}`,
    totals.credit_limit,
    totals.paid,
    totals.outstanding,
    totals.bucket_0_7,
    totals.bucket_8_15,
    totals.bucket_16_30,
    totals.bucket_30_plus,
    sanitizeSpreadsheetCell(
      `${totals.over_limit_count} over limit`,
    ),
  ];

  const aoa: Array<Array<string | number>> = [
    [sanitizeSpreadsheetCell("Kairali Foods — Customer Credit Report")],
    [
      "As of Date",
      sanitizeSpreadsheetCell(asOfDisplay),
      "Customer Type",
      sanitizeSpreadsheetCell(typeLabel),
      "Over Limit Only",
      input.overLimitOnly ? "Yes" : "No",
    ],
    [],
    headerRow,
    ...dataRows,
    totalsRow,
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 28 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 15 },
  ];

  const currencyCols = [2, 3, 4, 5, 6, 7, 8];
  const firstDataRowIdx = 4;
  const totalsRowIdx = firstDataRowIdx + dataRows.length;

  for (let r = firstDataRowIdx; r <= totalsRowIdx; r += 1) {
    setNumericFormat(XLSX, ws, r, currencyCols, INR_EXCEL_FORMAT);
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, ws, "Customer Credit");

  return {
    workbook,
    filename: getCustomerCreditFilename(input.asOf),
  };
}

export async function buildSalesSummaryWorkbook(
  input: SalesSummaryExportInput,
): Promise<{ workbook: import("xlsx").WorkBook; filename: string }> {
  const XLSX = await import("xlsx");

  const fromDisplay = formatDateIN(input.fromDate) || input.fromDate;
  const toDisplay = formatDateIN(input.toDate) || input.toDate;
  const groupLabel = SALES_GROUP_BY_LABELS[input.groupBy];
  const totals = computeSalesSummaryTotals(input.rows);

  const headerRow = [
    groupLabel,
    "Order Qty",
    "Order Sales (INR)",
    "POS Qty",
    "POS Sales (INR)",
    "Total Qty",
    "Total Sales (INR)",
  ].map((h) => sanitizeSpreadsheetCell(h));

  const dataRows = input.rows.map((row) => [
    sanitizeSpreadsheetCell(row.group_label),
    row.order_qty,
    row.order_sales,
    row.pos_qty,
    row.pos_sales,
    row.total_qty,
    row.total_sales,
  ]);

  const totalsRow = [
    "Total",
    totals.order_qty,
    totals.order_sales,
    totals.pos_qty,
    totals.pos_sales,
    totals.total_qty,
    totals.total_sales,
  ];

  const aoa: Array<Array<string | number>> = [
    [sanitizeSpreadsheetCell("Kairali Foods — Sales Summary Report")],
    [
      "From Date",
      sanitizeSpreadsheetCell(fromDisplay),
      "To Date",
      sanitizeSpreadsheetCell(toDisplay),
      "Group By",
      sanitizeSpreadsheetCell(groupLabel),
    ],
    [],
    headerRow,
    ...dataRows,
    totalsRow,
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 28 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
  ];

  const qtyCols = [1, 3, 5];
  const currencyCols = [2, 4, 6];
  const firstDataRowIdx = 4;
  const totalsRowIdx = firstDataRowIdx + dataRows.length;

  for (let r = firstDataRowIdx; r <= totalsRowIdx; r += 1) {
    setNumericFormat(XLSX, ws, r, qtyCols, QTY_EXCEL_FORMAT);
    setNumericFormat(XLSX, ws, r, currencyCols, INR_EXCEL_FORMAT);
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, ws, "Sales Summary");

  return {
    workbook,
    filename: getSalesSummaryFilename(input.fromDate, input.toDate),
  };
}

async function triggerWorkbookDownload(
  workbook: import("xlsx").WorkBook,
  filename: string,
): Promise<void> {
  const XLSX = await import("xlsx");
  const buffer = XLSX.write(workbook, {
    type: "array",
    bookType: "xlsx",
  }) as ArrayBuffer;

  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function exportCustomerCreditExcel(
  input: CustomerCreditExportInput,
): Promise<string> {
  const { workbook, filename } = await buildCustomerCreditWorkbook(input);
  await triggerWorkbookDownload(workbook, filename);
  return filename;
}

export async function exportSalesSummaryExcel(
  input: SalesSummaryExportInput,
): Promise<string> {
  const { workbook, filename } = await buildSalesSummaryWorkbook(input);
  await triggerWorkbookDownload(workbook, filename);
  return filename;
}
