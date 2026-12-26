# HuntGrid — Final Validation & Production Readiness Report

**Report Owner:** `auditor-docs`  
**Validation Date:** 2026-12-25  
**Repository:** `C:\Users\mphoj\.gemini\antigravity\scratch\huntgrid`  
**Evidence Sources:** Verified board outputs from `core-swarm` (#74), `global-source-scout` (#70, #71), `frontend-ui` (#73), and `qa-verifier` (#75), plus direct file inspection (`server/*`, `src/shared/huntEngine.mjs`, `supabase/migrations/*`, `public/assets/*`).

---

## 1. Executive Summary & Core Mandate Compliance

HuntGrid has completed its full-stack engineering, source intelligence, security hardening, and UI validation sprint. All figures in this report reflect verified tool, test, and live-endpoint outputs only.

| Mandate | Verified Status | Evidence |
| --- | --- | --- |
| **Zero Paywalls / All 7 Countries Open** | **PASS** | `PaywallModal.tsx`, `SubscriptionTier`, `freeTierAllowed`, and hunt caps are absent; all 7 countries (`ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL`) + Worldwide scopes operate without login or payment. |
| **Zero Hardcoded Personal PII** | **PASS** | Zero real personal CV/contact/medical details exist in `src/` or `server/`; 5-profile E2E suite uses purely synthetic fixtures (`syntheticProfilesE2E.test.ts`). |
| **Zero Unauthorized Scraping** | **PASS** | `server/proxy.mjs` enforces a 14-source allowlist and rejects `linkedin`, `indeed`, `facebook`, `pnet`, `careerjunction`, and `careers24` with **HTTP 403** (`0` upstream requests). |
| **Human-in-the-Loop Only** | **PASS** | Cover-letter generation requires explicit user review/approval and never auto-submits; `Apply on Company Website` opens the verified canonical/direct application URL. |
| **Simple Wilderness UI** | **PASS** | Single-column `1080px` layout with 4 primary nav links + `More`, `44px+` tap targets, photorealistic `/assets/wilderness-hero.jpg` & `/assets/wilderness-ridge.jpg`, and `prefers-reduced-motion: reduce` support. |

---

## 2. Build, Lint, Bundle & Automated Test Gates

All automated CLI gates passed with **exit code 0** after the final code edits (`#74`, `#75`):

| Gate | Command | Verified Result |
| --- | --- | --- |
| **TypeScript Check** | `npx tsc -b` | **0 errors** |
| **Frontend Lint** | `npm run lint` (`oxlint`) | **0 warnings, 0 errors** across **70 files** |
| **Backend Lint** | `npx oxlint server` | **0 warnings, 0 errors** across **5 files** |
| **Unit & Integration Tests** | `npm test` (`vitest run`) | **11/11 test files, 53/53 tests passed** |
| **Production Build** | `npm run build` | **Built in 845ms**, zero chunk-size warnings |

### Test Suite Breakdown (53/53 Passing)
- `src/__tests__/syntheticProfilesE2E.test.ts` (**6/6**) — 5 synthetic candidate profiles + Supabase JWT/RLS/storage policy audit.
- `src/__tests__/serverBackend.test.ts` (**5/5**) — `/api/health`, `401` private route guards, AES-256-GCM vault + key rotation + backup snapshot, `DELETE /api/account` cascade, 10-stage Daily Hunt + `409` idempotency, SQLite `source_cache` + `degraded` `502` on `0` usable items + `403` prohibited source block, `NODE_ENV=production` secret & CORS enforcement.
- `src/__tests__/postAuditRegressions.test.ts` (**3/3**) — Himalayas country-restriction mapping, We Work Remotely double-encoded HTML stripping, `<=3` staggered concurrency.
- `src/__tests__/syncClientAndLazyBundle.test.ts` (**4/4**) — recursive secret stripping (`sanitizeSyncSnapshot`), `updatedAtIso` conflict-safe merge + tombstones, offline sync queue, initial JS chunk `<400 kB`.
- `src/__tests__/swarmScenarios.test.ts` (**10/10**), `currency.test.ts` (**5/5**), `cvParser.test.ts` (**5/5**), `storage.test.ts` (**4/4**), `sourceScoutAndPromotedAdapters.test.ts` (**4/4**), `uiComponents.test.tsx` (**4/4**), `appIntegration.test.tsx` (**3/3**).

### Bundle Split Optimization
- Initial JS chunk (`dist/assets/index-DsHZs_lS.js`): **`243.59 kB`** (**`66.37 kB` gzip**), reduced from `1,171.26 kB`.
- Heavy document parsers lazy-loaded via dynamic `import()`: `vendor-pdfjs` (`498.70 kB`) and `vendor-jszip` (`95.86 kB`).
- Secondary views and modals (`DailyHuntView`, `AiScavengerView`, `TrackerView`, `CvVaultView`, `SourceRegistryView`, `AiControlCentreView`, `OpportunityModal`, `ByokModal`, `AccountSyncModal`) code-split via `React.lazy()`.

---

## 3. Priority-1 Bug Fixes & Shared Engine (`src/shared/huntEngine.mjs`)

1. **Himalayas Remote Eligibility Fix (`normalizeLocationAndWorkMode`):** Parses `locationRestrictions` and restriction phrases (e.g., `"Must live in the UK"`) into ISO country codes and `remote-country` / `remote-region`. Verified on 20 live Himalayas listings with **0** falsely tagged `remote-worldwide`.
2. **We Work Remotely Double-Encoded HTML Sanitisation (`stripHtmlToText`):** Performs multi-pass HTML entity decoding before and after tag stripping; verified on 30 live We Work Remotely items with **0** HTML tag leaks (`<p>`, `<strong>`, `<br />`, `<a>`).
3. **Caching, Concurrency, Retries & Usable-Listing Gate (`server/proxy.mjs`):**
   - Persistent SQLite `source_cache` with **20-minute TTL** (`DEFAULT_SOURCE_CACHE_TTL_MS = 20 * 60 * 1000`, `?refresh=true` bypass, `fromCache`, `cacheAgeSeconds`).
   - Staggered concurrency (`runWithConcurrencyLimit(..., 3)`) + exponential backoff (`maxRetries = 2`, `250ms * 2 ** attempt`, skipping deterministic `4xx` except `429`).
   - HTTP `200` returning `0` usable listings is marked **`degraded`** (HTTP `502` on `/api/sources/fetch`), never `ok`.

---

## 4. Live Connector & Backend Daily Hunt Verification

### Root Cause Resolved in `server/scheduler.mjs`
Previously, `fetchDirectOpenApi` queried only 3 direct URLs with an `8000ms` timeout, zero retries, and zero cache, while larger feeds (`arbeitnow` ~2.24 MB, `lever-public` ~6.1 MB) timed out and 4 browser-direct adapters (`hn-who-is-hiring`, `remoteok-api`, `ashby-public-boards`, `smartrecruiters-public-boards`) were omitted. `server/scheduler.mjs` now scans **all 12 direct connector targets + all 14 allowlisted proxies (26 endpoints)** staggered at max `3` concurrent using `fetchWithRetry` (`15s–18s` timeout) and persistent `source_cache`.

### Collective Live Backend Daily Hunt Proof Run (`2026-12-25`)
Verified by both `core-swarm` (`runId: srv-hunt-2026-12-25-01c268c6`, `9,158 ms`) and `qa-verifier` (`verify_e2e_daily_hunt.mjs`, `runId: srv-hunt-2026-12-25-de26db61`, `201 Created` -> `409 Conflict` on same-day re-run):
- **Endpoints:** **26/26 OK (HTTP 200, 0 failed/degraded)**
- **Funnel:** **`519` raw items** -> **`493` unique** (`26` duplicates collapsed) -> **`96` stale/expired/flagged filtered** -> **`20` curated briefing items** + **`377` Search overflow** + **`5` deep Application Intelligence packs** across **10 completed stages**, **`0` HTML tag leaks**.

| Endpoint Group | Connector / Token | Items | Latency (ms) | HTTP |
| --- | --- | --- | --- | --- |
| Direct | `remotive` | 12 | 310 | 200 |
| Direct | `arbeitnow` | 30 | 642 | 200 |
| Direct | `jobicy` | 25 | 592 | 200 |
| Direct | `hn-who-is-hiring` | 12 | 1,864 | 200 |
| Direct | `remoteok-api` | 25 | 2,242 | 200 |
| Direct | `ashby-supabase` / `ashby-linear` | 15 / 15 | 631 / 330 | 200 |
| Direct | `smartrecruiters` (`StandardBankGroup`, `OUTsurance`, `Wise`, `BoschGroup`, `Canva`) | 15 / 10 / 15 / 15 / 15 | 315–604 | 200 |
| Proxy | `himalayas`, `greenhouse-public`, `lever-public`, `working-nomads`, `we-work-remotely`, `recruitee-bunq`, `opportunities-for-africans`, `werken-voor-nederland`, `youthvillage-za`, `scholars4dev-global`, `opportunities-corners`, `python-org-jobs`, `berlin-startup-jobs`, `4dayweek-api` | 20–30 each | 168–3,737 | 200 |

### Deduplicated Country Coverage Across Operational Stack (`2026-12-25T19:47Z`, `global-source-scout`)
- **Browser-Direct Only (15/15 OK):** `208` raw -> **`194` unique** (`ZA: 12`, `GB: 8`, `US: 42`, `CA: 3`, `DE: 28`, `AU: 3`, `NL: 0`, `Worldwide/Multi-region: 98`).
- **Full Operational Stack (15 Browser-Direct + 14 Server Proxy = 29/29 OK):** `523` raw -> **`499` unique** (`24` duplicates collapsed):
  - `ZA`: **60** strict (**104** incl. `remote-worldwide`)
  - `GB`: **22** strict (**66** incl. `remote-worldwide`)
  - `US`: **89** strict (**133** incl. `remote-worldwide`)
  - `CA`: **9** strict (**53** incl. `remote-worldwide`)
  - `DE`: **48** strict (**92** incl. `remote-worldwide`)
  - `AU`: **6** strict (**50** incl. `remote-worldwide`)
  - `NL`: **43** strict (**87** incl. `remote-worldwide`)
  - `Worldwide / Multi-region`: **222** (`44` `remote-worldwide` + `178` multi-region/EMEA)

---

## 5. Round-3 Long-Tail Source Discovery Audit (`global-source-scout`)

All **12 Round-3 records** in `docs/HUNTGRID_ROUND3_SOURCE_DISCOVERY.md` / `src/integrations/source-registry/discoveredSources.ts` were re-audited on `2026-12-25T19:47:11Z` with **0 counted as operational** (`Promoted: No`):
- **2 Browser-Direct Candidates (`public-api-verified`, `ACAO: *`):** `personio-xml-feeds` (`68` live DACH/EU positions) and `ashby-round3-boards` (`ramp` 178, `notion` 174, `elevenlabs` 66, `vanta` 37, `replit` 31 = `486` live positions).
- **5 Server-Proxy Candidates (`cors-proxy-required`, HTTP 200 JSON):** `greenhouse-round3-boards` (`stripe` 721, `coinbase` 214, `vercel` 81 = `1,016` positions), `bursariesmzansi-za` (`20`), `puffandpass-za` (`20`), `opportunity-desk-global` (`20`), `lobsters-jobs` (`25`).
- **5 Research-Only / Negative Content Audits (`0` usable listings):** `devto-hiring-tag` (10 stale Mar 2026 posts), `mandelarhodes-allangray-za` (HTML link-out), `sa-sector-setas-round3` (`MICT` WP REST returned 5 procurement RFQs rather than jobs), `uk-public-sector-round3` (`NHS` HTML / `CivilService` 403), `round3-negative-feed-checks` (401/403/404 or 0-role boards).

---

## 6. Controlled 5-Profile Synthetic E2E & Real ATS Sample Audit

### 5-Profile Synthetic Scan (`src/__tests__/syntheticProfilesE2E.test.ts` — 6/6 Passing)
1. **(a) SA Entry-Level ICT Graduate (`ZA`, NQF 6–7):** Correctly ranks graduate roles above senior mismatches; detects `MCIDirectHire` ATS.
2. **(b) International Remote Support Applicant (`ZA`, USD remote):** Preserves `$16 – $22/hr` original amount/interval alongside timestamped ZAR conversion disclaimer.
3. **(c) German Software Engineering Applicant (`DE`):** Expands EN/DE terms (`Software Developer` -> `Softwareentwickler`, `Werkstudent`), detects `Ashby` ATS, and keeps unknown visa details as `Unknown`.
4. **(d) Experienced International Professional (`NL`/`GB`/`CA`):** Evaluates EUR senior full-stack comp, `Greenhouse` ATS, and visa sponsorship accurately.
5. **(e) Student Seeking Bursaries & Internships (`ZA`):** Builds academic transcript + ID checklist with `SmartRecruiters` ATS detection and zero invented interview stages.

### Real Employer ATS Page Inspection (`global-source-scout`, 5 Live HTTP 200 Pages)
- Verified `StandardBankGroup` (`SmartRecruiters`), `OUTsurance` (`SmartRecruiters`), `Supabase` (`Ashby`), `BoschGroup` (`SmartRecruiters`), and `Wise` (`SmartRecruiters`) against `buildApplicationIntelligence`: all correctly resolved `confirmed-vacancy` ATS identity, separated confirmed facts from reported patterns, preserved 5 honest `Unknown` fields, and invented zero hiring stages.

---

## 7. Security, Auth, Vault Encryption & Backup Audit

Verified in `server/auth.mjs`, `server/vault.mjs`, `server/index.mjs`, `supabase/migrations/001_huntgrid_schema.sql`, `supabase/migrations/002_huntgrid_production_security.sql`, and `serverBackend.test.ts` / `syntheticProfilesE2E.test.ts`:
- **Authentication & Route Isolation:** Public routes (`/api/health`, `/api/sources/fetch`, `/api/sources/health`, `/api/auth/*`) stay open; private routes (`/api/vault/*`, `/api/daily-hunt/*`, `/api/sync/state`, `DELETE /api/account`, `GET /api/account/backup`) require `Authorization: Bearer <token>` (**HTTP 401** when unauthenticated) and isolate rows by `user_id`. Supports local `scrypt` + HMAC `hg_local_*` tokens and Supabase HS256 JWTs (`verifySupabaseHs256Jwt`).
- **AES-256-GCM Vault & Key Rotation:** Secrets require `consentAccepted: true`, encrypt via `crypto.scryptSync` + 16-byte random salt + 12-byte IV, and never return plaintext. `POST /api/vault/rotate` (`rotateKey`) re-encrypts with fresh salt/IV/ciphertext while keeping masked `key_hint` and identical decryption.
- **SQLite Backup & Cascading Erasure:** `GET /api/account/backup` (`createBackupSnapshot`) runs `PRAGMA integrity_check` (`ok`), computes `sha256`, and excludes plaintext secrets/password hashes. `DELETE /api/account` cascades deletion across `users`, `sessions`, `vault_keys`, `user_sync_state`, `daily_hunt_schedules`, and `daily_hunt_runs`.
- **Production Startup & CORS Guards:** `NODE_ENV=production` refuses startup without `HUNTGRID_VAULT_SECRET` (`>= 32` chars) and enforces `HUNTGRID_ALLOWED_ORIGINS` (**HTTP 403** for disallowed origins).
- **Supabase RLS & Private Storage:** `001` & `002` enable owner-only RLS (`auth.uid() = user_id`) on all user tables, `UNIQUE(user_id, profile_id, run_date_tz)` on Daily Hunt runs, and a private `huntgrid-cvs` Storage bucket (`10 MB` limit, folder-scoped `auth.uid()` policies).

---

## 8. Live Browser & Multi-Viewport Wilderness UI Verification (`qa-verifier`)

Verified on live `node server/index.mjs` + `vite preview` across `320px`, `375px`, `425px`, `768px`, `1024px`, and `1440px`:
- **Zero Errors & Zero Overflow:** `0` `console.error` entries, `0` uncaught `pageErrors`, and **`0px` horizontal overflow** (`scrollWidth === innerWidth`) across all 6 viewports.
- **Live Feed & Honest Degraded Fallback:** Live browser session rendered **478 open listings**, plain-English work modes, unclipped reading sheet, prominent `Apply on Company Website` CTAs, and clean offline degraded fallback when routes were blocked.
- **Animations & Reduced Motion:** Verified `/assets/wilderness-hero.jpg` and `/assets/wilderness-ridge.jpg` rendering with Ken Burns / canopy motes / `.live-beacon`, and verified `@media (prefers-reduced-motion: reduce)` disables `.live-beacon` animation (`animationName: "none"`).

---

## 9. Honest Deployment Readiness & Remaining External Provisioning

- **Local Development & Self-Hosted Mode (`READY`):** `npm run dev` + `npm run dev:server` (Node 24 + SQLite) runs the full stack locally with zero external dependencies.
- **External Cloud Provisioning Still Required Before Public Multi-User Launch:**
  1. Provision a Node `>= 22.13` / Node `24` runtime with HTTPS/TLS reverse proxy and persistent disk (or hosted Postgres adapter) for `server/index.mjs`, setting `NODE_ENV=production`, `HUNTGRID_VAULT_SECRET` (`>= 32` chars), and `HUNTGRID_ALLOWED_ORIGINS`.
  2. Provision a Supabase project, apply `supabase/migrations/001_huntgrid_schema.sql` and `002_huntgrid_production_security.sql`, configure Auth redirect URLs and SMTP provider, and set `SUPABASE_JWT_SECRET` (server) plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (client).
  3. Build and host `dist/` with `/api/*` routed to the Node backend.
  4. User-owned credentials (Adzuna `app_id`/`app_key`, BYOK `Gemini`/`OpenAI`/`OpenRouter` keys) remain optionally supplied by each user at runtime.
