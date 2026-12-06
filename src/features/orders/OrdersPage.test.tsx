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
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/Toast";
import { formatINR } from "../../lib/format";
import { DailyOrderSummaryPage } from "./DailyOrderSummaryPage";
import { OrderDetailPage } from "./OrderDetailPage";
import { OrdersPage } from "./OrdersPage";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  exportExcel: vi.fn(),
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

vi.mock("../../lib/excel", () => ({
  exportDailyOrderSummaryExcel: mocks.exportExcel,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithProviders(ui: ReactNode, initialEntry = "/orders") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/orders" element={ui} />
            <Route path="/orders/:id" element={ui} />
            <Route path="/orders/summary" element={ui} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function makeOrderFixture(overrides?: {
  id?: number;
  status?: "New" | "Pending" | "Delivered" | "Cancelled";
  cancel_reason?: string | null;
}) {
  return {
    id: overrides?.id ?? 42,
    customer_id: 10,
    order_date: "2026-12-06",
    delivery_date: "2026-12-07",
    route_id: 1,
    status: overrides?.status ?? "New",
    cancel_reason: overrides?.cancel_reason ?? null,
    notes: "Early morning",
    created_at: "2026-12-06T06:00:00Z",
    updated_at: "2026-12-06T06:00:00Z",
    customers: {
      id: 10,
      name: "Hotel Sagar",
      contact: "9876543210",
      route_id: 1,
      credit_limit: 5000,
      active: true,
    },
    routes: {
      id: 1,
      name: "North Route",
    },
  };
}

function setupSupabaseMocks(options?: {
  order?: ReturnType<typeof makeOrderFixture>;
  confirmedDeliveryLine?: boolean;
  dailySummaryRows?: Array<{
    delivery_date: string;
    route_id: number | null;
    route_name: string | null;
    product_id: number;
    product_name: string;
    total_qty: number;
  }>;
}) {
  const order = options?.order ?? makeOrderFixture();
  const orderItems = [
    {
      id: 501,
      order_id: order.id,
      product_id: 100,
      qty: 100,
      unit_price: 4.5,
      created_at: "2026-12-06T06:00:00Z",
      updated_at: "2026-12-06T06:00:00Z",
      products: { id: 100, name: "Chapathi", price: 5.0, active: true },
      delivery_items: options?.confirmedDeliveryLine
        ? {
            id: 701,
            confirmed_at: "2026-12-07T07:00:00Z",
            delivered: 95,
            returned: 5,
            reason: "Damaged",
            over_delivered: false,
          }
        : null,
    },
  ];

  mocks.from.mockImplementation((table: string) => {
    if (table === "orders") {
      return {
        select: vi.fn().mockImplementation(() => {
          const chain = {
            order: vi.fn(),
            eq: vi.fn(),
            single: vi.fn().mockResolvedValue({ data: order, error: null }),
          };
          chain.order.mockReturnValue(chain);
          chain.eq.mockReturnValue(chain);
          // When awaited directly via .order().order() in listOrders
          return Object.assign(Promise.resolve({ data: [order], error: null }), {
            ...chain,
            order: vi.fn().mockReturnValue(
              Object.assign(Promise.resolve({ data: [order], error: null }), {
                order: vi.fn().mockReturnValue(
                  Object.assign(Promise.resolve({ data: [order], error: null }), {
                    eq: chain.eq,
                  }),
                ),
                eq: chain.eq,
              }),
            ),
          });
        }),
      };
    }

    if (table === "order_items") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: orderItems, error: null }),
          }),
        }),
      };
    }

    if (table === "v_order_value") {
      const valueRow = {
        order_id: order.id,
        customer_id: order.customer_id,
        status: order.status,
        ordered_value: 450,
        effective_value: order.status === "Cancelled" ? 0 : 450,
      };
      return {
        select: vi.fn().mockReturnValue(
          Object.assign(Promise.resolve({ data: [valueRow], error: null }), {
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi
                .fn()
                .mockResolvedValue({ data: valueRow, error: null }),
            }),
          }),
        ),
      };
    }

    if (table === "order_templates") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      };
    }

    if (table === "v_daily_order_summary") {
      const rows = options?.dailySummaryRows ?? [];
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: rows, error: null }),
            }),
          }),
        }),
      };
    }

    if (table === "customers") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [order.customers],
            error: null,
          }),
        }),
      };
    }

    if (table === "routes") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: 1,
                name: "North Route",
                active: true,
                created_at: "2026-12-01T00:00:00Z",
                updated_at: "2026-12-01T00:00:00Z",
              },
            ],
            error: null,
          }),
        }),
      };
    }

    if (table === "products") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: 100,
                name: "Chapathi",
                price: 5.0,
                recyclable: true,
                shelf_life_days: 2,
                active: true,
                created_at: "2026-12-01T00:00:00Z",
                updated_at: "2026-12-01T00:00:00Z",
              },
            ],
            error: null,
          }),
        }),
      };
    }

    if (table === "customer_prices") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      };
    }

    throw new Error(`Unexpected table queried: ${table}`);
  });
}

