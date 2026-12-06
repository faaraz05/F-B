import { z } from "npm:zod@3";
import { type AuthDependencies, requireOwner } from "../_shared/auth.ts";
import { handlePreflight } from "../_shared/cors.ts";
import { errorResponse, HttpError, json } from "../_shared/responses.ts";

const CreateUserSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(10, "Password must be at least 10 characters"),
  full_name: z.string().trim().min(1, "Full name is required"),
  job_title: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  role: z.enum(["owner", "accountant", "sales"]),
});

export async function handleAdminCreateUser(
  req: Request,
  overrideDeps?: AuthDependencies,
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

    const { serviceClient } = await requireOwner(req, overrideDeps);

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new HttpError(400, "Invalid JSON body");
    }

    const parsed = CreateUserSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "Validation failed",
        parsed.error.issues.map((issue:any) => ({
          path: issue.path,
          message: issue.message,
        })),
      );
    }

    const { email, password, full_name, job_title, phone, role } = parsed.data;

    const { id: createdUserId } = await serviceClient.createAuthUser(
      email,
      password,
    );

    let createdEmployeeId: number | null = null;
    try {
      const employee = await serviceClient.insertEmployee({
        name: full_name,
        job_title: job_title ?? null,
        phone: phone ?? null,
      });
      createdEmployeeId = employee.id;

      await serviceClient.insertProfile({
        user_id: createdUserId,
        employee_id: createdEmployeeId,
        role,
      });

      return json(201, { user_id: createdUserId, role }, cors.headers);
    } catch (err) {
      if (createdEmployeeId !== null) {
        try {
          await serviceClient.deleteEmployee(createdEmployeeId);
        } catch {
          // Best-effort employee cleanup before deleting auth user.
        }
      }
      try {
        await serviceClient.deleteAuthUser(createdUserId);
      } catch {
        // Best-effort auth user cleanup.
      }
      throw err;
    }
  } catch (err) {
    return errorResponse(err, cors.headers);
  }
}

if (!Deno.env.get("ADMIN_CREATE_USER_TEST_MODE")) {
  Deno.serve((req) => handleAdminCreateUser(req));
}
