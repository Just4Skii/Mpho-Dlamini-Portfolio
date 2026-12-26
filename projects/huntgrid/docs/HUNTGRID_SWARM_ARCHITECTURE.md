# HuntGrid — Swarm Architecture & Technical Design

**Document Owner:** `auditor-docs`  
**Scope:** Multi-Agent Swarm Orchestration, Daily Hunt 10-Stage Pipeline, BYOK Model Routing, and Application Intelligence Evidence Model.

---

## 1. Architectural Principles

1. **Deterministic Core + Optional BYOK Intelligence:** Ordinary search, filtering, currency conversion, deduplication, freshness scoring, legitimacy checks, ATS detection, and baseline CV matching execute locally with **zero AI calls and zero API keys required**.
2. **Central Orchestration with Failure Isolation:** A single `HuntGridSwarmOrchestrator` coordinates specialist agents concurrently under strict timeouts, call/token budgets, and per-source circuit/error isolation. One failing source or AI provider never crashes the pipeline or substitutes mock data.
3. **Zero Fabrication:** Missing salaries, closing dates, visa sponsorship, or hiring stages stay `null` / `Unknown`. Neither heuristic rules nor BYOK LLMs may invent vacancy details.
4. **Human-in-the-Loop Action:** HuntGrid prepares checklists, evidence-tagged research, and tailored cover notes, and opens the direct verified application link—**it never auto-submits applications**.

---

## 2. Central Orchestrator & Specialist Agents

The `HuntGridSwarmOrchestrator` (`src/swarm/orchestrator.ts`) dispatches and coordinates specialist agent roles (including **Agent 01: Source Intelligence Scout** via `src/swarm/sourceScoutAgent.ts`) across discovery, verification, matching, intelligence, and user workflow stages:

| # | Agent Role | Core Responsibility | Execution Mode |
| --- | --- | --- | --- |
| 01 | **Source Intelligence Scout (`source-scout`)** | Separates `newlyDiscovered: true` candidate sources from `SOURCE_REGISTRY`, evaluates source health regressions (`evaluateSourceHealthAlerts`), and probes candidate URLs (`probeCandidateSourceUrl`) without marking untested sources operational | Deterministic + live HTTP/CORS/JSON/RSS probe (`src/swarm/sourceScoutAgent.ts`) |
| 1 | **Query & Intent Strategist** | Parses natural-language queries (including multilingual equivalents like `Softwareentwickler` / `Werkstudent`) into structured filters & search queries | Deterministic + optional BYOK LLM |
| 2 | **Country & Mobility Specialist** | Resolves country divisions (provinces/states/Bundesländer), work-authorisation notes, and remote scope (`remote-worldwide`, `remote-country`, `remote-region`, `hybrid`, `onsite`) | Deterministic (`src/config/countries.ts`) |
| 3 | **Live Job Source Harvester** | Executes concurrent requests across permitted live APIs (Remotive, Arbeitnow, Jobicy, Himalayas, The Muse, Greenhouse/Lever, optional Adzuna) | Async HTTP adapters + isolation |
| 4 | **Funding & Bursary Scout** | Collects verified bursary, scholarship, learnership, and internship routes (public feeds + vetted directory/manual URL imports) | Async adapters + verified routes |
| 5 | **Schema & Currency Normalizer** | Normalizes external payloads into HuntGrid's canonical `Opportunity` schema; preserves original amount/currency/interval and computes timestamped approximate ZAR/target equivalents | Deterministic (`src/services/currency.ts`) |
| 6 | **Deduplication & Canonicalizer** | Merges cross-source duplicates using normalized URL, employer+title similarity, and location overlap while retaining multi-source provenance | Deterministic (`src/swarm/deduplication.ts`) |
| 7 | **Freshness & Lifecycle Auditor** | Computes age, closing countdown, and lifecycle state (`new`, `active`, `unverified`, `stale`, `closing-soon`, `expired`, `removed`, `access-unavailable`) | Deterministic (`src/swarm/freshness.ts`) |
| 8 | **Legitimacy & Trust Verifier** | Flags scam indicators (fee requests, WhatsApp/Telegram-only apply, mismatched domains, unverified social posts) and assigns trust badges without inventing verification | Deterministic (`src/swarm/legitimacy.ts`) |
| 9 | **CV Extraction & Profile Analyst** | Extracts text from PDF (`pdfjs-dist`), DOCX (`jszip`), and TXT/MD; flags encrypted/scanned/empty/corrupt files; stages skills/qualifications for user approval | Deterministic (`src/services/cvParser.ts`) |
| 10 | **Explainable Match Ranker** | Scores fit across skills, qualification/NQF, location/remote eligibility, and explicit preferences without penalizing `null` fields or inferring sensitive attributes | Deterministic (`src/swarm/matching.ts`) + optional BYOK explanation |
| 11 | **ATS & Portal Detector** | Detects real ATS platforms from canonical/apply URLs (Workday, Greenhouse, Lever, Ashby, Taleo, SmartRecruiters, iCIMS, Workable, MCIDirectHire, Pulse, etc.) | Deterministic (`src/swarm/applicationIntelligence.ts`) |
| 12 | **Application Intelligence Researcher** | Builds evidence-tiered prep packs (`confirmed-vacancy`, `confirmed-employer`, `reported-inferred`, `unknown`) and document checklists | Deterministic + optional BYOK synthesis |
| 13 | **Cover Note & Prep Drafter** | Generates human-editable cover notes/pitches tailored to the active CV profile across Gemini, OpenAI, and OpenRouter | Optional BYOK (`src/services/byokRouter.ts`) + deterministic fallback |
| 14 | **Daily Hunt Briefing Curator** | Runs the idempotent once-per-day briefing, enforces the default top-20 cap, triggers deep research on the top 5, and records user feedback | Orchestrator (`src/swarm/orchestrator.ts`) |

