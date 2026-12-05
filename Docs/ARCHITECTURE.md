Kairali Foods ERP (MVP) – Architecture

Version 0.1 (draft) · Based on PRD v0.1 (SOW v1.0, 18 Nov 2026)

# 1. Goals and constraints that drive the design

| **Constraint** | **Source** | **Design consequence** |
| --- | --- | --- |
| Free or near-free hosting | Owner requirement | Managed free tiers only; no always-on servers to pay for |
| Works on desktop, tablet, phone; installable | PRD §6, PWA request | Responsive SPA + PWA (manifest, service worker) |
| ≤10 concurrent users, ~60 customers, 5–10 products | PRD §6 | Tiny scale; one Postgres database is enough, no caching layer, no queues |
| Role rules enforced on the server | PRD §6 | Postgres Row Level Security (RLS) + SECURITY DEFINER functions |
| Stock is an immutable movement ledger | PRD §5.1, STK-6 | Append-only tables, no UPDATE/DELETE privileges, stock = SUM(movements) |
| Money correctness (balances, cash closing, voids) | PRD §5 | Multi-step writes run as single Postgres transactions (RPC functions) |
| Full audit trail | PRD §6, EMP-3 | DB triggers write activity_log; cannot be bypassed from the UI |
| Daily automated backups + documented restore | PRD §4.12, §6 | Free Supabase has no backups, so we build our own (see §9) |
| India conventions (INR, DD-MM-YYYY, Asia/Kolkata) | PRD §6 | timestamptz in UTC, numeric(12,2) for money, formatting at the UI edge |

# 2. Technology decision

## 2.1 Recommended stack

| **Layer** | **Choice** | **Why** |
| --- | --- | --- |
| Frontend | **React + TypeScript + Vite**, installable PWA (vite-plugin-pwa) | Behind a login, so no SEO/SSR need; a static SPA is the simplest and cheapest thing to host and cache |
| UI | Tailwind CSS + shadcn/ui, TanStack Table, Recharts | Fast to build forms/tables/dashboards, mobile friendly |
| Data fetching | TanStack Query + supabase-js | Caching, optimistic updates, retry |
| Forms/validation | React Hook Form + Zod | Shared validation schemas |
| Backend | **Supabase** (Postgres, Auth, RLS, Edge Functions) | Gives DB + auth + API with no server to run |
| Business logic | Postgres functions (PL/pgSQL RPC) | Atomic transactions for orders, deliveries, POS, voids |
| Excel import/export | exceljs or SheetJS, in the browser | No server cost; files never leave the client except the parsed rows |
| Static hosting | **Cloudflare Pages / Workers static assets** | Free tier allows commercial use, global CDN, HTTPS, unlimited static bandwidth |
| CI/CD + scheduled jobs | **GitHub Actions** (private repo) | Free minutes cover deploys, backups, keep-alive |
| Backup storage | **Cloudflare R2** free tier (fallback: private GitHub repo/Release assets) | Off-platform copy of the database |
| Error monitoring | Sentry free tier (optional) | Catch production errors on phones |

## 2.2 Alternatives considered

| **Option** | **Cost** | **Verdict** |
| --- | --- | --- |
| **Vite SPA + Supabase + Cloudflare (recommended)** | ₹0 | Least moving parts. Limitations: free Supabase has no backups or SLA (mitigated in §9) |
| Next.js + Supabase on Vercel Hobby | ₹0 | Violates Hobby terms for a business use |
| Next.js + Supabase on Cloudflare (OpenNext) | ₹0 | Works, more build/runtime friction, no benefit here |
| Self-host Postgres + API on an Oracle Cloud “Always Free” VM | ₹0 | Full control and no pausing, but you own patching, backups, uptime and security. Only worth it if you are comfortable with Linux ops |
| Firebase | ₹0 | NoSQL fits ledgers, joins and ageing reports poorly |
| PocketBase on free VM | ₹0 | Simple, but SQLite plus single-VM risk; weaker for relational reporting |

## 2.3 Honest risks of “totally free”

- **No automatic backups on Supabase Free.** Daily backups with 7-day retention start at the Pro plan. We replace this with our own job.

- **Free projects pause after about a week of low activity.** Daily use by staff prevents this, but a holiday week might not. The backup job also touches the DB daily.

- **500 MB database, 1 GB file storage, 5 GB egress, 2 active projects** on Free. See sizing in §10.

