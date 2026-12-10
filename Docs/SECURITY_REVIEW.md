# Kairali Foods ERP — Security Review (Week 5 Hardening)

**Scope:** Database migrations `001`–`011` (`supabase/migrations/`), Supabase config (`supabase/config.jsonc`), Edge Functions (`supabase/functions/`), frontend source (`src/`, `index.html`), documentation (`Docs/`), and Cloudflare headers (`public/_headers`).  
**Audit Date:** 2026-12-10  
**Overall Result:** **PASS — 0 Critical, 0 High findings open.**

---

## 1. Findings Summary

| ID | Area | Severity | Finding / Observation | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | RLS Coverage | Info | All 37 tables in `public` have `ENABLE ROW LEVEL SECURITY` and default-deny semantics; zero policies grant access to `anon` or `public`. | Verified | `001`–`011` migration audit |
| SEC-02 | Immutable Ledgers | Info | `raw_material_movements`, `finished_goods_movements`, `recycled_stock_movements`, `activity_log`, and `cash_closings` revoke `UPDATE`/`DELETE`/`TRUNCATE` from `public, anon, authenticated` AND enforce `BEFORE UPDATE OR DELETE` exception triggers. | Verified | `001`, `004`, `007`, `009` |
| SEC-03 | `SECURITY DEFINER` RPCs | Info | All 32 `SECURITY DEFINER` functions set `SET search_path = ''`, revoke `PUBLIC`/`anon` (except `app.current_role()` and `public.health_ping()`), and enforce `app.current_role()` / `auth.uid()`. | Verified | `001`–`011` migration audit |
| SEC-04 | `activity_log` Direct Insert | Low | `001_foundation.sql` defines `activity_log_insert_authenticated` (`WITH CHECK (app.current_role() IN ('owner', 'accountant', 'sales'))`), even though `app.log_activity()` was elevated to `SECURITY DEFINER` in `004`. `SELECT` remains Owner-only and `UPDATE`/`DELETE`/`TRUNCATE` are blocked. | Accepted (Low; optional future migration to revoke direct `INSERT` on `activity_log`) | `001_foundation.sql:337-339`, `004_masters_stock.sql:236-311` |
| SEC-05 | Service-Role & Secrets | Info | `git grep -i service_role -- src` returns **0** matches. `SUPABASE_SERVICE_ROLE_KEY` is read exclusively inside `supabase/functions/_shared/auth.ts`. `supabase/seed.sql` contains local-only dev passwords with an explicit warning header. | Verified | `git grep`, `supabase/functions/_shared/auth.ts`, `supabase/seed.sql` |
| SEC-06 | Auth & Sign-Up | Info | Public sign-up and anonymous sign-ins are disabled (`enable_signup: false`, `enable_anonymous_sign_ins: false`), minimum password length is 10, refresh token rotation is enabled, and client idle timeout signs out after 30 min (`INACTIVITY_TIMEOUT_MS`). | Verified | `supabase/config.jsonc:201-212`, `src/app/auth.tsx:14` |
| SEC-07 | CSP & `_headers` | Info | `public/_headers` enforces strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`). `connect-src` targets the staging Supabase project (`xkrtwuolfnlbevupmhjj.supabase.co`) with a `# TODO` to add production URL at go-live. | Tracked in `Docs/DEFERRED.md` | `public/_headers:1-7`, `Docs/DEFERRED.md:18` |

---

## 2. Complete `public` Schema Table & RLS Matrix (37 Tables)

Every table below has `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY`. Unless noted otherwise, `anon` has **zero** access (no policies target `anon` or `public`, and table privileges are checked by RLS).

