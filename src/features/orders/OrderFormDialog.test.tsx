// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatINR } from "../../lib/format";
import { OrderFormDialog } from "./OrderFormDialog";
import type {
  CustomerPriceRow,
  CustomerRow,
  ProductRow,
  RouteRow,
} from "./api";

afterEach(() => {
  cleanup();
});

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROUTES: RouteRow[] = [
  {
    id: 1,
    name: "North Route",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  {
    id: 2,
    name: "South Route",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const CUSTOMERS: CustomerRow[] = [
  {
    id: 10,
    name: "Hotel Sagar",
    type: "hotel",
    contact: "9876543210",
    delivery_address: "MG Road",
    route_id: 2,
    gst_no: null,
    payment_terms: "Weekly",
    credit_limit: 500,
    opening_bal: 0,
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const PRODUCTS: ProductRow[] = [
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
  {
    id: 101,
    name: "Ghee Chapathi",
    price: 8.0,
    recyclable: false,
    shelf_life_days: 2,
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const CUSTOMER_PRICES: CustomerPriceRow[] = [
  {
    id: 1,
    customer_id: 10,
    product_id: 100,
    price: 4.5,
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

describe("OrderFormDialog", () => {
  it("validates required customer, piece counts, and duplicate products", async () => {
    const onCreateOrder = vi.fn().mockResolvedValue(undefined);

    render(
      <OrderFormDialog
        open
        onClose={vi.fn()}
        customers={CUSTOMERS}
        routes={ROUTES}
        products={PRODUCTS}
        customerPrices={[]}
        onCreateOrder={onCreateOrder}
      />,
    );

    fireEvent.change(
      document.getElementById("order-item-qty-0") as HTMLInputElement,
      { target: { value: "0" } },
    );

    // Add duplicate product row
    fireEvent.click(screen.getByRole("button", { name: /Add Product/i }));
    fireEvent.change(
      document.getElementById("order-item-product-1") as HTMLSelectElement,
      { target: { value: "100" } },
    );

    fireEvent.click(screen.getByRole("button", { name: "Create Order" }));

    await waitFor(() => {
      expect(screen.getByText("Select a customer")).toBeTruthy();
      expect(
        screen.getByText("Piece count must be greater than zero"),
      ).toBeTruthy();
      expect(
        screen.getByText("Each product can only appear once per order"),
      ).toBeTruthy();
    });
    expect(onCreateOrder).not.toHaveBeenCalled();
  });

  it("defaults customer-specific vs standard prices, computes live total, and shows soft credit limit warning", async () => {
    render(
      <OrderFormDialog
        open
        onClose={vi.fn()}
        customers={CUSTOMERS}
        routes={ROUTES}
        products={PRODUCTS}
        customerPrices={CUSTOMER_PRICES}
        onCreateOrder={vi.fn()}
      />,
    );

    // Select customer -> defaults route_id to 2 (South Route)
    fireEvent.change(
      document.getElementById("order-customer") as HTMLSelectElement,
      { target: { value: "10" } },
    );

    expect(
      (document.getElementById("order-route") as HTMLSelectElement).value,
    ).toBe("2");

    // Item 0: Chapathi (id 100) has customer price 4.50 * 100 = 450.00
    fireEvent.change(
      document.getElementById("order-item-qty-0") as HTMLInputElement,
      { target: { value: "100" } },
    );

    // Item 1: Ghee Chapathi (id 101) falls back to standard price 8.00 * 20 = 160.00
    fireEvent.click(screen.getByRole("button", { name: /Add Product/i }));
    fireEvent.change(
      document.getElementById("order-item-product-1") as HTMLSelectElement,
      { target: { value: "101" } },
    );
    fireEvent.change(
      document.getElementById("order-item-qty-1") as HTMLInputElement,
      { target: { value: "20" } },
    );

    await waitFor(() => {
      expect(screen.getByTestId("order-item-price-0").textContent).toBe(
        formatINR(4.5),
      );
      expect(screen.getByTestId("order-item-price-source-0").textContent).toBe(
        "Customer price",
      );
      expect(screen.getByTestId("order-item-price-1").textContent).toBe(
        formatINR(8),
      );
      expect(screen.getByTestId("order-item-price-source-1").textContent).toBe(
        "Standard price",
      );
      // Total = 450 + 160 = 610 (exceeds 500 credit limit)
      expect(screen.getByTestId("order-live-total").textContent).toBe(
        formatINR(610),
      );
      expect(screen.getByTestId("credit-limit-warning")).toBeTruthy();
    });
  });

  it("reuses the same client_request_id UUID on retry and generates a new UUID on reopen", async () => {
    const onCreateOrder = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network timeout"))
      .mockResolvedValue(undefined);

    const { rerender } = render(
      <OrderFormDialog
        open
        onClose={vi.fn()}
        customers={CUSTOMERS}
        routes={ROUTES}
        products={PRODUCTS}
        customerPrices={CUSTOMER_PRICES}
        onCreateOrder={onCreateOrder}
      />,
    );

    fireEvent.change(
      document.getElementById("order-customer") as HTMLSelectElement,
      { target: { value: "10" } },
    );
    fireEvent.change(
      document.getElementById("order-delivery-date") as HTMLInputElement,
      { target: { value: "2026-12-07" } },
    );
    fireEvent.change(
      document.getElementById("order-item-qty-0") as HTMLInputElement,
      { target: { value: "50" } },
    );

    const submitButton = screen.getByRole("button", { name: "Create Order" });

    fireEvent.click(submitButton);
    await waitFor(() => {
      expect(onCreateOrder).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Network timeout")).toBeTruthy();
    });

    // Retry submit -> same client_request_id UUID
    fireEvent.click(submitButton);
    await waitFor(() => {
      expect(onCreateOrder).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("Network timeout")).toBeNull();
    });

    const firstKey = onCreateOrder.mock.calls[0][1] as string;
    const secondKey = onCreateOrder.mock.calls[1][1] as string;
    expect(firstKey).toMatch(UUID_REGEX);
    expect(secondKey).toBe(firstKey);

    // Close and reopen -> fresh UUID
    rerender(
      <OrderFormDialog
        open={false}
        onClose={vi.fn()}
        customers={CUSTOMERS}
        routes={ROUTES}
        products={PRODUCTS}
        customerPrices={CUSTOMER_PRICES}
        onCreateOrder={onCreateOrder}
      />,
    );
    rerender(
      <OrderFormDialog
        open
        onClose={vi.fn()}
        customers={CUSTOMERS}
        routes={ROUTES}
        products={PRODUCTS}
        customerPrices={CUSTOMER_PRICES}
        onCreateOrder={onCreateOrder}
      />,
    );

    fireEvent.change(
      document.getElementById("order-customer") as HTMLSelectElement,
      { target: { value: "10" } },
    );
    fireEvent.change(
      document.getElementById("order-item-qty-0") as HTMLInputElement,
      { target: { value: "25" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Create Order" }));

    await waitFor(() => {
      expect(onCreateOrder).toHaveBeenCalledTimes(3);
    });

    const thirdKey = onCreateOrder.mock.calls[2][1] as string;
    expect(thirdKey).toMatch(UUID_REGEX);
    expect(thirdKey).not.toBe(firstKey);
  });
});