- **No SLA or support** on free tiers. **Decision: the client pays no monthly fee, so production stays on the Free plan.** Compensating controls: the nightly off-platform backup (§9.3), a tested restore drill, an alert if the backup job fails, and a written note to the client that downtime or a paused project is possible and how to recover. The architecture is portable (plain Postgres plus a static frontend), so Supabase Pro or self-hosting remain available later if the client’s position changes.

Limits last checked 25 Nov 2026 on supabase.com/docs/pricing. Re-check before go-live.

# 3. System context

```mermaid
flowchart LR
  subgraph B["Browsers (installable PWA)"]
    O[Owner]
    S["Sales: orders, delivery, cash collection"]
    A["Accountant / Production"]
  end
  WA["WhatsApp wa.me click-to-share"]
  CF["Cloudflare static hosting + CDN, HTTPS"]
  GH["GitHub Actions: deploy, daily backup, health ping"]
  R2[("Cloudflare R2 encrypted DB dumps")]
  subgraph SB["Supabase (free)"]
    API["PostgREST API + RPC"]
    AUTH[Auth]
    EF["Edge Function admin-create-user"]
    PG[("Postgres: RLS + functions + triggers")]
  end
  B -- loads app --> CF
  B -- supabase-js --> API
  B -- supabase-js --> AUTH
  S -. share link .-> WA
  API --> PG
  AUTH --> PG
  EF --> AUTH
  GH -- deploy --> CF
  GH -- upload --> R2
  GH -- "pg_dump via pooler" --> PG
```

There is no custom application server. The browser talks directly to Supabase; all authorization lives in the database.

# 4. Frontend architecture

## 4.1 PWA behaviour

- manifest.webmanifest with name, icons, display: standalone, theme colour.

- Service worker (Workbox via vite-plugin-pwa): precache the app shell and static assets; **do not cache API responses for financial data** (network-first, short timeout).

- Update flow: show “New version available, refresh” toast on service worker update.

- **Offline writes are out of scope.** Confirmed: mobile signal on routes is good, so delivery confirmation is online-only. (Idempotency keys in §6.4 still protect against double taps.)

## 4.2 Folder structure

```text
src/
  app/                 routes, layouts, role guards, providers
  features/
    customers/  products/  orders/  pos/  production/
    stock/  delivery/  payments/  employees/  dashboard/  reports/
    admin-import/      one-time Excel import
  lib/
    supabase.ts        client
    format.ts          INR, DD-MM-YYYY, Asia/Kolkata helpers
    whatsapp.ts        wa.me link builder
    excel.ts           export/import helpers
  components/          shared UI (tables, forms, dialogs)
supabase/
  migrations/          SQL migrations (source of truth for schema)
  functions/           edge functions
  seed.sql
.github/workflows/     deploy.yml, backup.yml
```

