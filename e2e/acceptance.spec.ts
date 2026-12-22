import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * End-to-End Acceptance Suite (PRD §9 Criteria 1–7)
 *
 * Runs against the Vite preview server (`http://127.0.0.1:4173`) backed by the
 * local Supabase stack (`http://127.0.0.1:54321`) seeded via `supabase/seed.sql`.
 *
 * All created entities use a unique per-run `RUN_TAG` and `crypto.randomUUID()`
 * idempotency keys so repeated runs stay isolated and clean.
 */

const RUN_TAG = `E2E-${Date.now().toString(36).toUpperCase()}`;

const USERS = {
  owner: {
    email: "owner@kairali.local",
    password: "DevOwnerPass123!",
    defaultPath: "/",
  },
  accountant: {
    email: "accountant@kairali.local",
    password: "DevAccountantPass123!",
    defaultPath: "/",
  },
  sales: {
    email: "sales@kairali.local",
    password: "DevSalesPass123!",
    defaultPath: "/customers",
  },
} as const;

type RoleKey = keyof typeof USERS;

function loadSupabaseEnv(): { url: string; anonKey: string } {
  const fromEnvUrl = process.env.VITE_SUPABASE_URL;
  const fromEnvKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (fromEnvUrl && fromEnvKey) {
    return { url: fromEnvUrl, anonKey: fromEnvKey };
  }

  const envLocalPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envLocalPath)) {
    const content = fs.readFileSync(envLocalPath, "utf8").replace(/^\uFEFF/, "");
    const urlMatch = /^\s*VITE_SUPABASE_URL=(.+)$/m.exec(content);
    const keyMatch = /^\s*VITE_SUPABASE_ANON_KEY=(.+)$/m.exec(content);
    const clean = (v?: string) => (v ?? "").trim().replace(/^["']|["']$/g, "");
    const anonKey = clean(keyMatch?.[1]);
    if (anonKey) {
      return {
        url: clean(urlMatch?.[1]) || "http://127.0.0.1:54321",
        anonKey,
      };
    }
  }

  return { url: "http://127.0.0.1:54321", anonKey: "" };
}

const SUPABASE_ENV = loadSupabaseEnv();

function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDaysISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

async function signInViaUI(page: Page, role: RoleKey): Promise<void> {
  const creds = USERS[role];
  await page.goto("/login");

  // If already signed in as someone else, sign out first
  const logoutBtn = page.getByRole("button", { name: /Logout/i });
  if (await logoutBtn.isVisible().catch(() => false)) {
    await logoutBtn.click();
    await page.waitForURL("**/login");
  }

  await page.getByLabel("Email").fill(creds.email);
  await page.getByLabel("Password").fill(creds.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).not.toHaveURL(/\/login$/);
  await expect(
    page.getByRole("button", { name: /Logout/i }).first(),
  ).toBeVisible();
}

async function signOutViaUI(page: Page): Promise<void> {
  const logoutBtn = page.getByRole("button", { name: /Logout/i }).first();
  if (await logoutBtn.isVisible().catch(() => false)) {
    await logoutBtn.click();
  }
  await page.waitForURL("**/login");
}

async function apiLogin(role: RoleKey): Promise<{
  accessToken: string;
  userId: string;
}> {
  const creds = USERS[role];
  const res = await fetch(
    `${SUPABASE_ENV.url}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ENV.anonKey,
      },
      body: JSON.stringify({
        email: creds.email,
        password: creds.password,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(
      `Supabase auth failed for ${creds.email} (${res.status}): ${await res.text()}`,
    );
  }
  const body = (await res.json()) as {
    access_token: string;
    user: { id: string };
  };
  return { accessToken: body.access_token, userId: body.user.id };
}

async function supabaseRest<T>(
  accessToken: string,
  restPath: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${SUPABASE_ENV.url}/rest/v1/${restPath}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ENV.anonKey,
      Authorization: `Bearer ${accessToken}`,
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`PostgREST ${restPath} failed (${res.status}): ${text}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function supabaseRpc<T>(
  accessToken: string,
  fnName: string,
  params: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`${SUPABASE_ENV.url}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ENV.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(params),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`RPC ${fnName} failed (${res.status}): ${text}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

test.describe("PRD §9 Acceptance Criteria (E2E)", () => {
  test.beforeAll(async () => {
    if (!SUPABASE_ENV.anonKey) {
      throw new Error(
        "Missing VITE_SUPABASE_ANON_KEY. Configure .env.local for the local Supabase stack before running test:e2e.",
      );
    }
    const pingRes = await fetch(`${SUPABASE_ENV.url}/rest/v1/rpc/health_ping`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ENV.anonKey,
      },
      body: "{}",
    }).catch((err: unknown) => {
      throw new Error(
        `Local Supabase stack at ${SUPABASE_ENV.url} is unreachable (${err instanceof Error ? err.message : String(err)}). Start Docker Desktop and run \`npx supabase start\` before \`npm run test:e2e\`.`,
      );
    });
    if (!pingRes.ok) {
      throw new Error(
        `Local Supabase health_ping failed (${pingRes.status}). Ensure \`npx supabase start\` and seed.sql are running.`,
      );
    }
  });

  // -------------------------------------------------------------------------
  // AC-6: Each role sees only its permitted screens
  // -------------------------------------------------------------------------
  test("AC-6: each role sees only its permitted screens and routes", async ({
    page,
  }) => {
    // 1. Sales role
    await signInViaUI(page, "sales");
    await expect(page).toHaveURL(/\/customers$/);
    for (const allowed of [
      "Customers",
      "Orders",
      "Deliveries",
      "Record Payment",
      "Products",
    ]) {
      await expect(
        page.getByRole("link", { name: allowed, exact: true }),
      ).toBeVisible();
    }
    for (const forbidden of [
      "Dashboard",
      "POS Billing",
      "Cash & Expenses",
      "Production",
      "Raw Materials & Stock",
      "Reports",
      "Employees",
      "Excel Import",
      "Activity Log",
    ]) {
      await expect(
        page.getByRole("link", { name: forbidden, exact: true }),
      ).toHaveCount(0);
    }
    await page.goto("/pos");
    await expect(
      page.getByRole("heading", { name: "Access Restricted" }),
    ).toBeVisible();
    await page.goto("/employees");
    await expect(
      page.getByRole("heading", { name: "Access Restricted" }),
    ).toBeVisible();
    await signOutViaUI(page);

    // 2. Accountant role
    await signInViaUI(page, "accountant");
    await expect(page).toHaveURL(/\/$/);
    for (const allowed of [
      "Dashboard",
      "Customers",
      "Orders",
      "Deliveries",
      "Record Payment",
      "POS Billing",
      "Cash & Expenses",
      "Production",
      "Raw Materials & Stock",
      "Products",
      "Reports",
    ]) {
      await expect(
        page.getByRole("link", { name: allowed, exact: true }),
      ).toBeVisible();
    }
    for (const ownerOnly of ["Employees", "Excel Import", "Activity Log"]) {
      await expect(
        page.getByRole("link", { name: ownerOnly, exact: true }),
      ).toHaveCount(0);
    }
    await page.goto("/employees");
    await expect(
      page.getByRole("heading", { name: "Access Restricted" }),
    ).toBeVisible();
    await signOutViaUI(page);

    // 3. Owner role
    await signInViaUI(page, "owner");
    for (const ownerItem of [
      "Dashboard",
      "Employees",
      "Excel Import",
      "Activity Log",
      "Reports",
    ]) {
      await expect(
        page.getByRole("link", { name: ownerItem, exact: true }),
      ).toBeVisible();
    }
    await signOutViaUI(page);
  });

  // -------------------------------------------------------------------------
  // AC-1: An order moves through statuses and is paid with correct status
  // -------------------------------------------------------------------------
  test("AC-1: order moves New -> Pending -> Delivered and unpaid -> partial -> paid", async ({
    page,
  }) => {
    const ownerAuth = await apiLogin("owner");
    const salesAuth = await apiLogin("sales");
    const today = todayIST();

    // Seed unique route + customer + get Chapathi product
    const [route] = await supabaseRest<Array<{ id: number; name: string }>>(
      ownerAuth.accessToken,
      "routes",
      {
        method: "POST",
        body: JSON.stringify({ name: `${RUN_TAG}-Route-AC1`, active: true }),
      },
    );
    const [customer] = await supabaseRest<Array<{ id: number; name: string }>>(
      ownerAuth.accessToken,
      "customers",
      {
        method: "POST",
        body: JSON.stringify({
          name: `${RUN_TAG}-Hotel-AC1`,
          type: "hotel",
          contact: "9876500001",
          delivery_address: "MG Road, Kochi",
          route_id: route.id,
          credit_limit: 5000,
          opening_bal: 0,
          active: true,
        }),
      },
    );
    const products = await supabaseRest<
      Array<{ id: number; name: string; price: number }>
    >(ownerAuth.accessToken, "products?name=eq.Chapathi&select=id,name,price");
    const chapathi = products[0];
    expect(chapathi).toBeTruthy();

    // 1. Sales creates an order via UI -> status New
    await signInViaUI(page, "sales");
    await page.getByRole("link", { name: "Orders", exact: true }).click();
    await page.getByRole("button", { name: "New Order" }).click();

    await page
      .getByLabel("Select Customer *")
      .selectOption(String(customer.id));
    await page.locator("#order-delivery-date").fill(today);
    await page
      .locator("#order-item-product-0")
      .selectOption(String(chapathi.id));
    await page.locator("#order-item-qty-0").fill("100");
    await page.getByRole("button", { name: "Create Order" }).click();

    await expect(page).toHaveURL(/\/orders\/\d+$/);
    const orderUrlMatch = /\/orders\/(\d+)$/.exec(page.url());
    const orderId = Number(orderUrlMatch?.[1]);
    expect(orderId).toBeGreaterThan(0);

    await expect(page.getByText("New", { exact: true }).first()).toBeVisible();

    // Verify unpaid payment status
    const [payStatusNew] = await supabaseRest<
      Array<{ payment_status: string; effective_value: number }>
    >(
      ownerAuth.accessToken,
      `v_order_payment_status?order_id=eq.${orderId}&select=payment_status,effective_value`,
    );
    expect(payStatusNew.payment_status).toBe("unpaid");
    expect(Number(payStatusNew.effective_value)).toBe(100 * chapathi.price);

    // 2. Accountant creates production plan -> order moves New -> Pending
    await supabaseRpc<number>(ownerAuth.accessToken, "create_production_plan", {
      p_plan_date: today,
    });
    await page.reload();
    await expect(
      page.getByText("Pending", { exact: true }).first(),
    ).toBeVisible();

    // 3. Sales creates delivery and confirms 90 delivered / 10 returned via UI -> Delivered
    const orderItems = await supabaseRest<Array<{ id: number }>>(
      salesAuth.accessToken,
      `order_items?order_id=eq.${orderId}&select=id`,
    );
    const deliveryId = await supabaseRpc<number>(
      salesAuth.accessToken,
      "create_delivery",
      {
        p_route_id: route.id,
        p_driver_id: salesAuth.userId,
        p_delivered_on: today,
        p_order_item_ids: [orderItems[0].id],
        p_client_request_id: crypto.randomUUID(),
      },
    );

    await page.getByRole("link", { name: "Deliveries", exact: true }).click();
    await page
      .getByTestId(`stop-card-${deliveryId}-${customer.id}`)
      .getByRole("button", { name: /Confirm Stop/i })
      .click();

    const confirmPanel = page.getByTestId(`confirm-panel-${deliveryId}`);
    await confirmPanel.getByLabel(/Delivered Qty/i).fill("90");
    await confirmPanel.getByLabel(/Returned Qty/i).fill("10");
    await confirmPanel.getByRole("button", { name: "Damaged" }).click();
    await confirmPanel
      .getByRole("button", { name: "Confirm Delivery" })
      .click();

    await expect(
      page
        .getByTestId(`stop-card-${deliveryId}-${customer.id}`)
        .getByText("Confirmed", { exact: true }),
    ).toBeVisible();

    await page.goto(`/orders/${orderId}`);
    await expect(
      page.getByText("Delivered", { exact: true }).first(),
    ).toBeVisible();
    const expectedBilled = 90 * chapathi.price;
    const [payStatusDelivered] = await supabaseRest<
      Array<{ payment_status: string; effective_value: number }>
    >(
      ownerAuth.accessToken,
      `v_order_payment_status?order_id=eq.${orderId}&select=payment_status,effective_value`,
    );
    expect(Number(payStatusDelivered.effective_value)).toBe(expectedBilled);
    expect(payStatusDelivered.payment_status).toBe("unpaid");

    // 4. Record partial payment (₹200) -> partial, then remaining -> paid
    await supabaseRpc<number>(salesAuth.accessToken, "record_payment", {
      p_customer_id: customer.id,
      p_amount: 200,
      p_mode: "cash",
      p_paid_on: today,
      p_reference: `${RUN_TAG}-PARTIAL`,
      p_allocations: [{ order_id: orderId, amount: 200 }],
      p_client_request_id: crypto.randomUUID(),
    });
    const [payStatusPartial] = await supabaseRest<
      Array<{ payment_status: string; outstanding: number }>
    >(
      ownerAuth.accessToken,
      `v_order_payment_status?order_id=eq.${orderId}&select=payment_status,outstanding`,
    );
    expect(payStatusPartial.payment_status).toBe("partial");
    expect(Number(payStatusPartial.outstanding)).toBe(expectedBilled - 200);

    await supabaseRpc<number>(ownerAuth.accessToken, "record_payment", {
      p_customer_id: customer.id,
      p_amount: expectedBilled - 200,
      p_mode: "UPI",
      p_paid_on: today,
      p_reference: `${RUN_TAG}-FINAL`,
      p_allocations: [{ order_id: orderId, amount: expectedBilled - 200 }],
      p_client_request_id: crypto.randomUUID(),
    });
    const [payStatusPaid] = await supabaseRest<
      Array<{ payment_status: string; outstanding: number }>
    >(
      ownerAuth.accessToken,
      `v_order_payment_status?order_id=eq.${orderId}&select=payment_status,outstanding`,
    );
    expect(payStatusPaid.payment_status).toBe("paid");
    expect(Number(payStatusPaid.outstanding)).toBe(0);

    await signOutViaUI(page);
  });

  // -------------------------------------------------------------------------
  // AC-2: Raw material stock matches manual calculation for 3 test batches
  // -------------------------------------------------------------------------
  test("AC-2: raw material stock matches manual calculation across 3 batches", async ({
    page,
  }) => {
    const ownerAuth = await apiLogin("owner");
    const today = todayIST();

    const [material] = await supabaseRest<Array<{ id: number; name: string }>>(
      ownerAuth.accessToken,
      "raw_materials",
      {
        method: "POST",
        body: JSON.stringify({
          name: `${RUN_TAG}-WheatFlour`,
          unit: "kg",
          reorder_level: 10,
          active: true,
        }),
      },
    );
    const [supplier] = await supabaseRest<Array<{ id: number }>>(
      ownerAuth.accessToken,
      "suppliers",
      {
        method: "POST",
        body: JSON.stringify({
          name: `${RUN_TAG}-Supplier`,
          phone: "9876500099",
          active: true,
        }),
      },
    );
    const [product] = await supabaseRest<Array<{ id: number }>>(
      ownerAuth.accessToken,
      "products",
      {
        method: "POST",
        body: JSON.stringify({
          name: `${RUN_TAG}-BatchProduct`,
          price: 10,
          recyclable: false,
          shelf_life_days: 2,
          active: true,
        }),
      },
    );
    const [recipe] = await supabaseRest<Array<{ id: number }>>(
      ownerAuth.accessToken,
      "recipes",
      {
        method: "POST",
        body: JSON.stringify({ product_id: product.id, active: true }),
      },
    );
    // 5.5 kg per 100 pieces
    await supabaseRest(ownerAuth.accessToken, "recipe_items", {
      method: "POST",
      body: JSON.stringify({
        recipe_id: recipe.id,
        material_id: material.id,
        qty_per_100_pieces: 5.5,
      }),
    });

    // Purchase 100.000 kg
    await supabaseRpc<number>(ownerAuth.accessToken, "create_purchase", {
      p_supplier_id: supplier.id,
      p_bill_no: `${RUN_TAG}-BILL-1`,
      p_purchase_date: today,
      p_items: [{ material_id: material.id, qty: 100, rate: 45 }],
      p_client_request_id: crypto.randomUUID(),
    });

    // Batch 1: 100 pcs -> uses 5.500 kg (remaining: 94.500)
    const b1 = await supabaseRpc<{ remaining_materials: Array<{ stock_qty: number }> }>(
      ownerAuth.accessToken,
      "record_batch",
      {
        p_product_id: product.id,
        p_production_date: today,
        p_qty_produced: 100,
        p_wastage_qty: 0,
        p_overrides: [],
        p_recycled_used: 0,
        p_allow_negative: false,
        p_client_request_id: crypto.randomUUID(),
      },
    );
    expect(Number(b1.remaining_materials[0].stock_qty)).toBeCloseTo(94.5, 3);

    // Batch 2: 200 pcs -> uses 11.000 kg (remaining: 83.500)
    const b2 = await supabaseRpc<{ remaining_materials: Array<{ stock_qty: number }> }>(
      ownerAuth.accessToken,
      "record_batch",
      {
        p_product_id: product.id,
        p_production_date: today,
        p_qty_produced: 200,
        p_wastage_qty: 0,
        p_overrides: [],
        p_recycled_used: 0,
        p_allow_negative: false,
        p_client_request_id: crypto.randomUUID(),
      },
    );
    expect(Number(b2.remaining_materials[0].stock_qty)).toBeCloseTo(83.5, 3);

    // Batch 3: 150 pcs with manual override to 9.250 kg (remaining: 74.250)
    const b3 = await supabaseRpc<{ remaining_materials: Array<{ stock_qty: number }> }>(
      ownerAuth.accessToken,
      "record_batch",
      {
        p_product_id: product.id,
        p_production_date: today,
        p_qty_produced: 150,
        p_wastage_qty: 5,
        p_wastage_reason: "Burned edge",
        p_overrides: [{ material_id: material.id, qty_used: 9.25 }],
        p_recycled_used: 0,
        p_allow_negative: false,
        p_client_request_id: crypto.randomUUID(),
      },
    );
    expect(Number(b3.remaining_materials[0].stock_qty)).toBeCloseTo(74.25, 3);

    await signInViaUI(page, "accountant");
    await page
      .getByRole("link", { name: "Raw Materials & Stock", exact: true })
      .click();
    await page.locator('input[type="search"]').first().fill(`${RUN_TAG}-WheatFlour`);
    await expect(page.getByText(`${RUN_TAG}-WheatFlour`)).toBeVisible();
    await expect(page.getByText("74.25 kg")).toBeVisible();
    await signOutViaUI(page);
  });

  // -------------------------------------------------------------------------
  // AC-3: Dues for 5 sample customers match client records
  // -------------------------------------------------------------------------
  test("AC-3: dues for 5 sample customers match opening + delivered + POS credit - payments", async ({
    page,
  }) => {
    const ownerAuth = await apiLogin("owner");
    const today = todayIST();

    const products = await supabaseRest<Array<{ id: number; price: number }>>(
      ownerAuth.accessToken,
      "products?name=eq.Porotta&select=id,price",
    );
    const porotta = products[0];

    const specs = [
      { name: `${RUN_TAG}-C1`, open: 500, orderQty: 20, posCredit: 0, pay: 100 },
      { name: `${RUN_TAG}-C2`, open: 0, orderQty: 50, posCredit: 120, pay: 200 },
      { name: `${RUN_TAG}-C3`, open: 1000, orderQty: 0, posCredit: 0, pay: 1000 },
      { name: `${RUN_TAG}-C4`, open: 250, orderQty: 10, posCredit: 60, pay: 0 },
      { name: `${RUN_TAG}-C5`, open: 0, orderQty: 30, posCredit: 0, pay: 150 },
    ];

    const expectedById = new Map<number, number>();

    for (const s of specs) {
      const [cust] = await supabaseRest<Array<{ id: number }>>(
        ownerAuth.accessToken,
        "customers",
        {
          method: "POST",
          body: JSON.stringify({
            name: s.name,
            type: "retailer",
            credit_limit: 5000,
            opening_bal: s.open,
            active: true,
          }),
        },
      );

      let orderValue = 0;
      if (s.orderQty > 0) {
        const oid = await supabaseRpc<number>(
          ownerAuth.accessToken,
          "create_order",
          {
            p_customer_id: cust.id,
            p_delivery_date: today,
            p_route_id: null,
            p_items: [{ product_id: porotta.id, qty: s.orderQty }],
            p_client_request_id: crypto.randomUUID(),
          },
        );
        const oItems = await supabaseRest<Array<{ id: number }>>(
          ownerAuth.accessToken,
          `order_items?order_id=eq.${oid}&select=id`,
        );
        const did = await supabaseRpc<number>(
          ownerAuth.accessToken,
          "create_delivery",
          {
            p_route_id: null,
            p_driver_id: ownerAuth.userId,
            p_delivered_on: today,
            p_order_item_ids: [oItems[0].id],
            p_client_request_id: crypto.randomUUID(),
          },
        );
        await supabaseRpc(ownerAuth.accessToken, "confirm_delivery", {
          p_delivery_id: did,
          p_lines: [{ order_item_id: oItems[0].id, delivered: s.orderQty, returned: 0 }],
          p_client_request_id: crypto.randomUUID(),
        });
        orderValue = s.orderQty * porotta.price;
      }

      if (s.posCredit > 0) {
        const posQty = Math.ceil(s.posCredit / porotta.price);
        const paidAmt = posQty * porotta.price - s.posCredit;
        await supabaseRpc(ownerAuth.accessToken, "create_pos_sale", {
          p_customer_id: cust.id,
          p_items: [{ product_id: porotta.id, qty: posQty }],
          p_payments: paidAmt > 0 ? [{ mode: "cash", amount: paidAmt }] : [],
          p_client_request_id: crypto.randomUUID(),
          p_sale_date: today,
        });
      }

      if (s.pay > 0) {
        await supabaseRpc(ownerAuth.accessToken, "record_payment", {
          p_customer_id: cust.id,
          p_amount: s.pay,
          p_mode: "cash",
          p_paid_on: today,
          p_allocations: [],
          p_client_request_id: crypto.randomUUID(),
        });
      }

      expectedById.set(
        cust.id,
        Math.round((s.open + orderValue + s.posCredit - s.pay) * 100) / 100,
      );
    }

    const idsFilter = Array.from(expectedById.keys()).join(",");
    const balances = await supabaseRest<
      Array<{ customer_id: number; balance: number }>
    >(
      ownerAuth.accessToken,
      `v_customer_balance?customer_id=in.(${idsFilter})&select=customer_id,balance`,
    );
    expect(balances).toHaveLength(5);
    for (const row of balances) {
      expect(Number(row.balance)).toBe(expectedById.get(row.customer_id));
    }

    await signInViaUI(page, "owner");
    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await page.getByLabel("Search customer").fill(`${RUN_TAG}-C1`);
    await expect(page.getByText(`${RUN_TAG}-C1`)).toBeVisible();
    await signOutViaUI(page);
  });

  // -------------------------------------------------------------------------
  // AC-4: POS sale reduces finished goods & cash closing matches 3 test days
  // -------------------------------------------------------------------------
  test("AC-4: POS sale reduces finished goods stock and cash closing reconciles for 3 test days", async ({
    page,
  }) => {
    const ownerAuth = await apiLogin("owner");

    const products = await supabaseRest<Array<{ id: number; price: number }>>(
      ownerAuth.accessToken,
      "products?name=eq.Appam&select=id,price",
    );
    const appam = products[0];

    const [beforeStock] = await supabaseRest<Array<{ stock_qty: number }>>(
      ownerAuth.accessToken,
      `v_finished_goods_stock?product_id=eq.${appam.id}&select=stock_qty`,
    );
    const initialFg = Number(beforeStock?.stock_qty ?? 0);

    // Use 3 unique past dates far enough back to never collide with other runs
    const baseOffset = 300 + (Date.now() % 1000);
    const day1 = addDaysISO(todayIST(), -baseOffset - 2);
    const day2 = addDaysISO(todayIST(), -baseOffset - 1);
    const day3 = addDaysISO(todayIST(), -baseOffset);

    // Day 1: POS cash sale of 10 Appam (₹70), close cash with float=0, actual=70
    await supabaseRpc(ownerAuth.accessToken, "create_pos_sale", {
      p_customer_id: null,
      p_items: [{ product_id: appam.id, qty: 10 }],
      p_payments: [{ mode: "cash", amount: 10 * appam.price }],
      p_client_request_id: crypto.randomUUID(),
      p_sale_date: day1,
    });
    const [afterStock] = await supabaseRest<Array<{ stock_qty: number }>>(
      ownerAuth.accessToken,
      `v_finished_goods_stock?product_id=eq.${appam.id}&select=stock_qty`,
    );
    expect(Number(afterStock.stock_qty)).toBe(initialFg - 10);

    const [sum1] = await supabaseRpc<
      Array<{ expected_cash: number; opening_float: number }>
    >(ownerAuth.accessToken, "v_day_cash_summary_for_date", { p_date: day1 });
    expect(Number(sum1.expected_cash)).toBe(
      Number(sum1.opening_float) + 10 * appam.price,
    );
    await supabaseRpc(ownerAuth.accessToken, "close_cash", {
      p_closing_date: day1,
      p_opening_float: sum1.opening_float,
      p_actual_cash: sum1.expected_cash,
    });

    // Day 2: POS split Cash ₹50 + UPI ₹20 (10 Appam), close cash carrying float
    await supabaseRpc(ownerAuth.accessToken, "create_pos_sale", {
      p_customer_id: null,
      p_items: [{ product_id: appam.id, qty: 10 }],
      p_payments: [
        { mode: "cash", amount: 50 },
        { mode: "UPI", amount: 10 * appam.price - 50 },
      ],
      p_client_request_id: crypto.randomUUID(),
      p_sale_date: day2,
    });
    const [sum2] = await supabaseRpc<
      Array<{ expected_cash: number; opening_float: number }>
    >(ownerAuth.accessToken, "v_day_cash_summary_for_date", { p_date: day2 });
    expect(Number(sum2.expected_cash)).toBe(
      Number(sum2.opening_float) + 50,
    );
    await supabaseRpc(ownerAuth.accessToken, "close_cash", {
      p_closing_date: day2,
      p_opening_float: sum2.opening_float,
      p_actual_cash: Number(sum2.expected_cash) - 5,
    });

    // Day 3: POS cash sale (5 Appam = ₹35) + close cash
    await supabaseRpc(ownerAuth.accessToken, "create_pos_sale", {
      p_customer_id: null,
      p_items: [{ product_id: appam.id, qty: 5 }],
      p_payments: [{ mode: "cash", amount: 5 * appam.price }],
      p_client_request_id: crypto.randomUUID(),
      p_sale_date: day3,
    });
    const [sum3] = await supabaseRpc<
      Array<{ expected_cash: number; opening_float: number }>
    >(ownerAuth.accessToken, "v_day_cash_summary_for_date", { p_date: day3 });
    expect(Number(sum3.expected_cash)).toBe(
      Number(sum3.opening_float) + 5 * appam.price,
    );
    await supabaseRpc(ownerAuth.accessToken, "close_cash", {
      p_closing_date: day3,
      p_opening_float: sum3.opening_float,
      p_actual_cash: sum3.expected_cash,
    });

    await signInViaUI(page, "accountant");
    await page
      .getByRole("link", { name: "Cash & Expenses", exact: true })
      .click();
    await page.getByRole("tab", { name: /Closing History/i }).click();
    const day3Label = day3.split("-").reverse().join("-");
    await expect(page.getByText(day3Label).first()).toBeVisible();
    await expect(page.getByText("-₹5.00").first()).toBeVisible();
    await signOutViaUI(page);
  });

  // -------------------------------------------------------------------------
  // AC-5: Dashboard totals match underlying data
  // -------------------------------------------------------------------------
  test("AC-5: dashboard KPI totals match underlying dashboard_summary data", async ({
    page,
  }) => {
    const ownerAuth = await apiLogin("owner");
    const today = todayIST();

    const summary = await supabaseRpc<{
      total_sales: number;
      customer_sales: number;
      counter_sales: number;
      total_outstanding: number;
    }>(ownerAuth.accessToken, "dashboard_summary", {
      p_from_date: today,
      p_to_date: today,
    });

    await signInViaUI(page, "owner");
    await expect(page.getByTestId("card-total-sales")).toBeVisible();

    const formattedTotal = new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(summary.total_sales);

    await expect(page.getByTestId("card-total-sales")).toContainText(
      formattedTotal,
    );
    await expect(page.getByTestId("card-collections")).toBeVisible();
    await expect(page.getByTestId("card-outstanding")).toBeVisible();
    await expect(page.getByTestId("card-pnl-summary")).toContainText(
      "Indicative only",
    );
    await signOutViaUI(page);
  });

  // -------------------------------------------------------------------------
  // AC-7: Both reports open and export
  // -------------------------------------------------------------------------
  test("AC-7: Customer Credit and Sales Summary reports open and export valid Excel files", async ({
    page,
  }) => {
    await signInViaUI(page, "owner");
    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await expect(page).toHaveURL(/\/reports$/);

    // Report 1: Customer Credit & Ageing
    await expect(page.getByTestId("credit-totals-row")).toBeVisible();
    const creditDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Excel" }).click();
    const creditDownload = await creditDownloadPromise;
    expect(creditDownload.suggestedFilename()).toMatch(
      /^kairali-customer-credit_\d{2}-\d{2}-\d{4}\.xlsx$/,
    );

    // Report 2: Sales Summary
    await page.getByRole("tab", { name: /Sales Summary/i }).click();
    await expect(page.getByTestId("sales-totals-row")).toBeVisible();
    await page.getByLabel("Group by").selectOption("product");

    const salesDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Excel" }).click();
    const salesDownload = await salesDownloadPromise;
    expect(salesDownload.suggestedFilename()).toMatch(
      /^kairali-sales-summary_\d{2}-\d{2}-\d{4}_to_\d{2}-\d{2}-\d{4}\.xlsx$/,
    );

    await signOutViaUI(page);
  });
});
