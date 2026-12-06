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
import { PurchaseEntryDialog } from "./PurchaseEntryDialog";
import type { RawMaterialStockRow, SupplierRow } from "./api";

afterEach(() => {
  cleanup();
});

const SUPPLIERS: SupplierRow[] = [
  {
    id: 1,
    name: "Kerala Agro Mills",
    phone: "9876543210",
    gst_no: "32AABCU9603R1ZM",
    address: "Kochi",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const MATERIALS: RawMaterialStockRow[] = [
  {
    material_id: 10,
    name: "Wheat Flour",
    unit: "kg",
    reorder_level: 50,
    active: true,
    stock_qty: 100,
  },
  {
    material_id: 11,
    name: "Ghee",
    unit: "L",
    reorder_level: 10,
    active: true,
    stock_qty: 12,
  },
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("PurchaseEntryDialog", () => {
  it("computes live line totals and bill total as items change", async () => {
    render(
      <PurchaseEntryDialog
        open
        onClose={vi.fn()}
        suppliers={SUPPLIERS}
        materials={MATERIALS}
        onSubmitValues={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // Line 1: 10 kg * 45 = 450.00
    fireEvent.change(
      document.getElementById("purchase-item-qty-0") as HTMLInputElement,
      { target: { value: "10" } },
    );
    fireEvent.change(
      document.getElementById("purchase-item-rate-0") as HTMLInputElement,
      { target: { value: "45" } },
    );

    await waitFor(() => {
      expect(screen.getByTestId("line-total-0").textContent).toBe(
        formatINR(450),
      );
      expect(screen.getByTestId("purchase-bill-total").textContent).toBe(
        formatINR(450),
      );
    });

    // Add second line: 2.5 L * 500 = 1250.00 -> bill total = 1700.00
    fireEvent.click(screen.getByRole("button", { name: /Add Item/i }));

    fireEvent.change(
      document.getElementById("purchase-item-material-1") as HTMLSelectElement,
      { target: { value: "11" } },
    );
    fireEvent.change(
      document.getElementById("purchase-item-qty-1") as HTMLInputElement,
      { target: { value: "2.5" } },
    );
    fireEvent.change(
      document.getElementById("purchase-item-rate-1") as HTMLInputElement,
      { target: { value: "500" } },
    );

    await waitFor(() => {
      expect(screen.getByTestId("line-total-1").textContent).toBe(
        formatINR(1250),
      );
      expect(screen.getByTestId("purchase-bill-total").textContent).toBe(
        formatINR(1700),
      );
    });
  });

  it("reuses the same client_request_id UUID on double-submit and generates a new one on reopen", async () => {
    const onSubmitValues = vi
      .fn()
      .mockRejectedValueOnce(new Error("Temporary network error"))
      .mockResolvedValue(undefined);

    const { rerender } = render(
      <PurchaseEntryDialog
        open
        onClose={vi.fn()}
        suppliers={SUPPLIERS}
        materials={MATERIALS}
        onSubmitValues={onSubmitValues}
      />,
    );

    fireEvent.change(screen.getByLabelText("Bill Number *"), {
      target: { value: "INV-2026-99" },
    });
    fireEvent.change(screen.getByLabelText("Purchase Date *"), {
      target: { value: "2026-12-06" },
    });
    fireEvent.change(
      document.getElementById("purchase-item-qty-0") as HTMLInputElement,
      { target: { value: "5" } },
    );
    fireEvent.change(
      document.getElementById("purchase-item-rate-0") as HTMLInputElement,
      { target: { value: "42" } },
    );

    const submitButton = screen.getByRole("button", {
      name: "Record Purchase",
    });

    // First submit (fails) and retry / double-submit in same dialog attempt
    fireEvent.click(submitButton);
    await waitFor(() => {
      expect(onSubmitValues).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Temporary network error")).toBeTruthy();
    });

    fireEvent.click(submitButton);
    await waitFor(() => {
      expect(onSubmitValues).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("Temporary network error")).toBeNull();
    });

    const firstKey = onSubmitValues.mock.calls[0][1] as string;
    const secondKey = onSubmitValues.mock.calls[1][1] as string;
    expect(firstKey).toMatch(UUID_REGEX);
    expect(secondKey).toBe(firstKey);

    // Close and reopen dialog -> fresh idempotency key for next purchase
    rerender(
      <PurchaseEntryDialog
        open={false}
        onClose={vi.fn()}
        suppliers={SUPPLIERS}
        materials={MATERIALS}
        onSubmitValues={onSubmitValues}
      />,
    );
    rerender(
      <PurchaseEntryDialog
        open
        onClose={vi.fn()}
        suppliers={SUPPLIERS}
        materials={MATERIALS}
        onSubmitValues={onSubmitValues}
      />,
    );

    fireEvent.change(screen.getByLabelText("Bill Number *"), {
      target: { value: "INV-2026-100" },
    });
    fireEvent.change(
      document.getElementById("purchase-item-qty-0") as HTMLInputElement,
      { target: { value: "3" } },
    );
    fireEvent.change(
      document.getElementById("purchase-item-rate-0") as HTMLInputElement,
      { target: { value: "50" } },
    );

    fireEvent.click(screen.getByRole("button", { name: "Record Purchase" }));
    await waitFor(() => {
      expect(onSubmitValues).toHaveBeenCalledTimes(3);
    });

    const thirdKey = onSubmitValues.mock.calls[2][1] as string;
    expect(thirdKey).toMatch(UUID_REGEX);
    expect(thirdKey).not.toBe(firstKey);
  });
});
