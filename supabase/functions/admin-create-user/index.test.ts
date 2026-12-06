Deno.env.set("ADMIN_CREATE_USER_TEST_MODE", "1");

import {
  assertEquals,
  assertExists,
  assertFalse,
} from "jsr:@std/assert@1";
import { type AuthDependencies } from "../_shared/auth.ts";
import { handleAdminCreateUser } from "./index.ts";

interface Store {
  tokens: Map<string, string>;
  authUsers: Map<string, { id: string; email: string; password: string }>;
  employees: Map<
    number,
    { id: number; name: string; job_title: string | null; phone: string | null }
  >;
  profiles: Map<
    string,
    { user_id: string; employee_id: number; role: string; active: boolean }
  >;
  nextEmpId: number;
  failEmployeeInsert?: boolean;
  failProfileInsert?: boolean;
}

function createMemoryFixture(): {
  store: Store;
  deps: AuthDependencies;
  signIn(email: string, password: string): string | null;
} {
  const store: Store = {
    tokens: new Map([
      ["owner-token", "owner-uid"],
      ["sales-token", "sales-uid"],
      ["accountant-token", "accountant-uid"],
      ["inactive-owner-token", "inactive-owner-uid"],
    ]),
    authUsers: new Map([
      [
        "owner-uid",
        {
          id: "owner-uid",
          email: "owner@kairali.local",
          password: "DevOwnerPass123!",
        },
      ],
      [
        "sales-uid",
        {
          id: "sales-uid",
          email: "sales@kairali.local",
          password: "DevSalesPass123!",
        },
      ],
      [
        "accountant-uid",
        {
          id: "accountant-uid",
          email: "accountant@kairali.local",
          password: "DevAccountantPass123!",
        },
      ],
      [
        "inactive-owner-uid",
        {
          id: "inactive-owner-uid",
          email: "inactive@kairali.local",
          password: "OldOwnerPass123!",
        },
      ],
    ]),
    employees: new Map([
      [1, { id: 1, name: "Local Owner", job_title: "Owner", phone: null }],
      [2, { id: 2, name: "Local Sales", job_title: "Sales", phone: null }],
      [
        3,
        {
          id: 3,
          name: "Local Accountant",
          job_title: "Accountant",
          phone: null,
        },
      ],
      [4, { id: 4, name: "Inactive Owner", job_title: "Owner", phone: null }],
    ]),
    profiles: new Map([
      [
        "owner-uid",
        { user_id: "owner-uid", employee_id: 1, role: "owner", active: true },
      ],
      [
        "sales-uid",
        { user_id: "sales-uid", employee_id: 2, role: "sales", active: true },
      ],
      [
        "accountant-uid",
        {
          user_id: "accountant-uid",
          employee_id: 3,
          role: "accountant",
          active: true,
        },
      ],
      [
        "inactive-owner-uid",
        {
          user_id: "inactive-owner-uid",
          employee_id: 4,
          role: "owner",
          active: false,
        },
      ],
    ]),
    nextEmpId: 5,
  };

  let nextUid = 100;

  const deps: AuthDependencies = {
    async getUserByJwt(jwt: string) {
      const id = store.tokens.get(jwt);
      return id ? { id } : null;
    },
    async getProfileByUserId(userId: string) {
      const p = store.profiles.get(userId);
      return p ? { role: p.role, active: p.active } : null;
    },
    serviceClient: {
      async createAuthUser(email: string, password: string) {
        const id = `created-uid-${nextUid++}`;
        store.authUsers.set(id, { id, email, password });
        return { id };
      },
      async deleteAuthUser(userId: string) {
        store.authUsers.delete(userId);
      },
      async insertEmployee(input) {
        if (store.failEmployeeInsert) {
          throw new Error("DB secret detail: constraint xyz on internal_col");
        }
        const id = store.nextEmpId++;
        store.employees.set(id, { id, ...input });
        return { id };
      },
      async deleteEmployee(employeeId: number) {
        store.employees.delete(employeeId);
      },
      async insertProfile(input) {
        if (store.failProfileInsert) {
          throw new Error("DB secret detail: foreign key profiles_fkey");
        }
        store.profiles.set(input.user_id, {
          user_id: input.user_id,
          employee_id: input.employee_id,
          role: input.role,
          active: true,
        });
      },
    },
  };

  function signIn(email: string, password: string): string | null {
    for (const user of store.authUsers.values()) {
      if (user.email === email && user.password === password) {
        const token = `jwt-for-${user.id}`;
        store.tokens.set(token, user.id);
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
  method = "POST",
): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Origin: origin,
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return new Request("http://127.0.0.1:54321/functions/v1/admin-create-user", {
    method,
    headers,
    body: method === "OPTIONS" ? undefined : JSON.stringify(body),
  });
}

const VALID_PAYLOAD = {
  email: "new.sales@kairali.local",
  password: "StrongPassword123!",
  full_name: "Ravi Kumar",
  job_title: "Field Sales",
  phone: "9876543210",
  role: "sales",
};

Deno.test("no token -> 401", async () => {
  const { deps } = createMemoryFixture();
  const res = await handleAdminCreateUser(makeRequest(VALID_PAYLOAD), deps);
  assertEquals(res.status, 401);
});

Deno.test("sales token -> 403", async () => {
  const { deps } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "sales-token"),
    deps,
  );
  assertEquals(res.status, 403);
});

