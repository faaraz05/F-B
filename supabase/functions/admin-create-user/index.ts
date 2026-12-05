import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";

const DEFAULT_ALLOWED_ORIGINS = "http://127.0.0.1:5173,http://localhost:5173";

const CreateUserSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(10, "Password must be at least 10 characters"),
  name: z.string().trim().min(1, "Employee name is required"),
  job_title: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  role: z.enum(["owner", "accountant", "sales"]),
});

export interface AdminCreateUserClients {
  getCallerUser(
    jwt: string,
  ): Promise<{ id: string } | null>;
  getCallerProfile(
    userId: string,
  ): Promise<{ role: string; active: boolean } | null>;
  createAuthUser(
    email: string,
    password: string,
  ): Promise<{ id: string }>;
  deleteAuthUser(userId: string): Promise<void>;
  insertEmployee(input: {
    name: string;
    job_title: string | null;
    phone: string | null;
  }): Promise<{ id: number }>;
  deleteEmployee(employeeId: number): Promise<void>;
  insertProfile(input: {
    user_id: string;
    employee_id: number;
    role: "owner" | "accountant" | "sales";
  }): Promise<void>;
}

export interface HandlerEnv {
  allowedOrigins?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseServiceRoleKey?: string;
}

function parseAllowedOrigins(raw?: string): Set<string> {
  const source = raw && raw.trim().length > 0 ? raw : DEFAULT_ALLOWED_ORIGINS;
  return new Set(
    source
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0 && origin !== "*"),
  );
}

function buildCorsHeaders(
  origin: string | null,
  allowedOrigins: Set<string>,
): { allowed: boolean; headers: Record<string, string> } {
  if (!origin) {
    return { allowed: true, headers: { Vary: "Origin" } };
  }
  if (!allowedOrigins.has(origin)) {
    return { allowed: false, headers: { Vary: "Origin" } };
  }
  return {
    allowed: true,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers":
        "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      Vary: "Origin",
    },
  };
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders,
    },
  });
}

function createSupabaseClients(
  supabaseUrl: string,
  supabaseAnonKey: string,
  supabaseServiceRoleKey: string,
): AdminCreateUserClients {
  const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const serviceClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async getCallerUser(jwt: string) {
      const { data, error } = await anonClient.auth.getUser(jwt);
      if (error || !data.user) {
        return null;
      }
      return { id: data.user.id };
    },

    async getCallerProfile(userId: string) {
      const { data, error } = await serviceClient
        .from("profiles")
        .select("role, active")
        .eq("user_id", userId)
        .maybeSingle();
      if (error || !data) {
        return null;
      }
      return { role: data.role, active: data.active };
    },

    async createAuthUser(email: string, password: string) {
      const { data, error } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) {
        throw new Error(error?.message ?? "Failed to create auth user");
      }
      return { id: data.user.id };
    },

    async deleteAuthUser(userId: string) {
      const { error } = await serviceClient.auth.admin.deleteUser(userId);
      if (error) {
        throw new Error(error.message);
      }
    },

    async insertEmployee(input) {
      const { data, error } = await serviceClient
        .from("employees")
        .insert({
          name: input.name,
          job_title: input.job_title,
          phone: input.phone,
          active: true,
        })
        .select("id")
        .single();
      if (error || !data) {
        throw new Error(error?.message ?? "Failed to create employee");
      }
      return { id: data.id };
    },

    async deleteEmployee(employeeId: number) {
      await serviceClient.from("employees").delete().eq("id", employeeId);
    },

    async insertProfile(input) {
      const { error } = await serviceClient.from("profiles").insert({
        user_id: input.user_id,
        employee_id: input.employee_id,
        role: input.role,
        active: true,
      });
      if (error) {
        throw new Error(error.message);
      }
    },
  };
}

export async function handleAdminCreateUser(
  req: Request,
  overrideClients?: AdminCreateUserClients,
  overrideEnv?: HandlerEnv,
): Promise<Response> {
  const envAllowedOrigins =
    overrideEnv?.allowedOrigins ?? Deno.env.get("ALLOWED_ORIGINS");
  const allowedOrigins = parseAllowedOrigins(envAllowedOrigins);
  const origin = req.headers.get("origin");
  const cors = buildCorsHeaders(origin, allowedOrigins);

  if (!cors.allowed) {
    return jsonResponse(403, { error: "Origin not allowed" }, cors.headers);
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors.headers });
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" }, cors.headers);
  }

  let clients = overrideClients;
  if (!clients) {
    const supabaseUrl = overrideEnv?.supabaseUrl ?? Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey =
      overrideEnv?.supabaseAnonKey ?? Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceRoleKey =
      overrideEnv?.supabaseServiceRoleKey ??
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
      return jsonResponse(
        500,
        { error: "Server configuration error" },
        cors.headers,
      );
    }

    clients = createSupabaseClients(
      supabaseUrl,
      supabaseAnonKey,
      supabaseServiceRoleKey,
    );
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return jsonResponse(401, { error: "Missing bearer token" }, cors.headers);
  }
  const jwt = authHeader.slice("Bearer ".length).trim();
  if (!jwt) {
    return jsonResponse(401, { error: "Missing bearer token" }, cors.headers);
  }

  const callerUser = await clients.getCallerUser(jwt);
  if (!callerUser) {
    return jsonResponse(
      401,
      { error: "Invalid or expired token" },
      cors.headers,
    );
  }

  // Always read role and active state from profiles by verified caller user ID
  const callerProfile = await clients.getCallerProfile(callerUser.id);
  if (
    !callerProfile ||
    callerProfile.active !== true ||
    callerProfile.role !== "owner"
  ) {
    return jsonResponse(
      403,
      { error: "Forbidden: active owner role required" },
      cors.headers,
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse(400, { error: "Invalid JSON body" }, cors.headers);
  }

  const parsed = CreateUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      400,
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path,
          message: issue.message,
        })),
      },
      cors.headers,
    );
  }

  const { email, password, name, job_title, phone, role } = parsed.data;

  let createdUserId: string;
  try {
    const createdAuth = await clients.createAuthUser(email, password);
    createdUserId = createdAuth.id;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create auth user";
    return jsonResponse(400, { error: message }, cors.headers);
  }

  let createdEmployeeId: number | null = null;
  try {
    const employee = await clients.insertEmployee({
      name,
      job_title: job_title ?? null,
      phone: phone ?? null,
    });
    createdEmployeeId = employee.id;

    await clients.insertProfile({
      user_id: createdUserId,
      employee_id: createdEmployeeId,
      role,
    });

    return jsonResponse(201, { id: createdUserId, role }, cors.headers);
  } catch (err) {
    if (createdEmployeeId !== null) {
      try {
        await clients.deleteEmployee(createdEmployeeId);
      } catch {
        // Best-effort cleanup of employee row before removing auth user
      }
    }
    try {
      await clients.deleteAuthUser(createdUserId);
    } catch {
      // Best-effort cleanup of auth user
    }
    const message =
      err instanceof Error ? err.message : "Failed to create user records";
    return jsonResponse(500, { error: message }, cors.headers);
  }
}

if (!Deno.env.get("ADMIN_CREATE_USER_TEST_MODE")) {
  Deno.serve((req) => handleAdminCreateUser(req));
}