Each features/* folder holds its pages, hooks (TanStack Query), Zod schemas and API wrappers. UI code never writes to a table that has an RPC function; it calls the RPC.

## 4.3 Role-based UI

The UI hides menus per role for usability only. Real enforcement is in the database (§6). A route guard reads role from the user’s profile.

| **Area** | **Owner** | **Accountant / Production** | **Sales / Dispatch** |
| --- | --- | --- | --- |
| Customers, orders, delivery lists/confirmation | ✔ | view | ✔ |
| Production plan, batches, recycling | ✔ | ✔ | – |
| Raw materials, purchases, suppliers, adjustments | ✔ | ✔ | – |
| POS billing, cash closing | ✔ | ✔ | – |
| Void / return bill | ✔ | ✔ | – |
| Ledger, expenses, reports | ✔ | ✔ | – |
| Record customer payment | ✔ | ✔ | ✔ (cash only, see §12) |
| View a customer’s balance due | ✔ | ✔ | ✔ |
| Price master, customer prices | ✔ | – | – |
| Recycle loss % (20–30) | ✔ | ✔ | – |
| Employees, logins, activity log | ✔ | – | – |
| Financial dashboard | ✔ | ✔ | – |

**There is no separate driver role.** The sales team takes orders, does the deliveries and collects cash from customers, each with their own login on their own phone. So the sales role covers orders, delivery confirmation and recording customer cash payments (a change from PRD §3, where payments were Owner/Accountant only). Sales staff can see a customer’s current balance so they know what to collect, but not the ledgers, reports, dashboard, stock or POS.

## 4.4 Performance targets

- Page load under 3 s on mobile data: code-split per feature route, lazy-load Recharts and the Excel library only on the screens that use them.

- Order/POS entry under 2 s of server time and under 2 minutes of user time: keep the POS screen to one page with no modal chains.

# 5. Backend architecture (Supabase)

## 5.1 Components

| **Component** | **Use** |
| --- | --- |
| Postgres | All data, views, RPC functions, triggers |
| Auth (email + password) | Logins, session timeout, password hashing handled by Supabase |
| PostgREST | Auto-generated read API on tables and views, RPC endpoint for functions |
| Edge Function admin-create-user | Owner creates a login for an employee (needs the service-role key, which must never reach the browser) |
| Storage | Not needed for MVP (no PDFs, no bill images). Keep disabled |

## 5.2 Why business logic lives in Postgres functions

Several operations touch many tables and must be all-or-nothing. Doing them from the browser as separate calls risks half-written money. Each runs as one RPC (one transaction):

| **RPC** | **What it does (PRD ref)** |
| --- | --- |
| create_order(customer, date, route, items[]) | Resolves price (customer price, else standard), inserts order + items, returns credit-limit warning flag (CUS-2, ORD-2) |
| repeat_order(order_id or template_id, new_date) | Copies lines (ORD-3) |
| cancel_order(order_id, reason) | Only from New/Pending (§5 rule 3) |
| confirm_delivery(delivery_id, lines[]) | Stores delivered/returned/reason, recalculates order value on delivered qty, writes finished-goods movements, moves returned chapathi to recycle flow, sets order status to Delivered when all items confirmed (DEL-2/3, §5 rules 3–4) |
| record_batch(product, qty, wastage, materials[], recycled_used) | Creates batch, writes batch_materials, raw-material movements (negative), finished-goods movement (positive), logs overridden consumption (PRO-2, §5 rule 2) |
| create_purchase(supplier, bill_no, items[]) | Purchase + raw-material movements (+) |
| adjust_stock(kind, item, qty, reason) | Adjustment movement with reason (STK-5) |
| create_pos_sale(customer?, items[], payments[]) | Validates walk-in must be fully paid, writes sale, items, payments, finished-goods movements (POS-2/3/4) |
| void_pos_sale(sale_id, reason) | Owner/Accountant only; reversing movements and payment effects, audit entry (POS-6, §5 rule 7) |
| record_payment(customer, mode, amount, allocations[]) | Payment + allocations or on-account (PAY-1/2). Sales may record cash only; all payments store received_by |
| close_cash(date, float, actual) | Computes expected cash, stores difference and user (POS-5, §5 rule 8) |
| recycle_stock(product, qty) | Applies loss % (20–30, default 25), books loss at recipe cost using latest purchase rates (§5 rule 10) |
| change_price(product_id, price) / set_customer_price(...) | Owner only, writes price history (PRD-3, §5 rule 9) |

All are SECURITY DEFINER, check the caller’s role inside the function, and set search_path explicitly.

## 5.3 Derived data as views (never stored)

| **View** | **Definition** |
| --- | --- |
| v_raw_material_stock | SUM(qty) per material from raw_material_movements |
| v_finished_goods_stock | SUM(qty) per product from finished_goods_movements |
| v_customer_balance | opening_bal + delivered order value + POS credit sales − payments − accepted returns (§5 rule 5) |
| v_order_payment_status | unpaid/partial/paid from payment_allocations |
| v_ageing | Open items bucketed 0–7, 8–15, 16–30, 30+ days |
| v_daily_order_summary | Orders by product and route per delivery date (ORD-4) |
| v_dashboard_* | Sales split, collections by mode, wastage value, gross margin by product, top customers |

With ~60 customers and a few hundred rows a day, plain views are fast enough. If a view ever gets slow, convert it to a materialized view refreshed on demand.

# 6. Data model

## 6.1 Tables (from PRD §7–8, plus additions)

- **Access and people:** employees, profiles (one row per auth.users, holds employee_id, role, active)

- **Customers and pricing:** routes, customers, customer_prices, products, product_prices (history)

- **Recipes:** recipes, recipe_items

- **Orders and delivery:** orders, order_items, order_templates (+ items), deliveries, delivery_items

- **Production:** production_plans, production_batches, batch_materials, recycle_entries

- **Stock:** raw_materials, suppliers, purchases, purchase_items, raw_material_movements, finished_goods_movements

- **POS:** pos_sales, pos_sale_items, pos_payments, cash_closings

- **Money:** payments, payment_allocations, expense_categories, expenses

- **Audit:** activity_log

Additions to the PRD’s ER views: profiles (links Supabase Auth to employees and roles), product_prices (price history, PRD-3), order_templates (ORD-3), production_plans already named in §7 but absent from the diagrams. payments also needs a received_by user column, since sales staff now receive cash.

## 6.2 Conventions

- Primary keys: uuid (default gen_random_uuid()) or bigint identity; pick one and stay consistent. Recommendation: bigint identity for readability of bill/batch numbers in a small system, with separate human-readable bill_no / batch_no sequences.

- Every table: created_at, updated_at (timestamptz), created_by where relevant.

- Masters: active boolean instead of deleting.

- Money: numeric(12,2). Quantities of pieces: integer. Raw material quantities: numeric(12,3).

- Dates that mean a business day (order date, delivery date, spent_on): date. Event times: timestamptz. The UI renders Asia/Kolkata and DD-MM-YYYY.

## 6.3 Immutable ledgers

raw_material_movements and finished_goods_movements columns: item_id, qty (+/−), type (purchase, production_use, production_output, adjustment, wastage, sale, delivery, return, void, recycle), source_table, source_id, batch_id?, user_id, created_at.

Enforcement:

```sql
revoke update, delete, truncate on raw_material_movements from anon, authenticated;
revoke update, delete, truncate on finished_goods_movements from anon, authenticated;
-- plus a BEFORE UPDATE/DELETE trigger that raises an exception, as a second guard
```

Corrections are made by inserting a reversing movement, never editing.

## 6.4 Idempotency

Mutating RPCs accept an optional client_request_id stored with a unique constraint, so a double-tap on a flaky mobile connection (or a future offline queue) cannot create duplicate sales or payments.

## 6.5 Audit trail

- Generic trigger log_activity() on orders, order_items, payments, payment_allocations, pos_sales, purchases, production_batches, stock movements, product_prices, customer_prices, cash_closings, expenses, profiles.

- Writes user_id (from auth.uid()), action, entity, entity_id, at, and a JSON diff of old/new for updates.

- activity_log is insert-only for everyone; only Owner can read it.

# 7. Security

## 7.1 Authentication

- Supabase Auth, email + password. Accounts are created only by the Owner via the admin-create-user Edge Function; **public sign-up is disabled**.

- Session: short access-token lifetime with refresh; an inactivity timeout in the client that signs out after a set idle period (PRD §6).

- Enforce a minimum password length and enable leaked-password protection if available on the plan.

## 7.2 Authorization (server-side)

- profiles.role ∈ owner, accountant, sales (the PRD’s “Production supervisor and Accountant” maps to accountant; “Sales and dispatch”, including people who deliver, maps to sales).

- Helper: create function app.current_role() returns text reading the caller’s profiles.role (do not trust a role in the JWT that the user could influence).

- RLS enabled on **every** table in the public schema. Default is deny; policies allow by role, for example:

| **Table group** | **owner** | **accountant** | **sales** |
| --- | --- | --- | --- |
| customers, routes, orders, deliveries | R/W | R | R/W |
| products, recipes | R/W | R | R |
| product_prices, customer_prices | R/W | R | R |
| stock, purchases, suppliers, production | R/W | R/W | – |
| POS, expenses, cash_closings | R/W | R/W | – |
| payments, payment_allocations | R/W | R/W | no direct access; insert cash payments through record_payment only |
| employees, profiles, activity_log | R/W | – | – |

- **Sales access to money:** sales users read balances through a view (v_customer_balance_basic) that returns only the customer and the amount due, not full ledgers or reports. record_payment accepts mode = 'cash' from the sales role, rejects other modes, and stamps the payment with received_by = auth.uid(). Sales cannot void or edit payments.

- Writes to financial and stock tables go through RPCs only; direct INSERT/UPDATE/DELETE privileges are revoked from authenticated on those tables.

- The Supabase **service-role key is never shipped to the browser.** It is only available inside the Edge Function. The anon key is public by design and safe only because of RLS.

## 7.3 Transport and platform

- HTTPS everywhere (Cloudflare and Supabase default).

- CSP and security headers set via Cloudflare _headers file.

- Secrets in GitHub Actions secrets and Supabase/Cloudflare dashboards; none committed.

- Optional but recommended: enable MFA for the Owner account.

# 8. Key business rules and where they are enforced

| **Rule (PRD §5)** | **Enforcement** |
| --- | --- |
| 1 Stock only via movements | Revoked UPDATE/DELETE, triggers, RPC-only writes |
| 2 Recipe-scaled consumption with logged override | record_batch computes defaults; is_overridden flag + audit row |
| 3 Status flow New → Pending → Delivered; Cancelled from New/Pending | State check in RPCs plus CHECK constraint on allowed values |
| 4 Bill on delivered qty; delivery may span orders | confirm_delivery recomputes order totals; order marked Delivered when every item is confirmed |
| 5 Balance formula | v_customer_balance view, never stored |
| 6 Valuation at latest purchase rate | Helper latest_rate(material_id) reads the newest purchase_items row |
| 7 Void/return | void_pos_sale role check, reason NOT NULL, reversing movements |
| 8 Cash closing | close_cash computes expected = opening + cash POS sales + cash collections − cash expenses (still marked “to confirm” in the PRD). Field cash collected by sales staff needs handling, see §12 item 11 |
| 9 Price changes Owner-only | RLS + change_price role check |
| 10 Recycling for chapathi | products.recyclable flag; recycle_stock applies loss % within 20–30 and books a damaged-expense value |

# 9. DevOps, backups and operations

## 9.1 Environments

| **Environment** | **Supabase project** | **Hosting** | **Purpose** |
| --- | --- | --- | --- |
| Production | Project 1 (Free) | Cloudflare production branch | Live data |
| Staging | Project 2 (Free) | Cloudflare preview branch | UAT, training, migration dry-runs |

Free Supabase allows 2 active projects, which fits exactly. Local development uses the Supabase CLI (Docker) with supabase/migrations as the schema source of truth.

## 9.2 CI/CD (GitHub Actions)

1. Pull request: typecheck, lint, unit tests, build.

2. Merge to main: apply migrations to staging, deploy preview; manual approval then migrate production and deploy to Cloudflare.

3. Migrations are forward-only SQL files, reviewed in PRs.

## 9.3 Daily backup (replaces the missing Free-tier backups)

Scheduled GitHub Actions workflow, daily at about 02:00 IST:

1. pg_dump the production database. **Connect through the Supabase connection pooler, not the direct host**, because direct connections on Free are IPv6-only and GitHub runners generally lack IPv6.

2. Compress and encrypt the dump (for example with age), keeping the key outside GitHub.

3. Upload to Cloudflare R2 with date-stamped names; keep 30 daily plus 12 monthly copies via a lifecycle rule.

4. Fail loudly (email notification from Actions) if any step fails.

5. This run also generates daily DB activity, which helps prevent the Free-plan inactivity pause.

**Restore procedure (document and rehearse before go-live):** download latest dump → decrypt → create a fresh Supabase project (or local Postgres) → pg_restore → re-point the frontend env vars. Do a restore drill on staging at least once before launch and then quarterly.

## 9.4 Monitoring

- Supabase dashboard (DB size, API errors), Cloudflare Web Analytics, optional Sentry.

- A weekly check on DB size against the 500 MB ceiling.

# 10. Capacity and cost

Confirmed volume: **about 55 orders/day, about 60 counter (POS) sales/day, about 5,000 pieces/day in total, about 10 production batches/day, 5 products** (ghee chapathi, chapathi, appam, idiyappam, porotta). Quantities are stored as numbers on a line (for example 200 pieces), not one row per piece, so 5,000 pieces adds almost nothing; row count depends on the number of order lines, sales and batches.

Assumptions: 2-3 product lines per order, 1-2 lines per POS sale, about 5 raw materials per batch, about 8 deliveries/day.

| **Group** | **Tables** | **Rows/day (approx.)** |
| --- | --- | --- |
| Orders and delivery | orders 55, order_items 140, deliveries 8, delivery_items 140 | ~345 |
| Payments | payments 30, payment_allocations 30 | ~60 |
| POS | pos_sales 60, pos_sale_items 90, pos_payments 70 | ~220 |
| Production | production_batches 10, batch_materials 50, production_plans 5, recycle_entries 2 | ~67 |
| Stock | raw_material_movements 60, finished_goods_movements 245, purchases 5, purchase_items 8 | ~318 |
| Money | expenses 10, cash_closings 1 | ~11 |
| Audit | activity_log (header-level writes only) | ~250 |
| **Total** |  | **~1,270 rows/day** |

At about 250 bytes per row including indexes (audit rows about 600 bytes), that is about 0.4 MB/day, or **about 150 MB per year**. Allowing about 15% for old row versions left by status updates, plan on **about 170 MB per year**.

| **Scenario** | **Growth/year** | **Supabase Free (500 MB, ~50 MB used by system schemas)** | **Neon Free (1 GB)** |
| --- | --- | --- | --- |
| Realistic (above) | ~170 MB | ~2.5 years | ~5.5 years |
| Audit log writes every line item and stock movement with full JSON diffs | ~375 MB | ~1.2 years | ~2.6 years |

The audit log is the biggest lever. Log header-level changes only (orders, payments, prices, voids, adjustments), store only changed fields, and rely on the movement ledgers, which already carry a user and timestamp. Archive activity_log rows older than 12 months to R2 as CSV and delete them from the database. Check the DB size monthly and start archiving or planning a move at about 350 MB.

| **Item** | **Monthly cost** |
| --- | --- |
| Cloudflare hosting + CDN | ₹0 |
| Supabase Free (DB + Auth + Edge Functions) | ₹0 |
| GitHub Actions (private repo, within free minutes) | ₹0 |
| Cloudflare R2 backups (within 10 GB free) | ₹0 |
| Domain | ₹0: use the free *.pages.dev address (a custom domain would be a small yearly cost, not monthly) |
| **Total recurring cost to client** | **₹0** |

# 11. Build order mapped to milestones (PRD §10)

| **Week** | **Build** |
| --- | --- |
| 1 | Schema v1, RLS skeleton, auth + roles, app shell + PWA, CI/CD, backup job |
| 2 | Customers, products, price history, recipes, raw materials, suppliers, purchases, employees |
| 3 | Orders, daily summary, production plan, batches, finished goods ledger, delivery confirmation, recycling |
| 4 | POS, cash closing, payments + allocations, ledger, ageing, void/return |
| 5 | Dashboard, 2 reports + Excel export, Excel import with error report, test hardening |
| 6 | UAT on staging, fixes, restore drill, go-live, training, handover |

# 12. Gaps and ambiguities in the PRD to resolve

1. **Order edit/cancel rules by status:** ORD-6 says “see section 5”, but section 5 only defines the status flow. Need explicit rules (for example, can a Pending order be edited after production planning?).

2. **Finished goods tracking granularity:** stock per product only, or per batch with expiry (FIFO/FEFO)? PRD-4 and PRO-5 store expiry per batch, but the ER shows stock movements per product.

3. **Returns for non-chapathi products:** only chapathi is recyclable. Returned appam, porotta etc. presumably become wastage; confirm and decide the stock/valuation treatment.

4. **Unsold closing stock at day end:** who triggers the move to recycled stock (manual daily action or automatic)?

5. **Void after cash closing:** can a bill from a closed day be voided, and how does that affect the already-stored cash difference?

6. **Delivered quantity above ordered quantity:** allowed or blocked?

7. **Expected cash formula** (§5 rule 8) and several metrics are marked “to confirm”.

8. **Drivers (resolved):** there is no driver role. Sales staff take orders, deliver and collect cash, each with their own login. The three roles in the PRD stay as they are, but sales gains permission to record cash payments.

9. **Opening cash float** and **cash expenses**: where cash expenses are entered (expenses table has no payment mode in the ER).

10. **Languages (resolved):** English only; no i18n scaffolding.

11. **Cash collected in the field:** cash received by sales staff is physically with them, not in the counter till. PRD §5 rule 8 counts all cash collections in the expected cash at closing, which would make the counter cash look short. Options: (a) add a cash_handovers record where the accountant confirms cash received from each salesperson, and count only handed-over cash in the closing formula; or (b) keep the PRD formula and accept that closing includes field cash. Also decide whether sales may record UPI or bank payments, or cash only.

Kairali Foods ERP (MVP) – Architecture  ·  Page 1 of 2
