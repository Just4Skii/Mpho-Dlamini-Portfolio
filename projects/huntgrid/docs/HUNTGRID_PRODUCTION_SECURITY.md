# HuntGrid — Production Security, Deployment & Reliability Guide

**Document Owner:** `auditor-docs`  
**Scope:** Node 24 Backend Security (`server/*`), Auth & Multi-User Isolation, Encrypted Credential Vault, Supabase PostgreSQL RLS & Private Storage (`supabase/migrations/*`), Proxy Caching/Retry Rules, and External Cloud Provisioning Checklist.

---

## 1. Deployment Environment Variables

### Backend Server (`server/index.mjs`, `server/auth.mjs`, `server/vault.mjs`)

| Variable | Required In Prod? | Default (Dev) | Purpose & Guardrails |
| --- | --- | --- | --- |
| `NODE_ENV` | **Yes** (`production`) | unset (dev) | Enables strict production CORS and mandatory vault master secret checks. |
| `HUNTGRID_VAULT_SECRET` | **Yes** (`>= 32` chars) | Auto-generated `server/.data/.vault_master.key` (`0600`) | Master secret used with `crypto.scryptSync` to encrypt/decrypt AES-256-GCM vault keys and sign local session tokens. **Server refuses startup in `NODE_ENV=production` if missing or `< 32` chars.** |
| `HUNTGRID_ALLOWED_ORIGINS` | **Yes** (comma-separated) | Localhost regex (`localhost` / `127.0.0.1` only) | Exact allowlist of browser origins permitted by CORS (e.g., `https://huntgrid.example.com`). Disallowed or missing `Origin` headers receive **HTTP 403** in production. |
| `PORT` | Optional | `8787` | HTTP listen port for `server/index.mjs`. |
| `HOST` | Optional | `127.0.0.1` | Bind interface (set to `0.0.0.0` inside containerised cloud hosts behind a TLS reverse proxy). |
| `SUPABASE_JWT_SECRET` | Optional (if using Supabase Auth) | `null` | Enables HS256 verification of Supabase access tokens in `server/auth.mjs` (`verifySupabaseHs256Jwt`) alongside local `hg_local_*` tokens. |

### Frontend Client (`src/services/syncClient.ts`, `vite.config.ts`)

| Variable | Required? | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Optional | Enables Supabase Auth & cloud sync mode in `syncClient.ts` (`getSupabaseConfigFromEnv()`). |
| `VITE_SUPABASE_ANON_KEY` | Optional | Public Supabase anon key paired with `VITE_SUPABASE_URL` (never a `service_role` key). |

> **Never expose `HUNTGRID_VAULT_SECRET`, `SUPABASE_JWT_SECRET`, or Supabase `service_role` keys to `VITE_*` client variables.**

---

## 2. Authentication, Multi-User Isolation & CORS

### Public vs. Authenticated Endpoints (`server/index.mjs`)
- **Public (Zero Auth Required — No Paywall):**
  - `GET /api/health` — service, scheduler, vault metadata, proxy allowlist, and aggregate `sourceHealthSummary`.
  - `GET /api/sources/fetch` & `GET /api/sources/health` — allowlisted proxy feeds and source telemetry.
  - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- **Authenticated Private Routes (Require `Authorization: Bearer <token>` -> `401` if missing/invalid):**
  - `GET/POST/DELETE /api/vault/keys` (and `/api/vault/keys/:provider`)
  - `GET/POST /api/daily-hunt/status`, `/api/daily-hunt/schedule`, `/api/daily-hunt/run`
  - `GET/PUT /api/sync/state`
  - `DELETE /api/account`

### Local Auth & Supabase JWT Verification (`server/auth.mjs`)
- **Local Dev/Self-Hosted Auth:** Passwords require `>= 8` chars and are hashed with `crypto.scryptSync` + 16-byte random salt. Sessions issue HMAC-SHA256 signed `hg_local_*` bearer tokens (`7-day` TTL) verified with `crypto.timingSafeEqual` and stored hashed (`sha256`) in SQLite `sessions`.
- **Supabase JWT Auth:** When `SUPABASE_JWT_SECRET` is configured, bearer tokens signed with `HS256` are verified via `crypto.timingSafeEqual`, expiry-checked (`exp`), and mapped to `session.userId = payload.sub`.
- **Strict `user_id` Isolation:** Every vault, schedule, Daily Hunt run, and sync query scopes by `session.userId`. Cross-user reads/writes are impossible; `DELETE /api/account` performs a cascading wipe across `users`, `sessions`, `vault_keys`, `user_sync_state`, `daily_hunt_schedules`, and `daily_hunt_runs`.
- **Sync Secret Stripping:** `src/services/syncClient.ts` (`sanitizeSyncSnapshot`) and `server/index.mjs` strip secret fields (`apiKey`, `keys`, `appKey`, `appId`, `secret`, `password`, `accessToken`, `refreshToken`) so plaintext keys never enter `/api/sync/state`.

---

## 3. Encrypted Credential Vault (`server/vault.mjs`)

