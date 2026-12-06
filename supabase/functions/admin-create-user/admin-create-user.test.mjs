import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const FUNCTION_URL =
  process.env.FUNCTION_URL ??
  `${SUPABASE_URL}/functions/v1/admin-create-user`;
const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const ORIGIN = process.env.TEST_ORIGIN ?? "http://localhost:5173";
const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_Kairali";

function randomPassword() {
  return `Tst!${crypto.randomBytes(12).toString("hex")}`;
}

function runLocalPsql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A"],
    { input: sql, encoding: "utf8" },
  ).trim();
}

async function adminRequest(path, method = "GET", body) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

async function signIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

async function callFunction(payload, token) {
  const headers = {
    "Content-Type": "application/json",
    Origin: ORIGIN,
  };
  if (ANON_KEY) {
    headers.apikey = ANON_KEY;
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(FUNCTION_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  return { status: res.status, text, data: text ? JSON.parse(text) : null };
}

describe("admin-create-user Edge Function (local integration)", () => {
  const createdUserIds = [];
  const createdEmployeeIds = [];
  const runId = crypto.randomBytes(4).toString("hex");

  let ownerToken = "";
  let salesToken = "";
  let accountantToken = "";
  let inactiveOwnerToken = "";

  async function createFixtureUser(role, active) {
    const email = `test.${role}.${active ? "active" : "inactive"}.${runId}@kairali.local`;
    const password = randomPassword();

    const authRes = await adminRequest("/auth/v1/admin/users", "POST", {
      email,
      password,
      email_confirm: true,
    });
    assert.equal(authRes.status, 200);
    const userId = authRes.data.id;
    createdUserIds.push(userId);

    const empRes = await fetch(`${SUPABASE_URL}/rest/v1/employees`, {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        name: `Test ${role} ${runId}`,
        job_title: role,
        active: true,
      }),
    });
    assert.equal(empRes.status, 201);
    const [employee] = await empRes.json();
    createdEmployeeIds.push(employee.id);

    const profRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles`, {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: userId,
        employee_id: employee.id,
        role,
        active: true,
      }),
    });
    assert.equal(profRes.status, 201);

    const loginRes = await signIn(email, password);
    assert.equal(loginRes.status, 200);
    const token = loginRes.data.access_token;
    assert.ok(token);

    if (!active) {
      const patchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          headers: {
            apikey: SERVICE_ROLE_KEY,
            Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ active: false }),
        },
      );
      assert.equal(patchRes.status, 204);
    }

    return token;
  }

  before(async () => {
    assert.ok(ANON_KEY, "SUPABASE_ANON_KEY must be set in environment");
    assert.ok(
      SERVICE_ROLE_KEY,
      "SUPABASE_SERVICE_ROLE_KEY must be set in environment",
    );

    ownerToken = await createFixtureUser("owner", true);
    salesToken = await createFixtureUser("sales", true);
    accountantToken = await createFixtureUser("accountant", true);
    inactiveOwnerToken = await createFixtureUser("owner", false);
  });

  after(async () => {
    for (const userId of createdUserIds) {
      await adminRequest(`/auth/v1/admin/users/${userId}`, "DELETE").catch(
        () => {},
      );
    }
    for (const empId of createdEmployeeIds) {
      await fetch(`${SUPABASE_URL}/rest/v1/employees?id=eq.${empId}`, {
        method: "DELETE",
        headers: {
          apikey: SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        },
      }).catch(() => {});
    }
  });

  it("no token -> 401", async () => {
    const res = await callFunction({
      email: `notoken.${runId}@kairali.local`,
      password: randomPassword(),
      full_name: "No Token User",
      role: "sales",
    });
    assert.equal(res.status, 401);
  });

  it("sales token -> 403", async () => {
    const res = await callFunction(
      {
        email: `salesblocked.${runId}@kairali.local`,
        password: randomPassword(),
        full_name: "Blocked Sales",
        role: "sales",
      },
      salesToken,
    );
    assert.equal(res.status, 403);
  });

  it("accountant token -> 403", async () => {
    const res = await callFunction(
      {
        email: `acctblocked.${runId}@kairali.local`,
        password: randomPassword(),
        full_name: "Blocked Accountant",
        role: "sales",
      },
      accountantToken,
    );
    assert.equal(res.status, 403);
  });

  it("inactive owner -> 403", async () => {
    const res = await callFunction(
      {
        email: `inactiveblocked.${runId}@kairali.local`,
        password: randomPassword(),
        full_name: "Blocked Inactive",
        role: "sales",
      },
      inactiveOwnerToken,
    );
    assert.equal(res.status, 403);
  });

  it("invalid email or short password -> 400 without echoing password", async () => {
    const badEmail = await callFunction(
      {
        email: "not-an-email",
        password: randomPassword(),
        full_name: "Bad Email",
        role: "sales",
      },
      ownerToken,
    );
    assert.equal(badEmail.status, 400);

    const shortPassword = "short";
    const badPass = await callFunction(
      {
        email: `shortpass.${runId}@kairali.local`,
        password: shortPassword,
        full_name: "Short Pass",
        role: "sales",
      },
      ownerToken,
    );
    assert.equal(badPass.status, 400);
    assert.equal(badPass.text.includes(shortPassword), false);
  });

  it("owner token creates a user who can then log in and returns only { user_id, role }", async () => {
    const newEmail = `created.user.${runId}@kairali.local`;
    const newPassword = randomPassword();

    const res = await callFunction(
      {
        email: newEmail,
        password: newPassword,
        full_name: `Created User ${runId}`,
        job_title: "Field Sales",
        phone: "9876543210",
        role: "sales",
      },
      ownerToken,
    );
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.data).sort(), ["role", "user_id"]);
    assert.equal(res.data.role, "sales");
    assert.ok(res.data.user_id);
    assert.equal(res.text.includes(newPassword), false);

    createdUserIds.push(res.data.user_id);

    const loginRes = await signIn(newEmail, newPassword);
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.data.access_token);
  });

  it("forced failure after auth-user creation leaves no orphan auth user or employee row", async () => {
    const failEmail = `rollback.${runId}@kairali.local`;
    const failEmployeeName = `Rollback User ${runId}`;

    runLocalPsql(`
      create or replace function public.test_force_profile_fail()
      returns trigger language plpgsql as $$
      begin
        raise exception 'forced test failure on profile insert';
      end;
      $$;
      create trigger trg_test_force_profile_fail
        before insert on public.profiles
        for each row execute function public.test_force_profile_fail();
    `);

    try {
      const res = await callFunction(
        {
          email: failEmail,
          password: randomPassword(),
          full_name: failEmployeeName,
          role: "sales",
        },
        ownerToken,
      );
      assert.equal(res.status, 500);

      const authCount = runLocalPsql(
        `select count(*) from auth.users where email = '${failEmail}';`,
      );
      assert.equal(authCount, "0");

      const empCount = runLocalPsql(
        `select count(*) from public.employees where name = '${failEmployeeName}';`,
      );
      assert.equal(empCount, "0");
    } finally {
      runLocalPsql(`
        drop trigger if exists trg_test_force_profile_fail on public.profiles;
        drop function if exists public.test_force_profile_fail();
      `);
    }
  });
});
