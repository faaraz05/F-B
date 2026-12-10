// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/Toast";
import { formatINR, todayIST } from "../../lib/format";
import { PosPage } from "./PosPage";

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

function renderPosPage(ui: ReactNode = <PosPage />) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
}

function makeDefaultData(overrides?: {
  sales?: Array<Record<string, unknown>>;
  cashClosings?: Array<{ id: number; closing_date: string }>;
}) {
  const today = todayIST();

  const products = [
    {
      id: 1,
      name: "Chapathi",
      price: 5,
      recyclable: true,
      shelf_life_days: 2,
      active: true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
    {
      id: 2,
      name: "Ghee Chapathi",
      price: 8,
      recyclable: false,
      shelf_life_days: 2,
      active: true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];

  const customers = [
    {
      id: 10,
      name: "Hotel Sagar",
      type: "hotel",
      contact: "9876543210",
      delivery_address: "MG Road",
      route_id: 1,
      gst_no: null,
      payment_terms: "Weekly",
      credit_limit: 500,
      opening_bal: 0,
      active: true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];

  const customerPrices = [
    {
      id: 101,
      customer_id: 10,
      product_id: 1,
      price: 4,
      active: true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];

  const customerBalances = [
    {
      customer_id: 10,
      customer_name: "Hotel Sagar",
      customer_type: "hotel",
      route_id: 1,
      credit_limit: 500,
      opening_bal: 0,
      delivered_order_value: 495,
      pos_credit_sales: 0,
      payments_total: 0,
      balance: 495,
    },
  ];

  const sales = overrides?.sales ?? [
    {
      id: 201,
      bill_no: "POS-TODAY-0001",
      sale_date: today,
      customer_id: null,
      total: 50,
      paid_amount: 50,
      credit_amount: 0,
      pay_status: "paid",
      voided_at: null,
      voided_on: null,
      voided_by: null,
      void_reason: null,
      client_request_id: null,
      created_by: "user-1",
      created_at: `${today}T08:00:00Z`,
      updated_at: `${today}T08:00:00Z`,
      customers: null,
      pos_sale_items: [
        {
          id: 1,
          sale_id: 201,
          product_id: 1,
          qty: 10,
          unit_price: 5,
          line_total: 50,
          products: { id: 1, name: "Chapathi" },
        },
      ],
      pos_payments: [{ id: 1, sale_id: 201, mode: "cash", amount: 50 }],
    },
  ];

  const cashClosings = overrides?.cashClosings ?? [];

  return {
    products,
    customers,
    customerPrices,
    customerBalances,
    sales,
    cashClosings,
  };
}

function setupSupabaseMocks(options?: {
  sales?: Array<Record<string, unknown>>;
  cashClosings?: Array<{ id: number; closing_date: string }>;
  checkCreditResult?: { would_exceed: boolean; balance: number; limit: number };
  createSaleImpl?: (args: Record<string, unknown>) => Promise<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}) {
  const fixtures = makeDefaultData({
    sales: options?.sales,
    cashClosings: options?.cashClosings,
  });

  mocks.from.mockImplementation((table: string) => {
    if (table === "products") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi
            .fn()
            .mockResolvedValue({ data: fixtures.products, error: null }),
        }),
      };
    }

    if (table === "customers") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi
            .fn()
            .mockResolvedValue({ data: fixtures.customers, error: null }),
        }),
      };
    }

    if (table === "customer_prices") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: fixtures.customerPrices,
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === "v_customer_balance") {
      return {
        select: vi
          .fn()
          .mockResolvedValue({ data: fixtures.customerBalances, error: null }),
      };
    }

    if (table === "pos_sales") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              limit: vi
                .fn()
                .mockResolvedValue({ data: fixtures.sales, error: null }),
            }),
          }),
        }),
      };
    }

    if (table === "cash_closings") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            limit: vi
              .fn()
              .mockResolvedValue({ data: fixtures.cashClosings, error: null }),
          }),
        }),
      };
    }

    throw new Error(`Unexpected table queried: ${table}`);
  });

  mocks.rpc.mockImplementation(
    async (fnName: string, args: Record<string, unknown>) => {
      if (fnName === "check_credit") {
        return {
          data: options?.checkCreditResult ?? {
            would_exceed: false,
            balance: 495,
            limit: 500,
          },
          error: null,
        };
      }
      if (fnName === "create_pos_sale") {
        if (options?.createSaleImpl) {
          return options.createSaleImpl(args);
        }
        return {
          data: {
            sale_id: 999,
            bill_no: "POS-20261206-0999",
            total: 10,
            paid_amount: 10,
            credit_amount: 0,
            credit_warning: false,
          },
          error: null,
        };
      }
      if (fnName === "void_pos_sale") {
        return { data: null, error: null };
      }
      throw new Error(`Unexpected RPC called: ${fnName}`);
    },
  );
}

