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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/Toast";
import { AdminImportPage } from "./AdminImportPage";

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
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
}

function mockRoutesQuery(routes: Array<{ id: number; name: string; active: boolean }>) {
  mocks.from.mockImplementation((table: string) => {
    if (table === "routes") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({ data: routes, error: null }),
        }),
      };
    }
    throw new Error(`Unexpected table query: ${table}`);
  });
}

async function createWorkbookFile(
  filename: string,
  sheets: Record<string, (string | number | boolean)[][]>,
): Promise<File> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  const bytes = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  const file = new File([bytes], filename, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  Object.defineProperty(file, "arrayBuffer", {
    value: async () => bytes,
  });
  return file;
}

describe("AdminImportPage", () => {
  beforeEach(() => {
    mockRoutesQuery([{ id: 1, name: "North Route", active: true }]);
  });

  it("refuses non-owner users cleanly on the UI", () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "u-acc",
        employeeId: 2,
        employeeName: "Accountant User",
        role: "accountant",
        active: true,
      },
    });

    renderWithProviders(<AdminImportPage />);

    expect(screen.getByText("Owner Access Required")).toBeTruthy();
    expect(
      screen.getByText(
        /Only the business owner can run the one-time Excel master data import/i,
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Confirm Import")).toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("validates clean workbook, passes p_mode and unique p_client_request_id per sheet, and shows summary counts", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "u-owner",
        employeeId: 1,
        employeeName: "Owner User",
        role: "owner",
        active: true,
      },
    });

    mocks.rpc.mockImplementation(async (rpcName: string, args: { p_mode: string }) => {
      const sheetName = rpcName.replace("import_", "");
      return {
        data: {
          batch_id: 10,
          sheet_name: sheetName,
          mode: args.p_mode,
          inserted: args.p_mode === "skip" ? 1 : 0,
          updated: args.p_mode === "update" ? 1 : 0,
          skipped: 0,
        },
        error: null,
      };
    });

    renderWithProviders(<AdminImportPage />);

    await waitFor(() => {
      expect(screen.getByText("One-Time Excel Import")).toBeTruthy();
    });

    const cleanFile = await createWorkbookFile("clean.xlsx", {
      Customers: [
        ["name", "type", "contact", "route_name", "credit_limit", "opening_bal"],
        ["Malabar Bakery", "retailer", "9876543210", "North Route", 10000, 500],
      ],
      Products: [
        ["name", "shelf_life_days", "recyclable", "price"],
        ["Chapathi", 2, true, 6],
      ],
    });

    const input = document.getElementById(
      "import-workbook-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [cleanFile] } });

    await waitFor(() => {
      expect(screen.getByText("Ready to import")).toBeTruthy();
    });

    const confirmButton = screen.getByRole("button", {
      name: "Confirm Import",
    }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(false);

    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledTimes(2);
    });

    const firstCall = mocks.rpc.mock.calls[0];
    const secondCall = mocks.rpc.mock.calls[1];
    expect(firstCall[0]).toBe("import_customers");
    expect(firstCall[1].p_mode).toBe("skip");
    expect(firstCall[1].p_client_request_id).toMatch(/^[0-9a-f-]{36}$/i);

    expect(secondCall[0]).toBe("import_products");
    expect(secondCall[1].p_mode).toBe("skip");
    expect(secondCall[1].p_client_request_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(secondCall[1].p_client_request_id).not.toBe(
      firstCall[1].p_client_request_id,
    );

    await waitFor(() => {
      expect(screen.getByText("Import Summary")).toBeTruthy();
    });

    // Switch mode to 'update' and re-import; verify p_mode & fresh UUIDs
    const modeSelect = screen.getByLabelText(
      /Existing-Record Mode/i,
    ) as HTMLSelectElement;
    fireEvent.change(modeSelect, { target: { value: "update" } });

    fireEvent.click(screen.getByRole("button", { name: "Confirm Import" }));

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledTimes(4);
    });

    const thirdCall = mocks.rpc.mock.calls[2];
    expect(thirdCall[0]).toBe("import_customers");
    expect(thirdCall[1].p_mode).toBe("update");
    expect(thirdCall[1].p_client_request_id).not.toBe(
      firstCall[1].p_client_request_id,
    );
  });

  it("disables Confirm Import when 5 deliberate errors exist and shows error report download", async () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: "u-owner",
        employeeId: 1,
        employeeName: "Owner User",
        role: "owner",
        active: true,
      },
    });

    renderWithProviders(<AdminImportPage />);

    await waitFor(() => {
      expect(screen.getByText("One-Time Excel Import")).toBeTruthy();
    });

    const errorFile = await createWorkbookFile("errors.xlsx", {
      Customers: [
        [
          "name",
          "type",
          "contact",
          "route_name",
          "gst_no",
          "credit_limit",
          "opening_bal",
        ],
        ["Bad Route Cust", "retailer", "9000000001", "Unknown Route", "", 0, 0],
        ["Bad Num Cust", "hotel", "9000000002", "North Route", "", "abc", 0],
        [
          "Bad Type Cust",
          "invalidtype",
          "9000000003",
          "North Route",
          "",
          100,
          0,
        ],
      ],
      Products: [
        ["name", "shelf_life_days", "recyclable", "price"],
        ["Chapathi", 2, true, 6],
        ["Chapathi", 2, true, 6],
      ],
      Suppliers: [
        ["name", "phone", "gst_no", "address"],
        ["Bad GST Supplier", "9000000004", "BADGST", "Kochi"],
      ],
    });

    const input = document.getElementById(
      "import-workbook-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [errorFile] } });

    await waitFor(() => {
      expect(screen.getByText("Fix errors before importing")).toBeTruthy();
    });

    expect(screen.getByText("Validation Issues (5)")).toBeTruthy();
    const confirmButton = screen.getByRole("button", {
      name: "Confirm Import",
    }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);
    expect(
      screen.getByRole("button", { name: "Download Error Report" }),
    ).toBeTruthy();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
