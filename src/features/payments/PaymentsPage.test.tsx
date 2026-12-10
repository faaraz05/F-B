// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/Toast";
import { formatINR } from "../../lib/format";
import { CreditLimitWarningPlaceholder } from "../orders/CreditLimitWarningPlaceholder";
import { PaymentsPage } from "./PaymentsPage";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("../../app/auth", () => ({
  useAuth: mocks.useAuth,
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {
    from: mocks.from,
    rpc: mocks.rpc,
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const CUSTOMERS = [
  {
    id: 10,
    name: "Hotel Sagar",
    type: "hotel",
    contact: "9876543210",
    route_id: 1,
    credit_limit: 5000,
    opening_bal: 500,
    active: true,
  },
];

function setupMocks(options?: {
  payments?: Array<Record<string, unknown>>;
  openOrders?: Array<Record<string, unknown>>;
  orderPayStatuses?: Array<Record<string, unknown>>;
  unhandedCash?: Array<Record<string, unknown>>;
}) {
  const paymentRows = options?.payments ?? [
    {
      id: 101,
      customer_id: 10,
      paid_on: "2026-12-06",
      amount: 1200,
      mode: "cash",
      reference: "REC-01",
      received_by: "sales-1",
      handed_over: false,
      handed_over_at: null,
      handed_over_by: null,
      client_request_id: "11111111-1111-4111-8111-111111111111",
      created_at: "2026-12-06T08:00:00Z",
      updated_at: "2026-12-06T08:00:00Z",
      customers: { id: 10, name: "Hotel Sagar", contact: "9876543210" },
      payment_allocations: [],
    },
  ];

  const openOrders = options?.openOrders ?? [
    {
      id: 42,
      customer_id: 10,
      delivery_date: "2026-12-05",
      status: "Delivered",
    },
  ];

  const orderPayStatuses = options?.orderPayStatuses ?? [
    {
      order_id: 42,
      customer_id: 10,
      effective_value: 800,
      allocated_amount: 0,
      outstanding: 800,
      payment_status: "unpaid",
    },
  ];

  mocks.from.mockImplementation((table: string) => {
    if (table === "customers") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({ data: CUSTOMERS, error: null }),
        }),
      };
    }

    if (table === "payments") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: options?.unhandedCash ?? paymentRows,
                  error: null,
                }),
              }),
            }),
          }),
          order: vi.fn().mockReturnValue({
            order: vi.fn().mockImplementation(() =>
              Object.assign(
                Promise.resolve({ data: paymentRows, error: null }),
                {
                  eq: vi.fn().mockResolvedValue({
                    data: paymentRows,
                    error: null,
                  }),
                },
              ),
            ),
          }),
        }),
      };
    }

    if (table === "v_customer_balance" || table === "v_customer_balance_basic") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [
              {
                customer_id: 10,
                customer_name: "Hotel Sagar",
                credit_limit: 5000,
                balance: 1300,
                opening_bal: 500,
                delivered_order_value: 2000,
                pos_credit_sales: 0,
                payments_total: 1200,
              },
            ],
            error: null,
          }),
        }),
      };
    }

    if (table === "orders") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            neq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: openOrders,
                  error: null,
                }),
              }),
            }),
          }),
        }),
      };
    }

    if (table === "v_order_payment_status") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            data: orderPayStatuses,
            error: null,
          }),
        }),
      };
    }

    if (table === "pos_sales") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            neq: vi.fn().mockReturnValue({
              gt: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          }),
        }),
      };
    }

    if (table === "v_customer_ageing") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: [
                {
                  customer_id: 10,
                  customer_name: "Hotel Sagar",
                  bucket_0_7: 800,
                  bucket_8_15: 0,
                  bucket_16_30: 0,
                  bucket_30_plus: 500,
                  total_outstanding: 1300,
                },
              ],
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === "v_credit_report") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      };
    }

    if (table === "v_customer_ledger") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        }),
      };
    }

    throw new Error(`Unexpected table queried: ${table}`);
  });
}

