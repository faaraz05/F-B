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
import { DashboardPage } from "./DashboardPage";
import * as api from "./api";
import { resolveDateRangeForPreset, type DashboardSummary } from "./schemas";

const mockUseAuth = vi.fn();

vi.mock("../../app/auth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {},
}));

vi.mock("./api", async () => {
  const actual = await vi.importActual<typeof import("./api")>("./api");
  return {
    ...actual,
    fetchDashboardSummary: vi.fn(),
  };
});

vi.mock("./DashboardCharts", () => ({
  default: ({
    salesTrend,
    grossMargin,
  }: {
    salesTrend: Array<{ date: string }>;
    grossMargin: Array<{ product_name: string }>;
  }) => (
    <div data-testid="lazy-dashboard-charts">
      <span>trend-points:{salesTrend.length}</span>
      <span>margin-products:{grossMargin.length}</span>
    </div>
  ),
}));

const TODAY = todayIST();

function makeSummary(
  overrides: Partial<DashboardSummary> = {},
): DashboardSummary {
  return {
    from_date: TODAY,
    to_date: TODAY,
    customer_sales: 18500,
    counter_sales: 6500,
    total_sales: 25000,
    sales_trend: [
      {
        date: TODAY,
        customer_sales: 18500,
        counter_sales: 6500,
        total_sales: 25000,
      },
    ],
    collections_by_mode: [
      { mode: "cash", amount: 9000 },
      { mode: "UPI", amount: 4500 },
      { mode: "bank", amount: 3000 },
    ],
    total_outstanding: 14000,
    ageing: {
      bucket_0_7: 6000,
      bucket_8_15: 3500,
      bucket_16_30: 2500,
      bucket_30_plus: 2000,
      total_outstanding: 14000,
    },
    raw_material_purchase_cost: 7200,
    expenses_by_category: [
      { category_id: 1, category_name: "Wages", amount: 1800 },
      { category_id: 2, category_name: "Gas", amount: 950 },
    ],
    expenses_total: 2750,
    wastage_and_damaged: {
      total_qty: 40,
      total_value: 320,
      wastage_qty: 15,
      wastage_value: 120,
      recycle_loss_qty: 25,
      recycle_loss_value: 200,
      by_product: [
        {
          product_id: 1,
          product_name: "Chapathi",
          wastage_qty: 15,
          wastage_value: 120,
          recycle_loss_qty: 25,
          recycle_loss_value: 200,
          total_loss_qty: 40,
          total_loss_value: 320,
        },
      ],
    },
    gross_margin_by_product: [
      {
        product_id: 1,
        product_name: "Chapathi",
        selling_price: 5,
        cost_per_piece: 2.4,
        margin_per_piece: 2.6,
        margin_pct: 52,
      },
      {
        product_id: 2,
        product_name: "Appam",
        selling_price: 6,
        cost_per_piece: 3.0,
        margin_per_piece: 3.0,
        margin_pct: 50,
      },
    ],
    day_cash_position: {
      date: TODAY,
      is_closed: false,
      opening_float: 2000,
      cash_pos_sales: 4500,
      upi_pos_sales: 2000,
      handed_over_cash_collections: 3500,
      cash_expenses: 950,
      cash_voids_on_date: 100,
      upi_voids_on_date: 0,
      expected_cash: 8950,
      actual_cash: null,
      diff: null,
      latest_closing: {
        closing_date: "2026-12-09",
        opening_float: 1500,
        expected_cash: 2000,
        actual_cash: 2000,
        diff: 0,
        closed_by: "owner-uuid",
        created_at: "2026-12-09T16:00:00Z",
      },
    },
    top_customers_by_sales: [
      {
        customer_id: 101,
        customer_name: "Spice Garden Hotel",
        customer_type: "hotel",
        order_sales: 12000,
        pos_sales: 1500,
        total_sales: 13500,
      },
    ],
    top_customers_by_dues: [
      {
        customer_id: 202,
        customer_name: "Kochi Canteen",
        customer_type: "canteen",
        credit_limit: 5000,
        balance: 7800,
      },
    ],
    reminders: {
      unclosed_day_stock: true,
      unclosed_day_stock_qty: 120,
      unreceived_staff_cash: { count: 2, amount: 2400 },
      unclosed_past_cash_days: { count: 1, dates: ["2026-12-08"] },
      over_credit_limit_count: 3,
    },
    pnl_summary: {
      indicative: true,
      note: "Indicative only, not statutory",
      total_sales: 25000,
      purchase_cost: 7200,
      expenses_total: 2750,
      wastage_loss_value: 320,
      indicative_profit: 14730,
    },
    ...overrides,
  };
}