---

## 3. Daily Hunt 10-Stage Pipeline

The Daily Hunt ("Your HuntGrid" Morning Briefing) runs as a 10-stage deterministic/hybrid pipeline:

1. **Source Intelligence Scout, Schedule & Idempotency Gate:** Check last successful scan date in the user's local timezone (`YYYY-MM-DD`) via `getLocalDateKey`. Enforce **once-per-day per-timezone** execution (unless `forceRefresh` is requested), run Agent 01 (`runSourceIntelligenceScout`) to audit source health & partition newly discovered sources (`sourceScoutReport`), and respect pause/resume state.
2. **Profile & Preference Snapshot:** Load active CV profile(s), saved target countries, remote preferences, opportunity categories, and user feedback history (dismissed/not-relevant/applied/expired).
3. **Query Expansion:** Build country-aware and multilingual search queries from the active profile and saved searches (optionally enriched by BYOK within budget).
4. **Concurrent Source Harvesting:** Fetch active permitted adapters in parallel with per-adapter timeouts and `AbortController` support. Record per-source status (`ok`, `error`, `rate-limited`, `awaiting-credentials`, `skipped`) without failing the whole run.
5. **Normalization & Currency Conversion:** Map heterogeneous API responses into normalized `Opportunity` records with `null` for missing fields and preserved original compensation + FX timestamp.
6. **Cross-Source Deduplication:** Collapse duplicate listings across boards while keeping all source links and provenance metadata.
7. **Freshness & Legitimacy Filtering:** Assign lifecycle states (`expired` / `removed` / `stale` / `closing-soon`) and trust signals; exclude expired items from top briefing recommendations unless surfaced in diagnostics.
8. **Explainable Matching & Feedback Re-Ranking:** Score candidates against the selected CV profile, down-rank previously `not-relevant` / `expired` / `suspicious` items, and sort into ranked order.
9. **Briefing Curation (Top-20 Cap + Overflow):** Select the **top 20** curated opportunities for the Morning Briefing and compute `overflowCount` (`totalMatching - 20`), exposing a direct `"X more in Search"` link so nothing is hidden.
10. **Top-5 Deep Application Intelligence & State Persistence:** Automatically generate structured Application Intelligence dossiers for the **top 5** briefing items, persist the Daily Hunt report + metrics (real scan counts, source breakdown, timestamp), and update foreground/scheduled status honestly.

