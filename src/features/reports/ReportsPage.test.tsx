// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "../../app/auth";
import { todayIST } from "../../lib/format";
import { ReportsPage } from "./ReportsPage";
import * as exportExcel from "./exportExcel";
import type { CustomerCreditRow, SalesSummaryRow } from "./schemas";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  rpc: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("../../app/auth", () => ({
  useAuth: () => mocks.useAuth(),
}));

vi.mock("../../components/Toast", () => ({
  useToast: () => ({ toast: mocks.toast, dismiss: vi.fn() }),
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {
    rpc: mocks.rpc,
  },
}));

const CREDIT_ROWS: CustomerCreditRow[] = [
  {
    customer_id: 11,
    customer_name: "Hotel Sagar",
    customer_type: "hotel",
    credit_limit: 5000,
    paid: 2000,
    outstanding: 6500,
    bucket_0_7: 2500,
    bucket_8_15: 2000,
    bucket_16_30: 1000,
    bucket_30_plus: 1000,
    over_limit: true,
  },
  {
    customer_id: 12,
    customer_name: "Kochi Mart",
    customer_type: "retailer",
    credit_limit: 4000,
    paid: 3000,
    outstanding: 1500,
    bucket_0_7: 1500,
    bucket_8_15: 0,
    bucket_16_30: 0,
    bucket_30_plus: 0,
    over_limit: false,
  },
];

const SALES_ROWS: SalesSummaryRow[] = [
  {
    group_key: "11",
    group_label: "Hotel Sagar",
    order_qty: 200,
    order_sales: 3000,
    pos_qty: 50,
    pos_sales: 750,
    total_qty: 250,
    total_sales: 3750,
  },
  {
    group_key: "walk-in",
    group_label: "Walk-in",
    order_qty: 0,
    order_sales: 0,
    pos_qty: 100,
    pos_sales: 1500,
    total_qty: 100,
    total_sales: 1500,
  },
];

function renderReportsPage(role: UserRole = "owner") {
  mocks.useAuth.mockReturnValue({
    profile: {
      userId: role === "owner" ? "owner-1" : role === "accountant" ? "acct-1" : "sales-1",
      employeeId: 1,
      employeeName:
        role === "owner"
          ? "Asha Owner"
          : role === "accountant"
            ? "Ravi Accountant"
            : "Manoj Sales",
      role,
      active: true,
    },
  });

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ReportsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rpc.mockImplementation(async (fnName: string) => {
      if (fnName === "report_customer_credit") {
        return { data: CREDIT_ROWS, error: null };
      }
      if (fnName === "report_sales_summary") {
        return { data: SALES_ROWS, error: null };
      }
      return { data: [], error: null };
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("denies access to Sales role without calling report RPCs", () => {
    renderReportsPage("sales");

    expect(screen.getByText(/access restricted/i)).toBeTruthy();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("renders Customer Credit Report with filters, customer links, totals row, and exports filtered rows", async () => {
    const exportSpy = vi
      .spyOn(exportExcel, "exportCustomerCreditExcel")
      .mockResolvedValue("kairali-customer-credit_10-12-2026.xlsx");

    renderReportsPage("owner");

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith("report_customer_credit", {
        p_as_of: todayIST(),
      });
    });

    const hotelLink = (await screen.findByRole("link", {
      name: "Hotel Sagar",
    })) as HTMLAnchorElement;
    expect(hotelLink.getAttribute("href")).toBe("/customers/11");
    expect(screen.getByRole("link", { name: "Kochi Mart" })).toBeTruthy();

    const totalsRow = screen.getByTestId("credit-totals-row");
    expect(totalsRow.textContent).toContain("8,000.00");
    expect(totalsRow.textContent).toContain("1 over limit");

    // Test sorting by Customer ascending
    fireEvent.click(screen.getByRole("button", { name: /^customer$/i }));
    const linksAfterSort = screen.getAllByRole("link");
    expect(linksAfterSort.map((el) => el.textContent)).toEqual([
      "Hotel Sagar",
      "Kochi Mart",
    ]);

    // Apply Over limit only filter
    fireEvent.click(screen.getByLabelText(/over limit only/i));
    expect(screen.queryByRole("link", { name: "Kochi Mart" })).toBeNull();
    expect(screen.getByRole("link", { name: "Hotel Sagar" })).toBeTruthy();
    expect(totalsRow.textContent).toContain("6,500.00");

    // Export Excel passes only the filtered rows on screen
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));

    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledTimes(1);
    });
    expect(exportSpy.mock.calls[0]?.[0].rows).toHaveLength(1);
    expect(exportSpy.mock.calls[0]?.[0].rows[0]?.customer_name).toBe(
      "Hotel Sagar",
    );
    expect(exportSpy.mock.calls[0]?.[0].overLimitOnly).toBe(true);
  });

  it("renders empty state for Customer Credit Report when no rows match", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [], error: null });

    renderReportsPage("accountant");

    expect(
      await screen.findByText(/no customer credit records match/i),
    ).toBeTruthy();
    const totalsRow = screen.getByTestId("credit-totals-row");
    expect(totalsRow.textContent).toContain("0 customers");
    expect(totalsRow.textContent).toContain("0.00");
  });

  it("renders Sales Summary Report, supports group_by switching, totals row, empty state, and export", async () => {
    const exportSpy = vi
      .spyOn(exportExcel, "exportSalesSummaryExcel")
      .mockResolvedValue("kairali-sales-summary_01-12-2026_to_10-12-2026.xlsx");

    renderReportsPage("accountant");

    fireEvent.click(
      screen.getByRole("tab", { name: /sales summary report/i }),
    );

    expect(await screen.findByText("Hotel Sagar")).toBeTruthy();
    expect(screen.getByText("Walk-in")).toBeTruthy();

    const totalsRow = screen.getByTestId("sales-totals-row");
    expect(totalsRow.textContent).toContain("200");
    expect(totalsRow.textContent).toContain("3,000.00");
    expect(totalsRow.textContent).toContain("2,250.00");
    expect(totalsRow.textContent).toContain("5,250.00");

    // Switch group_by to product
    mocks.rpc.mockResolvedValueOnce({ data: [], error: null });
    fireEvent.change(screen.getByLabelText(/group by/i), {
      target: { value: "product" },
    });

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith(
        "report_sales_summary",
        expect.objectContaining({ p_group_by: "product" }),
      );
    });

    expect(
      await screen.findByText(/no sales records found for the selected period/i),
    ).toBeTruthy();

    // Export empty dataset still calls exporter without crashing
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));
    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          rows: [],
          groupBy: "product",
        }),
      );
    });
  });

  it("prevents invalid date range where From date is after To date", async () => {
    renderReportsPage("owner");

    fireEvent.click(
      screen.getByRole("tab", { name: /sales summary report/i }),
    );
    await screen.findByText("Hotel Sagar");
    mocks.rpc.mockClear();

    fireEvent.change(screen.getByLabelText(/from date/i), {
      target: { value: "2099-12-25" },
    });
    fireEvent.change(screen.getByLabelText(/to date/i), {
      target: { value: "2099-12-10" },
    });

    expect(
      await screen.findByText(/from date cannot be after to date/i),
    ).toBeTruthy();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
