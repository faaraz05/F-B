import type { Tables } from "../../lib/database.types";
import { supabase } from "../../lib/supabase";
import type {
  CreateEmployeeFormValues,
  ResetPasswordFormValues,
  SetActiveValues,
  SetRoleFormValues,
  UserRole,
} from "./schemas";

export type EmployeeRow = Tables<"employees">;
export type ProfileRow = Tables<"profiles">;
export type ActivityLogRow = Tables<"activity_log">;

export interface EmployeeWithProfile {
  employee_id: number;
  name: string;
  job_title: string | null;
  phone: string | null;
  employee_active: boolean;
  profile_id: number | null;
  user_id: string | null;
  role: UserRole | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ActivityLogQueryParams {
  page: number;
  pageSize: number;
  userId?: string;
  entity?: string;
  date?: string; // YYYY-MM-DD in Asia/Kolkata
}

export interface ActivityLogPageResult {
  rows: ActivityLogRow[];
  totalCount: number;
  page: number;
  pageSize: number;
}

interface RawEmployeeJoin extends EmployeeRow {
  profiles: ProfileRow | ProfileRow[] | null;
}

function isValidRole(value: string | undefined | null): value is UserRole {
  return value === "owner" || value === "accountant" || value === "sales";
}

function toDbError(err: { code?: string; message?: string }): Error {
  const msg = (err.message ?? "").toLowerCase();
  if (
    err.code === "42501" ||
    msg.includes("row-level security") ||
    msg.includes("permission denied") ||
    msg.includes("forbidden")
  ) {
    return new Error("You do not have permission to perform this action.");
  }
  return new Error(err.message || "Request failed. Please try again.");
}

async function requireSessionAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  return data.session.access_token;
}

async function extractFunctionError(error: unknown): Promise<Error> {
  if (error && typeof error === "object") {
    const errObj = error as {
      message?: string;
      context?: { json?: () => Promise<{ error?: string; message?: string }> };
    };
    if (errObj.context && typeof errObj.context.json === "function") {
      try {
        const body = await errObj.context.json();
        const serverMessage = body?.error || body?.message;
        if (typeof serverMessage === "string" && serverMessage.trim() !== "") {
          return new Error(serverMessage);
        }
      } catch {
        // Ignore JSON parse failures on non-JSON error responses.
      }
    }
    if (typeof errObj.message === "string" && errObj.message.trim() !== "") {
      return new Error(errObj.message);
    }
  }
  return new Error("Request failed. Please try again.");
}

/**
 * Converts an Asia/Kolkata business date (YYYY-MM-DD) into UTC ISO bounds
 * [startUtc, endUtc) for filtering timestamptz columns.
 */
export function getISTDateRangeUTC(dateStr: string): {
  startUtc: string;
  endUtc: string;
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error("Invalid business date format");
  }
  const start = new Date(`${dateStr}T00:00:00+05:30`);
  if (Number.isNaN(start.getTime())) {
    throw new Error("Invalid business date");
  }
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return {
    startUtc: start.toISOString(),
    endUtc: end.toISOString(),
  };
}

export function countActiveOwners(employees: EmployeeWithProfile[]): number {
  return employees.filter((emp) => emp.role === "owner" && emp.active).length;
}

export async function listEmployees(): Promise<EmployeeWithProfile[]> {
  const { data, error } = await supabase
    .from("employees")
    .select(
      "id, name, job_title, phone, active, created_at, updated_at, profiles(id, user_id, employee_id, role, active, created_at, updated_at)",
    )
    .order("name", { ascending: true });

  if (error) throw toDbError(error);

  const rows = (data ?? []) as unknown as RawEmployeeJoin[];
  return rows.map((emp) => {
    const linkedProfile = Array.isArray(emp.profiles)
      ? (emp.profiles[0] ?? null)
      : (emp.profiles ?? null);

    return {
      employee_id: emp.id,
      name: emp.name,
      job_title: emp.job_title,
      phone: emp.phone,
      employee_active: emp.active,
      profile_id: linkedProfile?.id ?? null,
      user_id: linkedProfile?.user_id ?? null,
      role: isValidRole(linkedProfile?.role) ? linkedProfile.role : null,
      active: linkedProfile ? linkedProfile.active : emp.active,
      created_at: emp.created_at,
      updated_at: emp.updated_at,
    };
  });
}

export async function createEmployeeWithLogin(
  values: CreateEmployeeFormValues,
): Promise<{ user_id: string; role: UserRole }> {
  const accessToken = await requireSessionAccessToken();

  const { data, error } = await supabase.functions.invoke<{
    user_id: string;
    role: UserRole;
  }>("admin-create-user", {
    body: {
      full_name: values.full_name,
      job_title: values.job_title ? values.job_title : null,
      phone: values.phone ? values.phone : null,
      email: values.email,
      password: values.password,
      role: values.role,
    },
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    throw await extractFunctionError(error);
  }
  if (!data?.user_id) {
    throw new Error("Employee login creation did not return a user ID.");
  }

  return data;
}

export async function setEmployeeRole(
  values: SetRoleFormValues,
): Promise<{ ok: boolean }> {
  const accessToken = await requireSessionAccessToken();

  const { data, error } = await supabase.functions.invoke<{ ok: boolean }>(
    "admin-manage-user",
    {
      body: {
        action: "set_role",
        user_id: values.user_id,
        role: values.role,
      },
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (error) {
    throw await extractFunctionError(error);
  }

  return data ?? { ok: true };
}

export async function setEmployeeActive(
  values: SetActiveValues,
): Promise<{ ok: boolean }> {
  const accessToken = await requireSessionAccessToken();

  const { data, error } = await supabase.functions.invoke<{ ok: boolean }>(
    "admin-manage-user",
    {
      body: {
        action: "set_active",
        user_id: values.user_id,
        active: values.active,
      },
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (error) {
    throw await extractFunctionError(error);
  }

  return data ?? { ok: true };
}

export async function resetEmployeePassword(
  values: ResetPasswordFormValues,
): Promise<{ ok: boolean }> {
  const accessToken = await requireSessionAccessToken();

  const { data, error } = await supabase.functions.invoke<{ ok: boolean }>(
    "admin-manage-user",
    {
      body: {
        action: "reset_password",
        user_id: values.user_id,
        new_password: values.new_password,
      },
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (error) {
    throw await extractFunctionError(error);
  }

  return data ?? { ok: true };
}

export async function listActivityLog(
  params: ActivityLogQueryParams,
): Promise<ActivityLogPageResult> {
  const page = Math.max(1, params.page);
  const pageSize = Math.max(1, params.pageSize);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("activity_log")
    .select("*", { count: "exact" })
    .order("at", { ascending: false })
    .order("id", { ascending: false });

  if (params.userId) {
    query = query.eq("user_id", params.userId);
  }
  if (params.entity) {
    query = query.eq("entity", params.entity);
  }
  if (params.date) {
    const { startUtc, endUtc } = getISTDateRangeUTC(params.date);
    query = query.gte("at", startUtc).lt("at", endUtc);
  }

  const { data, count, error } = await query.range(from, to);

  if (error) throw toDbError(error);

  return {
    rows: data ?? [],
    totalCount: count ?? 0,
    page,
    pageSize,
  };
}