function renderDashboard(role: UserRole = "owner") {
  mockUseAuth.mockReturnValue({
    profile: {
      userId: "user-1",
      employeeId: 1,
      employeeName: role === "owner" ? "Asha Owner" : "Ravi Accountant",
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
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchDashboardSummary).mockResolvedValue(makeSummary());
  });

  afterEach(() => {
    cleanup();
  });

  it("denies access to sales role without calling dashboard_summary", () => {
    renderDashboard("sales");
    expect(screen.getByText(/access restricted/i)).toBeTruthy();
    expect(api.fetchDashboardSummary).not.toHaveBeenCalled();
  });

  it("shows LoadingState without flashing zero KPI cards while fetching", () => {
    vi.mocked(api.fetchDashboardSummary).mockReturnValue(
      new Promise<DashboardSummary>(() => {}),
    );

    renderDashboard("owner");

    expect(screen.getByRole("status").textContent).toContain(
      "Loading financial dashboard",
    );
    expect(screen.queryByTestId("card-total-sales")).toBeNull();
    expect(screen.queryByTestId("card-pnl-summary")).toBeNull();
  });

  it("renders ErrorState and retries when fetch fails", async () => {
    vi.mocked(api.fetchDashboardSummary)
      .mockRejectedValueOnce(new Error("RPC failed"))
      .mockResolvedValueOnce(makeSummary());

    renderDashboard("accountant");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("RPC failed");

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByTestId("card-total-sales")).toBeTruthy();
    expect(api.fetchDashboardSummary).toHaveBeenCalledTimes(2);
  });

  it("renders all KPI cards, reminders banner with links, lazy charts, and customer tables", async () => {
    renderDashboard("owner");

    const banner = await screen.findByTestId("reminders-banner");
    expect(banner.textContent).toContain("120 recyclable pcs");
    expect(banner.textContent).toContain("2,400.00");
    expect(banner.textContent).toContain("08-12-2026");
    expect(banner.textContent).toContain("3 customers");

    expect(
      screen.getByRole("link", { name: /close day stock/i }).getAttribute("href"),
    ).toBe("/production");
    expect(
      screen.getByRole("link", { name: /receive cash/i }).getAttribute("href"),
    ).toBe("/payments");
    expect(
      screen.getByRole("link", { name: /close cash/i }).getAttribute("href"),
    ).toBe("/cash");
    expect(
      screen.getByRole("link", { name: /credit report/i }).getAttribute("href"),
    ).toBe("/reports");

    // Total sales & split
    const salesCard = screen.getByTestId("card-total-sales");
    expect(salesCard.textContent).toContain("25,000.00");
    expect(salesCard.textContent).toContain("18,500.00");
    expect(salesCard.textContent).toContain("6,500.00");

    // Collections by mode
    const collectionsCard = screen.getByTestId("card-collections");
    expect(collectionsCard.textContent).toContain("Cash");
    expect(collectionsCard.textContent).toContain("UPI");
    expect(collectionsCard.textContent).toContain("Bank Transfer");
    expect(collectionsCard.textContent).toContain("16,500.00");

    // Outstanding & ageing bar
    const outstandingCard = screen.getByTestId("card-outstanding");
    expect(outstandingCard.textContent).toContain("14,000.00");
    expect(screen.getByTestId("ageing-visual-bar")).toBeTruthy();

    // Indicative P&L notice
    const pnlNotice = screen.getByTestId("indicative-pnl-notice");
    expect(pnlNotice.textContent).toContain("Indicative only, not statutory");
    expect(screen.getByTestId("card-pnl-summary").textContent).toContain(
      "14,730.00",
    );

    // Purchases & expenses, wastage, day cash position
    expect(
      screen.getByTestId("card-purchases-expenses").textContent,
    ).toContain("Wages");
    expect(screen.getByTestId("card-wastage").textContent).toContain("320.00");
    expect(screen.getByTestId("card-day-cash").textContent).toContain("8,950.00");

    // Lazy charts
    const charts = await screen.findByTestId("lazy-dashboard-charts");
    expect(charts.textContent).toContain("trend-points:1");
    expect(charts.textContent).toContain("margin-products:2");

    // Customer links & over-limit badge
    const salesCustomerLink = screen.getByRole("link", {
      name: "Spice Garden Hotel",
    });
    expect(salesCustomerLink.getAttribute("href")).toBe("/customers/101");

    const duesCustomerLink = screen.getByRole("link", {
      name: "Kochi Canteen",
    });
    expect(duesCustomerLink.getAttribute("href")).toBe("/customers/202");
    expect(
      screen.getByTestId("table-top-customers-dues").textContent,
    ).toContain("Over limit");
  });

  it("hides reminders banner when no reminders are active", async () => {
    vi.mocked(api.fetchDashboardSummary).mockResolvedValue(
      makeSummary({
        reminders: {
          unclosed_day_stock: false,
          unclosed_day_stock_qty: 0,
          unreceived_staff_cash: { count: 0, amount: 0 },
          unclosed_past_cash_days: { count: 0, dates: [] },
          over_credit_limit_count: 0,
        },
      }),
    );

    renderDashboard("owner");
    await screen.findByTestId("card-total-sales");
    expect(screen.queryByTestId("reminders-banner")).toBeNull();
  });

  it("switches presets (This Week, This Month) and validates Custom date range", async () => {
    renderDashboard("owner");
    await screen.findByTestId("card-total-sales");

    expect(api.fetchDashboardSummary).toHaveBeenCalledWith({
      from_date: TODAY,
      to_date: TODAY,
    });

    // This Week
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    const weekRange = resolveDateRangeForPreset("week", TODAY);
    await waitFor(() => {
      expect(api.fetchDashboardSummary).toHaveBeenCalledWith(weekRange);
    });

    // This Month
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    const monthRange = resolveDateRangeForPreset("month", TODAY);
    await waitFor(() => {
      expect(api.fetchDashboardSummary).toHaveBeenCalledWith(monthRange);
    });

    // Custom invalid range (to < from) does not call API
    const callsBeforeInvalid = vi.mocked(api.fetchDashboardSummary).mock.calls
      .length;
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));

    const fromInput = screen.getByLabelText("From Date");
    const toInput = screen.getByLabelText("To Date");
    // Preset was "This Month" (from = YYYY-MM-01); set toDate before fromDate
    fireEvent.change(toInput, { target: { value: "2026-01-01" } });

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      vi.mocked(api.fetchDashboardSummary).mock.calls.length,
    ).toBe(callsBeforeInvalid);

    // Fix From & To Dates -> calls API with valid custom range
    fireEvent.change(fromInput, { target: { value: "2026-12-02" } });
    fireEvent.change(toInput, { target: { value: "2026-12-08" } });
    await waitFor(() => {
      expect(api.fetchDashboardSummary).toHaveBeenCalledWith({
        from_date: "2026-12-02",
        to_date: "2026-12-08",
      });
    });
  });
});