describe("OrdersPage & OrderDetailPage role and D-02 rules", () => {
  it("keeps Accountant strictly read-only on OrdersPage and OrderDetailPage", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "acc-1",
        employeeId: 2,
        employeeName: "Accountant User",
        role: "accountant",
        active: true,
      },
    });
    setupSupabaseMocks({ order: makeOrderFixture({ status: "New" }) });

    renderWithProviders(<OrdersPage />, "/orders");

    await waitFor(() => {
      expect(screen.getByText("#42")).toBeTruthy();
    });

    expect(screen.queryByRole("button", { name: /New Order/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Repeat/i })).toBeNull();
    expect(
      screen.getByRole("link", { name: /Daily Order Summary/i }),
    ).toBeTruthy();

    cleanup();

    renderWithProviders(<OrderDetailPage />, "/orders/42");

    await waitFor(() => {
      expect(screen.getByText("Order #42")).toBeTruthy();
    });

    expect(screen.getByText("Read-only access")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Edit Order/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Cancel Order/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Repeat Order/i })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Save as Template/i }),
    ).toBeNull();
  });

  it("shows Edit & Cancel on Pending unconfirmed order and displays plan_warning when edit_order returns it", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "sales-1",
        employeeId: 3,
        employeeName: "Sales User",
        role: "sales",
        active: true,
      },
    });
    mocks.rpc.mockResolvedValue({
      data: { order_id: 42, plan_warning: true },
      error: null,
    });
    setupSupabaseMocks({
      order: makeOrderFixture({ status: "Pending" }),
      confirmedDeliveryLine: false,
    });

    renderWithProviders(<OrderDetailPage />, "/orders/42");

    await waitFor(() => {
      expect(screen.getByTestId("order-pending-banner")).toBeTruthy();
    });

    expect(screen.getByTestId("order-effective-value").textContent).toBe(
      formatINR(450),
    );
    expect(screen.getByRole("button", { name: /Edit Order/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Cancel Order/i })).toBeTruthy();

    // Open Edit Order, change qty, and save -> shows plan_warning banner
    fireEvent.click(screen.getByRole("button", { name: /Edit Order/i }));
    fireEvent.change(
      document.getElementById("order-item-qty-0") as HTMLInputElement,
      { target: { value: "120" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith(
        "edit_order",
        expect.objectContaining({
          p_order_id: 42,
          p_items: [{ product_id: 100, qty: 120 }],
        }),
      );
      expect(screen.getByTestId("order-plan-warning")).toBeTruthy();
    });
  });

  it("blocks Edit & Cancel on Pending order once a delivery line is confirmed (D-02)", async () => {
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
      order: makeOrderFixture({ status: "Pending" }),
      confirmedDeliveryLine: true,
    });

    renderWithProviders(<OrderDetailPage />, "/orders/42");

    await waitFor(() => {
      expect(screen.getByTestId("order-locked-banner")).toBeTruthy();
    });

    expect(screen.queryByRole("button", { name: /Edit Order/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Cancel Order/i })).toBeNull();
    // Repeat Order remains available
    expect(screen.getByRole("button", { name: /Repeat Order/i })).toBeTruthy();
  });

  it("renders DailyOrderSummaryPage by product and by route and exports Excel", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "owner-1",
        employeeId: 1,
        employeeName: "Owner User",
        role: "owner",
        active: true,
      },
    });
    mocks.exportExcel.mockResolvedValue(undefined);
    setupSupabaseMocks({
      dailySummaryRows: [
        {
          delivery_date: "2026-12-07",
          route_id: 1,
          route_name: "North Route",
          product_id: 100,
          product_name: "Chapathi",
          total_qty: 200,
        },
        {
          delivery_date: "2026-12-07",
          route_id: 2,
          route_name: "South Route",
          product_id: 100,
          product_name: "Chapathi",
          total_qty: 150,
        },
      ],
    });

    renderWithProviders(<DailyOrderSummaryPage />, "/orders/summary");

    fireEvent.change(screen.getByLabelText("Delivery Date"), {
      target: { value: "2026-12-07" },
    });

    await waitFor(() => {
      expect(screen.getAllByText("350 pcs")).toHaveLength(2);
      expect(screen.getByText("North Route")).toBeTruthy();
      expect(screen.getByText("South Route")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Export Excel/i }));

    await waitFor(() => {
      expect(mocks.exportExcel).toHaveBeenCalledWith({
        deliveryDate: "2026-12-07",
        byProduct: [{ productName: "Chapathi", totalQty: 350 }],
        byRoute: [
          { routeName: "North Route", productName: "Chapathi", totalQty: 200 },
          { routeName: "South Route", productName: "Chapathi", totalQty: 150 },
        ],
      });
    });
  });
});