describe("PosPage", () => {
  it("refuses Sales role with Access Restricted and does not query POS tables", () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "sales-1",
        employeeId: 3,
        employeeName: "Sales User",
        role: "sales",
        active: true,
      },
    });
    setupSupabaseMocks();

    renderPosPage();

    expect(screen.getByText("Access Restricted")).toBeTruthy();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("rejects walk-in short payment and succeeds on full split payment", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "acc-1",
        employeeId: 2,
        employeeName: "Accountant User",
        role: "accountant",
        active: true,
      },
    });
    setupSupabaseMocks();

    renderPosPage();

    await waitFor(() => {
      expect(screen.getByTestId("pos-product-tile-1")).toBeTruthy();
    });

    // Tap Chapathi (₹5) and Ghee Chapathi (₹8) => total ₹13
    fireEvent.click(screen.getByTestId("pos-product-tile-1"));
    fireEvent.click(screen.getByTestId("pos-product-tile-2"));

    expect(screen.getByTestId("pos-bill-total").textContent).toBe(
      formatINR(13),
    );

    // Enter short cash payment (₹10 < ₹13)
    fireEvent.click(screen.getByRole("button", { name: /Add Row/i }));
    fireEvent.change(screen.getByLabelText("Payment amount 1"), {
      target: { value: "10" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Complete Sale" }));

    await waitFor(() => {
      expect(screen.getByTestId("pos-sale-error").textContent).toMatch(
        /Walk-in sales must be paid in full/i,
      );
    });
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "create_pos_sale",
      expect.anything(),
    );

    // Split Cash ₹10 + UPI ₹3 => ₹13 full payment
    fireEvent.click(screen.getByRole("button", { name: /Split Cash \+ UPI/i }));

    await waitFor(() => {
      expect(
        (screen.getByLabelText("Payment amount 2") as HTMLInputElement).value,
      ).toBe("3.00");
    });

    fireEvent.click(screen.getByRole("button", { name: "Complete Sale" }));

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith(
        "create_pos_sale",
        expect.objectContaining({
          p_customer_id: null,
          p_items: [
            { product_id: 1, qty: 1 },
            { product_id: 2, qty: 1 },
          ],
          p_payments: [
            { mode: "cash", amount: 10 },
            { mode: "UPI", amount: 3 },
          ],
        }),
      );
    });
  });

  it("allows linked customer credit sale and shows non-blocking check_credit warning", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "owner-1",
        employeeId: 1,
        employeeName: "Owner User",
        role: "owner",
        active: true,
      },
    });
    setupSupabaseMocks({
      checkCreditResult: {
        would_exceed: true,
        balance: 495,
        limit: 500,
      },
    });

    renderPosPage();

    await waitFor(() => {
      expect(screen.getByTestId("pos-product-tile-1")).toBeTruthy();
    });

    // Switch to Linked Customer and select Hotel Sagar
    fireEvent.click(screen.getByRole("button", { name: /Linked Customer/i }));
    fireEvent.click(screen.getByRole("option", { name: /Hotel Sagar/i }));

    // Customer price for Chapathi is ₹4 (standard ₹5)
    await waitFor(() => {
      expect(screen.getByTestId("pos-customer-balance").textContent).toBe(
        formatINR(495),
      );
      expect(screen.getByTestId("pos-product-tile-1").textContent).toContain(
        "Cust price",
      );
    });

    // Add 5 Chapathis => ₹20 total, ₹0 paid => unpaid ₹20 -> balance 495+20=515 > limit 500
    fireEvent.click(screen.getByTestId("pos-product-tile-1"));
    fireEvent.change(screen.getByLabelText("Chapathi quantity"), {
      target: { value: "5" },
    });

    await waitFor(() => {
      expect(screen.getByTestId("pos-bill-total").textContent).toBe(
        formatINR(20),
      );
      expect(screen.getByTestId("pos-credit-warning")).toBeTruthy();
    });

    // Warning is non-blocking: Complete Sale remains enabled and submits with [] payments
    const completeBtn = screen.getByRole("button", {
      name: "Complete Sale",
    }) as HTMLButtonElement;
    expect(completeBtn.disabled).toBe(false);

    fireEvent.click(completeBtn);

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith(
        "create_pos_sale",
        expect.objectContaining({
          p_customer_id: 10,
          p_items: [{ product_id: 1, qty: 5 }],
          p_payments: [],
        }),
      );
    });
  });

  it("disables submit while pending and reuses client_request_id across retries until success", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "owner-1",
        employeeId: 1,
        employeeName: "Owner User",
        role: "owner",
        active: true,
      },
    });

    let resolveFirstAttempt!: (value: {
      data: unknown;
      error: { message: string } | null;
    }) => void;
    let callCount = 0;

    setupSupabaseMocks({
      createSaleImpl: () => {
        callCount += 1;
        if (callCount === 1) {
          return new Promise((resolve) => {
            resolveFirstAttempt = resolve;
          });
        }
        return Promise.resolve({
          data: {
            sale_id: 888,
            bill_no: "POS-20261206-0888",
            total: 5,
            paid_amount: 5,
            credit_amount: 0,
            credit_warning: false,
          },
          error: null,
        });
      },
    });

    renderPosPage();

    await waitFor(() => {
      expect(screen.getByTestId("pos-product-tile-1")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("pos-product-tile-1"));
    fireEvent.click(screen.getByRole("button", { name: /Full Cash/i }));

    const submitBtn = screen.getByRole("button", {
      name: "Complete Sale",
    }) as HTMLButtonElement;
    fireEvent.click(submitBtn);

    // While pending, button is disabled and double-tap does nothing
    await waitFor(() => {
      const savingBtn = screen.getByRole("button", {
        name: "Saving Sale...",
      }) as HTMLButtonElement;
      expect(savingBtn.disabled).toBe(true);
      fireEvent.click(savingBtn);
    });
    expect(callCount).toBe(1);

    // Fail the first attempt -> button re-enables and retry reuses the same client_request_id
    resolveFirstAttempt({
      data: null,
      error: { message: "Network timeout" },
    });

    await waitFor(() => {
      expect(screen.getByTestId("pos-sale-error").textContent).toContain(
        "Network timeout",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Complete Sale" }));

    await waitFor(() => {
      expect(callCount).toBe(2);
      expect(screen.getByTestId("pos-last-saved-banner")).toBeTruthy();
    });

    const createCalls = mocks.rpc.mock.calls.filter(
      ([fn]) => fn === "create_pos_sale",
    );
    expect(createCalls).toHaveLength(2);
    const firstReqId = createCalls[0][1].p_client_request_id;
    const secondReqId = createCalls[1][1].p_client_request_id;
    expect(typeof firstReqId).toBe("string");
    expect(firstReqId.length).toBeGreaterThan(10);
    expect(secondReqId).toBe(firstReqId);

    // Next sale gets a fresh client_request_id
    fireEvent.click(screen.getByTestId("pos-product-tile-1"));
    fireEvent.click(screen.getByRole("button", { name: /Full Cash/i }));
    fireEvent.click(screen.getByRole("button", { name: "Complete Sale" }));

    await waitFor(() => {
      const nextCalls = mocks.rpc.mock.calls.filter(
        ([fn]) => fn === "create_pos_sale",
      );
      expect(nextCalls).toHaveLength(3);
      expect(nextCalls[2][1].p_client_request_id).not.toBe(firstReqId);
    });
  });

  it("enforces D-05 void rules: Accountant can void only today's open-day bills, while Owner can void older/closed bills", async () => {
    const today = todayIST();
    const olderDate = "2026-01-10";

    const mixedSales = [
      {
        id: 301,
        bill_no: "POS-OPEN-TODAY",
        sale_date: today,
        customer_id: null,
        total: 50,
        paid_amount: 50,
        credit_amount: 0,
        pay_status: "paid",
        voided_at: null,
        voided_on: null,
        voided_by: null,
        void_reason: null,
        client_request_id: null,
        created_by: "user-1",
        created_at: `${today}T09:00:00Z`,
        updated_at: `${today}T09:00:00Z`,
        customers: null,
        pos_sale_items: [
          {
            id: 1,
            sale_id: 301,
            product_id: 1,
            qty: 10,
            unit_price: 5,
            line_total: 50,
            products: { id: 1, name: "Chapathi" },
          },
        ],
        pos_payments: [{ id: 1, sale_id: 301, mode: "cash", amount: 50 }],
      },
      {
        id: 302,
        bill_no: "POS-OLD-CLOSED",
        sale_date: olderDate,
        customer_id: null,
        total: 80,
        paid_amount: 80,
        credit_amount: 0,
        pay_status: "paid",
        voided_at: null,
        voided_on: null,
        voided_by: null,
        void_reason: null,
        client_request_id: null,
        created_by: "user-1",
        created_at: `${olderDate}T09:00:00Z`,
        updated_at: `${olderDate}T09:00:00Z`,
        customers: null,
        pos_sale_items: [
          {
            id: 2,
            sale_id: 302,
            product_id: 2,
            qty: 10,
            unit_price: 8,
            line_total: 80,
            products: { id: 2, name: "Ghee Chapathi" },
          },
        ],
        pos_payments: [{ id: 2, sale_id: 302, mode: "cash", amount: 80 }],
      },
    ];

    // 1. Accountant view
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "acc-1",
        employeeId: 2,
        employeeName: "Accountant User",
        role: "accountant",
        active: true,
      },
    });
    setupSupabaseMocks({
      sales: mixedSales,
      cashClosings: [{ id: 1, closing_date: olderDate }],
    });

    renderPosPage();

    await waitFor(() => {
      expect(screen.getByTestId("pos-bill-row-301")).toBeTruthy();
      expect(screen.getByTestId("pos-bill-row-302")).toBeTruthy();
    });

    const accOpenVoidBtn = within(
      screen.getByTestId("pos-bill-row-301"),
    ).getByRole("button", { name: /Void POS-OPEN-TODAY/i }) as HTMLButtonElement;
    const accOldVoidBtn = within(
      screen.getByTestId("pos-bill-row-302"),
    ).getByRole("button", { name: /Void POS-OLD-CLOSED/i }) as HTMLButtonElement;

    expect(accOpenVoidBtn.disabled).toBe(false);
    expect(accOldVoidBtn.disabled).toBe(true);

    cleanup();

    // 2. Owner view: can void older/closed bill with mandatory reason
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "owner-1",
        employeeId: 1,
        employeeName: "Owner User",
        role: "owner",
        active: true,
      },
    });
    setupSupabaseMocks({
      sales: mixedSales,
      cashClosings: [{ id: 1, closing_date: olderDate }],
    });

    renderPosPage();

    await waitFor(() => {
      expect(screen.getByTestId("pos-bill-row-302")).toBeTruthy();
    });

    const ownerOldVoidBtn = within(
      screen.getByTestId("pos-bill-row-302"),
    ).getByRole("button", { name: /Void POS-OLD-CLOSED/i }) as HTMLButtonElement;
    expect(ownerOldVoidBtn.disabled).toBe(false);

    fireEvent.click(ownerOldVoidBtn);

    // Mandatory reason check
    fireEvent.click(screen.getByRole("button", { name: "Confirm Void" }));
    await waitFor(() => {
      expect(screen.getByText(/Void reason is mandatory/i)).toBeTruthy();
    });
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "void_pos_sale",
      expect.anything(),
    );

    fireEvent.change(screen.getByLabelText("Void Reason *"), {
      target: { value: "Customer returned spoiled pack" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm Void" }));

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith("void_pos_sale", {
        p_sale_id: 302,
        p_reason: "Customer returned spoiled pack",
      });
    });

    cleanup();

    // 3. Accountant cannot void even today's bill once today's cash closing is recorded
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "acc-1",
        employeeId: 2,
        employeeName: "Accountant User",
        role: "accountant",
        active: true,
      },
    });
    setupSupabaseMocks({
      sales: [mixedSales[0]],
      cashClosings: [{ id: 2, closing_date: today }],
    });

    renderPosPage();

    await waitFor(() => {
      expect(screen.getByTestId("pos-day-closed-banner")).toBeTruthy();
      expect(screen.getByTestId("pos-bill-row-301")).toBeTruthy();
    });

    const accClosedTodayVoidBtn = within(
      screen.getByTestId("pos-bill-row-301"),
    ).getByRole("button", { name: /Void POS-OPEN-TODAY/i }) as HTMLButtonElement;
    expect(accClosedTodayVoidBtn.disabled).toBe(true);
  });
});
