import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const FUNCTION_URL =
  process.env.MANAGE_FUNCTION_URL ??
  `${SUPABASE_URL}/functions/v1/admin-manage-user`;
const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const ORIGIN = process.env.TEST_ORIGIN ?? "http://localhost:5173";

function randomPassword() {
  return `Tst!${crypto.randomBytes(12).toString("hex")}`;
}

async function adminAuthRequest(path, method = "GET", body) {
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

async function callManageFunction(payload, token) {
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

describe("admin-manage-user Edge Function (local integration)", () => {
  const createdUserIds = [];
  const createdEmployeeIds = [];
  const runId = crypto.randomBytes(4).toString("hex");

  let owner;
  let sales;
  let accountant;
  let target;

  async function createFixtureUser(role, label) {
    const email = `manage.${label}.${runId}@kairali.local`;
    const password = randomPassword();

    const authRes = await adminAuthRequest("/auth/v1/admin/users", "POST", {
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
        name: `Manage ${label} ${runId}`,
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

    return {
      userId,
      email,
      password,
      token: loginRes.data.access_token,
    };
  }

  before(async () => {
    assert.ok(ANON_KEY, "SUPABASE_ANON_KEY must be set in environment");
    assert.ok(
      SERVICE_ROLE_KEY,
      "SUPABASE_SERVICE_ROLE_KEY must be set in environment",
    );

    owner = await createFixtureUser("owner", "owner");
    sales = await createFixtureUser("sales", "sales");
    accountant = await createFixtureUser("accountant", "accountant");
    target = await createFixtureUser("sales", "target");
  });

  after(async () => {
    for (const userId of createdUserIds) {
      await adminAuthRequest(`/auth/v1/admin/users/${userId}`, "DELETE").catch(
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

  it("non-owner -> 403; no token -> 401", async () => {
    const payload = {
      action: "set_active",
      user_id: target.userId,
      active: false,
    };
    assert.equal((await callManageFunction(payload)).status, 401);
    assert.equal((await callManageFunction(payload, sales.token)).status, 403);
    assert.equal(
      (await callManageFunction(payload, accountant.token)).status,
      403,
    );
  });

  it("self-deactivation -> 400", async () => {
    const res = await callManageFunction(
      { action: "set_active", user_id: owner.userId, active: false },
      owner.token,
    );
    assert.equal(res.status, 400);
  });

  it("demoting the last active owner -> 400", async () => {
    // Pause any pre-existing active owners (such as seed owner) temporarily
    const existingRes = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?role=eq.owner&active=eq.true&user_id=neq.${encodeURIComponent(owner.userId)}&select=user_id`,
      {
        headers: {
          apikey: SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        },
      },
    );
    assert.equal(existingRes.status, 200);
    const otherOwners = await existingRes.json();

    try {
      for (const row of otherOwners) {
        await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(row.user_id)}`,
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
      }

      const res = await callManageFunction(
        { action: "set_role", user_id: owner.userId, role: "accountant" },
        owner.token,
      );
      assert.equal(res.status, 400);
    } finally {
      for (const row of otherOwners) {
        await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(row.user_id)}`,
          {
            method: "PATCH",
            headers: {
              apikey: SERVICE_ROLE_KEY,
              Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ active: true }),
          },
        );
      }
    }
  });

  it("deactivated user can no longer sign in; reactivated user can sign in", async () => {
    const deactRes = await callManageFunction(
      { action: "set_active", user_id: target.userId, active: false },
      owner.token,
    );
    assert.equal(deactRes.status, 200);
    assert.deepEqual(deactRes.data, { ok: true });

    const blockedLogin = await signIn(target.email, target.password);
    assert.notEqual(blockedLogin.status, 200);

    const reactRes = await callManageFunction(
      { action: "set_active", user_id: target.userId, active: true },
      owner.token,
    );
    assert.equal(reactRes.status, 200);
    assert.deepEqual(reactRes.data, { ok: true });

    const allowedLogin = await signIn(target.email, target.password);
    assert.equal(allowedLogin.status, 200);
  });

  it("reset password works, old password fails, and activity_log contains entry without password", async () => {
    const newPassword = randomPassword();
    const resetRes = await callManageFunction(
      {
        action: "reset_password",
        user_id: target.userId,
        new_password: newPassword,
      },
      owner.token,
    );
    assert.equal(resetRes.status, 200);
    assert.deepEqual(resetRes.data, { ok: true });

    const oldLogin = await signIn(target.email, target.password);
    assert.notEqual(oldLogin.status, 200);

    const newLogin = await signIn(target.email, newPassword);
    assert.equal(newLogin.status, 200);

    const logRes = await fetch(
      `${SUPABASE_URL}/rest/v1/activity_log?entity_id=eq.${encodeURIComponent(target.userId)}&action=eq.admin_reset_password&order=id.desc&limit=1`,
      {
        headers: {
          apikey: SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        },
      },
    );
    assert.equal(logRes.status, 200);
    const logs = await logRes.json();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].user_id, owner.userId);
    assert.equal(logs[0].entity_id, target.userId);
    assert.equal(JSON.stringify(logs[0]).includes(newPassword), false);
  });
});
