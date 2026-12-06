// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StockAdjustDialog } from "./StockAdjustDialog";
import type { RawMaterialStockRow } from "./api";

afterEach(() => {
  cleanup();
});

const MATERIALS: RawMaterialStockRow[] = [
  {
    material_id: 10,
    name: "Wheat Flour",
    unit: "kg",
    reorder_level: 50,
    active: true,
    stock_qty: 100,
  },
];

describe("StockAdjustDialog", () => {
  it("blocks submission when reason is empty or whitespace-only and validates non-zero qty", async () => {
    const onSubmitValues = vi.fn().mockResolvedValue(undefined);

    render(
      <StockAdjustDialog
        open
        onClose={vi.fn()}
        materials={MATERIALS}
        initialMaterialId={10}
        onSubmitValues={onSubmitValues}
      />,
    );

    fireEvent.change(screen.getByLabelText("Adjustment Quantity *"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("Reason *"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record Adjustment" }));

    await waitFor(() => {
      expect(
        screen.getByText("Adjustment quantity cannot be zero"),
      ).toBeTruthy();
      expect(
        screen.getByText("Reason is mandatory for stock adjustments"),
      ).toBeTruthy();
    });
    expect(onSubmitValues).not.toHaveBeenCalled();
  });

  it("submits signed adjustment with mandatory reason and stable idempotency UUID", async () => {
    const onSubmitValues = vi.fn().mockResolvedValue(undefined);

    render(
      <StockAdjustDialog
        open
        onClose={vi.fn()}
        materials={MATERIALS}
        initialMaterialId={10}
        onSubmitValues={onSubmitValues}
      />,
    );

    fireEvent.change(screen.getByLabelText("Adjustment Quantity *"), {
      target: { value: "-2.5" },
    });
    fireEvent.change(screen.getByLabelText("Reason *"), {
      target: { value: "  Damaged bag  " },
    });

    const submitButton = screen.getByRole("button", {
      name: "Record Adjustment",
    });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(onSubmitValues).toHaveBeenCalledTimes(2);
    });

    expect(onSubmitValues.mock.calls[0][0]).toEqual({
      material_id: 10,
      qty: -2.5,
      reason: "Damaged bag",
    });
    expect(onSubmitValues.mock.calls[0][1]).toBe(
      onSubmitValues.mock.calls[1][1],
    );
  });
});
