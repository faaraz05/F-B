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
import type { UserProfile } from "../../app/auth";
import { ToastProvider } from "../../components/Toast";
import { formatINR, todayIST } from "../../lib/format";
import { DeliveryConfirmPanel } from "./DeliveryConfirmPanel";
import { DeliveryPage } from "./DeliveryPage";
import type { DeliveryStopItem, DeliveryWithItems } from "./api";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn<() => { profile: UserProfile | null }>(),
  listDeliveries: vi.fn(),
  listRoutes: vi.fn(),
  listDrivers: vi.fn(),
  listAssignable: vi.fn(),
  createDelivery: vi.fn(),
  confirmDelivery: vi.fn(),
  supabaseFrom: vi.fn(),
  supabaseRpc: vi.fn(),
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {
    from: mocks.supabaseFrom,
    rpc: mocks.supabaseRpc,
  },
}));

vi.mock("../../app/auth", () => ({
  useAuth: () => mocks.useAuth(),
}));

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return {
    ...actual,
    listDeliveries: (...args: unknown[]) => mocks.listDeliveries(...args),
    listRoutes: (...args: unknown[]) => mocks.listRoutes(...args),
    listDrivers: (...args: unknown[]) => mocks.listDrivers(...args),
    listAssignableOrderItems: (...args: unknown[]) =>
      mocks.listAssignable(...args),
    createDelivery: (...args: unknown[]) => mocks.createDelivery(...args),
    confirmDelivery: (...args: unknown[]) => mocks.confirmDelivery(...args),
  };
});

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

const SAMPLE_ITEMS: DeliveryStopItem[] = [
  {
    delivery_item_id: 501,
    delivery_id: 11,
    order_item_id: 201,
    order_id: 40,
    product_id: 1,
    product_name: "Chapathi",
    recyclable: true,
    ordered_qty: 100,
    unit_price: 5,
    delivered: 0,
    returned: 0,
    reason: null,
    over_delivered: false,
    confirmed_at: null,
    confirmed_by: null,
    customer_id: 7,
    customer_name: "Hotel Malabar",
    customer_contact: "+91 98765 43210",
    delivery_address: "MG Road, Kochi",
    order_route_id: 1,
    order_route_name: "Central Route",
    order_status: "Pending",
    order_notes: null,
    order_delivery_date: "2026-12-06",
  },
  {
    delivery_item_id: 502,
    delivery_id: 11,
    order_item_id: 202,
    order_id: 40,
    product_id: 2,
    product_name: "Appam",
    recyclable: false,
    ordered_qty: 40,
    unit_price: 8,
    delivered: 0,
    returned: 0,
    reason: null,
    over_delivered: false,
    confirmed_at: null,
    confirmed_by: null,
    customer_id: 7,
    customer_name: "Hotel Malabar",
    customer_contact: "+91 98765 43210",
    delivery_address: "MG Road, Kochi",
    order_route_id: 1,
    order_route_name: "Central Route",
    order_status: "Pending",
    order_notes: null,
    order_delivery_date: "2026-12-06",
  },
];

function renderDeliveryPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <DeliveryPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("DeliveryConfirmPanel", () => {
  it("recalculates line and total order value live as quantities change (DEL-3)", () => {
    render(
      <DeliveryConfirmPanel
        deliveryId={11}
        items={SAMPLE_ITEMS}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // Initial total: 100 * 5 + 40 * 8 = 500 + 320 = 820
    expect(screen.getByTestId("recalculated-total-11").textContent).toBe(
      formatINR(820),
    );
    expect(screen.getByTestId("line-value-201").textContent).toBe(
      formatINR(500),
    );

    // Update Chapathi delivered to 80 => 80 * 5 + 40 * 8 = 400 + 320 = 720
    fireEvent.change(screen.getByLabelText("Delivered Qty (Chapathi)"), {
      target: { value: "80" },
    });

    expect(screen.getByTestId("line-value-201").textContent).toBe(
      formatINR(400),
    );
    expect(screen.getByTestId("recalculated-total-11").textContent).toBe(
      formatINR(720),
    );

    // Tap + stepper on Appam => 41 * 8 = 328; total = 400 + 328 = 728
    fireEvent.click(screen.getByLabelText("Increase delivered Appam"));

    expect(screen.getByTestId("line-value-202").textContent).toBe(
      formatINR(328),
    );
    expect(screen.getByTestId("recalculated-total-11").textContent).toBe(
      formatINR(728),
    );
  });

  it("requires explicit over-delivery confirmation flag when delivered exceeds ordered_qty (D-06)", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <DeliveryConfirmPanel
        deliveryId={11}
        items={[SAMPLE_ITEMS[0]]}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.change(screen.getByLabelText("Delivered Qty (Chapathi)"), {
      target: { value: "105" },
    });

    expect(screen.getByText("Over-delivered")).toBeTruthy();

    // Submit without checking explicit over-delivery confirmation
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delivery" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Confirm over-delivery when delivered + returned exceeds ordered quantity",
        ),
      ).toBeTruthy();
    });
    expect(onConfirm).not.toHaveBeenCalled();

    // Check explicit over-delivery checkbox and resubmit
    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delivery" }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      delivery_id: 11,
      lines: [
        {
          delivery_item_id: 501,
          order_item_id: 201,
          delivered: 105,
          returned: 0,
          over_delivered: true,
        },
      ],
    });
  });

  it("disables button while saving and reuses the same client_request_id on retry after network error", async () => {
    let rejectFirst!: (err: Error) => void;
    const firstAttemptPromise = new Promise<void>((_resolve, reject) => {
      rejectFirst = reject;
    });

    const onConfirm = vi
      .fn()
      .mockReturnValueOnce(firstAttemptPromise)
      .mockResolvedValueOnce(undefined);

    render(
      <DeliveryConfirmPanel
        deliveryId={11}
        items={[SAMPLE_ITEMS[0]]}
        onConfirm={onConfirm}
      />,
    );

    const confirmBtn = screen.getByRole("button", { name: "Confirm Delivery" });
    fireEvent.click(confirmBtn);

    // Button is disabled while saving
    await waitFor(() => {
      expect(
        (screen.getByRole("button", { name: "Confirming..." }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    // Simulate network failure on first attempt
    rejectFirst(new Error("Network request failed"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(screen.getByText("Network request failed")).toBeTruthy();
    });

    // Retry using the Retry Confirmation button
    fireEvent.click(
      screen.getByRole("button", { name: "Retry Confirmation" }),
    );

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(2);
    });

    const firstReqId = onConfirm.mock.calls[0][0].client_request_id;
    const secondReqId = onConfirm.mock.calls[1][0].client_request_id;

    expect(firstReqId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(secondReqId).toBe(firstReqId);
  });
});

describe("DeliveryPage role isolation and stop cards", () => {
  const SALES_USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const OTHER_SALES_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  const ALL_DELIVERIES: DeliveryWithItems[] = [
    {
      id: 11,
      driver_id: SALES_USER_ID,
      route_id: 1,
      route_name: "Central Route",
      delivered_on: todayIST(),
      status: "Pending",
      client_request_id: null,
      created_at: "2026-12-06T06:00:00Z",
      updated_at: "2026-12-06T06:00:00Z",
      items: SAMPLE_ITEMS,
    },
    {
      id: 12,
      driver_id: OTHER_SALES_ID,
      route_id: 2,
      route_name: "North Route",
      delivered_on: todayIST(),
      status: "Pending",
      client_request_id: null,
      created_at: "2026-12-06T06:00:00Z",
      updated_at: "2026-12-06T06:00:00Z",
      items: [
        {
          ...SAMPLE_ITEMS[0],
          delivery_item_id: 601,
          delivery_id: 12,
          order_item_id: 301,
          order_id: 45,
          customer_id: 99,
          customer_name: "Other Driver Bakery",
          customer_contact: "+91 90000 00000",
          delivery_address: "North Street",
        },
      ],
    },
  ];

  it("shows Sales their own deliveries only, with tel: and Google Maps links", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: SALES_USER_ID,
        employeeId: 3,
        employeeName: "Ravi Kumar",
        role: "sales",
        active: true,
      },
    });
    mocks.listDeliveries.mockResolvedValue(ALL_DELIVERIES);
    mocks.listRoutes.mockResolvedValue([
      {
        id: 1,
        name: "Central Route",
        active: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ]);
    mocks.listDrivers.mockResolvedValue([
      { user_id: SALES_USER_ID, name: "Ravi Kumar", role: "sales", phone: null },
    ]);
    mocks.listAssignable.mockResolvedValue([]);

    renderDeliveryPage();

    await waitFor(() => {
      expect(screen.getByText("Hotel Malabar")).toBeTruthy();
    });

    // Own delivery is visible; other driver's delivery is hidden
    expect(screen.getByText("Delivery #11")).toBeTruthy();
    expect(screen.queryByText("Delivery #12")).toBeNull();
    expect(screen.queryByText("Other Driver Bakery")).toBeNull();

    // Query was called with sales scoping
    expect(mocks.listDeliveries).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "sales",
        currentUserId: SALES_USER_ID,
      }),
    );

    // Clickable tel: and Google Maps links on stop card
    const callLink = screen.getByRole("link", { name: /Call/i });
    expect(callLink.getAttribute("href")).toBe("tel:+919876543210");

    const mapsLink = screen.getByRole("link", { name: /Directions/i });
    expect(mapsLink.getAttribute("href")).toBe(
      "https://maps.google.com/?q=Hotel%20Malabar%2C%20MG%20Road%2C%20Kochi",
    );
  });

  it("shows Owner all drivers' deliveries", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        employeeId: 1,
        employeeName: "Owner Admin",
        role: "owner",
        active: true,
      },
    });
    mocks.listDeliveries.mockResolvedValue(ALL_DELIVERIES);
    mocks.listRoutes.mockResolvedValue([]);
    mocks.listDrivers.mockResolvedValue([
      { user_id: SALES_USER_ID, name: "Ravi Kumar", role: "sales", phone: null },
      { user_id: OTHER_SALES_ID, name: "Suresh Nair", role: "sales", phone: null },
    ]);
    mocks.listAssignable.mockResolvedValue([]);

    renderDeliveryPage();

    await waitFor(() => {
      expect(screen.getByText("Hotel Malabar")).toBeTruthy();
      expect(screen.getByText("Other Driver Bakery")).toBeTruthy();
    });
  });

  it("requires return reason when returned > 0 and accepts quick reason chip", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <DeliveryConfirmPanel
        deliveryId={11}
        items={[SAMPLE_ITEMS[1]]}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.change(screen.getByLabelText("Delivered Qty (Appam)"), {
      target: { value: "35" },
    });
    fireEvent.change(screen.getByLabelText("Returned Qty (Appam)"), {
      target: { value: "5" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirm Delivery" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Reason is required when returned quantity is greater than 0",
        ),
      ).toBeTruthy();
    });
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Damaged" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delivery" }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    expect(onConfirm.mock.calls[0][0].lines[0]).toMatchObject({
      order_item_id: 202,
      delivered: 35,
      returned: 5,
      reason: "Damaged",
    });
  });
});
