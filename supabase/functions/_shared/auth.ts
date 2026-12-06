import { createClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./responses.ts";

export type UserRole = "owner" | "accountant" | "sales";

export interface ProfileRecord {
  user_id: string;
  role: UserRole;
  active: boolean;
}

export interface CreateUserServiceClient {
  createAuthUser(email: string, password: string): Promise<{ id: string }>;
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
    role: UserRole;
  }): Promise<void>;
}

export interface ManageUserServiceClient {
  getTargetProfile(userId: string): Promise<ProfileRecord | null>;
  countActiveOwners(): Promise<number>;
  updateProfileActive(userId: string, active: boolean): Promise<void>;
  updateProfileRole(userId: string, role: UserRole): Promise<void>;
  updateAuthBan(userId: string, banDuration: string): Promise<void>;
  updateAuthPassword(userId: string, newPassword: string): Promise<void>;
  insertActivityLog(input: {
    user_id: string;
    action: string;
    entity: string;
    entity_id: string;
    changes: Record<string, unknown>;
  }): Promise<void>;
}

export interface AdminUserServiceClient
  extends CreateUserServiceClient,
    ManageUserServiceClient {}

export interface AuthDependencies<TService = CreateUserServiceClient> {
  getUserByJwt(jwt: string): Promise<{ id: string } | null>;
  getProfileByUserId(
    userId: string,
  ): Promise<{ role: string; active: boolean } | null>;
  serviceClient: TService;
}

export interface OwnerContext<TService = CreateUserServiceClient> {
  userId: string;
  role: "owner";
  active: true;
  serviceClient: TService;
}

function buildDefaultAuthDependencies(): AuthDependencies<AdminUserServiceClient> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    throw new HttpError(500, "Server configuration error");
  }

  const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const service = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const serviceClient: AdminUserServiceClient = {
    async createAuthUser(email: string, password: string) {
      const { data, error } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) {
        throw new HttpError(400, "Unable to create user account");
      }
      return { id: data.user.id };
    },

    async deleteAuthUser(userId: string) {
      const { error } = await service.auth.admin.deleteUser(userId);
      if (error) {
        throw new Error("Cleanup failed");
      }
    },

    async insertEmployee(input) {
      const { data, error } = await service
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
        throw new Error("Employee insert failed");
      }
      return { id: data.id };
    },

    async deleteEmployee(employeeId: number) {
      const { error } = await service
        .from("employees")
        .delete()
        .eq("id", employeeId);
      if (error) {
        throw new Error("Employee cleanup failed");
      }
    },

    async insertProfile(input) {
      const { error } = await service.from("profiles").insert({
        user_id: input.user_id,
        employee_id: input.employee_id,
        role: input.role,
        active: true,
      });
      if (error) {
        throw new Error("Profile insert failed");
      }
    },

    async getTargetProfile(userId: string) {
      const { data, error } = await service
        .from("profiles")
        .select("user_id, role, active")
        .eq("user_id", userId)
        .maybeSingle();
      if (error || !data) {
        return null;
      }
      return {
        user_id: data.user_id,
        role: data.role as UserRole,
        active: data.active,
      };
    },

    async countActiveOwners() {
      const { count, error } = await service
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "owner")
        .eq("active", true);
      if (error || count === null) {
        throw new Error("Failed to count active owners");
      }
      return count;
    },

    async updateProfileActive(userId: string, active: boolean) {
      const { error } = await service
        .from("profiles")
        .update({ active })
        .eq("user_id", userId);
      if (error) {
        throw new Error("Failed to update profile status");
      }
    },

    async updateProfileRole(userId: string, role: UserRole) {
      const { error } = await service
        .from("profiles")
        .update({ role })
        .eq("user_id", userId);
      if (error) {
        throw new Error("Failed to update profile role");
      }
    },

    async updateAuthBan(userId: string, banDuration: string) {
      const { error } = await service.auth.admin.updateUserById(userId, {
        ban_duration: banDuration,
      });
      if (error) {
        throw new Error("Failed to update auth ban status");
      }
    },

    async updateAuthPassword(userId: string, newPassword: string) {
      const { error } = await service.auth.admin.updateUserById(userId, {
        password: newPassword,
      });
      if (error) {
        throw new Error("Failed to update auth password");
      }
    },

    async insertActivityLog(input) {
      const { error } = await service.from("activity_log").insert({
        user_id: input.user_id,
        action: input.action,
        entity: input.entity,
        entity_id: input.entity_id,
        changes: input.changes,
      });
      if (error) {
        throw new Error("Failed to write activity log");
      }
    },
  };

  return {
    async getUserByJwt(jwt: string) {
      const { data, error } = await anonClient.auth.getUser(jwt);
      if (error || !data.user) {
        return null;
      }
      return { id: data.user.id };
    },

    async getProfileByUserId(userId: string) {
      const { data, error } = await service
        .from("profiles")
        .select("role, active")
        .eq("user_id", userId)
        .maybeSingle();
      if (error || !data) {
        return null;
      }
      return { role: data.role, active: data.active };
    },

    serviceClient,
  };
}

export async function requireOwner<TService = AdminUserServiceClient>(
  req: Request,
  overrideDeps?: AuthDependencies<TService>,
): Promise<OwnerContext<TService>> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new HttpError(401, "Missing bearer token");
  }

  const jwt = authHeader.slice("Bearer ".length).trim();
  if (!jwt) {
    throw new HttpError(401, "Missing bearer token");
  }

  const deps =
    overrideDeps ??
    (buildDefaultAuthDependencies() as unknown as AuthDependencies<TService>);

  const caller = await deps.getUserByJwt(jwt);
  if (!caller) {
    throw new HttpError(401, "Invalid or expired token");
  }

  // Always resolve caller role and active status from public.profiles.
  const profile = await deps.getProfileByUserId(caller.id);
  if (!profile || profile.active !== true || profile.role !== "owner") {
    throw new HttpError(403, "Forbidden: active owner role required");
  }

  return {
    userId: caller.id,
    role: "owner",
    active: true,
    serviceClient: deps.serviceClient,
  };
}
