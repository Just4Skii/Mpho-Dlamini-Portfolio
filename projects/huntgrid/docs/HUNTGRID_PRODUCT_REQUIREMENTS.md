# HuntGrid — Product Requirements Document (PRD)

**Document Owner:** `auditor-docs`  
**Product Mandate:** **100% Free Global Opportunity & Career Intelligence Platform — STRICT NO PAYWALL.**

---

## 1. Non-Negotiable Product Mandates

1. **NO PAYWALL — ZERO LOCKED COUNTRIES OR GATED FEATURES:**
   - Every country, search filter, Daily Hunt briefing, AI Scavenger prompt, Multi-CV profile, Application Intelligence pack, cover-note generator, and CSV/JSON export is **100% free and unlocked**.
   - `PaywallModal.tsx`, `SubscriptionTier`, `freeTierAllowed`, `FREE_DAILY_HUNTS`, and all pricing/upgrade UI must be permanently removed.
   - Users optionally supply their own AI API key (BYOK) or Adzuna developer key for enhanced reasoning or regional volume, while ordinary search and deterministic CV matching always work with **zero keys**.
2. **NO HARDCODED PERSONAL PII:**
   - Never ship real personal names, phone numbers, emails, IDs, or medical/disability disclosures in source code.
3. **UNIQUE NON-DASHBOARD UX ("Global Opportunity Publication & Atelier"):**
   - Reject generic dark-mode SaaS/admin dashboards (`#0b0f14` dark cards, neon progress widgets, fake metrics).
   - Design an authoritative **Editorial Intelligence** publication aesthetic:
     - Warm alabaster paper (`#F6F4EF`), crisp editorial sheets (`#FFFFFF`), deep charcoal ink (`#14181F`), botanical pine/emerald (`#0E5A49`), burnt terracotta accent (`#C2410C`), hairline borders (`#E2DDD5`).
     - Editorial serif headings (`Newsreader` / `Instrument Serif`), geometric sans UI (`Plus Jakarta Sans` / `Inter`), tabular monospace (`JetBrains Mono`) for salaries, NQF/framework codes, evidence tiers, and timestamps.
     - High WCAG 2.2 AA contrast, zero decorative bloat, zero fake stats.
4. **HUMAN-IN-THE-LOOP ONLY:**
   - HuntGrid never auto-submits applications and never invents listing facts, salaries, deadlines, or hiring stages.

---

## 2. The 5 Core Systems

### System 1: Global Search & Discovery Engine (Zero-AI Baseline)
- **Prominent Search Bar & Quick Category Lenses:** `Discover`, `Jobs`, `Remote`, `Internships & Grads`, `Bursaries & Scholarships`, `Freelance`.
- **Extensible Country & Mobility Model:** South Africa (`ZA`), United Kingdom (`GB`), United States (`US`), Canada (`CA`), Germany (`DE`), Australia (`AU`), Netherlands (`NL`), with regional subdivisions (provinces, states, counties, Bundesländer), local qualification frameworks (NQF, RQF, etc.), work-authorisation notes, and multilingual search synonyms (e.g., `Softwareentwickler`, `Werkstudent`).
- **Explicit Remote Eligibility Filter:** Modeled as `remote-worldwide`, `remote-country`, `remote-region`, `hybrid`, `onsite` (never as a fake country).
- **URL Query-String State Sync:** Bidirectional sync with `?q=...&country=...&region=...&type=...&remote=...&level=...&sort=...` so browser back/forward and shared URLs preserve exact search state.
- **Currency Normalization:** Preserve original amount, currency (`ZAR`, `USD`, `GBP`, `EUR`, `CAD`, `AUD`), and interval (`hourly`, `weekly`, `monthly`, `annual`, `once-off`), displaying approximate converted equivalents with an exchange-rate timestamp disclaimer.

### System 2: Multi-Source Live Registry & Compliance Importer
- **Live Permitted APIs:** Remotive, Arbeitnow, Jobicy, Himalayas, The Muse, public Greenhouse/Lever company boards, plus configurable `AdzunaAdapter` (`awaiting-credentials` until configured).
- **Honest Compliance & Health Transparency:** Source Registry screen distinguishes `integrated-live`, `awaiting-credentials`, `directory-link-only`, `partnership-required`, `developer-terms-restricted`, `api-permission-restricted`, and `prohibited-scraping`.
- **Manual User-Submitted URL / Listing Importer:** Allows users to paste any legitimate vacancy URL or text from external portals (including restricted ones they browsed manually), automatically detecting ATS, currency, skills, and trust signals.
- **Source Outage Isolation:** If any live API fails or rate-limits, show per-source degraded status clearly—never inject mock listings.

