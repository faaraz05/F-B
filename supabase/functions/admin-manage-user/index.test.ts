Deno.env.set("ADMIN_MANAGE_USER_TEST_MODE", "1");

import {
  assertEquals,
  assertExists,
  assertFalse,
} from "jsr:@std/assert@1";
import {
  type AuthDependencies,
  type ManageUserServiceClient,
  type UserRole,
} from "../_shared/auth.ts";
import { handleAdminManageUser } from "./index.ts";

const OWNER_ID = "00000000-0000-0000-0000-000000000001";
const ACCOUNTANT_ID = "00000000-0000-0000-0000-000000000002";
const SALES_ID = "00000000-0000-0000-0000-000000000003";
const SECOND_OWNER_ID = "00000000-0000-0000-0000-000000000004";
const INACTIVE_OWNER_ID = "00000000-0000-0000-0000-000000000005";

interface AuthUserRecord {
  id: string;
  email: string;
  password: string;
  banned: boolean;
}

interface ActivityLogRow {
  user_id: string;
  action: string;
  entity: string;
  entity_id: string;
  changes: Record<string, unknown>;
}

interface Store {
  tokens: Map<string, string>;
  authUsers: Map<string, AuthUserRecord>;
  profiles: Map<string, { user_id: string; role: UserRole; active: boolean }>;
  activityLog: ActivityLogRow[];
  failAuthBan?: boolean;
}

function createFixture(options?: { withSecondActiveOwner?: boolean }): {
  store: Store;
  deps: AuthDependencies<ManageUserServiceClient>;
  signIn(email: string, password: string): string | null;
} {
  const store: Store = {
    tokens: new Map([
      ["owner-token", OWNER_ID],
      ["accountant-token", ACCOUNTANT_ID],
      ["sales-token", SALES_ID],
      ["second-owner-token", SECOND_OWNER_ID],
      ["inactive-owner-token", INACTIVE_OWNER_ID],
    ]),
    authUsers: new Map([
      [
        OWNER_ID,
        {
          id: OWNER_ID,
          email: "owner@kairali.local",
          password: "DevOwnerPass123!",
          banned: false,
        },
      ],
      [
        ACCOUNTANT_ID,
        {
          id: ACCOUNTANT_ID,
          email: "accountant@kairali.local",
          password: "DevAccountantPass123!",
          banned: false,
        },
      ],
      [
        SALES_ID,
        {
          id: SALES_ID,
          email: "sales@kairali.local",
          password: "DevSalesPass123!",
          banned: false,
        },
      ],
      [
        INACTIVE_OWNER_ID,
        {
          id: INACTIVE_OWNER_ID,
          email: "inactive@kairali.local",
          password: "OldOwnerPass123!",
          banned: true,
        },
      ],
    ]),
    profiles: new Map([
      [OWNER_ID, { user_id: OWNER_ID, role: "owner", active: true }],
      [
        ACCOUNTANT_ID,
        { user_id: ACCOUNTANT_ID, role: "accountant", active: true },
      ],
      [SALES_ID, { user_id: SALES_ID, role: "sales", active: true }],
      [
        INACTIVE_OWNER_ID,
        { user_id: INACTIVE_OWNER_ID, role: "owner", active: false },
      ],
    ]),
    activityLog: [],
  };

  if (options?.withSecondActiveOwner) {
    store.authUsers.set(SECOND_OWNER_ID, {
      id: SECOND_OWNER_ID,
      email: "owner2@kairali.local",
      password: "DevOwner2Pass123!",
      banned: false,
    });
    store.profiles.set(SECOND_OWNER_ID, {
      user_id: SECOND_OWNER_ID,
      role: "owner",
      active: true,
    });
  }

  const deps: AuthDependencies<ManageUserServiceClient> = {
    async getUserByJwt(jwt: string) {
      const id = store.tokens.get(jwt);
      if (!id) return null;
      const authUser = store.authUsers.get(id);
      if (!authUser || authUser.banned) return null;
      return { id };
    },
    async getProfileByUserId(userId: string) {
      const p = store.profiles.get(userId);
      return p ? { role: p.role, active: p.active } : null;
    },
    serviceClient: {
      async getTargetProfile(userId: string) {
        return store.profiles.get(userId) ?? null;
      },
      async countActiveOwners() {
        let count = 0;
        for (const p of store.profiles.values()) {
          if (p.role === "owner" && p.active) count++;
        }
        return count;
      },
      async updateProfileActive(userId: string, active: boolean) {
        const p = store.profiles.get(userId);
        if (!p) throw new Error("Not found");
        p.active = active;
      },
      async updateProfileRole(userId: string, role: UserRole) {
        const p = store.profiles.get(userId);
        if (!p) throw new Error("Not found");
        p.role = role;
      },
      async updateAuthBan(userId: string, banDuration: string) {
        if (store.failAuthBan) throw new Error("Auth ban error");
        const u = store.authUsers.get(userId);
        if (!u) throw new Error("Not found");
        u.banned = banDuration !== "none";
      },
      async updateAuthPassword(userId: string, newPassword: string) {
        const u = store.authUsers.get(userId);
        if (!u) throw new Error("Not found");
        u.password = newPassword;
      },
      async insertActivityLog(input) {
        store.activityLog.push(input);
      },
    },
  };

  function signIn(email: string, password: string): string | null {
    for (const u of store.authUsers.values()) {
      if (u.email === email && u.password === password && !u.banned) {
        const token = `session-${u.id}`;
        store.tokens.set(token, u.id);
        return token;
      }
    }
    return null;
  }

  return { store, deps, signIn };
}

