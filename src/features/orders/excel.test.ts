import { describe, expect, it } from "vitest";
import { buildDailyOrderSummaryWorkbook } from "../../lib/excel";

describe("buildDailyOrderSummaryWorkbook", () => {
  it("builds By Product and By Route worksheets with totals", async () => {
    const workbook = await buildDailyOrderSummaryWorkbook({
      deliveryDate: "2026-12-07",
      byProduct: [
        { productName: "Chapathi", totalQty: 350 },
        { productName: "Appam", totalQty: 120 },
      ],
      byRoute: [
        { routeName: "North Route", productName: "Chapathi", totalQty: 200 },
        { routeName: "South Route", productName: "Chapathi", totalQty: 150 },
        { routeName: "North Route", productName: "Appam", totalQty: 120 },
      ],
    });

    const productSheet = workbook.getWorksheet("By Product");
    const routeSheet = workbook.getWorksheet("By Route");

    expect(productSheet).toBeDefined();
    expect(routeSheet).toBeDefined();

    // Header is row 4, data rows 5-6, total row 7
    expect(productSheet?.getRow(4).values).toEqual([
      undefined,
      "Product",
      "Total Qty (pcs)",
    ]);
    expect(productSheet?.getRow(5).values).toEqual([
      undefined,
      "Chapathi",
      350,
    ]);
    expect(productSheet?.getRow(7).values).toEqual([undefined, "Total", 470]);

    // Route sheet: header row 4, data rows 5-7, total row 8
    expect(routeSheet?.getRow(5).values).toEqual([
      undefined,
      "North Route",
      "Chapathi",
      200,
    ]);
    expect(routeSheet?.getRow(8).values).toEqual([
      undefined,
      "Total",
      "",
      470,
    ]);
  }, 15_000);
});
