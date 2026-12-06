Deno.env.set("HEALTH_TEST_MODE", "1");

import {
  assertEquals,
  assertExists,
  assertFalse,
} from "jsr:@std/assert@1";
import { handleHealth, resetHealthCache } from "./index.ts";

Deno.test("public GET returns { ok: true, time } with 30s cache header", async () => {
  resetHealthCache();
  let dbCalls = 0;
  let currentTimeMs = 1_000_000;

  const deps = {
    async pingDb() {
      dbCalls++;
      return "2026-12-06T00:00:00.000Z";
    },
    nowMs: () => currentTimeMs,
  };

  const res1 = await handleHealth(
    new Request("http://127.0.0.1:54321/functions/v1/health", {
      method: "GET",
      headers: { Origin: "http://localhost:5173" },
    }),
    deps,
  );
  assertEquals(res1.status, 200);
  assertEquals(
    res1.headers.get("Cache-Control"),
    "public, max-age=30, s-maxage=30",
  );
  assertEquals(
    res1.headers.get("Access-Control-Allow-Origin"),
    "http://localhost:5173",
  );
  const body1 = await res1.json();
  assertEquals(body1.ok, true);
  assertExists(body1.time);
  assertEquals(dbCalls, 1);

  // Within 30 seconds: serves cached response without another DB call
  currentTimeMs += 15_000;
  const res2 = await handleHealth(
    new Request("http://127.0.0.1:54321/functions/v1/health", {
      method: "GET",
    }),
    deps,
  );
  assertEquals(res2.status, 200);
  assertEquals(dbCalls, 1);

  // Past 30 seconds: refreshes from DB
  currentTimeMs += 20_000;
  const res3 = await handleHealth(
    new Request("http://127.0.0.1:54321/functions/v1/health", {
      method: "GET",
    }),
    deps,
  );
  assertEquals(res3.status, 200);
  assertEquals(dbCalls, 2);
});

Deno.test("DB failure returns 503 { ok: false } without leaking details", async () => {
  resetHealthCache();
  const res = await handleHealth(
    new Request("http://127.0.0.1:54321/functions/v1/health", {
      method: "GET",
    }),
    {
      async pingDb() {
        throw new Error("Postgres 17.12 secret connection string leaked");
      },
    },
  );
  assertEquals(res.status, 503);
  const text = await res.text();
  assertEquals(JSON.parse(text), { ok: false });
  assertFalse(text.includes("Postgres"));
  assertFalse(text.includes("secret"));
});
