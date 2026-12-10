import { supabase } from "../../lib/supabase";
import {
  DashboardSummarySchema,
  DateRangeSchema,
  type DashboardSummary,
  type DateRangeInput,
} from "./schemas";

interface PostgrestErrorLike {
  code?: string;
  message?: string;
  details?: string;
}

export function toDashboardError(err: PostgrestErrorLike): Error {
  const raw = err.message ?? "";
  const msg = raw.toLowerCase();

  if (
    err.code === "42501" ||
    msg.includes("forbidden") ||
    msg.includes("permission denied") ||
    msg.includes("row-level security")
  ) {
    return new Error(
      "You do not have permission to view the financial dashboard.",
    );
  }

  if (msg.includes("cannot be after to_date")) {
    return new Error("From date cannot be after To date.");
  }

  return new Error(raw || "Failed to load financial dashboard.");
}

export async function fetchDashboardSummary(
  range: DateRangeInput,
): Promise<DashboardSummary> {
  const validatedRange = DateRangeSchema.parse(range);

  const { data, error } = await supabase.rpc("dashboard_summary", {
    p_from_date: validatedRange.from_date,
    p_to_date: validatedRange.to_date,
  });

  if (error) {
    throw toDashboardError(error);
  }

  const parsed = DashboardSummarySchema.safeParse(data);
  if (!parsed.success) {
    throw new Error("Invalid dashboard summary received from server.");
  }

  return parsed.data;
}