describe("PaymentsPage & CreditLimitWarning", () => {
  it("restricts Sales to cash-only mode and hides Ageing, Cash Handover, and Ledger tabs", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "sales-1",
        employeeId: 3,
        employeeName: "Sales User",
        role: "sales",
        active: true,
      },
    });
    setupMocks();

    renderWithProviders(<PaymentsPage />);

    await waitFor(() => {
      expect(screen.getByText("Hotel Sagar")).toBeTruthy();
    });

    // Sales does NOT see Owner/Accountant tabs
    expect(screen.queryByRole("button", { name: /Outstanding & Ageing/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Cash Handover/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Customer Ledger/i })).toBeNull();

    // Open Record Payment dialog
    fireEvent.click(screen.getByRole("button", { name: /Record Payment/i }));

    await waitFor(() => {
      expect(screen.getByTestId("sales-cash-only-note")).toBeTruthy();
    });

    const modeSelect = document.getElementById(
      "payment-mode",
    ) as HTMLSelectElement;
    const optionValues = Array.from(modeSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(["cash"]);
  });

  it("blocks submission when allocation total exceeds payment amount", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "owner-1",
        employeeId: 1,
        employeeName: "Owner User",
        role: "owner",
        active: true,
      },
    });
    setupMocks();

    renderWithProviders(<PaymentsPage />);

    await waitFor(() => {
      expect(screen.getByText("Hotel Sagar")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Record Payment/i }));

    fireEvent.change(
      document.getElementById("payment-customer") as HTMLSelectElement,
      { target: { value: "10" } },
    );
    fireEvent.change(
      document.getElementById("payment-amount") as HTMLInputElement,
      { target: { value: "500" } },
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Allocate to Order #42")).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText("Allocate to Order #42"), {
      target: { value: "600" },
    });

    await waitFor(() => {
      expect(screen.getByTestId("allocation-exceeds-error")).toBeTruthy();
    });

    const saveBtn = screen.getByRole("button", {
      name: "Save Payment",
    }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });

  it("allows Owner/Accountant to receive field cash handover and share WhatsApp ageing summary", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "acc-1",
        employeeId: 2,
        employeeName: "Accountant User",
        role: "accountant",
        active: true,
      },
    });
    mocks.rpc.mockResolvedValue({ data: 1, error: null });
    setupMocks();

    renderWithProviders(<PaymentsPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Cash Handover/i })).toBeTruthy();
      expect(screen.getAllByRole("link", { name: /WhatsApp/i }).length).toBeGreaterThan(0);
    });

    // Check WhatsApp share link on Tab 1
    const waLinks = screen.getAllByRole("link", { name: /WhatsApp/i });
    expect(waLinks[0].getAttribute("href")).toContain("https://wa.me/919876543210");

    // Switch to Cash Handover tab
    fireEvent.click(screen.getByRole("button", { name: /Cash Handover/i }));

    await waitFor(() => {
      expect(screen.getByText("Field Cash With Sales Staff (D-07)")).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: `Mark Received (${formatINR(1200)})`,
      }),
    );

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith("receive_cash_handover", {
        p_payment_ids: [101],
      });
    });
  });

  it("shows live check_credit balance and non-blocking warning in CreditLimitWarningPlaceholder", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        would_exceed: true,
        balance: 4500,
        limit: 5000,
      },
      error: null,
    });

    render(
      <CreditLimitWarningPlaceholder
        customerId={10}
        customerName="Hotel Sagar"
        creditLimit={5000}
        orderTotal={800}
      />,
    );

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith("check_credit", {
        p_customer_id: 10,
        p_extra_amount: 800,
      });
      const warn = screen.getByTestId("credit-limit-warning");
      expect(warn.textContent).toContain("4,500.00");
      expect(warn.textContent).toContain("5,000.00");
      expect(warn.textContent).toContain("soft warning only");
    });
  });
});
