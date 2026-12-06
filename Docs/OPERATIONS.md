# Kairali Foods ERP – Operations Runbook

> **Status:** Hosting, backups, restore drills, and production deployment remain **not yet active** per [DEFERRED.md](DEFERRED.md).

## 1. Secrets Currently in Use (Staging & CI)

- **CI (`.github/workflows/ci.yml`):** No secrets required (runs frontend checks when `package.json` exists, Deno Edge Function tests, and local Supabase `pgTAP` tests).
- **Staging migration & function deploy (`.github/workflows/migrate-staging.yml`):**
  - `SUPABASE_ACCESS_TOKEN`: Supabase CLI personal access token for deploying Edge Functions.
  - `STAGING_PROJECT_REF`: Staging project reference ID (`kairali-staging`).
  - `STAGING_DB_URL`: Staging session-pooler connection string (`port 5432`, IPv4-compatible) used for forward-only `supabase db push`.

Never print, echo, log, or commit any secret value.

## 2. Edge Functions Deployment (Not Yet Active)

> **Not yet active** — do not deploy until hosting/go-live is approved (see [DEFERRED.md](DEFERRED.md)).

Deploy Edge Functions via the Supabase CLI (`--no-verify-jwt` is used **only** for `health`):

```bash
# Authenticated admin endpoints (JWT verification enabled by default)
npx supabase functions deploy admin-create-user --project-ref <PROJECT_REF>
npx supabase functions deploy admin-manage-user --project-ref <PROJECT_REF>

# Public health endpoint (--no-verify-jwt used ONLY on health)
npx supabase functions deploy health --no-verify-jwt --project-ref <PROJECT_REF>
```

Required Edge Function secrets (set via `supabase secrets set`, never committed):

- `ALLOWED_ORIGINS`: comma-separated list of allowed frontend origins (e.g. `https://<app-domain>`). Never `*`.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (provided automatically by the Supabase runtime).

## 3. Local Development Serving

```bash
npx supabase functions serve
```

## 4. Backup (Not Yet Active)

> **Not yet active** — see [DEFERRED.md](DEFERRED.md) and [ARCHITECTURE.md](ARCHITECTURE.md#93-daily-backup-replaces-the-missing-free-tier-backups).

`.github/workflows/backup.yml` is present in the repository with `workflow_dispatch` only and the daily schedule (`30 20 * * *` UTC = 02:00 IST) commented out. When enabled at go-live:

1. Connects via the Supabase **session pooler** (`PROD_DB_URL`, IPv4-compatible for GitHub runners).
2. Runs `pg_dump` -> `gzip -9` -> `age` encryption (`AGE_PUBLIC_KEY`).
3. Uploads the encrypted archive to Cloudflare R2 (`R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), retaining 30 daily and 12 monthly copies via R2 lifecycle rules.

## 5. Restore Drill (Not Yet Active)

> **Not yet active** — rehearse on staging before go-live and quarterly thereafter per [DEFERRED.md](DEFERRED.md).

1. Download the latest `.sql.gz.age` dump from Cloudflare R2.
2. Decrypt locally with the offline `age` private key and decompress (`age -d -i <key-file> <dump>.sql.gz.age | gunzip > restore.sql`).
3. Create a fresh Supabase project (or local Postgres instance) and restore (`psql --dbname="$TARGET_DB_URL" -f restore.sql`).
4. Verify table row counts, views, and login, then re-point frontend environment variables if recovering production.

## 6. Production Deployment (Not Yet Active)

> **Not yet active** — see [DEFERRED.md](DEFERRED.md).

`.github/workflows/deploy.yml` is configured for manual `workflow_dispatch` only against the `production` GitHub Environment (`PROD_DB_URL`, `PROD_PROJECT_REF`, `PROD_SUPABASE_URL`, `PROD_SUPABASE_ANON_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). Remember to update `public/_headers` with the production Supabase URL before go-live.