| # | Table | Migration | `owner` | `accountant` | `sales` | `anon` | Direct Write Revocation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `employees` | `001` | SELECT, INSERT, UPDATE, DELETE | None | None | None | Owner-only policies |
| 2 | `profiles` | `001` | SELECT, INSERT, UPDATE, DELETE | None | None | None | Owner-only policies (`get_my_profile()` reads own row) |
| 3 | `routes` | `001` | SELECT, INSERT, UPDATE, DELETE | SELECT | SELECT, INSERT, UPDATE, DELETE | None | RLS by role |
| 4 | `customers` | `001` | SELECT, INSERT, UPDATE, DELETE | SELECT | SELECT, INSERT, UPDATE, DELETE | None | RLS by role |
| 5 | `products` | `001` | SELECT, INSERT, UPDATE, DELETE | SELECT | SELECT | None | RLS by role |
| 6 | `customer_prices` | `001` | SELECT, INSERT, UPDATE, DELETE | SELECT | SELECT | None | RLS by role |
| 7 | `product_prices` | `001` | SELECT, INSERT, UPDATE, DELETE | SELECT | SELECT | None | RLS by role |
| 8 | `activity_log` | `001` | SELECT, INSERT | INSERT | INSERT | None | `REVOKE UPDATE, DELETE, TRUNCATE` + trigger |
| 9 | `recipes` | `004`, `005` | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE | None (`005` removed Sales) | None | RLS by role |
| 10 | `recipe_items` | `004`, `005` | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE | None (`005` removed Sales) | None | RLS by role |
| 11 | `raw_materials` | `004` | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE | None | None | RLS by role |
| 12 | `suppliers` | `004` | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE | None | None | RLS by role |
| 13 | `purchases` | `004` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPC `create_purchase`) |
| 14 | `purchase_items` | `004` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPC `create_purchase`) |
| 15 | `raw_material_movements` | `004` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` + trigger |
| 16 | `finished_goods_movements` | `004` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` + trigger |
| 17 | `orders` | `006` | SELECT | SELECT | SELECT | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 18 | `order_items` | `006` | SELECT | SELECT | SELECT | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 19 | `order_templates` | `006` | SELECT | SELECT | SELECT | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 20 | `order_template_items` | `006` | SELECT | SELECT | SELECT | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 21 | `deliveries` | `006` | SELECT | SELECT | SELECT (`driver_id = auth.uid()`) | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 22 | `delivery_items` | `006` | SELECT | SELECT | SELECT (own `deliveries.driver_id = auth.uid()`) | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 23 | `production_plans` | `007` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 24 | `production_plan_items` | `007` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 25 | `production_batches` | `007` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 26 | `batch_materials` | `007` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 27 | `recycle_entries` | `007` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 28 | `recycled_stock_movements` | `007` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` + trigger |
| 29 | `payments` | `008` | SELECT | SELECT | SELECT (`received_by = auth.uid()`) | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 30 | `payment_allocations` | `008` | SELECT | SELECT | SELECT (own `payments.received_by = auth.uid()`) | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 31 | `pos_sales` | `009` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 32 | `pos_sale_items` | `009` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 33 | `pos_payments` | `009` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPCs) |
| 34 | `cash_closings` | `009` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` + trigger |
| 35 | `expense_categories` | `009` | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE | None | None | RLS by role |
| 36 | `expenses` | `009` | SELECT | SELECT | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (RPC `record_expense`) |
| 37 | `import_batches` | `011` | SELECT | None | None | None | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE` (Import RPCs) |

> **Views (`security_invoker = true`):** All 15 reporting/stock/balance views (`v_raw_material_stock`, `v_finished_goods_stock`, `v_order_value`, `v_daily_order_summary`, `v_recycled_stock`, `v_product_cost`, `v_wastage_report`, `v_order_payment_status`, `v_customer_balance`, `v_customer_balance_basic`, `v_customer_ledger`, `v_customer_ageing`, `v_credit_report`, `v_day_cash_summary`, `v_sales_summary_by_channel`) use `WITH (security_invoker = true)`, `REVOKE ALL FROM public, anon`, `GRANT SELECT TO authenticated`, and explicit `app.current_role()` filtering.

---

## 3. Immutable Ledger Verification

| Table | `REVOKE` Applied (`public, anon, authenticated`) | Immutability Trigger | Trigger Function (`search_path = ''`) |
| --- | --- | --- | --- |
| `public.raw_material_movements` | `INSERT, UPDATE, DELETE, TRUNCATE` (`004:162`) | `trg_raw_material_movements_immutable` (`BEFORE UPDATE OR DELETE`) | `app.prevent_ledger_mutation()` |
| `public.finished_goods_movements` | `INSERT, UPDATE, DELETE, TRUNCATE` (`004:163`) | `trg_finished_goods_movements_immutable` (`BEFORE UPDATE OR DELETE`) | `app.prevent_ledger_mutation()` |
| `public.recycled_stock_movements` | `INSERT, UPDATE, DELETE, TRUNCATE` (`007:157`) | `trg_recycled_stock_movements_immutable` (`BEFORE UPDATE OR DELETE`) | `app.prevent_ledger_mutation()` |
| `public.activity_log` | `UPDATE, DELETE, TRUNCATE` (`001:171`) | `trg_activity_log_immutable` (`BEFORE UPDATE OR DELETE`) | `app.prevent_activity_log_mutation()` |
| `public.cash_closings` | `INSERT, UPDATE, DELETE, TRUNCATE` (`009:265`) | `trg_cash_closings_immutable` (`BEFORE UPDATE OR DELETE`) | `app.prevent_cash_closing_mutation()` |

No `authenticated` or `anon` session can `UPDATE`, `DELETE`, or `TRUNCATE` any movement ledger, audit log, or closed cash record.

---

## 4. `SECURITY DEFINER` Function Inventory (`001`–`011`)

All 32 `SECURITY DEFINER` functions declare `SET search_path = ''` and qualify all object references with `public.` or `app.`.

| Function | Migration(s) | `SET search_path = ''` | `REVOKE ALL FROM PUBLIC` / `anon` | Role / Caller Guard |
| --- | --- | --- | --- | --- |
| `app.current_role()` | `001` | Yes | Revoked `public`; granted `anon, authenticated` | Reads `public.profiles` where `user_id = auth.uid() AND active = true` (returns `NULL` for `anon`) |
| `public.health_ping()` | `002` | Yes | Revoked `public`; granted `anon, authenticated` | Explicit no-table-access exception (`SELECT now();`) |
| `public.get_my_profile()` | `003` | Yes | Revoked `public, anon`; granted `authenticated` | Scoped strictly to `WHERE p.user_id = auth.uid()` |
| `public.latest_rate(bigint)` | `004` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `app.log_activity()` | `004`, `009` | Yes | Trigger function (`RETURNS trigger`, not RPC-callable) | Records `auth.uid()`, table, diff; never stores passwords |
| `public.create_purchase(...)` | `004` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.adjust_stock(...)` | `004` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.set_opening_stock(...)` | `004` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.change_price(...)` | `004` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() = 'owner'` |
| `public.set_customer_price(...)` | `004` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() = 'owner'` |
| `public.create_order(...)` | `006` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'sales')` |
| `public.edit_order(...)` | `006` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'sales')` |
| `public.cancel_order(...)` | `006` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'sales')` |
| `public.save_order_template(...)` | `006` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'sales')` |
| `public.repeat_order(...)` | `006` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'sales')` |
| `public.create_delivery(...)` | `006` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'sales')` |
| `public.confirm_delivery(...)` | `006`, `007` | Yes | Revoked `public, anon`; granted `authenticated` | `owner`, `accountant`, or `sales` (`sales` restricted to `driver_id = auth.uid()`) |
| `app.create_recycle_entry(...)` | `007` | Yes | Revoked `public, anon, authenticated` | Internal helper only (`recycle_stock` & `confirm_delivery`) |
| `public.create_production_plan(...)` | `007` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.update_production_plan_item(...)` | `007` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.record_batch(...)` | `007` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.recycle_stock(...)` | `007` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `app.order_allocation_totals()` | `008` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant', 'sales')` |
| `app.customer_balance_summary()` | `008`, `009` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant', 'sales')` |
| `public.customer_ageing_as_of(...)` | `008`, `009` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.check_credit(...)` | `008` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant', 'sales')` |
| `public.record_payment(...)` | `008`, `009` | Yes | Revoked `public, anon`; granted `authenticated` | `owner`, `accountant`, or `sales` (`sales` restricted to `mode = 'cash'`) |
| `public.allocate_payment(...)` | `008`, `009` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.receive_cash_handover(...)` | `008` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.set_opening_balance(...)` | `008` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.v_day_cash_summary_for_date(...)` | `009` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.create_pos_sale(...)` | `009` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.void_pos_sale(...)` | `009` | Yes | Revoked `public, anon`; granted `authenticated` | `owner` or `accountant` (`accountant` restricted to today's open-day bills) |
| `public.close_cash(...)` | `009` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.record_expense(...)` | `009` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.dashboard_summary(...)` | `010` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.report_customer_credit(...)` | `010` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `public.report_sales_summary(...)` | `010` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() IN ('owner', 'accountant')` |
| `app.import_check_and_prepare(...)` | `011` | Yes | Revoked `public, anon, authenticated` | `app.current_role() = 'owner'` |
| `app.import_finalize_batch(...)` | `011` | Yes | Revoked `public, anon, authenticated` | Internal helper only (`import_*` RPCs) |
| `public.import_customers(...)` | `011` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() = 'owner'` (via `import_check_and_prepare`) |
| `public.import_products(...)` | `011` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() = 'owner'` |
| `public.import_suppliers(...)` | `011` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() = 'owner'` |
| `public.import_employees(...)` | `011` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() = 'owner'` |
| `public.import_raw_materials(...)` | `011` | Yes | Revoked `public, anon`; granted `authenticated` | `app.current_role() = 'owner'` |

*(Note: Trigger functions `app.set_updated_at`, `app.prevent_activity_log_mutation`, `app.prevent_ledger_mutation`, `app.prevent_cash_closing_mutation` are `SECURITY INVOKER` and also set `SET search_path = ''`.)*

---

## 5. Edge Functions & Secret Hygiene

- **`admin-create-user` (`supabase/functions/admin-create-user/index.ts`):** Requires `Authorization: Bearer <jwt>`, validates JWT via `anonClient.auth.getUser(jwt)`, verifies active `owner` role in `public.profiles`, creates auth user + employee + profile with rollback cleanup on failure.
- **`admin-manage-user` (`supabase/functions/admin-manage-user/index.ts`):** Requires active `owner` role via `requireOwner`, enforces self-demotion/self-deactivation and last-active-owner protections, records `activity_log` without ever logging passwords (`password_reset: true`).
- **`health` (`supabase/functions/health/index.ts`):** Uses `anonClient.rpc("health_ping")`, caches 30s, returns `{ ok: false }` (503) on error without leaking DB messages or stack traces. Only `health` sets `"verify_jwt": false` in `supabase/config.jsonc`.
- **CORS (`supabase/functions/_shared/cors.ts`):** Rejects `*` wildcard; validates `Origin` against `ALLOWED_ORIGINS` (defaulting to `http://localhost:5173`).
- **Frontend & Docs Secret Scan:**
  - `git grep -i service_role -- src` → **0 matches**.
  - `git grep -i service_role -- Docs` → matches only `Docs/OPERATIONS.md:33` (documentation of the Supabase Edge Function runtime variable name).
  - `git grep -inE "dangerouslySetInnerHTML" -- src` → **0 matches**.
  - `src/features/employees/ActivityLogPage.tsx` strips any field key containing `password`.

---

## 6. CSP & Security Headers (`public/_headers`)

Inspected `public/_headers` against `index.html` and compiled `dist/`:

- `X-Frame-Options: DENY` & `frame-ancestors 'none'` — blocks clickjacking.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- `script-src 'self'` — `index.html` loads `/src/main.tsx` (compiled to `/assets/index-*.js`) with zero inline `<script>` tags and zero `eval` / `unsafe-inline` script directives.
- `style-src 'self' 'unsafe-inline'` — compatible with Tailwind CSS stylesheet + Recharts inline SVG/wrapper styles.
- `img-src 'self' data:` & `font-src 'self'` — no external CDNs or third-party font hosts used.
- `connect-src 'self' https://xkrtwuolfnlbevupmhjj.supabase.co wss://xkrtwuolfnlbevupmhjj.supabase.co` — allows staging Supabase REST/Auth/Realtime; production Supabase URL is gated by `# TODO` and `Docs/DEFERRED.md` before go-live.
- Excel downloads (`exceljs` / `xlsx`) use `URL.createObjectURL(blob)` + `<a download>`, and WhatsApp/Maps links use `<a href="https://wa.me/...">` / `tel:` / `https://maps.google.com/...`, none of which violate `connect-src` or `script-src`.