- **Allowed Providers:** `gemini`, `openai`, `openrouter`, `adzuna_app_id`, `adzuna_app_key`.
- **Encryption:** Each secret is encrypted using **AES-256-GCM** with a fresh 16-byte random salt, 12-byte random IV, and per-record key derived via `crypto.scryptSync(masterSecret, salt, 32)`.
- **Explicit Consent Gate:** `POST /api/vault/keys` rejects requests unless `consentAccepted === true` (`400`).
- **Zero Plaintext Exposure:** `GET /api/vault/keys` returns only `{ provider, configured, keyHint, consentAccepted, updatedAt }` (masked hint such as `AIza••••xyz`).

---

## 4. Database Idempotency & Supabase RLS Policies

Migrations [`001_huntgrid_schema.sql`](../supabase/migrations/001_huntgrid_schema.sql) and [`002_huntgrid_production_security.sql`](../supabase/migrations/002_huntgrid_production_security.sql) enforce:

1. **Once-Per-Day Per-Timezone Idempotency:**
   - SQLite (`server/vault.mjs`) and PostgreSQL (`huntgrid_daily_hunt_runs`) enforce `UNIQUE(user_id, profile_id, run_date_tz)`. Duplicate `POST /api/daily-hunt/run` attempts on the same local date return **HTTP 409**.
2. **Row-Level Security (RLS) on All User Tables:**
   - `alter table ... enable row level security` with `auth.uid() = user_id` (`using` + `with check`) on:
     - `public.huntgrid_profiles`
     - `public.huntgrid_encrypted_vault` (also enforces `consent_accepted = true`)
     - `public.huntgrid_daily_hunt_schedules`
     - `public.huntgrid_daily_hunt_runs`
     - `public.huntgrid_tracked_applications` (11-status `check` constraint)
     - `public.huntgrid_ai_budgets`
     - `public.huntgrid_saved_searches`
     - `public.huntgrid_saved_opportunities`
     - `public.huntgrid_user_preferences`
3. **Private CV Storage Bucket (`huntgrid-cvs`):**
   - `public = false`, `file_size_limit = 10485760` (10 MB), allowed MIME types restricted to PDF, DOCX, `text/plain`, and `text/markdown`.
   - `storage.objects` RLS (`select`, `insert`, `update`, `delete` for `authenticated`) requires `bucket_id = 'huntgrid-cvs' and auth.uid()::text = (storage.foldername(name))[1]`.
4. **Non-PII Source Telemetry Table (`huntgrid_source_health_snapshots`):**
   - Stores operational health metrics only (`last_success_at`, `last_failure_at`, `http_status`, `returned_listing_count`, `usable_listing_count`, `cache_age_seconds`, `failure_reason`, `next_retry_at`).

---

## 5. Proxy Allowlist, Caching, Concurrency & Retry Rules (`server/proxy.mjs`)

- **Strict Policy Allowlist:** Only 14 vetted non-CORS / RSS / ATS sources are allowlisted in `ALLOWLISTED_PROXY_SOURCES`. Requests for `linkedin`, `indeed`, `facebook`, `pnet`, `careerjunction`, or `careers24` are rejected immediately with **HTTP 403 (`Policy prohibited/restricted`)** and zero upstream HTTP calls.
- **Persistent SQLite `source_cache`:** Successful usable responses are cached for **20 minutes** (`DEFAULT_SOURCE_CACHE_TTL_MS = 20 * 60 * 1000`), returning `fromCache: true` and `cacheAgeSeconds`. Passing `?refresh=true` bypasses cache for manual refreshes.
- **Staggered Concurrency & Backoff Retries:**
  - `runWithConcurrencyLimit(..., 3)` limits upstream proxy/scheduler fetches to **at most 3 concurrent connections**.
  - `fetchWithRetry` performs up to `maxRetries = 2` retries with exponential backoff (`250ms * 2 ** attempt`), skipping retries on deterministic `4xx` errors (except `429` rate limits).
- **Usable-Listing Integrity Gate:** HTTP `200` with `0` usable listings is **never** marked `ok`—it transitions to `status: 'degraded'` (HTTP `502` on `/api/sources/fetch`), records `failureReason` + `nextRetryAt`, and preserves `lastSuccessAt` without overwriting cache.

---

## 6. External Cloud Provisioning Required (Not Automatic in Local Repo)

Running HuntGrid locally (`npm run dev` + `npm run dev:server`) works out of the box with Node 24 + SQLite. Deploying to public multi-user cloud production still requires external provisioning:

1. **Managed Hosting & TLS:** Deploy `server/index.mjs` on a Node `>= 22.13` / Node `24` host (`node:sqlite` support) behind HTTPS/TLS with a persistent disk volume for `server/.data/huntgrid.db` (or backed by Postgres), and configure `NODE_ENV=production`, `HUNTGRID_VAULT_SECRET` (`>= 32` chars), and `HUNTGRID_ALLOWED_ORIGINS`.
2. **Supabase Project Setup:** Create a Supabase project, apply `supabase/migrations/001_huntgrid_schema.sql` and `002_huntgrid_production_security.sql`, configure Auth redirect URLs & SMTP provider, and set `SUPABASE_JWT_SECRET`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.
3. **Static Frontend Hosting:** Build `dist/` (`npm run build`) and deploy to a CDN/static host with `/api/*` reverse-proxied to the Node backend (matching `vite.config.ts` dev/preview proxy).
4. **Optional External Credentials:** Users (or an operator) still supply their own optional Adzuna `app_id`/`app_key` and BYOK AI keys (`Gemini`, `OpenAI`, `OpenRouter`) via the UI or encrypted vault.