### Foreground vs. Server-Side Scheduled Mode Honesty
- **Foreground Mode (Browser-Only Default):** Because HuntGrid currently runs as a client-side Vite/React web app without a hosted backend cron worker, scheduled runs execute automatically when the user opens HuntGrid on a new calendar day (past their preferred local briefing time) or triggers a scan manually.
- **Server-Side Scheduled Mode (Future / Optional Worker):** True offline background execution while the browser is closed requires a server-side scheduler/backend worker. The UI must explicitly disclose **"Foreground (Browser Session)"** vs **"Server-Side Scheduled (Unavailable in local-only mode)"** so users are never misled into thinking an offline email/push cron is running when no server exists.

---

## 4. BYOK Multi-Provider Model Routing & Budget Controls

`src/services/byokRouter.ts` replaces single-provider logic with a unified BYOK router supporting **Google Gemini**, **OpenAI**, and **OpenRouter**:

- **Per-Agent Model Assignments (AI Control Centre):** Users can assign distinct providers/models to logical tasks (`scavenger-intent`, `daily-hunt-expansion`, `cv-match-explainer`, `application-intel`, `cover-letter`), or use a global default.
- **Key Storage Privacy:** Keys live in **session memory / `sessionStorage` by default**. Saving a key across restarts in `localStorage` requires an explicit opt-in consent toggle accompanied by a clear client-side storage security notice and one-click **Clear Key** / **Wipe All Data** controls.
- **Strict Call & Token Budget Caps:** Every session/day enforces configurable max AI call and estimated token caps. When reached, the router halts further LLM requests cleanly and returns deterministic local results with an explicit budget-reached notice—never silently dropping search results.
- **Explicit Fallback Policy:** If a primary provider/model fails (HTTP 401/403/429/5xx or network error), HuntGrid **never silently switches to a paid/different model**. Any fallback (either to an explicitly configured fallback model or to deterministic local logic) is visibly logged in the usage log and surfaced to the user.
- **Cancellation & Telemetry:** All requests accept `AbortSignal`, track input/output token estimates (or provider-reported usage), and record non-PII usage logs in the AI Control Centre.

---

## 5. Application Intelligence Evidence Tiers

Every claim inside the 3-Area Opportunity & Application Intelligence view (`Opportunity | Application Intelligence | Your Preparation`) must carry an explicit evidence tier so users know what is verified fact vs. employer baseline vs. community pattern:

| Evidence Tier | Code | Definition & Allowed Sources | Example |
| --- | --- | --- | --- |
| **Confirmed for vacancy** | `confirmed-vacancy` | Explicitly stated in the fetched listing text, API payload, or verified vacancy URL | `"Apply via Greenhouse URL"`, `"Closing date: 2027-01-31"`, `"Visa sponsorship: Yes"` |
| **Confirmed for employer** | `confirmed-employer` | Verified from the employer's official career domain or ATS host pattern, though not repeated in this specific listing body | `"ATS detected: Workday (myworkdayjobs.com)"` |
| **Reported / Inferred** | `reported-inferred` | Heuristic inference or typical industry/regional norm (clearly labeled as non-authoritative) | `"Typical graduate technical screen + panel interview"`, `"Work-authorisation likely required for NL onsite"` |
| **Unknown** | `unknown` | Not present in listing or verified metadata; **never fabricated** | `"Salary: Unknown (not disclosed)"`, `"Assessment stages: Unknown"` |