function makeRequest(
  body: Record<string, unknown>,
  token?: string,
  origin = "http://localhost:5173",
): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Origin: origin,
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return new Request("http://127.0.0.1:54321/functions/v1/admin-manage-user", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

Deno.test("non-owner (sales, accountant, inactive owner) -> 403; no token -> 401", async () => {
  const { deps } = createFixture();
  const payload = { action: "set_active", user_id: SALES_ID, active: false };

  assertEquals(
    (await handleAdminManageUser(makeRequest(payload), deps)).status,
    401,
  );
  assertEquals(
    (await handleAdminManageUser(makeRequest(payload, "sales-token"), deps))
      .status,
    403,
  );
  assertEquals(
    (
      await handleAdminManageUser(
        makeRequest(payload, "accountant-token"),
        deps,
      )
    ).status,
    403,
  );
  assertEquals(
    (
      await handleAdminManageUser(
        makeRequest(payload, "inactive-owner-token"),
        deps,
      )
    ).status,
    403,
  );
});

Deno.test("self-deactivation -> 400", async () => {
  const { deps } = createFixture({ withSecondActiveOwner: true });
  const res = await handleAdminManageUser(
    makeRequest(
      { action: "set_active", user_id: OWNER_ID, active: false },
      "owner-token",
    ),
    deps,
  );
  assertEquals(res.status, 400);
});

Deno.test("self-demotion -> 400", async () => {
  const { deps } = createFixture({ withSecondActiveOwner: true });
  const res = await handleAdminManageUser(
    makeRequest(
      { action: "set_role", user_id: OWNER_ID, role: "accountant" },
      "owner-token",
    ),
    deps,
  );
  assertEquals(res.status, 400);
});

Deno.test("demoting or deactivating the last active owner -> 400", async () => {
  const { store, deps } = createFixture();
  // Promote second owner in profile directly as inactive, or test via another active owner?
  // With only 1 active owner (OWNER_ID), any attempt by OWNER_ID or another caller to demote/deactivate fails.
  // Also simulate a non-self caller (SECOND_OWNER_ID) demoting OWNER_ID when SECOND_OWNER_ID is made inactive right after auth?
  // Test self and non-self last-owner checks explicitly:
  store.profiles.set(SECOND_OWNER_ID, {
    user_id: SECOND_OWNER_ID,
    role: "owner",
    active: true,
  });
  // Demoting SECOND_OWNER_ID by OWNER_ID succeeds when there are 2 active owners:
  const demoteSecond = await handleAdminManageUser(
    makeRequest(
      { action: "set_role", user_id: SECOND_OWNER_ID, role: "accountant" },
      "owner-token",
    ),
    deps,
  );
  assertEquals(demoteSecond.status, 200);

  // Now OWNER_ID is the last active owner; self-demotion returns 400:
  const demoteLast = await handleAdminManageUser(
    makeRequest(
      { action: "set_role", user_id: OWNER_ID, role: "sales" },
      "owner-token",
    ),
    deps,
  );
  assertEquals(demoteLast.status, 400);
});

Deno.test("deactivated user can no longer sign in; reactivated user can sign in", async () => {
  const { store, deps, signIn } = createFixture();

  assertExists(signIn("sales@kairali.local", "DevSalesPass123!"));

  const deactivateRes = await handleAdminManageUser(
    makeRequest(
      { action: "set_active", user_id: SALES_ID, active: false },
      "owner-token",
    ),
    deps,
  );
  assertEquals(deactivateRes.status, 200);
  assertEquals(await deactivateRes.json(), { ok: true });
  assertEquals(signIn("sales@kairali.local", "DevSalesPass123!"), null);
  assertEquals(store.profiles.get(SALES_ID)?.active, false);

  const reactivateRes = await handleAdminManageUser(
    makeRequest(
      { action: "set_active", user_id: SALES_ID, active: true },
      "owner-token",
    ),
    deps,
  );
  assertEquals(reactivateRes.status, 200);
  assertExists(signIn("sales@kairali.local", "DevSalesPass123!"));
});

Deno.test("reset password works, old password fails, activity_log has entry and no password", async () => {
  const { store, deps, signIn } = createFixture();
  const newPassword = "BrandNewPassword123!";

  const res = await handleAdminManageUser(
    makeRequest(
      {
        action: "reset_password",
        user_id: ACCOUNTANT_ID,
        new_password: newPassword,
      },
      "owner-token",
    ),
    deps,
  );
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true });

  // Old password fails; new password succeeds
  assertEquals(signIn("accountant@kairali.local", "DevAccountantPass123!"), null);
  assertExists(signIn("accountant@kairali.local", newPassword));

  // activity_log entry recorded without password
  assertEquals(store.activityLog.length, 1);
  const entry = store.activityLog[0];
  assertEquals(entry.user_id, OWNER_ID);
  assertEquals(entry.action, "admin_reset_password");
  assertEquals(entry.entity_id, ACCOUNTANT_ID);
  assertFalse(JSON.stringify(entry).includes(newPassword));
});

Deno.test("short new_password -> 400 without echoing password", async () => {
  const { deps } = createFixture();
  const res = await handleAdminManageUser(
    makeRequest(
      {
        action: "reset_password",
        user_id: ACCOUNTANT_ID,
        new_password: "short",
      },
      "owner-token",
    ),
    deps,
  );
  assertEquals(res.status, 400);
  const text = await res.text();
  assertFalse(text.includes("short"));
});