### System 3: Daily Hunt ("Your HuntGrid" Morning Briefing) & Swarm Orchestrator
- **10-Stage Swarm Pipeline:** Orchestrates 14 specialist agents concurrently with failure isolation, deduplication, freshness/lifecycle auditing (`new`, `active`, `unverified`, `stale`, `closing-soon`, `expired`, `removed`, `access-unavailable`), and scam/legitimacy checking.
- **Once-Per-Day Per-Timezone Idempotency:** Prevents duplicate automatic runs on the same local calendar day unless explicitly re-run by the user.
- **Top-20 Curated Cap + Search Overflow:** Surfaces the top 20 highest-fit, non-expired items in the Morning Briefing with an explicit `"X more in Search"` action.
- **Automatic Top-5 Application Intelligence:** Pre-computes deep Application Intelligence dossiers for the top 5 Daily Hunt items.
- **Controls & Honest Execution Disclosure:** Pause/resume, preferred briefing time, real scan counts, explicit disclosure of **Foreground (Browser Session)** vs **Server-Side Scheduled** availability, and 1-click user feedback (`Interested`, `Not Relevant`, `Saved`, `Applied`, `Suspicious`, `Expired`).

### System 4: Career Profiles (CV Vault), Real Document Parsing & Multi-Provider BYOK AI
- **Multi-CV Profiles:** Create, switch, edit, export (JSON), and delete multiple career profiles (e.g., IT/Dev, Support, Graduate, General).
- **Real CV Parsing (`pdfjs-dist`, `jszip`, TXT/MD):**
  - Extracts text from `.pdf`, `.docx`, `.txt`, and `.md`.
  - Detects and clearly reports empty files, password-protected/encrypted PDFs, scanned image-only PDFs (low text density -> recommend OCR/manual entry), corrupted archives, oversize (`>10MB`) files, and duplicate uploads.
  - **Review-Before-Apply Staging:** Displays extracted skills, qualifications, titles, and warnings for explicit user approval before mutating any profile.
- **Private Inclusion / Disability Preference:** Strictly optional, excluded from inference and analytics, and user-controlled for cover-note disclosure.
- **AI Scavenger & AI Control Centre (`src/services/byokRouter.ts`):**
  - Supports **Gemini**, **OpenAI**, and **OpenRouter** uniformly across all AI tasks (search intent extraction -> synced filter chips, Daily Hunt query expansion, match explanations, Application Intelligence summary, tailored cover letters).
  - Session-only key storage by default (explicit opt-in consent for `localStorage`), per-agent model assignments, model discovery + curated defaults, strict token/call budget caps, `AbortController` cancellation, usage log, and explicit fallback notifications.

### System 5: 3-Area Application Intelligence & Extended Application Tracker
- **3-Area Opportunity Detail (`Opportunity | Application Intelligence | Your Preparation`):**
  - **Opportunity:** Normalized vacancy details, original compensation + FX note, freshness/trust badges, direct original `applyUrl` (never generic homepages).
  - **Application Intelligence:** Detected ATS (`Workday`, `Greenhouse`, `Lever`, `Ashby`, `Taleo`, `SmartRecruiters`, `iCIMS`, `Workable`, `MCIDirectHire`, `Pulse`, etc.) and evidence-tiered insights (`Confirmed for vacancy`, `Confirmed for employer`, `Reported / Inferred`, `Unknown`).
  - **Your Preparation:** Document checklist, explainable CV match breakdown, human-editable tailored cover note (all 3 BYOK providers + local fallback), and tracker status controls.
- **Extended Application Tracker (11 Statuses):**
  - `Interested`, `Saved`, `Preparing`, `Ready to apply`, `Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`, `Withdrawn`, `Expired`.
  - Supports notes, follow-up reminder dates, CV profile linkage, employer filter, deadline sort, and full **CSV export**.

---

## 3. Navigation & Information Architecture

Responsive mobile-first shell (`320px` to `1440px+`, zero horizontal overflow, collapsible drawer / bottom nav on mobile):
1. **Discover** (Search bar, quick lenses, country/region/remote/category filters, live source freshness banner)
2. **Daily Hunt** ("Your HuntGrid" Morning Briefing + top-20 feed + feedback + schedule status)
3. **AI Scavenger** (Natural-language search synced bi-directionally with URL & editable filter chips)
4. **Saved & Tracker** (11-status Kanban/table/card tracker + CSV export)
5. **Career Profiles / CV Vault** (Multi-CV switcher, real PDF/DOCX/TXT upload + review staging, JSON export & data wipe)
6. **Source Registry** (Live health, compliance statuses, Adzuna credentials config, manual URL importer)
7. **AI Control Centre** (Multi-provider BYOK keys, storage consent, per-agent models, budgets, usage logs)
