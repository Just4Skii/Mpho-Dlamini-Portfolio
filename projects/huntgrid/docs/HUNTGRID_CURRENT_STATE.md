# HuntGrid — Current State Audit (Phase 0 Baseline)

**Audit Date:** 2026-12-23  
**Auditor:** `auditor-docs` (Phase 0 Auditor & Compliance Architect)  
**Repository:** `huntgrid` (Vite 8 + React 19 + TypeScript 7 + Oxlint)

---

## 1. Executive Summary

The existing HuntGrid repository is an early single-page prototype (`src/App.tsx`, 1,065 lines) styled as a generic dark-mode SaaS dashboard. While the TypeScript build (`npm run build`) and linter (`npm run lint`) pass cleanly, the codebase contains **major functional, architectural, privacy, and product-mandate gaps**:

1. **Privacy Blocker — Hardcoded Personal PII (`src/data/opportunities.ts`):** `DEFAULT_USER_PROFILE` embeds real personal contact details, academic history, portfolio links, and sensitive medical/disability details directly in client-side source code and writes them to `localStorage` on initial load.
2. **Mandate Violation — Paywall & Country Locking (`src/components/PaywallModal.tsx`, `src/App.tsx`):** Six of eight countries (`UK`, `US`, `CA`, `DE`, `AU`, `NL`), unlimited AI Scavenger hunts (capped at 3/day), and AI cover-letter generation are gated behind a mock `R49/mo` / `R99/mo` ZAR paywall. HuntGrid mandates **NO PAYWALL**.
3. **Static Mock Opportunity Data (`src/data/opportunities.ts`):** All 15 listings are hardcoded static records. Several point `applyUrl` to generic job-board homepages (e.g., `https://za.indeed.com`, `https://www.pnet.co.za`, `https://www.stepstone.de`) or use fictional company names, static `postedDaysAgo` counters, and hardcoded ZAR salary estimates without original currency/interval separation.
4. **Broken PDF/DOCX CV Extraction (`src/App.tsx`):** `handleCvUpload` accepts `.pdf`, `.doc`, `.docx`, `.txt`, and `.md`, but only reads plain text files (`text/*` or `.md`). Binary `.pdf` and `.docx` uploads silently retain the previous `cvText` while changing `cvFileName`, misleading the user about what CV text is being matched.
5. **Incomplete BYOK Support (`src/services/aiEngine.ts`, `src/components/ByokModal.tsx`):** `runByokScavengerQuery` supports Gemini, OpenAI, and OpenRouter, but `generateTailoredPitch` only invokes Gemini and silently falls back to a template for OpenAI/OpenRouter. Keys are persisted unconditionally in `localStorage` rather than session-only by default.
6. **Generic Dark-Dashboard Aesthetic & Leftover Template CSS (`src/index.css`, `src/App.css`):** Uses a standard dark slate/emerald dashboard layout; `src/App.css` still holds unused Vite starter styles.

---

## 2. Build, Lint & Test Tooling Baseline

| Check | Command | Observed Result | Notes |
| --- | --- | --- | --- |
| TypeScript + Vite Build | `npm run build` (`tsc -b && vite build`) | **PASS** (exit 0, 1.29s) | Bundle: `283.52 kB` JS, `11.17 kB` CSS |
| Linter | `npm run lint` (`oxlint`) | **PASS** (exit 0, 157ms) | 0 warnings, 0 errors across 9 files (116 rules) |
| Unit / Integration Tests | `npm test` | **UNIMPLEMENTED** | No test runner (`vitest`, `@testing-library/react`, `jsdom`) or `src/__tests__/` directory exists |

---

## 3. Feature-by-Feature Honest Inventory

### Legend
- **Working:** Implemented end-to-end and behaves accurately without misleading data.
- **Partial:** Core UI or logic exists, but lacks required depth, edge-case handling, or multi-provider parity.
- **Static Mock:** Hardcoded client-side arrays or simulated states masquerading as live functionality.
- **Broken:** Implemented in UI/code but fails silently or produces incorrect results.
- **Unimplemented:** Not present in the current codebase.

