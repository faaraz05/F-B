// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerFormDialog } from "./CustomerFormDialog";
import type { RouteRow } from "./api";

afterEach(() => {
  cleanup();
});

const ROUTES: RouteRow[] = [
  {
    id: 1,
    name: "North Route",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

describe("CustomerFormDialog", () => {
  it("shows validation errors when submitting empty name or invalid GSTIN", async () => {
    const onSubmitValues = vi.fn().mockResolvedValue(undefined);

    render(
      <CustomerFormDialog
        open
        onClose={vi.fn()}
        routes={ROUTES}
        canManageRoutes
        onSubmitValues={onSubmitValues}
        onCreateRoute={vi.fn()}
        onUpdateRoute={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("GST Number"), {
      target: { value: "BADGST123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Customer" }));

    await waitFor(() => {
      expect(screen.getByText("Customer name is required")).toBeTruthy();
      expect(
        screen.getByText(
          "Enter a valid 15-character GSTIN (e.g. 32AABCU9603R1ZM)",
        ),
      ).toBeTruthy();
    });
    expect(onSubmitValues).not.toHaveBeenCalled();
  });

  it("allows inline route creation and submits valid customer payload", async () => {
    const onSubmitValues = vi.fn().mockResolvedValue(undefined);
    const onCreateRoute = vi.fn().mockResolvedValue({
      id: 2,
      name: "South Route",
      active: true,
      created_at: "2026-12-06T00:00:00Z",
      updated_at: "2026-12-06T00:00:00Z",
    } satisfies RouteRow);

    render(
      <CustomerFormDialog
        open
        onClose={vi.fn()}
        routes={ROUTES}
        canManageRoutes
        onSubmitValues={onSubmitValues}
        onCreateRoute={onCreateRoute}
        onUpdateRoute={vi.fn()}
      />,
    );

    // Inline route creation
    fireEvent.click(screen.getByRole("button", { name: /New route/i }));
    fireEvent.change(screen.getByLabelText("Route name"), {
      target: { value: "South Route" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(onCreateRoute).toHaveBeenCalledWith({ name: "South Route" });
    });

    // Fill customer fields
    fireEvent.change(screen.getByLabelText("Name *"), {
      target: { value: "Hotel Sagar" },
    });
    fireEvent.change(screen.getByLabelText("Type *"), {
      target: { value: "hotel" },
    });
    fireEvent.change(screen.getByLabelText("GST Number"), {
      target: { value: "32aabcu9603r1zm" },
    });
    fireEvent.change(screen.getByLabelText("Credit Limit (INR)"), {
      target: { value: "25000" },
    });
    fireEvent.change(screen.getByLabelText("Opening Balance (INR)"), {
      target: { value: "1500" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Create Customer" }));

    await waitFor(() => {
      expect(onSubmitValues).toHaveBeenCalledTimes(1);
    });

    expect(onSubmitValues.mock.calls[0][0]).toMatchObject({
      name: "Hotel Sagar",
      type: "hotel",
      route_id: 2,
      gst_no: "32AABCU9603R1ZM",
      credit_limit: 25000,
      opening_bal: 1500,
    });
  });

  it("hides inline route creation controls when canManageRoutes is false", () => {
    render(
      <CustomerFormDialog
        open
        onClose={vi.fn()}
        routes={ROUTES}
        canManageRoutes={false}
        onSubmitValues={vi.fn()}
        onCreateRoute={vi.fn()}
        onUpdateRoute={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /New route/i })).toBeNull();
  });
});
