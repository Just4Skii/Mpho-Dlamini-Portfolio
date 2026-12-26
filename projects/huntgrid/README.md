# HuntGrid

**Global Opportunity & Career Intelligence Platform** — 100% free, zero-paywall job, internship, bursary, and freelance discovery with client-side Multi-CV matching, live public job board integrations, an optional zero-dependency Node 24 backend (`server/`), Daily Hunt morning briefings, and optional multi-provider BYOK AI assistance.

---

## Core Guarantees

- **100% Free — No Paywalls:** All 7 countries (`ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL`), remote eligibility scopes, search lenses, Daily Hunt briefings, Multi-CV profiles, Application Intelligence packs, and CSV/JSON exports are completely unlocked with or without an account.
- **Works With Zero AI Keys:** Ordinary search, URL-synced filtering, currency normalization, deduplication, freshness/legitimacy checks, ATS detection, and baseline CV matching run deterministically via `src/shared/huntEngine.mjs` without any API key.
- **Browser-Only Bring Your Own Key (BYOK) — Optional & Multi-Provider:** Supports **Google Gemini** (`x-goog-api-key` header), **OpenAI** (`max_completion_tokens`), and **OpenRouter** with tab-only (`sessionStorage`) storage by default, **Test key** and **Forget key** controls (wiping both session and local storage), automatic migration of retired model defaults, per-agent model routing, strict token/call budgets, and explicit fallback notices. Server vault UI options remain hidden in browser-only BYOK mode.
- **Privacy & Compliance First (POPIA / GDPR):** Zero hardcoded personal data in source code. Before any cover-note request is sent to an external AI provider, HuntGrid strips emails, phone numbers, ID numbers, and street addresses from the CV excerpt and shows the exact payload for user confirmation or cancellation. Protected by a strict Content Security Policy (`index.html`) restricting connections to required hosts only. Live ECB reference exchange rates are fetched via the free Frankfurter API (12h cache with offline fallback). CVs, profiles, and notes stay local in your browser or isolated by authenticated `user_id` + Supabase RLS (`001`, `002`, and `003` migrations). Special-category preferences (such as disability inclusion) are strictly optional and private.
- **Honest Source Access:** Integrates verified browser-direct CORS-open APIs (`Remotive`, `Arbeitnow`, `Jobicy`, `Hacker News Who is hiring?`, `Remote OK`, `Ashby`, `SmartRecruiters`), proxies 14 allowlisted non-CORS/RSS/ATS feeds via `server/proxy.mjs` with a 20-minute SQLite cache & staggered retries, and rejects prohibited platforms (`LinkedIn`, `Indeed`, `Facebook`, `PNet`, `CareerJunction`, `Careers24`) with HTTP 403—providing compliant outbound search links and manual URL import instead.
- **Human-in-the-Loop:** Generates evidence-tiered Application Intelligence (`Confirmed for vacancy`, `Confirmed for employer`, `Reported / Inferred`, `Unknown`) and editable cover notes, then opens the direct application URL. HuntGrid **never** auto-submits applications.

---

## Documentation

- [`docs/HUNTGRID_CURRENT_STATE.md`](./docs/HUNTGRID_CURRENT_STATE.md) — Phase 0 codebase audit & gap inventory
- [`docs/HUNTGRID_PRODUCT_REQUIREMENTS.md`](./docs/HUNTGRID_PRODUCT_REQUIREMENTS.md) — 5 core systems & NO PAYWALL mandate
- [`docs/HUNTGRID_SWARM_ARCHITECTURE.md`](./docs/HUNTGRID_SWARM_ARCHITECTURE.md) — Central Orchestrator, specialist agents (including Agent 01 Source Intelligence Scout), Daily Hunt 10-stage pipeline, BYOK routing
- [`docs/HUNTGRID_DATA_ACCESS_POLICY.md`](./docs/HUNTGRID_DATA_ACCESS_POLICY.md) — Platform ToS review, Schema.org `JobPosting` alignment, POPIA & GDPR policy
- [`docs/HUNTGRID_PRODUCTION_SECURITY.md`](./docs/HUNTGRID_PRODUCTION_SECURITY.md) — Deployment env vars, auth & RLS policies, AES-256-GCM vault, caching/retry rules, and cloud provisioning guide
- [`docs/HUNTGRID_SOURCE_COVERAGE.md`](./docs/HUNTGRID_SOURCE_COVERAGE.md) — Live, server-proxied, credentialed, directory, and restricted source coverage matrix
- [`docs/HUNTGRID_DISCOVERED_SOURCES_REPORT.md`](./docs/HUNTGRID_DISCOVERED_SOURCES_REPORT.md) — Rounds 1–2 long-tail source discovery & live HTTP verification report
- [`docs/HUNTGRID_ROUND3_SOURCE_DISCOVERY.md`](./docs/HUNTGRID_ROUND3_SOURCE_DISCOVERY.md) — Round-3 source discovery & payload content verification report
- [`docs/HUNTGRID_QA_PLAN.md`](./docs/HUNTGRID_QA_PLAN.md) — 10 test scenarios, 320px–1440px responsive matrix, and WCAG 2.2 AA checklist
- [`docs/HUNTGRID_FINAL_VALIDATION_REPORT.md`](./docs/HUNTGRID_FINAL_VALIDATION_REPORT.md) — Final integration, 26-endpoint live Daily Hunt, 5-profile synthetic E2E, security & Wilderness UI validation report

---

## Development Scripts & Environment

```bash
npm install        # Install dependencies
npm run dev        # Start local Vite dev server (proxies /api -> 127.0.0.1:8787)
npm run dev:server # Start zero-dependency Node 24 backend (SQLite + Vault + Auth + Scheduler + Proxy)
npm run lint       # Run oxlint checks
npm test           # Run Vitest unit & component tests
npm run build      # TypeScript check (tsc -b) + Vite production build
```

Production deployments of `server/index.mjs` require `NODE_ENV=production`, `HUNTGRID_VAULT_SECRET` (`>= 32` chars), and `HUNTGRID_ALLOWED_ORIGINS` (comma-separated origin allowlist). See [`docs/HUNTGRID_PRODUCTION_SECURITY.md`](./docs/HUNTGRID_PRODUCTION_SECURITY.md) for full details including optional Supabase Auth & PostgreSQL RLS setup.
