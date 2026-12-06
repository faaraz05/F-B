import { describe, it } from "node:test";
import assert from "node:assert/strict";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const HEALTH_URL =
  process.env.HEALTH_FUNCTION_URL ?? `${SUPABASE_URL}/functions/v1/health`;
const ORIGIN = process.env.TEST_ORIGIN ?? "http://localhost:5173";

describe("health Edge Function (local integration)", () => {
  it("returns 200 with { ok: true, time }, 30s Cache-Control, and no secrets", async () => {
    const res = await fetch(HEALTH_URL, {
      method: "GET",
      headers: { Origin: ORIGIN },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control") ?? "", /max-age=30/);

    const text = await res.text();
    const body = JSON.parse(text);
    assert.equal(body.ok, true);
    assert.equal(typeof body.time, "string");
    assert.deepEqual(Object.keys(body).sort(), ["ok", "time"]);
    assert.equal(text.toLowerCase().includes("service_role"), false);
    assert.equal(text.toLowerCase().includes("postgres"), false);
  });
});
