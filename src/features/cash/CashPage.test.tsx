// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "../../app/auth";
import { todayIST } from "../../lib/format";
import { CashPage } from "./CashPage";
import * as api from "./api";

const mockUseAuth = vi.fn();
const mockToast = vi.fn();

vi.mock("../../app/auth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../../components/Toast", () => ({
  useToast: () => ({ toast: mockToast, dismiss: vi.fn() }),
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {},
}));

vi.mock("./api", async () => {
  const actual = await vi.importActual<typeof import("./api")>("./api");
  return {
    ...actual,
    listCashClosings: vi.fn(),
    listStaffNameMap: vi.fn(),
    getDayCashSummary: vi.fn(),
    closeCash: vi.fn(),
    listExpenseCategories: vi.fn(),
    listExpenses: vi.fn(),
    recordExpense: vi.fn(),
    createExpenseCategory: vi.fn(),
    updateExpenseCategory: vi.fn(),
    setExpenseCategoryActive: vi.fn(),
  };
});

const TODAY = todayIST();
const CLOSED_DATE = "2026-12-05";

const CATEGORIES: api.ExpenseCategoryRow[] = [
  {
    id: 1,
    name: "Wages",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  {
    id: 2,
    name: "Gas",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  {
    id: 3,
    name: "Transport",
    active: false,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const CLOSED_ROW: api.CashClosingRow = {
  id: 10,
  closing_date: CLOSED_DATE,
  opening_float: 1000,
  float_change_reason: null,
  expected_cash: 4500,
  actual_cash: 4500,
  diff: 0,
  closed_by: "owner-uuid-1111-2222",
  created_at: "2026-12-05T15:30:00Z",
  updated_at: "2026-12-05T15:30:00Z",
};

function makeOpenSummary(
  overrides: Partial<api.DayCashSummary> = {},
): api.DayCashSummary {
  return {
    summary_date: TODAY,
    is_closed: false,
    opening_float: 4500,
    cash_pos_sales: 3200,
    upi_pos_sales: 1100,
    handed_over_cash_collections: 1500,
    cash_expenses: 400,
    cash_voids_on_date: 100,
    upi_voids_on_date: 0,
    expected_cash: 8700,
    actual_cash: null,
    diff: null,
    float_change_reason: null,
    closed_by: null,
    unreceived_staff_cash: 0,
    unreceived_staff_count: 0,
    previous_closing_actual_cash: 4500,
    ...overrides,
  };
}

function renderCashPage(role: UserRole = "owner") {
  mockUseAuth.mockReturnValue({
    profile: {
      userId: role === "owner" ? "owner-uuid-1111-2222" : "acct-uuid-3333-4444",
      employeeId: 1,
      employeeName: role === "owner" ? "Asha Owner" : "Ravi Accountant",
      role,
      active: true,
    },
  });

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <CashPage />
    </QueryClientProvider>,
  );
}

describe("CashPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listCashClosings).mockResolvedValue([CLOSED_ROW]);
    vi.mocked(api.listStaffNameMap).mockResolvedValue(
      new Map([["owner-uuid-1111-2222", "Asha Owner"]]),
    );
    vi.mocked(api.getDayCashSummary).mockResolvedValue(makeOpenSummary());
    vi.mocked(api.listExpenseCategories).mockResolvedValue(CATEGORIES);
    vi.mocked(api.listExpenses).mockResolvedValue([]);
    vi.mocked(api.closeCash).mockResolvedValue(11);
    vi.mocked(api.recordExpense).mockResolvedValue(55);
  });

  afterEach(() => {
    cleanup();
  });

  it("blocks sales role from accessing cash closing and expenses", () => {
    renderCashPage("sales");
    expect(screen.getByText(/access restricted/i)).toBeTruthy();
    expect(api.getDayCashSummary).not.toHaveBeenCalled();
  });

  it("requires float_change_reason when opening float differs from previous closing actual cash", async () => {
    renderCashPage("owner");

    const openingInput = (await screen.findByLabelText(
      /opening cash float/i,
    )) as HTMLInputElement;
    expect(openingInput.value).toBe("4500");

    // Change opening float from 4500 to 4000
    fireEvent.change(openingInput, { target: { value: "4000" } });

    const actualInput = screen.getByLabelText(/counted actual cash/i);
    fireEvent.change(actualInput, { target: { value: "8200" } });

    // Live expected cash recalculates: 4000 + 3200 + 1500 - 100 - 400 = 8200
    expect(screen.getByTestId("expected-cash-value").textContent).toContain(
      "8,200.00",
    );

    // Reason input should now be visible and mandatory
    const reasonInput = screen.getByLabelText(
      /reason for opening float change/i,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /submit cash closing/i }),
    );

    expect(
      await screen.findByText(/reason is required when opening float differs/i),
    ).toBeTruthy();
    expect(api.closeCash).not.toHaveBeenCalled();

    // Fill reason and submit
    fireEvent.change(reasonInput, {
      target: { value: "Kept ₹500 change in office safe" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /submit cash closing/i }),
    );

    await waitFor(() => {
      expect(api.closeCash).toHaveBeenCalledWith({
        closing_date: TODAY,
        opening_float: 4000,
        actual_cash: 8200,
        float_change_reason: "Kept ₹500 change in office safe",
      });
    });
  });

  it("renders a closed day strictly read-only", async () => {
    vi.mocked(api.getDayCashSummary).mockImplementation(async (date) => {
      if (date === CLOSED_DATE) {
        return makeOpenSummary({
          summary_date: CLOSED_DATE,
          is_closed: true,
          opening_float: 1000,
          expected_cash: 4500,
          actual_cash: 4500,
          diff: 0,
          closed_by: "owner-uuid-1111-2222",
        });
      }
      return makeOpenSummary();
    });

    renderCashPage("accountant");

    const datePicker = (await screen.findByLabelText(
      /business date/i,
    )) as HTMLInputElement;
    fireEvent.change(datePicker, { target: { value: CLOSED_DATE } });

    expect(await screen.findByTestId("closed-day-banner")).toBeTruthy();
    expect(screen.getByTestId("readonly-actual-cash").textContent).toContain(
      "4,500.00",
    );
    expect(screen.queryByLabelText(/opening cash float/i)).toBeNull();
    expect(screen.queryByLabelText(/counted actual cash/i)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /submit cash closing/i }),
    ).toBeNull();
  });

  it("displays prominent un-received staff cash warning when unreceived_staff_cash > 0", async () => {
    vi.mocked(api.getDayCashSummary).mockResolvedValue(
      makeOpenSummary({
        unreceived_staff_cash: 1750,
        unreceived_staff_count: 2,
      }),
    );

    renderCashPage("owner");

    const warning = await screen.findByTestId("unreceived-staff-cash-warning");
    expect(warning.textContent).toContain("1,750.00");
    expect(warning.textContent).toContain("2 field cash payments");
  });

  it("defaults expense payment mode to cash and reuses client_request_id on retry", async () => {
    vi.mocked(api.recordExpense)
      .mockRejectedValueOnce(new Error("Temporary network error"))
      .mockResolvedValueOnce(56);

    renderCashPage("accountant");

    fireEvent.click(
      await screen.findByRole("tab", { name: /expenses & categories/i }),
    );

    const modeSelect = (await screen.findByLabelText(
      /^payment mode$/i,
    )) as HTMLSelectElement;
    expect(modeSelect.value).toBe("cash");

    fireEvent.change(screen.getByLabelText(/^category/i), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByLabelText(/amount \(inr\)/i), {
      target: { value: "850" },
    });
    fireEvent.change(screen.getByLabelText(/^note$/i), {
      target: { value: "LPG cylinder" },
    });

    const submitBtn = screen.getByRole("button", { name: /record expense/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.recordExpense).toHaveBeenCalledTimes(1);
    });

    // Retry after transient failure
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.recordExpense).toHaveBeenCalledTimes(2);
    });

    const firstCall = vi.mocked(api.recordExpense).mock.calls[0]?.[0];
    const secondCall = vi.mocked(api.recordExpense).mock.calls[1]?.[0];
    expect(firstCall?.payment_mode).toBe("cash");
    expect(firstCall?.client_request_id).toBeTruthy();
    expect(secondCall?.client_request_id).toBe(firstCall?.client_request_id);
  });

  it("shows closing history with formatted dates, amounts, and closed_by fallback for accountant", async () => {
    // Accountant cannot read profiles, so staffMap only has accountant's own UUID
    vi.mocked(api.listStaffNameMap).mockResolvedValue(
      new Map([["acct-uuid-3333-4444", "Ravi Accountant"]]),
    );

    renderCashPage("accountant");

    fireEvent.click(
      await screen.findByRole("tab", { name: /closing history/i }),
    );

    expect(await screen.findByText("05-12-2026")).toBeTruthy();
    expect(screen.getByText(/Staff #owner-uu/i)).toBeTruthy();
    expect(screen.getAllByText(/4,500\.00/).length).toBeGreaterThanOrEqual(2);
  });
});
