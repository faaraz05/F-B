import { createClient } from "npm:@supabase/supabase-js@2";
import { handlePreflight } from "../_shared/cors.ts";
import { json } from "../_shared/responses.ts";

const CACHE_TTL_MS = 30_000;
const CACHE_CONTROL_VALUE = "public, max-age=30, s-maxage=30";

export interface HealthDependencies {
  pingDb(): Promise<string>;
  nowMs?(): number;
}

interface CachedHealth {
  ok: true;
  time: string;
  expiresAt: number;
}

let cachedHealth: CachedHealth | null = null;

export function resetHealthCache(): void {
  cachedHealth = null;
}

async function defaultPingDb(): Promise<string> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Missing configuration");
  }

  const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await anonClient.rpc("health_ping");
  if (error || !data) {
    throw new Error("Database ping failed");
  }

  return typeof data === "string" ? data : new Date().toISOString();
}

export async function handleHealth(
  req: Request,
  overrideDeps?: HealthDependencies,
  allowedOriginsOverride?: string,
): Promise<Response> {
  const { preflightResponse, cors } = handlePreflight(
    req,
    allowedOriginsOverride,
    "GET, OPTIONS",
  );
  if (preflightResponse) {
    return preflightResponse;
  }

  if (req.method !== "GET") {
    return json(405, { error: "Method not allowed" }, cors.headers);
  }

  const nowMs = overrideDeps?.nowMs ? overrideDeps.nowMs() : Date.now();
  if (cachedHealth && nowMs < cachedHealth.expiresAt) {
    return json(
      200,
      { ok: true, time: cachedHealth.time },
      {
        ...cors.headers,
        "Cache-Control": CACHE_CONTROL_VALUE,
      },
    );
  }

  try {
    const pingDb = overrideDeps?.pingDb ?? defaultPingDb;
    const dbTime = await pingDb();
    cachedHealth = {
      ok: true,
      time: dbTime,
      expiresAt: nowMs + CACHE_TTL_MS,
    };

    return json(
      200,
      { ok: true, time: dbTime },
      {
        ...cors.headers,
        "Cache-Control": CACHE_CONTROL_VALUE,
      },
    );
  } catch {
    // Never expose DB errors, versions, secrets, or stack traces.
    return json(
      503,
      { ok: false },
      {
        ...cors.headers,
        "Cache-Control": "no-store",
      },
    );
  }
}

if (!Deno.env.get("HEALTH_TEST_MODE")) {
  Deno.serve((req) => handleHealth(req));
}
