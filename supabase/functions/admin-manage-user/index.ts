import { z } from "npm:zod@3";
import {
  type AuthDependencies,
  type ManageUserServiceClient,
  requireOwner,
} from "../_shared/auth.ts";
import { handlePreflight } from "../_shared/cors.ts";
import { errorResponse, HttpError, json } from "../_shared/responses.ts";

const BAN_DURATION_INDEFINITE = "876000h";

const ManageUserSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_active"),
    user_id: z.string().uuid("Invalid user_id"),
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("set_role"),
    user_id: z.string().uuid("Invalid user_id"),
    role: z.enum(["owner", "accountant", "sales"]),
  }),
  z.object({
    action: z.literal("reset_password"),
    user_id: z.string().uuid("Invalid user_id"),
    new_password: z
      .string()
      .min(10, "Password must be at least 10 characters"),
  }),
]);

export async function handleAdminManageUser(
  req: Request,
  overrideDeps?: AuthDependencies<ManageUserServiceClient>,
  allowedOriginsOverride?: string,
): Promise<Response> {
  const { preflightResponse, cors } = handlePreflight(
    req,
    allowedOriginsOverride,
  );
  if (preflightResponse) {
    return preflightResponse;
  }

  try {
    if (req.method !== "POST") {
      throw new HttpError(405, "Method not allowed");
    }

    const { userId: callerUserId, serviceClient } =
      await requireOwner<ManageUserServiceClient>(req, overrideDeps);

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new HttpError(400, "Invalid JSON body");
    }

    const parsed = ManageUserSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "Validation failed",
        parsed.error.issues.map((issue:    any) => ({
          path: issue.path,
          message: issue.message,
        })),
      );
    }

    const payload = parsed.data;
    const target = await serviceClient.getTargetProfile(payload.user_id);
    if (!target) {
      throw new HttpError(404, "User profile not found");
    }

    if (payload.action === "set_active") {
      if (!payload.active && payload.user_id === callerUserId) {
        throw new HttpError(400, "Cannot deactivate your own account");
      }

      if (!payload.active && target.role === "owner" && target.active) {
        const activeOwners = await serviceClient.countActiveOwners();
        if (activeOwners <= 1) {
          throw new HttpError(400, "Cannot deactivate the last active owner");
        }
      }

      await serviceClient.updateProfileActive(payload.user_id, payload.active);
      try {
        await serviceClient.updateAuthBan(
          payload.user_id,
          payload.active ? "none" : BAN_DURATION_INDEFINITE,
        );
      } catch (err) {
        try {
          await serviceClient.updateProfileActive(
            payload.user_id,
            target.active,
          );
        } catch {
          // Best-effort rollback of profile active flag.
        }
        throw err;
      }

      await serviceClient.insertActivityLog({
        user_id: callerUserId,
        action: "admin_set_active",
        entity: "profiles",
        entity_id: payload.user_id,
        changes: {
          target_user_id: payload.user_id,
          from_active: target.active,
          to_active: payload.active,
        },
      });
    } else if (payload.action === "set_role") {
      if (payload.role !== "owner" && payload.user_id === callerUserId) {
        throw new HttpError(400, "Cannot demote your own role");
      }

      if (
        payload.role !== "owner" &&
        target.role === "owner" &&
        target.active
      ) {
        const activeOwners = await serviceClient.countActiveOwners();
        if (activeOwners <= 1) {
          throw new HttpError(400, "Cannot demote the last active owner");
        }
      }

      await serviceClient.updateProfileRole(payload.user_id, payload.role);

      await serviceClient.insertActivityLog({
        user_id: callerUserId,
        action: "admin_set_role",
        entity: "profiles",
        entity_id: payload.user_id,
        changes: {
          target_user_id: payload.user_id,
          from_role: target.role,
          to_role: payload.role,
        },
      });
    } else {
      await serviceClient.updateAuthPassword(
        payload.user_id,
        payload.new_password,
      );

      await serviceClient.insertActivityLog({
        user_id: callerUserId,
        action: "admin_reset_password",
        entity: "profiles",
        entity_id: payload.user_id,
        changes: {
          target_user_id: payload.user_id,
          password_reset: true,
        },
      });
    }

    return json(200, { ok: true }, cors.headers);
  } catch (err) {
    return errorResponse(err, cors.headers);
  }
}

if (!Deno.env.get("ADMIN_MANAGE_USER_TEST_MODE")) {
  Deno.serve((req) => handleAdminManageUser(req));
}