| Area | Status | Observed Implementation (`file:line`) | Critical Gap / Required Action |
| --- | --- | --- | --- |
| **Build & Oxlint Setup** | **Working** | `package.json:6-10`, `vite.config.ts`, `tsconfig.app.json` | Add `vitest` + `jsdom` + `@testing-library/react` for automated QA |
| **Client-Side Filter & Sort Pipeline** | **Partial** | `src/App.tsx:164-207` | Filters category, work mode, experience level, disability, visa, min ZAR, query, sort (`match`, `newest`, `closing`, `salary`). **Gaps:** No URL query-string sync (`?q=...`); treats `Remote Worldwide` as a country; filters against `allowedCountries` paywall lock; no lifecycle status filtering (`expired`, `stale`, `unverified`) |
| **CV & Profile Vault (TXT/MD Upload)** | **Partial** | `src/App.tsx:307-318, 814-937` | Plain `.txt` / `.md` reading works via `file.text()`, manual skill add/remove and profile editing persist to `localStorage`. **Gaps:** Single profile only (no Multi-CV profiles); no review-before-apply parser staging; no JSON export or full privacy wipe |
| **PDF & DOCX CV Extraction** | **Broken** | `src/App.tsx:307-318` | `<input accept=".pdf,.doc,.docx,.txt,.md">` accepts PDF/DOCX, then skips extraction and keeps old `profile.cvText` while updating `cvFileName`. Must replace with real `pdfjs-dist` + `jszip` XML extraction, validation (>10MB, encrypted, scanned, corrupted, duplicate), and review staging |
| **Default Profile / Privacy Compliance** | **Broken (Blocker)** | `src/data/opportunities.ts:500-534`, `src/App.tsx:71-78` | Hardcodes real individual's full name, email, phone, city, university, disability diagnosis, and CV text as initial state. Must be purged immediately; replace with empty onboarding state + dev-only non-PII `demoFixtures.ts` |
| **Opportunity Feed & Country Registry** | **Static Mock** | `src/data/opportunities.ts:3-498` | 15 hardcoded opportunities across 8 `COUNTRIES`. Uses homepage URLs (`za.indeed.com`, `pnet.co.za`), fabricated orgs, and fixed `postedDaysAgo`. Must be replaced by real live adapters (`Remotive`, `Arbeitnow`, `Jobicy`, `Himalayas`, `The Muse`, `Greenhouse`/`Lever`), configurable `Adzuna`, and honest restricted-source registry |
| **Currency & Compensation Normalization** | **Static Mock** | `src/types.ts:28-30`, `src/data/opportunities.ts` | Pre-baked `salaryMinZar`/`salaryMaxZar` + string `displayComp`. Loses original currency/interval semantics and lacks FX timestamp disclosure. Must implement `src/services/currency.ts` preserving original amount + currency + interval |
| **Paywall & Locked Countries** | **Broken (Mandate Violation)** | `src/components/PaywallModal.tsx`, `src/App.tsx:63,151-157,209-238`, `src/types.ts:78,104` | Locks 6 countries behind `freeTierAllowed: false`, caps hunts at `FREE_DAILY_HUNTS = 3`, blocks cover letters behind `tier === 'free'`. **Must delete `PaywallModal.tsx` and all tier/lock logic** |
| **AI Scavenger (Query -> Filters + LLM)** | **Partial** | `src/services/aiEngine.ts:74-268`, `src/App.tsx:229-289` | Supports Gemini, OpenAI, and OpenRouter chat completion with local fallback. **Gaps:** Naive substring keyword matcher (`extractSmartFiltersFromPrompt`), no multilingual queries (e.g., German `Softwareentwickler`), no bidirectional URL sync, no editable filter chips, no token/call budget cap or `AbortController` |
| **Tailored Cover Letter Generator** | **Partial / Broken** | `src/services/aiEngine.ts:297-346`, `src/components/OpportunityModal.tsx:48-64` | Only works for `byok.provider === 'gemini'`; ignores OpenAI & OpenRouter; gated behind `tier === 'free'` paywall in UI. Must route through unified BYOK router for all 3 providers with zero paywall |
| **BYOK Key Management** | **Partial** | `src/components/ByokModal.tsx`, `src/App.tsx:80-89,135-137` | Allows selecting Gemini, OpenAI, or OpenRouter and clearing key. **Gaps:** Auto-saves raw API key to `localStorage` without consent; static 2–3 model list; no AI Control Centre (per-agent routing, model discovery, usage log, cost transparency, budget limits) |
| **Application Tracker** | **Partial** | `src/App.tsx:939-1023`, `src/types.ts:90-97` | Tracks 4 statuses (`saved`, `prefilled`, `applied`, `interview`) + `tailoredPitch`. **Gaps:** Missing 7 required statuses (`interested`, `preparing`, `ready-to-apply`, `assessment`, `offer`, `rejected`, `withdrawn`, `expired` — 11 total), notes, follow-up dates, CV profile linkage, employer filter, deadline sort, CSV export |
| **Daily Hunt ("Your HuntGrid" Morning Briefing)** | **Unimplemented** | — | No 10-stage swarm pipeline, no once-per-day per-timezone idempotency, no top-20 cap + search overflow, no pause/resume/schedule controls, no Foreground vs Server-Side honesty indicator, no user feedback loop |
| **Multi-Agent Swarm Orchestrator** | **Unimplemented** | — | No `HuntGridSwarmOrchestrator`, no specialist agents, no deduplication, freshness, legitimacy, or explainable matching modules |
| **Application Intelligence & ATS Detection** | **Unimplemented** | — | `OpportunityModal.tsx` only shows basic match reasons + generic pre-fill preview. No ATS URL detection, no evidence tier separation (`Confirmed for vacancy` vs `Confirmed for employer` vs `Reported` vs `Unknown`), no document checklist |
| **Source Registry & Manual URL Importer** | **Unimplemented** | — | No live health/freshness status per source, no compliance categorization (`integrated`, `awaiting-credentials`, `prohibited-scraping`, `partnership-required`), no user-submitted opportunity URL importer |
| **Editorial UI & Responsive Accessibility** | **Unimplemented** | `src/index.css`, `src/App.css`, `index.html` | Generic dark-slate theme; unused Vite template CSS in `App.css`; sticky desktop columns without mobile drawer/bottom nav; no formal WCAG 2.2 AA audit |

---

## 4. File-Level Audit Notes

- `index.html`: Loads `Inter` and `Plus Jakarta Sans` only; title reflects prototype (`HuntGrid — BYOK AI Job & Bursary Scavenger`). Needs editorial serif (`Newsreader` / `Instrument Serif`) + `JetBrains Mono` for the Editorial Intelligence redesign.
- `src/types.ts`: Missing nullability on unknown fields, missing compensation currency/interval, missing source provenance/trust/lifecycle status, contains `SubscriptionTier` and `CountryMeta.freeTierAllowed` (must be removed).
- `src/App.css`: 184 lines of unused Vite starter template CSS; should be replaced or removed during UI overhaul.
- `src/components/PaywallModal.tsx`: 200 lines implementing fake ZAR pricing tiers; **scheduled for deletion**.
