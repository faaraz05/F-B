// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProductFormDialog } from "./ProductFormDialog";
import type { ProductRow } from "./api";

afterEach(() => {
  cleanup();
});

const SAMPLE_PRODUCT: ProductRow = {
  id: 1,
  name: "Chapathi",
  price: 5,
  shelf_life_days: 2,
  recyclable: true,
  active: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

describe("ProductFormDialog", () => {
  it("shows validation errors when submitting empty name, negative price, or invalid shelf life", async () => {
    const onSubmitValues = vi.fn().mockResolvedValue(undefined);

    render(
      <ProductFormDialog
        open
        onClose={vi.fn()}
        onSubmitValues={onSubmitValues}
      />,
    );

    fireEvent.change(screen.getByLabelText("Price per Piece (INR) *"), {
      target: { value: "-5" },
    });
    fireEvent.change(screen.getByLabelText("Shelf Life (Days) *"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Product" }));

    await waitFor(() => {
      expect(screen.getByText("Product name is required")).toBeTruthy();
      expect(screen.getByText("Price cannot be negative")).toBeTruthy();
      expect(
        screen.getByText("Shelf life must be greater than 0"),
      ).toBeTruthy();
    });
    expect(onSubmitValues).not.toHaveBeenCalled();
  });

  it("submits valid new product values with piece-only semantics", async () => {
    const onSubmitValues = vi.fn().mockResolvedValue(undefined);

    render(
      <ProductFormDialog
        open
        onClose={vi.fn()}
        onSubmitValues={onSubmitValues}
      />,
    );

    expect(
      screen.getByText("Sold by piece count only (no pack sizes)."),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Product Name *"), {
      target: { value: "Ghee Chapathi" },
    });
    fireEvent.change(screen.getByLabelText("Price per Piece (INR) *"), {
      target: { value: "7.5" },
    });
    fireEvent.change(screen.getByLabelText("Shelf Life (Days) *"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByLabelText(/Recyclable/i));
    fireEvent.click(screen.getByRole("button", { name: "Create Product" }));

    await waitFor(() => {
      expect(onSubmitValues).toHaveBeenCalledTimes(1);
    });

    expect(onSubmitValues.mock.calls[0][0]).toEqual({
      name: "Ghee Chapathi",
      price: 7.5,
      shelf_life_days: 3,
      recyclable: true,
      active: true,
    });
  });

  it("populates existing product fields when editing", async () => {
    const onSubmitValues = vi.fn().mockResolvedValue(undefined);

    render(
      <ProductFormDialog
        open
        onClose={vi.fn()}
        product={SAMPLE_PRODUCT}
        onSubmitValues={onSubmitValues}
      />,
    );

    expect(
      (screen.getByLabelText("Product Name *") as HTMLInputElement).value,
    ).toBe("Chapathi");
    expect(
      (screen.getByLabelText("Price per Piece (INR) *") as HTMLInputElement)
        .value,
    ).toBe("5");
    expect(
      (screen.getByLabelText("Shelf Life (Days) *") as HTMLInputElement).value,
    ).toBe("2");

    fireEvent.change(screen.getByLabelText("Product Name *"), {
      target: { value: "Wheat Chapathi" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(onSubmitValues).toHaveBeenCalledTimes(1);
    });

    expect(onSubmitValues.mock.calls[0][0]).toEqual({
      name: "Wheat Chapathi",
      price: 5,
      shelf_life_days: 2,
      recyclable: true,
      active: true,
    });
  });
});
