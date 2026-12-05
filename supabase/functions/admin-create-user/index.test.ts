Deno.env.set("ADMIN_CREATE_USER_TEST_MODE", "1");

import {
  assertEquals,
  assertExists,
  assertFalse,
} from "jsr:@std/assert@1";
import {
  type AdminCreateUserClients,
  handleAdminCreateUser,
} from "./index.ts";

interface Store {
  tokens: Map<string, string>;
  authUsers: Map<string, { id: string; email: string; password: string }>;
  employees: Map<number, { id: number; name: string; job_title: string | null; phone: string | null }>;
  profiles: Map<string, { user_id: string; employee_id: number; role: string; active: boolean }>;
  nextEmpId: number;
  failEmployeeInsert?: boolean;
  failProfileInsert?: boolean;
}

function createMemoryFixture(): {
  store: Store;
  clients: AdminCreateUserClients;
} {
  const store: Store = {
    tokens: new Map([
      ["owner-token", "owner-uid"],
      ["sales-token", "sales-uid"],
      ["accountant-token", "accountant-uid"],
      ["inactive-owner-token", "inactive-owner-uid"],
    ]),
    authUsers: new Map([
      ["owner-uid", { id: "owner-uid", email: "owner@kairali.local", password: "DevOwnerPass123!" }],
      ["sales-uid", { id: "sales-uid", email: "sales@kairali.local", password: "SalesPass123!" }],
      ["accountant-uid", { id: "accountant-uid", email: "acct@kairali.local", password: "AcctPass123!" }],
      ["inactive-owner-uid", { id: "inactive-owner-uid", email: "old@kairali.local", password: "OldPass123!" }],
    ]),
    employees: new Map([
      [1, { id: 1, name: "Owner", job_title: "Owner", phone: null }],
      [2, { id: 2, name: "Sales", job_title: "Sales", phone: null }],
      [3, { id: 3, name: "Accountant", job_title: "Accountant", phone: null }],
      [4, { id: 4, name: "Old Owner", job_title: "Owner", phone: null }],
    ]),
    profiles: new Map([
      ["owner-uid", { user_id: "owner-uid", employee_id: 1, role: "owner", active: true }],
      ["sales-uid", { user_id: "sales-uid", employee_id: 2, role: "sales", active: true }],
      ["accountant-uid", { user_id: "accountant-uid", employee_id: 3, role: "accountant", active: true }],
      ["inactive-owner-uid", { user_id: "inactive-owner-uid", employee_id: 4, role: "owner", active: false }],
    ]),
    nextEmpId: 5,
  };

  let nextUid = 100;

  const clients: AdminCreateUserClients = {
    async getCallerUser(jwt: string) {
      const id = store.tokens.get(jwt);
      return id ? { id } : null;
    },
    async getCallerProfile(userId: string) {
      const p = store.profiles.get(userId);
      return p ? { role: p.role, active: p.active } : null;
    },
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
        throw new Error("Simulated employee insert failure");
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
        throw new Error("Simulated profile insert failure");
      }
      store.profiles.set(input.user_id, {
        user_id: input.user_id,
        employee_id: input.employee_id,
        role: input.role,
        active: true,
      });
    },
  };

  return { store, clients };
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
  return new Request("http://127.0.0.1:54321/functions/v1/admin-create-user", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

const VALID_PAYLOAD = {
  email: "new.sales@kairali.local",
  password: "StrongPassword123!",
  name: "Ravi Kumar",
  job_title: "Field Sales",
  phone: "9876543210",
  role: "sales",
};

Deno.test("rejects request with no token (401)", async () => {
  const { clients } = createMemoryFixture();
  const res = await handleAdminCreateUser(makeRequest(VALID_PAYLOAD), clients);
  assertEquals(res.status, 401);
});

Deno.test("rejects sales user token (403)", async () => {
  const { clients } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "sales-token"),
    clients,
  );
  assertEquals(res.status, 403);
});

Deno.test("rejects accountant user token (403)", async () => {
  const { clients } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "accountant-token"),
    clients,
  );
  assertEquals(res.status, 403);
});

Deno.test("rejects inactive owner token (403)", async () => {
  const { clients } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "inactive-owner-token"),
    clients,
  );
  assertEquals(res.status, 403);
});

Deno.test("rejects disallowed CORS origin without wildcard", async () => {
  const { clients } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token", "https://evil.example"),
    clients,
  );
  assertEquals(res.status, 403);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), null);
});

Deno.test("rejects short password (< 10 chars) without echoing it", async () => {
  const { clients } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest({ ...VALID_PAYLOAD, password: "short" }, "owner-token"),
    clients,
  );
  assertEquals(res.status, 400);
  const text = await res.text();
  assertFalse(text.includes("short"));
});

Deno.test("owner token creates user, returns only id and role, never echoes password", async () => {
  const { store, clients } = createMemoryFixture();
  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token"),
    clients,
  );
  assertEquals(res.status, 201);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "http://localhost:5173");

  const body = await res.json();
  assertEquals(Object.keys(body).sort(), ["id", "role"]);
  assertExists(body.id);
  assertEquals(body.role, "sales");
  assertEquals(body.password, undefined);

  const authUser = store.authUsers.get(body.id);
  assertExists(authUser);
  assertEquals(authUser.email, VALID_PAYLOAD.email);
  assertEquals(authUser.password, VALID_PAYLOAD.password);

  const profile = store.profiles.get(body.id);
  assertExists(profile);
  assertEquals(profile.role, "sales");
  assertEquals(profile.active, true);
});

Deno.test("failed employee insert deletes auth user and leaves no orphan", async () => {
  const { store, clients } = createMemoryFixture();
  store.failEmployeeInsert = true;
  const initialCount = store.authUsers.size;

  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token"),
    clients,
  );
  assertEquals(res.status, 500);
  assertEquals(store.authUsers.size, initialCount);
});

Deno.test("failed profile insert deletes employee and auth user, leaving no orphans", async () => {
  const { store, clients } = createMemoryFixture();
  store.failProfileInsert = true;
  const initialAuthCount = store.authUsers.size;
  const initialEmpCount = store.employees.size;

  const res = await handleAdminCreateUser(
    makeRequest(VALID_PAYLOAD, "owner-token"),
    clients,
  );
  assertEquals(res.status, 500);
  assertEquals(store.authUsers.size, initialAuthCount);
  assertEquals(store.employees.size, initialEmpCount);
});
