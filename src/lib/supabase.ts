import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const isVitest = Boolean(import.meta.env.VITEST);

if (!supabaseUrl || !supabaseAnonKey) {
  if (!isVitest) {
    throw new Error(
      "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY environment variables.",
    );
  }
}

// Public anon client only; Postgres RLS enforces all authorization.
export const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient<Database>(supabaseUrl, supabaseAnonKey)
    : (undefined as unknown as ReturnType<typeof createClient<Database>>);