Deno.test("accountant token -> 403", async () => {
  const { deps } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "accountant-token"),
    deps,
  );
  assertEquals(res.status, 403);
});

Deno.test("inactive owner -> 403", async () => {
  const { deps } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "inactive-owner-token"),
    deps,
  );
  assertEquals(res.status, 403);
});

Deno.test("CORS allows configured origin, handles OPTIONS, never '*'", async () => {
  const { deps } = createMemoryFixture();

  const preflight = await handleAdminCreateUser(
    makeRequest({}, undefined, "http://localhost:5173", "OPTIONS"),
    deps,
  );
  assertEquals(preflight.status, 204);
  assertEquals(
    preflight.headers.get("Access-Control-Allow-Origin"),
    "http://localhost:5173",
  );

  const blocked = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token", "https://evil.example"),
    deps,
  );
  assertEquals(blocked.status, 403);
  assertEquals(blocked.headers.get("Access-Control-Allow-Origin"), null);
});

Deno.test("invalid email or short password -> 400 without echoing password", async () => {
  const { deps } = createMemoryFixture();

  const badEmailRes = await handleAdminCreateUser(
    makeRequest({ ...VALID_PAYLOAD, email: "not-an-email" }, "owner-token"),
    deps,
  );
  assertEquals(badEmailRes.status, 400);

  const shortPassRes = await handleAdminCreateUser(
    makeRequest({ ...VALID_PAYLOAD, password: "short" }, "owner-token"),
    deps,
  );
  assertEquals(shortPassRes.status, 400);
  const bodyText = await shortPassRes.text();
  assertFalse(bodyText.includes("short"));
});

Deno.test("owner token creates user who can log in; returns only { user_id, role }", async () => {
  const { store, deps, signIn } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token"),
    deps,
  );
  assertEquals(res.status, 201);

  const body = await res.json();
  assertEquals(Object.keys(body).sort(), ["role", "user_id"]);
  assertExists(body.user_id);
  assertEquals(body.role, "sales");

  const profile = store.profiles.get(body.user_id);
  assertExists(profile);
  assertEquals(profile.role, "sales");
  assertEquals(profile.active, true);

  const token = signIn(VALID_PAYLOAD.email, VALID_PAYLOAD.password);
  assertExists(token);
});

Deno.test("forced failure on employee insert leaves no orphan auth user and hides internal error", async () => {
  const { store, deps } = createMemoryFixture();
  store.failEmployeeInsert = true;
  const initialAuthCount = store.authUsers.size;

  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token"),
    deps,
  );
  assertEquals(res.status, 500);
  assertEquals(store.authUsers.size, initialAuthCount);

  const bodyText = await res.text();
  assertFalse(bodyText.includes("DB secret detail"));
});

Deno.test("forced failure on profile insert removes both employee and auth user", async () => {
  const { store, deps } = createMemoryFixture();
  store.failProfileInsert = true;
  const initialAuthCount = store.authUsers.size;
  const initialEmpCount = store.employees.size;

  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token"),
    deps,
  );
  assertEquals(res.status, 500);
  assertEquals(store.authUsers.size, initialAuthCount);
  assertEquals(store.employees.size, initialEmpCount);

  const bodyText = await res.text();
  assertFalse(bodyText.includes("DB secret detail"));
});
