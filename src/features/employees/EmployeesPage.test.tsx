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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/Toast";
import { ActivityLogPage } from "./ActivityLogPage";
import { EmployeesPage } from "./EmployeesPage";
import { getISTDateRangeUTC } from "./api";

const OWNER_UID = "00000000-0000-4000-8000-000000000001";
const OWNER2_UID = "00000000-0000-4000-8000-000000000002";
const SALES_UID = "00000000-0000-4000-8000-000000000003";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  getSession: vi.fn(),
  invoke: vi.fn(),
  from: vi.fn(),
}));

vi.mock("../../app/auth", () => ({
  useAuth: mocks.useAuth,
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
    },
    functions: {
      invoke: mocks.invoke,
    },
    from: mocks.from,
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function createEmployeeFixture(overrides?: {
  employee_id?: number;
  name?: string;
  job_title?: string | null;
  phone?: string | null;
  user_id?: string;
  role?: "owner" | "accountant" | "sales";
  active?: boolean;
}) {
  const id = overrides?.employee_id ?? 1;
  return {
    id,
    name: overrides?.name ?? "Kairali Owner",
    job_title: overrides?.job_title ?? "Owner",
    phone: overrides?.phone ?? "9000000001",
    active: overrides?.active ?? true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    profiles: {
      id: id * 10,
      user_id: overrides?.user_id ?? OWNER_UID,
      employee_id: id,
      role: overrides?.role ?? "owner",
      active: overrides?.active ?? true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  };
}

function mockEmployeesTable(rows: ReturnType<typeof createEmployeeFixture>[]) {
  return {
    select: vi.fn().mockReturnValue({
      order: vi.fn().mockResolvedValue({ data: rows, error: null }),
    }),
  };
}

function mockActivityLogTable(
  rows: Array<{
    id: number;
    user_id: string | null;
    action: string;
    entity: string;
    entity_id: string;
    changes: Record<string, unknown> | null;
    at: string;
    created_at: string;
    updated_at: string;
  }>,
  totalCount = rows.length,
) {
  const chain: {
    select: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    gte: ReturnType<typeof vi.fn>;
    lt: ReturnType<typeof vi.fn>;
    range: ReturnType<typeof vi.fn>;
  } = {
    select: vi.fn(),
    order: vi.fn(),
    eq: vi.fn(),
    gte: vi.fn(),
    lt: vi.fn(),
    range: vi.fn().mockResolvedValue({
      data: rows,
      count: totalCount,
      error: null,
    }),
  };
  chain.select.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.gte.mockReturnValue(chain);
  chain.lt.mockReturnValue(chain);
  return chain;
}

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

beforeEach(() => {
  mocks.useAuth.mockReturnValue({
    profile: {
      userId: OWNER_UID,
      employeeId: 1,
      employeeName: "Kairali Owner",
      role: "owner",
      active: true,
    },
  });
  mocks.getSession.mockResolvedValue({
    data: {
      session: {
        access_token: "owner-session-jwt-token",
      },
    },
    error: null,
  });
  mocks.invoke.mockResolvedValue({
    data: { ok: true, user_id: SALES_UID, role: "sales" },
    error: null,
  });
});

describe("EmployeesPage", () => {
  it("disables deactivate and demote actions for self and for the last active owner", async () => {
    const employees = [
      createEmployeeFixture({
        employee_id: 1,
        name: "Kairali Owner",
        user_id: OWNER_UID,
        role: "owner",
        active: true,
      }),
      createEmployeeFixture({
        employee_id: 2,
        name: "Raju Sales",
        job_title: "Sales & Dispatch",
        phone: "9000000003",
        user_id: SALES_UID,
        role: "sales",
        active: true,
      }),
    ];

    mocks.from.mockImplementation((table: string) => {
      if (table === "employees") return mockEmployeesTable(employees);
      throw new Error(`Unexpected table ${table}`);
    });

    renderWithProviders(<EmployeesPage />);

    await waitFor(() => {
      expect(screen.getByText("Kairali Owner")).toBeTruthy();
    });

    expect(screen.getByText("Last active owner")).toBeTruthy();

    const ownerRow = screen.getByText("Kairali Owner").closest("tr")!;
    const salesRow = screen.getByText("Raju Sales").closest("tr")!;

    const ownerChangeRoleBtn = within(ownerRow).getByRole("button", {
      name: "Change Role",
    }) as HTMLButtonElement;
    const ownerDeactivateBtn = within(ownerRow).getByRole("button", {
      name: "Deactivate",
    }) as HTMLButtonElement;

    expect(ownerChangeRoleBtn.disabled).toBe(true);
    expect(ownerDeactivateBtn.disabled).toBe(true);

    const salesChangeRoleBtn = within(salesRow).getByRole("button", {
      name: "Change Role",
    }) as HTMLButtonElement;
    const salesDeactivateBtn = within(salesRow).getByRole("button", {
      name: "Deactivate",
    }) as HTMLButtonElement;

    expect(salesChangeRoleBtn.disabled).toBe(false);
    expect(salesDeactivateBtn.disabled).toBe(false);
  });

  it("allows deactivating/demoting another active owner when multiple active owners exist, while keeping self disabled", async () => {
    const employees = [
      createEmployeeFixture({
        employee_id: 1,
        name: "Primary Owner",
        user_id: OWNER_UID,
        role: "owner",
        active: true,
      }),
      createEmployeeFixture({
        employee_id: 2,
        name: "Co-Owner",
        user_id: OWNER2_UID,
        role: "owner",
        active: true,
      }),
    ];

    mocks.from.mockImplementation((table: string) => {
      if (table === "employees") return mockEmployeesTable(employees);
      throw new Error(`Unexpected table ${table}`);
    });

    renderWithProviders(<EmployeesPage />);

    await waitFor(() => {
      expect(screen.getByText("Primary Owner")).toBeTruthy();
    });

    expect(screen.queryByText("Last active owner")).toBeNull();

    const selfRow = screen.getByText("Primary Owner").closest("tr")!;
    const coOwnerRow = screen.getByText("Co-Owner").closest("tr")!;

    expect(
      (
        within(selfRow).getByRole("button", {
          name: "Deactivate",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (
        within(coOwnerRow).getByRole("button", {
          name: "Deactivate",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(
      (
        within(coOwnerRow).getByRole("button", {
          name: "Change Role",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("masks password in Create Employee dialog, clears it on close/submit, and invokes admin-create-user with session auth only", async () => {
    const employees = [createEmployeeFixture()];
    mocks.from.mockImplementation((table: string) => {
      if (table === "employees") return mockEmployeesTable(employees);
      throw new Error(`Unexpected table ${table}`);
    });

    renderWithProviders(<EmployeesPage />);

    await waitFor(() => {
      expect(screen.getByText("Kairali Owner")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /New Employee/i }));

    const passwordInput = screen.getByLabelText(
      "Initial Password *",
    ) as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    // Type password and close dialog -> must clear on reopen
    fireEvent.change(passwordInput, { target: { value: "TempSecretPass1!" } });
    expect(screen.queryByText("TempSecretPass1!")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /New Employee/i }));

    const reopenedPasswordInput = screen.getByLabelText(
      "Initial Password *",
    ) as HTMLInputElement;
    expect(reopenedPasswordInput.value).toBe("");

    // Fill and submit new employee
    fireEvent.change(screen.getByLabelText("Full Name *"), {
      target: { value: "Meera Nair" },
    });
    fireEvent.change(screen.getByLabelText("Job Title"), {
      target: { value: "Accountant" },
    });
    fireEvent.change(screen.getByLabelText("Phone"), {
      target: { value: "9876543210" },
    });
    fireEvent.change(screen.getByLabelText("Login Email *"), {
      target: { value: "meera@kairalifoods.com" },
    });
    fireEvent.change(reopenedPasswordInput, {
      target: { value: "MeeraSecretPass123" },
    });
    fireEvent.change(screen.getByLabelText("Role *"), {
      target: { value: "accountant" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Create Employee" }));

    await waitFor(() => {
      expect(mocks.invoke).toHaveBeenCalledTimes(1);
    });

    expect(mocks.getSession).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).toHaveBeenCalledWith("admin-create-user", {
      body: {
        full_name: "Meera Nair",
        job_title: "Accountant",
        phone: "9876543210",
        email: "meera@kairalifoods.com",
        password: "MeeraSecretPass123",
        role: "accountant",
      },
      headers: {
        Authorization: "Bearer owner-session-jwt-token",
      },
    });

    // Never echoed in DOM or toast
    expect(screen.queryByText(/MeeraSecretPass123/)).toBeNull();
  });

  it("masks and clears password in Reset Password dialog and invokes admin-manage-user with session auth only", async () => {
    const employees = [
      createEmployeeFixture({
        employee_id: 1,
        name: "Kairali Owner",
        user_id: OWNER_UID,
        role: "owner",
        active: true,
      }),
      createEmployeeFixture({
        employee_id: 2,
        name: "Raju Sales",
        user_id: SALES_UID,
        role: "sales",
        active: true,
      }),
    ];

    mocks.from.mockImplementation((table: string) => {
      if (table === "employees") return mockEmployeesTable(employees);
      throw new Error(`Unexpected table ${table}`);
    });

    renderWithProviders(<EmployeesPage />);

    await waitFor(() => {
      expect(screen.getByText("Raju Sales")).toBeTruthy();
    });

    const salesRow = screen.getByText("Raju Sales").closest("tr")!;
    fireEvent.click(
      within(salesRow).getByRole("button", { name: "Reset Password" }),
    );

    const newPasswordInput = screen.getByLabelText(
      "New Password *",
    ) as HTMLInputElement;
    expect(newPasswordInput.type).toBe("password");

    fireEvent.change(newPasswordInput, {
      target: { value: "ResetSecretPass99" },
    });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Reset Password",
      }),
    );

    await waitFor(() => {
      expect(mocks.invoke).toHaveBeenCalledTimes(1);
    });

    expect(mocks.invoke).toHaveBeenCalledWith("admin-manage-user", {
      body: {
        action: "reset_password",
        user_id: SALES_UID,
        new_password: "ResetSecretPass99",
      },
      headers: {
        Authorization: "Bearer owner-session-jwt-token",
      },
    });

    // Password is never echoed in DOM
    expect(screen.queryByText(/ResetSecretPass99/)).toBeNull();
  });

  it("invokes admin-manage-user set_active on deactivation confirmation using session token", async () => {
    const employees = [
      createEmployeeFixture({
        employee_id: 1,
        name: "Kairali Owner",
        user_id: OWNER_UID,
        role: "owner",
        active: true,
      }),
      createEmployeeFixture({
        employee_id: 2,
        name: "Raju Sales",
        user_id: SALES_UID,
        role: "sales",
        active: true,
      }),
    ];

    mocks.from.mockImplementation((table: string) => {
      if (table === "employees") return mockEmployeesTable(employees);
      throw new Error(`Unexpected table ${table}`);
    });

    renderWithProviders(<EmployeesPage />);

    await waitFor(() => {
      expect(screen.getByText("Raju Sales")).toBeTruthy();
    });

    const salesRow = screen.getByText("Raju Sales").closest("tr")!;
    fireEvent.click(
      within(salesRow).getByRole("button", { name: "Deactivate" }),
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Deactivate employee?")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await waitFor(() => {
      expect(mocks.invoke).toHaveBeenCalledWith("admin-manage-user", {
        body: {
          action: "set_active",
          user_id: SALES_UID,
          active: false,
        },
        headers: {
          Authorization: "Bearer owner-session-jwt-token",
        },
      });
    });
  });

  it("refuses Edge Function call when no active user session exists", async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const employees = [createEmployeeFixture()];
    mocks.from.mockImplementation((table: string) => {
      if (table === "employees") return mockEmployeesTable(employees);
      throw new Error(`Unexpected table ${table}`);
    });

    renderWithProviders(<EmployeesPage />);

    await waitFor(() => {
      expect(screen.getByText("Kairali Owner")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /New Employee/i }));
    fireEvent.change(screen.getByLabelText("Full Name *"), {
      target: { value: "No Session Staff" },
    });
    fireEvent.change(screen.getByLabelText("Login Email *"), {
      target: { value: "nosession@kairalifoods.com" },
    });
    fireEvent.change(screen.getByLabelText("Initial Password *"), {
      target: { value: "SecretPassword123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Employee" }));

    await waitFor(() => {
      expect(
        screen.getByText("Your session has expired. Please sign in again."),
      ).toBeTruthy();
    });
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("blocks non-owners from viewing EmployeesPage and skips fetching", () => {
    mocks.useAuth.mockReturnValue({
      profile: {
        userId: SALES_UID,
        employeeId: 2,
        employeeName: "Raju Sales",
        role: "sales",
        active: true,
      },
    });

    renderWithProviders(<EmployeesPage />);

    expect(screen.getByText("Owner Access Required")).toBeTruthy();
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("ActivityLogPage & IST date bounds", () => {
  it("computes exact Asia/Kolkata UTC bounds for a business date", () => {
    expect(getISTDateRangeUTC("2026-12-06")).toEqual({
      startUtc: "2026-12-05T18:30:00.000Z",
      endUtc: "2026-12-06T18:30:00.000Z",
    });
  });

  it("filters activity log by user, entity, and IST date with pagination", async () => {
    const employees = [
      createEmployeeFixture({
        employee_id: 1,
        name: "Kairali Owner",
        user_id: OWNER_UID,
        role: "owner",
        active: true,
      }),
    ];
    const logChain = mockActivityLogTable(
      [
        {
          id: 42,
          user_id: OWNER_UID,
          action: "admin_set_role",
          entity: "profiles",
          entity_id: SALES_UID,
          changes: { from_role: "sales", to_role: "accountant" },
          at: "2026-12-06T06:30:00Z",
          created_at: "2026-12-06T06:30:00Z",
          updated_at: "2026-12-06T06:30:00Z",
        },
      ],
      25,
    );

    mocks.from.mockImplementation((table: string) => {
      if (table === "employees") return mockEmployeesTable(employees);
      if (table === "activity_log") return logChain;
      throw new Error(`Unexpected table ${table}`);
    });

    renderWithProviders(<ActivityLogPage />);

    await waitFor(() => {
      expect(screen.getByText("admin_set_role")).toBeTruthy();
    });

    expect(screen.getByText(/Page 1 of 2/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("User"), {
      target: { value: OWNER_UID },
    });
    fireEvent.change(screen.getByLabelText("Entity"), {
      target: { value: "profiles" },
    });
    fireEvent.change(screen.getByLabelText("Business Date (IST)"), {
      target: { value: "2026-12-06" },
    });

    await waitFor(() => {
      expect(logChain.eq).toHaveBeenCalledWith("user_id", OWNER_UID);
      expect(logChain.eq).toHaveBeenCalledWith("entity", "profiles");
      expect(logChain.gte).toHaveBeenCalledWith(
        "at",
        "2026-12-05T18:30:00.000Z",
      );
      expect(logChain.lt).toHaveBeenCalledWith(
        "at",
        "2026-12-06T18:30:00.000Z",
      );
    });

    const nextButton = (await screen.findByRole("button", {
      name: "Next",
    })) as HTMLButtonElement;
    await waitFor(() => {
      expect(nextButton.disabled).toBe(false);
    });
    fireEvent.click(nextButton);

    await waitFor(() => {
      expect(logChain.range).toHaveBeenCalledWith(20, 39);
    });
  });
});
