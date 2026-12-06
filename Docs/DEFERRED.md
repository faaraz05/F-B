# Deferred until hosting (go-live)

Hosting and off-platform backups are postponed. Nothing here should be built or configured until the owner says the project is moving to hosting. Until then, development runs on the local Supabase stack plus one Supabase staging project, with **no real business data** in either.

## Hard gate

**Do not enter real customer, stock or payment data anywhere until every item in "Before real data" below is done.** The free Supabase plan has no automatic backups (ARCHITECTURE §2.3).

## Before real data (go-live checklist)

- [ ] Production Supabase project created (same region as staging)
- [ ] Cloudflare account, Pages project `kairali-erp`, and Cloudflare API token
- [ ] Backup storage chosen: Cloudflare R2 bucket `kairali-backups` (needs a payment method on file), or the fallback of a second private GitHub repo / release assets holding age-encrypted dumps
- [ ] `age` key pair generated; private key stored in a password manager and a second offline copy; public key saved as `AGE_PUBLIC_KEY`
- [ ] GitHub secrets set: `SUPABASE_ACCESS_TOKEN`, `PROD_PROJECT_REF`, `PROD_DB_URL` (session pooler), `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, `AGE_PUBLIC_KEY`
- [ ] GitHub Environment `production` with a required reviewer (or the manual `workflow_dispatch` fallback if the plan does not allow it for private repos)
- [ ] `deploy.yml` and `backup.yml` enabled (kept disabled in the repo until now)
- [ ] `public/_headers` CSP updated with the real production Supabase URL
- [ ] Edge Functions deployed to production (`admin-create-user`, `admin-manage-user`, `health`) with `ALLOWED_ORIGINS` set to the real app URL
- [ ] First Owner login created by hand in the production Supabase dashboard
- [ ] Backup workflow run once by hand; encrypted file confirmed in storage
- [ ] **Restore drill completed** on staging (download, decrypt, restore, re-point frontend)
- [ ] R2 lifecycle rule set: 30 daily and 12 monthly copies
- [ ] Alert confirmed: backup job failure sends an email notification
- [ ] Client given the written note about free-tier downtime and pausing (ARCHITECTURE §2.3)
- [ ] Master data import (PRD §4.12) rehearsed on staging

## Decisions to revisit at hosting time

- Supabase region (cannot be changed after project creation)
- Custom domain vs the free `*.pages.dev` address
- Whether the client will accept a payment method on file for R2

## Files that stay in the repo but disabled

- `.github/workflows/deploy.yml` (trigger: `workflow_dispatch` only)
- `.github/workflows/backup.yml` (trigger: `workflow_dispatch` only; the daily cron line is present but commented out)
- `docs/OPERATIONS.md` sections for backup, restore and deployment, marked "not yet active"
