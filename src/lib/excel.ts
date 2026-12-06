import { formatDateIN } from "./format";

export interface DailyProductSummaryExcelRow {
  productName: string;
  totalQty: number;
}

export interface DailyRouteSummaryExcelRow {
  routeName: string;
  productName: string;
  totalQty: number;
}

export interface DailyOrderSummaryExcelInput {
  deliveryDate: string;
  byProduct: DailyProductSummaryExcelRow[];
  byRoute: DailyRouteSummaryExcelRow[];
}

export async function buildDailyOrderSummaryWorkbook(
  input: DailyOrderSummaryExcelInput,
) {
  const ExcelJSModule = await import("exceljs");
  const WorkbookCtor =
    ExcelJSModule.Workbook ??
    (
      ExcelJSModule as unknown as {
        default?: { Workbook?: typeof ExcelJSModule.Workbook };
      }
    ).default?.Workbook;

  if (!WorkbookCtor) {
    throw new Error("Excel export engine could not be loaded.");
  }

  const workbook = new WorkbookCtor();
  workbook.creator = "Kairali Foods ERP";
  workbook.created = new Date();

  const formattedDate = formatDateIN(input.deliveryDate) || input.deliveryDate;

  // Sheet 1: By Product
  const productSheet = workbook.addWorksheet("By Product");
  productSheet.columns = [
    { key: "productName", width: 32 },
    { key: "totalQty", width: 18 },
  ];

  const pTitle = productSheet.addRow([
    `Daily Order Summary - By Product (${formattedDate})`,
  ]);
  pTitle.font = { bold: true, size: 13 };
  productSheet.addRow([`Delivery Date: ${formattedDate}`]);
  productSheet.addRow([]);

  const pHeader = productSheet.addRow(["Product", "Total Qty (pcs)"]);
  pHeader.font = { bold: true };
  pHeader.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFEF3C7" },
    };
  });

  let productTotal = 0;
  for (const row of input.byProduct) {
    productTotal += row.totalQty;
    productSheet.addRow([row.productName, row.totalQty]);
  }

  const pTotalRow = productSheet.addRow(["Total", productTotal]);
  pTotalRow.font = { bold: true };

  // Sheet 2: By Route
  const routeSheet = workbook.addWorksheet("By Route");
  routeSheet.columns = [
    { key: "routeName", width: 26 },
    { key: "productName", width: 32 },
    { key: "totalQty", width: 18 },
  ];

  const rTitle = routeSheet.addRow([
    `Daily Order Summary - By Route (${formattedDate})`,
  ]);
  rTitle.font = { bold: true, size: 13 };
  routeSheet.addRow([`Delivery Date: ${formattedDate}`]);
  routeSheet.addRow([]);

  const rHeader = routeSheet.addRow(["Route", "Product", "Total Qty (pcs)"]);
  rHeader.font = { bold: true };
  rHeader.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFEF3C7" },
    };
  });

  let routeTotal = 0;
  for (const row of input.byRoute) {
    routeTotal += row.totalQty;
    routeSheet.addRow([row.routeName, row.productName, row.totalQty]);
  }

  const rTotalRow = routeSheet.addRow(["Total", "", routeTotal]);
  rTotalRow.font = { bold: true };

  return workbook;
}

export async function exportDailyOrderSummaryExcel(
  input: DailyOrderSummaryExcelInput,
): Promise<void> {
  const workbook = await buildDailyOrderSummaryWorkbook(input);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `daily-order-summary-${input.deliveryDate}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
