# Kairali Foods ERP – project rules

Source of truth: `docs/PRD.md` (what to build) and `docs/ARCHITECTURE.md` (how to build it).
Read the relevant section before starting any task. If a task conflicts with these docs, stop and ask.
Open questions are listed in ARCHITECTURE.md §12. Decisions go in `docs/DECISIONS.md`. Never guess an open question; ask.

## Stack
- Frontend: Vite + React + TypeScript, Tailwind + shadcn/ui, TanStack Query + TanStack Table, React Hook Form + Zod, Recharts, vite-plugin-pwa.
- Backend: Supabase only (Postgres, Auth, RLS, Edge Functions). No custom app server.
- Hosting: Cloudflare Pages. CI/CD and nightly backups: GitHub Actions. Backups: Cloudflare R2.
- Do not add new libraries or services without asking.

## Database rules
- Schema changes only as new forward-only SQL files in `supabase/migrations/`. Never edit an applied migration. Never change the database by hand.
- Enable RLS on every table in `public`. Default deny. Policies per ARCHITECTURE.md §7.2.
- Stock is an append-only ledger (`raw_material_movements`, `finished_goods_movements`). Never UPDATE or DELETE rows; correct with a reversing movement. Stock = SUM(movements). Never store a stock or balance column.
- Customer balance, order payment status and ageing are views, never stored.
- Multi-table writes (orders, deliveries, batches, POS, payments, voids, cash closing, recycling) are Postgres RPC functions that run as one transaction. The UI calls the RPC and never writes to those tables directly.
- Every RPC is `SECURITY DEFINER`, sets `search_path` explicitly, and checks the caller with `app.current_role()` (read from `profiles`, never from the JWT).
- Mutating RPCs accept an optional `client_request_id` with a unique constraint (idempotency).
- Money is `numeric(12,2)`. Piece counts are integers. Raw material quantities are `numeric(12,3)`.
- Business days are `date`; event times are `timestamptz` in UTC.
- Masters use an `active` flag, never deletion.
- Audit via the `log_activity()` trigger on header-level financial and stock tables (§6.5). Keep audit rows small.

## Security rules
- The Supabase service-role key must never appear in frontend code, `.env` files committed to git, or logs. It is used only inside the `admin-create-user` Edge Function.
- Never commit secrets. Use GitHub Actions secrets and dashboard settings.
- Public sign-up is disabled. The Owner creates logins.
- UI role guards are for convenience only. Real enforcement is in RLS and RPC role checks.

## Frontend rules
- Folder layout per ARCHITECTURE.md §4.2: `src/features/<feature>/` holds pages, hooks, Zod schemas and API wrappers.
- Format everything at the UI edge: INR, DD-MM-YYYY, Asia/Kolkata (`src/lib/format.ts`).
- Do not cache API responses for financial data in the service worker (network-first).
- Mobile first: delivery and POS screens must work on a phone. POS entry is one page, no modal chains.
- Lazy-load Recharts and the Excel library only on the screens that use them.

## Working rules
- Work in small slices: one module or one RPC at a time. Plan first, then implement.
- Every RPC and RLS policy ships with a pgTAP test. Cover at least: allowed role succeeds, disallowed role fails.
- Run typecheck, lint and tests before saying a task is done, and report the result.
- Never run commands against production. Use the local Supabase stack or staging.
- After finishing, list which PRD requirement IDs (e.g. ORD-3, POS-2) the change covers.
