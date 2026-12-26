# HuntGrid 2.0 — Master Product, Architecture, Forms, Systems & QA Audit Dossier

**Prepared For:** Project Director & Incoming AI Engineering Team  
**Audit Timestamp:** 2026-12-25  
**Workspace Location:** `C:\Users\mphoj\.gemini\antigravity\scratch\huntgrid`  
**Live Local Hosting Endpoints (verified running):** Frontend UI (`http://127.0.0.1:5173/`) + Node 24 Backend API (`http://127.0.0.1:8787/`)

---

## 1. Executive Summary & Evolution History

HuntGrid evolved across two major phases from a single-file dark SaaS prototype (with 15 hardcoded sample jobs, hardcoded personal details, unparsed PDF/DOCX uploads, Gemini-only cover letters, and a ZAR paywall) into **HuntGrid 2.0**: a full-stack, zero-paywall **Global Opportunity Discovery, Swarm Orchestration, & Application Intelligence Platform**.

### Core Mandate Compliance Status
- **Paywall / Monetisation Mandate:** 100% removed. `PaywallModal`, plan tiers, country locks, and search caps have been completely eliminated. All 7 priority countries, Remote eligibility modes, Multi-CV profiles, CSV exports, and BYOK AI workflows are free.
- **Personal Information & Privacy Blocker:** 100% purged. Zero personal names, ID numbers, emails, phone numbers, residential addresses, or disability notes remain hardcoded anywhere in the codebase.
- **Design Identity:** Replaced the generic dark SaaS / alabaster job-board layout with an original **Neo-Swiss Signal Atelier & Intelligence Desk** workspace (fixed 68px obsidian command rail, warm chalk grid paper, Space Grotesk + italic Instrument Serif + IBM Plex Mono typography, and a desktop Split Master–Detail Dossier Inspector).
- **Live Data vs. Static Data:** Connected to **15 live operational endpoints** in full-stack mode (yielding **343 live & imported opportunities** in the live host test), plus honest degraded/restricted handling and a dedicated **Global Source Intelligence Scout** keeping unintegrated discoveries strictly separated from active connectors.
- **Backend & Persistence:** Added a zero-dependency Node 24 backend (`server/`) backed by built-in SQLite (`node:sqlite`), AES-256-GCM encrypted background credential storage, a 14-source allowlisted CORS proxy, and database-enforced once-per-day per-timezone Daily Hunt idempotency, alongside a multi-tenant PostgreSQL/Supabase migration schema (`supabase/migrations/001_huntgrid_schema.sql`).

---

## 2. Visual System & Navigation Architecture

### Design System ("Neo-Swiss Signal Atelier & Intelligence Desk")
- **Palette & Surfaces:** Warm chalk background (`#F2EFE9`), off-white editorial sheets (`#FAF9F5`), obsidian ink & command spine (`#111315`), deep jade (`#0B6E4F`) for verified/fit highlights, vermilion signal (`#E04320`) for urgency/gaps, and chartreuse (`#C9FF2E`) strictly on obsidian active controls. Crisp 1px–1.5px structural borders and 3px hard offset borders replace rounded drop-shadow cards.
- **Typography (`index.html`):** Space Grotesk (uppercase/tight structural headings), Instrument Serif (italic editorial emphasis), Plus Jakarta Sans (long-form body copy), and IBM Plex Mono (tabular numbers, currencies, NQF codes, timestamps, evidence tags).

### Navigation Shell (`src/components/ui/NavigationShell.tsx`)
- **Desktop (1024px+):** Fixed 68px left Obsidian Command Spine with numbered index routes (`01` Discover Desk, `02` Daily Hunt Briefing, `03` AI Scavenger, `04` Application Tracker, `05` CV Vault & Profiles, `06` Source Registry, `07` AI Control Centre), hover tooltip labels, and bottom-pinned `BYOK` key button.
- **Mobile & Tablet (320px–1023px):** Obsidian sticky header with monogram + quick BYOK key button + slide-out navigation drawer trigger, paired with a fixed bottom thumb dock (`Discover`, `Briefing`, `Scavenger`, `Tracker`, `CV Vault`).
- **URL State Synchronization (`src/App.tsx`):** Search keyword, country, regional division, opportunity type, remote/work mode, experience level, disability/visa toggles, expired toggle, currency, and sort mode sync bi-directionally with URL query parameters (`popstate` browser back/forward navigation works reliably).

---

## 3. Exhaustive Inventory of Every Screen, Modal, and Form

Every user-facing view, interactive form, field, validation rule, persistence target, and action button currently implemented in the application is documented below.

### Screen 01 — Discover Desk (`src/App.tsx`, `FilterSidebar.tsx`, `OpportunityCard.tsx`, `OpportunityDossierBody.tsx`, `OpportunityModal.tsx`)
1. **Top Telemetry & Active Profile Selector:**
   - **Active Career Profile Dropdown:** Switches which stored CV profile drives live CV Match %, fit reasons, gaps, and cover-note drafts across all results.
2. **Primary Unified Search Form:**
   - **Keyword Search Input:** Search input accepting titles, skills, bursaries, employers, or multilingual keywords (submits on Enter or Search button; works cleanly with zero AI configured).
   - **Country / Remote Scope Select Dropdown:** Switches between `All Countries & Remote`, `Remote Worldwide Eligible`, or any of the 7 configured countries (`ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL`).
   - **Filters Button:** Opens/closes the slide-over **Filter Matrix Drawer**.
   - **Search Button:** Commits keyword draft, records search query into local Search History (when not empty), and triggers live matching/sorting.
   - **Quick Category Lens Strip:** 6 single-click presets (`Discover All`, `Jobs`, `Remote`, `Internships & Grads`, `Bursaries & Scholarships`, `Freelance`) with active saved-search chips beneath.
   - **Save Search & Sort Controls:**
     - **Save Search Button:** Saves current keyword + active filters into local Saved Searches with custom label generation.
     - **Sort Select Dropdown:** `Best CV Fit`, `Newest Posted`, `Closing Soon`, `Highest Compensation`.
3. **Live Feed Status Bar:**
   - Displays verified opportunity count, active vs. degraded source counts, UTC timestamp, **Refresh Feeds** button (re-polls live adapters + allowed server proxy sources), and shortcut link to **Source Registry & URL Importer**.
   - When all remote feeds fail/offline, renders an honest **Degraded / Offline** alert without substituting mock sample listings.
4. **Slide-Over Filter Matrix Drawer (`FilterSidebar.tsx`):**
   - **Country & Remote Scope Selector Buttons:** Distinct selection for `All Countries & Remote`, `Remote Worldwide Eligible`, or individual countries showing their local currency badge.
   - **Dynamic Regional Division Select Dropdown:** Appears once a country is selected; adapts terminology dynamically per country (`Province` for South Africa, `Country / Region` for UK, `State` for US, `Province / Territory` for Canada, `Federal State (Bundesland)` for Germany, `State / Territory` for Australia, `Province` for Netherlands) and displays country qualification framework (`NQF`, `RQF`, etc.) + work-authorisation advisory note.
   - **Opportunity Type Select:** `All Categories`, `Job`, `Bursary`, `Scholarship`, `Internship`, `Learnership`, `Freelance`, `Graduate Programme`.
   - **Remote & Attendance Mode Select:** `All`, `Remote Worldwide`, `Remote (Country Restricted)`, `Remote (Regional / Timezone)`, `Hybrid`, `On-Site`.
   - **Experience / Qualification Select:** `All Levels`, `Student / NQF 6–7`, `Graduate / Entry`, `Junior (1–2 yrs)`, `Mid-Level (3+ yrs)`, `Senior / Lead`, `Unspecified Level`.
   - **Source Feed Select:** Filters feed by individual live or user-submitted source.
   - **Display Currency Buttons & Min Annualised Range Slider:** Switches currency (`ZAR`, `USD`, `GBP`, `EUR`, `CAD`, `AUD`) + range slider (`0` to `1,200,000+` annualised equivalent).
   - **Explicit Vacancy Signal Checkboxes:**
     - `Disability-Inclusive Stated` (strictly checks explicit employer statements, never infers from CV)
     - `Visa Sponsorship Stated`
     - `Hide Expired / Unavailable` (checked by default)
   - **Reset Button:** Clears all filters back to defaults.
5. **Split Master–Detail Workbench & 3-Area Opportunity Dossier (`OpportunityDossierBody.tsx` & `OpportunityModal.tsx`):**
   - Desktop renders the **Dispatch Index** on the left alongside a sticky **Live Dossier Inspector** on the right; clicking **Expand** (or tapping on mobile/tablet) opens the full slide-over modal (`role="dialog"`).
   - **Tab 1 — Opportunity:** Original compensation + timestamped approximate converted equivalent (never overwrites original offer), posted/closing dates, disability/visa status (`Confirmed` vs `Unknown (Not stated)`), source provenance attribution, vacancy summary, extracted skills, and requirements.
   - **Tab 2 — Application Intelligence:** Detected ATS vendor (identified strictly from application/listing URL patterns), evidence tier badges (`Confirmed for Vacancy`, `Confirmed for Employer`, `Reported / Pattern`, `Unknown`), verified hiring steps, documented vs. unknown assessments, international/visa notes, and **Synthesise Brief via BYOK** button (uses AI router with AbortController cancel support and strict honesty notice).
   - **Tab 3 — Your Preparation:**
     - Multi-dimension Fit Breakdown (`Core Skills`, `Qualification & NQF`, `Experience Level`, `Location & Remote Eligibility`, `Compensation Fit`) distinguishing confirmed gaps from neutral missing info.
     - **Document Checklist (interactive checkboxes):** Tracks prepared materials (`CV`, `ID/Passport`, `Academic Transcript`, `Disability Proof` if opted in, `Cover Note`).
     - **Cover Letter Draft Textarea + Controls:** **Generate Draft** (uses active BYOK provider or deterministic template), **Human Review & Approval Checkbox** (explicitly tracks user sign-off; HuntGrid never auto-submits), and **Copy Draft** button.
   - **Sticky Dossier Footer Actions:** `Save`, `Preparing`, `Mark Applied`, and outbound **Apply at Source** link pointing directly to `directApplyUrl` or `listingUrl`.

### Screen 02 — Daily Hunt Swarm Dispatch (`DailyHuntView.tsx`)
1. **Schedule Configuration Form:**
   - **Preferred Local Time Input (`type="time"`):** Configures user's target daily briefing time alongside detected/selected IANA timezone.
   - **Briefing Focus Keywords Input + Apply Button:** Comma-separated focus roles/skills (e.g., `react, c#, graduate, bursary`).
   - **Target Markets Multi-Toggle Chips:** Select any combination of `Remote Worldwide`, `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL`.
   - **Pause / Resume Daily Hunt Toggle:** Immediately halts or resumes scheduled runs.
   - **Execution Mode Panel:** Clearly displays **Foreground (Browser Session)** status vs **Server-Side Scheduled** status (`Online: Daemon running` when connected to `server/index.mjs`, or `Unavailable in client-only browser mode` when offline).
   - **Save Server Schedule Button:** Sends schedule config to `POST /api/daily-hunt/schedule`.
   - **Run Today's Briefing / Re-run Today (Foreground Button):** Executes the full client-side 10-stage orchestrator (`HuntGridSwarmOrchestrator`) respecting today's timezone idempotency guard unless user explicitly overrides foreground refresh.
   - **Run via Server (1x/Day DB Guard) Button:** Triggers `POST /api/daily-hunt/run`; returns `201` on first run of that calendar day in user's timezone, or enforces `409 Conflict` duplicate blocking if already run today.
2. **Morning Briefing Output & Controls:**
   - Summary telemetry: Raw Discovered count, Deduplicated/Verified count, Selected Curated Briefing (capped at 20 by default), Overflow count with **View N More in Discover** button, and Top-5 Deep Intelligence badge.
   - Collapsible **10-Stage Swarm Execution Log** showing each stage's status, item counts, warnings, and timings.
   - Briefing cards include **6 Explicit Feedback Buttons:** `Interested`, `Not Relevant`, `Saved`, `Applied`, `Suspicious`, `Expired` (hidden items excluded from future briefings without altering ordinary Search).

### Screen 03 — AI Scavenger (`AiScavengerView.tsx`)
1. **Conversational Discovery Chat Form:**
   - **Prompt Input + Hunt / Stop Buttons:** Accepts natural-language queries (e.g., *"Find remote customer support work accepting South Africans paying USD"*), runs via BYOK **or** deterministic filter-extraction fallback with zero keys, supports mid-flight `AbortController` cancellation (**Stop** button), and shows provider/model/mode metadata + fallback warnings on every AI reply.
   - **Configure Optional AI Key Button:** Shortcut to Quick BYOK setup modal.
   - **Starter Prompt Chips:** One-click sample queries tailored across South Africa, remote USD work, Germany sponsorship, and bursaries.
   - **Filter Synchronization & Open in Discover Button:** Displays the structured filter chips extracted from the user's message and pushes those synced filters directly into Screen 01 Discover Desk (never locks users inside chat).

### Screen 04 — Application Tracker (`TrackerView.tsx`)
1. **Pipeline Filter & Export Controls:**
   - **Employer / Keyword Filter Input (`type="search"`).**
   - **Status Filter Chips:** `All` + all 11 lifecycle stages (`Interested`, `Saved`, `Preparing`, `Ready to Apply`, `Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`, `Withdrawn`, `Expired`).
   - **Sort Dropdown:** `Recently Updated`, `Follow-Up Date`, `Deadline`, `Organisation A–Z`.
   - **Export CSV Button:** Exports RFC 4180 compliant, CSV-formula-injection-sanitized (prefixing dangerous leading `=`, `+`, `-`, `@` cells) CSV file containing tracked applications, statuses, dates, URLs, and notes.
2. **Per-Application Inline Editing Form Controls:**
   - **Status Dropdown (11 stages).**
   - **Associated CV Profile Dropdown:** Links which CV version was used for that application.
   - **Follow-Up Reminder Date Input (`type="date"`).**
   - **Private Notes Textarea.**
   - **Actions:** `Open Intelligence & Prep` (opens full Dossier) and `Remove`.

### Screen 05 — Career Profiles & CV Vault (`CvVaultView.tsx`)
1. **Privacy & Data Sovereignty Controls Bar:**
   - **Export JSON Button:** Downloads full user profile, tracker, saved searches, and feedback backup (explicitly stripping API keys and Adzuna secrets).
   - **Wipe Local Data Button + Two-Step Confirmation (`Confirm Permanent Wipe` / `Cancel`):** Prevents accidental destructive deletion before clearing all local/session storage records.
2. **Multi-CV Profile Manager:**
   - Profile switcher chips (`General`, `Software Dev`, `Support`, `Graduate`, `Freelance`, `Remote`) + **Create New Profile Form** (template kind dropdown + custom label input + `Add Profile` button) + **Delete Profile** button.
3. **Real Document Upload & Review-Before-Apply Workflow (`cvParser.ts`):**
   - **File Upload Input (`.pdf, .docx, .txt, .md`):** Extracts text client-side via `pdfjs-dist` (PDF) and `jszip` (`word/document.xml` in DOCX) plus UTF-8 text decoding for TXT/MD.
   - Rejects or warns cleanly on: empty files, >10 MB files, unsupported formats, corrupted archives, password-protected PDFs, low-text-density scanned/image-only PDFs, and SHA-256 content-fingerprint duplicate uploads.
   - **Staged Extraction Review Panel:** Shows extracted summary, skills (removable chips), qualifications, detected languages, job titles, and raw extracted text textarea. Nothing modifies the active career profile until the user clicks **Approve & Apply** (or **Discard Extraction**).
4. **Structured Profile Editor Form:**
   - `Profile Label`, `Optional Full Name (for local cover-note drafts)`, `Email`, `Portfolio / GitHub URL`, `Home Country` dropdown, `Region / Province / State` text/input, `City`, `Highest Qualification`, `NQF / Framework Level`, `Experience Level` dropdown.
   - Interactive tag builders for **Skills**, **Target Roles**, and **Languages** (+ / × controls).
   - Multi-select chips for **Preferred Target Countries** and **Work Modes**.
   - **Private Optional Disability-Inclusive Preference Section:** Two separate opt-in checkboxes (`Enable disability preference` + `Prefer explicitly disability-inclusive opportunities`) plus optional accommodation note input; strictly excluded from non-PII analytics and never inferred from CVs.
   - **Editable CV Textarea.**

### Screen 06 — Source Registry, Live Health & Manual Importer (`SourceRegistryView.tsx`)
1. **Live Proxy & Health Controls:**
   - **Refresh Live Feeds Button** and **Fetch Server-Proxied Feeds Button** (shown when Node backend is online; fetches all 14 allowlisted non-CORS feeds via `/api/sources/fetch`).
   - **Source Health Alerts Banner:** Lists degraded/blocked/timeout sources honestly with outbound search URLs.
2. **Adzuna Optional Credentials Form:**
   - Inputs: `Adzuna App ID`, `Adzuna App Key` (`type="password"`), `Storage Mode` dropdown (`Session-only` vs `Opt-in localStorage`), `Save Adzuna Credentials` button, and `Clear` button.
3. **Integrated vs. Restricted Source Compliance Table:**
   - Lists every source in `SOURCE_REGISTRY` alongside exact `accessStatus` badge (`live-api`, `live-ats-board`, `awaiting-credentials`, `rss-or-directory`, `partnership-required`, `prohibited-scraping`, `developer-terms-restricted`, `api-permission-restricted`, `user-submitted`), live HTTP status, item count, compliance/attribution rules, and direct **Open Official Search** / docs links.
4. **Discovered Leads Table (`Global Source Intelligence Scout`):**
   - Strictly separated **Newly Discovered Candidate Sources (Unintegrated Leads)** table rendering `DISCOVERED_SOURCES` with discovery date, last verified check date, countries, permission assessment, and whether it currently produces usable feeds via proxy.
5. **Manual Opportunity URL / Text Importer Form:**
   - Fields: `Title` (required), `Organisation` (required), `Application / Listing URL` (`type="url"`, required), `Category` dropdown, `Country` dropdown, `City` (optional), `Work Mode` dropdown, `Closing Date` (`type="date"`), `Origin / Community Note` (e.g., `LinkedIn` / `Facebook Group` / `University Notice`), and `Description / Requirements` textarea.
   - Automatically detects ATS vendor, scores CV fit locally, flags social/unverified provenance honestly, and adds to user feed.

### Screen 07 — AI Control Centre & Quick BYOK Modal (`AiControlCentreView.tsx`, `ByokModal.tsx`)
1. **Provider Credential Cards (`Google Gemini`, `OpenAI`, `OpenRouter`):**
   - Password-masked key input + Eye toggle (`reveal/hide`), Storage Mode selector (`Session-only Default` vs `Opt-in Persistent localStorage`), **Verify Key** button (live test request), **Discover Models** button (live `/models` fetch where supported + curated fallback), and **Clear Key** button.
2. **Server-Side Encrypted Background Vault Card:**
   - Explicit consent checkbox (*"I consent to encrypting & storing selected API keys in the local Node SQLite vault"*), per-provider **Encrypt & Save** button (`POST /api/vault/keys`), masked key hints (`AIza••••xyz`), and **Remove** button (`DELETE /api/vault/keys`). Disables save unless a key exists AND consent is explicitly checked.
3. **Per-Agent Role Routing Table:**
   - Toggle `Active` + Provider selector + Model selector for 5 distinct specialist AI tasks (`search-intent`, `query-expansion`, `cv-match-explanation`, `application-intelligence-summary`, `cover-letter`), so users can assign fast low-cost models to query extraction and flagship models to cover notes/CV reasoning.
4. **Token/Call Budgets, Privacy & Failover Rules:**
   - Numeric inputs for **Max AI Calls per Day/Session** and **Max Total Tokens**; toggles for `Allow Fallback to Local Deterministic Engine` and `Notify Explicitly When Fallback Occurs`; plus **Reset Session Counters**, **Live Usage Log Table** (recording provider, model, agent role, token estimates, status — never keys or CV text), and **Clear Log**.

---

## 4. Internal Systems & How Everything Works

1. **Country Configuration (`src/config/countries.ts`):** Data-driven country registry covering `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL` with local administrative divisions, local currencies, qualification frameworks (`NQF`, `RQF`, `DQR`, `AQF`, `NLQF`, `US/CA`), work-authorisation notes, and multilingual search query expansion (e.g., German equivalents like *Softwareentwickler*, *Werkstudent*, *Praktikum*, *Stipendium*). `Remote Worldwide` is modeled strictly as a `WorkMode` filter (`remote-worldwide`), separated from country selection.
2. **Currency & Compensation Normalization (`src/services/currency.ts`):** Preserves the employer's exact original minimum/maximum amount, currency (`ZAR`, `USD`, `GBP`, `EUR`, `CAD`, `AUD`), and payment interval (`hourly`, `weekly`, `monthly`, `annual`, `once-off`). Converts for filtering/comparison only via explicit multipliers (`hourly * 2080`, `weekly * 52`, `monthly * 12`, keeping `once-off` distinct), displaying timestamped approximate converted amounts separately with an FX disclaimer.
3. **10-Stage Swarm Orchestrator (`src/swarm/orchestrator.ts`):** Coordinates specialist stages (`sourceScoutAgent`, query planner, parallel adapter execution, `deduplication`, `freshness`, `legitimacy`, `matching`, top-20 briefing cap keeping remainder in Search, top-5 automatic deep `applicationIntelligence`, and scan history saving). Runs deterministically with zero API keys, enhanced optionally by BYOK roles.
4. **Trust, Deduplication, Freshness & Explainable Fit (`src/swarm/`):**
   - `deduplication.ts`: Collapses identical postings across sources using normalized employer+title+country and canonical URL while merging `mergedFromSources` provenance.
   - `freshness.ts`: Assigns `new`, `active`, `closing-soon`, `stale` (>45 days without closing date), `expired`, `unverified`, `removed`, or `access-unavailable`.
   - `legitimacy.ts`: Scans descriptions for scam flags (upfront fee demands, suspicious WhatsApp/Telegram-only recruiter traps, unrealistic no-detail pay) and assigns trust tiers (`employer-ats`, `reputable-board`, `official-directory`, `community-social`, `unverified-manual`).
   - `matching.ts`: Multi-dimension scoring across skills, qualification/NQF level, experience, location/remote eligibility, and compensation without treating missing employer fields as confirmed disqualifiers and without ever reading disability status to lower rankings.
5. **Application Intelligence (`src/swarm/applicationIntelligence.ts`):** Identifies ATS platforms from real URLs (`Workday`, `Greenhouse`, `Lever`, `Ashby`, `Taleo`, `SmartRecruiters`, `iCIMS`, `Workable`, `BambooHR`, `MCIDirectHire`, `LGSETA Pulse`, `JobBoardRedirect`) and strictly buckets every claim into **Confirmed for Vacancy**, **Confirmed for Employer**, **Reported Pattern**, or **Unknown (Needs Verification)**.

---

## 5. Backend Architecture (`server/`) & Cloud Schema (`supabase/`)

1. **Node 24 API Server (`server/index.mjs` on `http://127.0.0.1:8787`, Vite proxied at `/api/*`):**
   - **Health Check (`GET /api/health`):** Reports server status, scheduler tick state, vault cipher/key hints, and active proxy allowlist.
   - **Allowlisted CORS Proxy (`GET /api/sources/fetch` in `server/proxy.mjs`):** Normalizes **14 verified non-CORS feeds** (`himalayas`, `greenhouse-public`, `lever-public`, `working-nomads`, `we-work-remotely`, `recruitee-bunq`, `opportunities-for-africans`, `werken-voor-nederland`, `youthvillage-za`, `scholars4dev-global`, `opportunities-corners`, `python-org-jobs`, `berlin-startup-jobs`, `4dayweek-api`). Explicitly rejects prohibited/restricted platforms (`linkedin`, `indeed`, `facebook`, `pnet`, `careerjunction`, `careers24`) with HTTP `403`.
   - **Encrypted Background Vault (`server/vault.mjs`):** Uses Node built-in `node:sqlite` (`server/.data/huntgrid.db`) with `scryptSync` key derivation and **AES-256-GCM** encryption (16-byte random salt, 12-byte random IV, GCM auth tag per secret). Requires explicit `consentAccepted: true`; only masked hints (`AIza••••xyz`) are ever returned over HTTP.
   - **Server-Side Daily Hunt Scheduler & Idempotency (`server/scheduler.mjs`):** Stores schedules per profile/timezone (`daily_hunt_schedules`) and enforces a database-level `UNIQUE(profile_id, run_date_tz)` constraint on `daily_hunt_runs`. Calling `POST /api/daily-hunt/run` returns `201` on the first run for that local calendar date in the target IANA timezone and returns `409 Conflict` on repeat same-day triggers. Background `setInterval` ticks every 60s when the server process is alive.
2. **Cloud Migration Schema (`supabase/migrations/001_huntgrid_schema.sql`):**
   - Ready-to-deploy PostgreSQL tables (`huntgrid_profiles`, `huntgrid_encrypted_vault`, `huntgrid_daily_hunt_schedules`, `huntgrid_daily_hunt_runs` with `uq_huntgrid_daily_hunt_once_per_tz_day`, `huntgrid_tracked_applications`, `huntgrid_source_health_snapshots`) with Supabase Row-Level Security policies enforcing `auth.uid() = user_id` ownership isolation.

---

## 6. Complete Source Coverage & Live Audit Matrix

Audited against [`registry.ts`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/integrations/source-registry/registry.ts), [`discoveredSources.ts`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/integrations/source-registry/discoveredSources.ts), [`HUNTGRID_SOURCE_COVERAGE.md`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/docs/HUNTGRID_SOURCE_COVERAGE.md), and [`HUNTGRID_DISCOVERED_SOURCES_REPORT.md`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/docs/HUNTGRID_DISCOVERED_SOURCES_REPORT.md):

| Status Category | Sources & Coverage | Empirical Verification Results |
| :--- | :--- | :--- |
| **Operational Browser-Direct (`live-api` / `live-ats-board`, `ACAO: *`)** | **Remotive**, **Arbeitnow** (`DE`/`NL`/`GB`), **Jobicy** (`/api/jobs`), **Hacker News `author_whoishiring`** (Algolia), **Remote OK**, **Ashby** (`supabase`, `linear`, `posthog`, `primer`, `zapier`), **SmartRecruiters** (`StandardBankGroup` [ZA], `OUTsurance` [ZA], `Wise` [GB], `BoschGroup` [DE], `Canva` [AU]) | **190** raw listings fetched -> **171** unique after collapsing **19** cross-board duplicates -> **190/190** valid URLs -> **7/7** canonical URL spot checks returned HTTP 200. **5/5** live ATS employer pages verified HTTP 200. |
| **Operational via Local Node Proxy (`server/proxy.mjs` — 14 allowlisted non-CORS feeds)** | `himalayas`, `greenhouse-public` (`gitlab`, `takealotgroup`, `luno`, `adyen`, `cloudflare`, `monzo`, `datadog`), `lever-public`, `working-nomads`, `we-work-remotely`, `recruitee-bunq`, `opportunities-for-africans`, `werken-voor-nederland`, `youthvillage-za`, `scholars4dev-global`, `opportunities-corners`, `python-org-jobs`, `berlin-startup-jobs`, `4dayweek-api` | Full-stack Chromium preview (`node server/index.mjs` + Vite preview) fetched **343 live opportunities across 15 OK sources** on Dec 25 (with partial concurrent upstream degradation documented below). |
| **Awaiting User Credentials (`awaiting-credentials`)** | **Adzuna Global Search API** (`ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL`) | Complete adapter implemented (`adzunaAdapter.ts`); omitted cleanly until user inputs valid App ID + App Key. |
| **Directory / Link-Out Only (`rss-or-directory`)** | **ZABursaries**, **NRF SA**, **SANPC**, **DAAD**, **Chevening** + discovered SA/global portals (`dpsa.gov.za`, `govpage.co.za`, `erecruitment.ecotp.gov.za`, `eservices.gov.za`, `studysa.co.za`, `zatech.co.za`, `offerzen.com`, Rhodes `ru.ac.za`, `studyinnl.org`, `educanada.ca`) | Official outbound search links + manual URL import only; zero unauthorized HTML scraping. |
| **Flagged Degraded (`failing-needs-attention`)** | **The Muse** (`themuseAdapter.ts`) | Confirmed HTTP 403 Cloudflare / 404; skipped in default browser polls with honest health alert + search URL. |
| **Permission-Restricted / Prohibited (`403` blocked in proxy)** | **LinkedIn** (`prohibited-scraping`), **Indeed** (`developer-terms-restricted`), **Facebook / Meta** (`api-permission-restricted`), **PNet / CareerJunction / Careers24** (`partnership-required`), Reddit hiring feeds (`403`/`429`), broken feeds (`allbursaries.co.za/feed/` `404`, `devitjobs.uk`/`germantechjobs.de` HTML login walls) | Blocked from automated fetching across both frontend and `server/proxy.mjs`; outbound compliant search builders or manual paste only. |

---

## 7. Browser Storage Keys & POPIA/GDPR Privacy Map (`src/services/storage.ts`)

All browser keys sit under a versioned namespace (`huntgrid:v1:*`) with explicit user export and two-step wipe support:
- **Session-Only by Default (`sessionStorage` unless user explicitly opts in):** `huntgrid:v1:ai_keys_session`, `huntgrid:v1:adzuna_session`.
- **Opt-In Persistent Credential Keys (`localStorage`, consent-gated):** `huntgrid:v1:ai_keys_persistent`, `huntgrid:v1:adzuna_persistent`.
- **Profile, Search, & Tracker Data (`localStorage`):** `huntgrid:v1:schema_version`, `huntgrid:v1:profiles`, `huntgrid:v1:preferences`, `huntgrid:v1:saved_searches`, `huntgrid:v1:search_history`, `huntgrid:v1:tracked_applications`, `huntgrid:v1:daily_hunt_feedback`, `huntgrid:v1:daily_hunt_runs`, `huntgrid:v1:user_submitted_opportunities`, `huntgrid:v1:cv_fingerprints`, `huntgrid:v1:ai_control_config`, `huntgrid:v1:ai_usage_log`.
- **Privacy-Safe Aggregate Telemetry (`localStorage`):** `huntgrid:v1:aggregate_analytics` (counts searches, tracker entries, and country demand only — never logs CV text, PII, disability status, or API keys).

---

## 8. Verified Automated Testing & QA Status

Executed freshly on 2026-12-25 (`npm test`):
- **Vitest Suite (`npx vitest run`):** **8 / 8 test files passed, 39 / 39 tests passed** (`7.18s`):
  - `serverBackend.test.ts` (4/4): `/api/health`, AES-256-GCM encryption + consent rejection (`400`) + no plaintext leaks, 1x/day timezone DB idempotency (`201` then `409`), allowlisted proxy (`200`) vs prohibited targets (`403`).
  - `currency.test.ts` (5/5): Multi-currency preservation, hourly/weekly/monthly/annual/once-off interval normalization, timestamped FX disclaimers.
  - `cvParser.test.ts` (5/5): Real DOCX (`jszip`), TXT/MD, corrupt/empty/oversized/duplicate guards, review-before-apply enforcement, zero PII.
  - `storage.test.ts` (4/4): Session key defaults, legacy paywall cleanup, RFC 4180 formula-safe CSV export, JSON export key-stripping + wipe.
  - `swarmScenarios.test.ts` (10/10): All 10 Part O scenarios (SA entry-level zero-AI search, remote USD eligibility, Germany multilingual expansion, social trust warnings, Daily Hunt 1x/day + top-20 cap, ATS intelligence evidence separation, multi-provider BYOK budget stop, zero-key search, source outage isolation, cross-source deduplication & expiry filtering).
  - `sourceScoutAndPromotedAdapters.test.ts` (4/4): HN `parent_id === story_id` filtering, Remote OK `array[0]` attribution skip, Ashby, SmartRecruiters, `partitionDiscoveredSources`, `evaluateSourceHealthAlerts`.
  - `uiComponents.test.tsx` (4/4) & `appIntegration.test.tsx` (3/3): Filter controls, WCAG labels, zero-registration search, URL sync, 3-area dossier modal, offline degraded banner.
- **TypeScript & Lint (verified at final Swarm edit `#45`):** `npx tsc -b` **0 errors**; `npm run lint` (`oxlint`) **0 errors / 0 warnings across 61 files**; `npm run build` **1.70s**.

---

## 9. Brutally Honest Audit: Known Bugs, Security Caveats & Incomplete Production Gaps

For the project director and the next AI engineering team, here is every genuine defect and architectural limitation found during live hosting & code inspection — **no sugarcoating**:

### Bug 1 — High: `Himalayas` Normalizer Tags Country-Restricted Remote Jobs as `Remote · Worldwide`
- **Where Observed:** Live browser screenshot of `http://127.0.0.1:5173/` (`Senior Software Developer` at `Return on Investment Ltd`) + `server/proxy.mjs` lines 325–342 (`himalayas`).
- **Root Cause:** `proxy.mjs` passes `remoteEligibility: j.locationRestrictions` into `buildNormalisedItem`, whose default parameter sets `workMode = 'remote-worldwide'` and `countryCode = null` unconditionally. As a result, a UK-only remote listing (`"Remote (Must live in the UK)"`) still displays **`Remote · Worldwide`**, violating HuntGrid's rule against misrepresenting country-restricted remote roles.
- **Fix Required:** Inspect `j.locationRestrictions` (both in `server/proxy.mjs` and `src/integrations/jobs/himalayasAdapter.ts`): when non-empty and not `Worldwide`/`Global`/`Anywhere`, map ISO codes (`GB`, `US`, `ZA`, `DE`, etc.) and set `workMode` to `'remote-country'` (single country) or `'remote-region'` (multiple countries).

### Bug 2 — High: `We Work Remotely` RSS Descriptions Render Raw HTML Tags (`<p><strong>...`)
- **Where Observed:** Live browser screenshot of `http://127.0.0.1:5173/` (`NetworkTigers, Inc.`).
- **Root Cause:** In `server/proxy.mjs`, `stripHtml()` strips `<[^>]+>` **before** decoding `&lt;` and `&gt;` HTML entities. RSS `<description>` payloads escape tags as `&lt;p&gt;&lt;strong&gt;...`, so decoding turns them back into visible literal `<p><strong>` tags after the strip regex has already run.
- **Fix Required:** Decode entities (`&lt;`, `&gt;`, `&amp;`, numeric entities) **before** stripping HTML tags (or run a second tag-strip pass after entity decoding). Same fix applies across any RSS/WordPress feed returning double-encoded markup.

### Bug 3 — Medium: `5` Concurrent Proxied Sources Failed with Transient Network / `502` Errors Under Parallel Mount Load
- **Where Observed:** Both headless QA (`#45` saw 6 `502` errors across `greenhouse-public`, `lever-public`, `working-nomads`, `recruitee-bunq`, `opportunities-for-africans`, `werken-voor-nederland`) and live host preview (`scholars4dev-global`, `opportunities-corners`, `python-org-jobs`, `berlin-startup-jobs`, `4dayweek-api` logged `net::ERR_NETWORK_CHANGED` / slow TLS timeouts).
- **Root Cause:** Firing all 14 external server-proxy HTTP requests simultaneously on page load triggers network/rate-limit pressure and 10s upstream aborts, plus `server/proxy.mjs` currently performs **no server-side response caching** (every click re-hits upstream endpoints).
- **Fix Required:** Add a short-lived TTL cache in `server/proxy.mjs` (e.g., 15–30 minutes in SQLite `source_cache` table) + staggered concurrency / graceful upstream retry, so UI refreshes are instant and resilient.

### Bug 4 — Critical for Public Deployment: Node Backend (`server/`) Has No Authentication or Multi-User Isolation Yet
- **Root Cause:** `server/index.mjs` listens locally without session/JWT validation, uses single-user/profile-ID parameters (`profileId`), sets wildcard CORS (`Access-Control-Allow-Origin: *`), and falls back to storing `.vault_master.key` on local disk (`server/.data/`) when `HUNTGRID_VAULT_SECRET` is unset.
- **Deployment Rule:** Safe strictly for **local desktop / localhost usage**. Before hosting publicly on the internet, deploy behind Supabase Auth + RLS (using `supabase/migrations/001_huntgrid_schema.sql`), add authenticated JWT middleware on `/api/vault/*` and `/api/daily-hunt/*`, inject `HUNTGRID_VAULT_SECRET` via a cloud KMS/env secret manager, and restrict CORS origins to the production domain.

### Bug 5 — Medium: Server-Side `runDailyHuntOnce` Polls Fixed 3-Source Subset Instead of Full CV-Matched Swarm
- **Root Cause:** `server/scheduler.mjs` (`runDailyHuntOnce`) polls a hardcoded 3-source subset (`himalayas`, `working-nomads`, `we-work-remotely`) without executing cross-country queries (`Adzuna` + country-specific adapters), CV match scoring, or server-side BYOK LLM calls using the encrypted vault keys yet.
- **Fix Required:** Share TypeScript/ESM matching + deduplication + country query builders between `src/swarm/` and `server/scheduler.mjs`, wire decrypted vault keys strictly inside the server worker tick (respecting daily budget caps), and trigger automated Deep Application Intelligence on the top 5 matches.

### Bug 6 — Minor Architecture & Performance Hygiene
- **Scanned/Image PDF OCR:** `cvParser.ts` accurately detects low-text scanned PDFs and warns the user rather than faking success, but does **not** perform client-side OCR (e.g., Tesseract WASM). Users with scanned image CVs must still paste text or provide selectable-text PDFs.
- **Large Single Frontend Chunk:** `vite build` produces a ~1.17 MB main JS bundle (`pdfjs-dist` + all 7 views bundled eagerly). Recommend dynamic lazy-loading (`React.lazy` / dynamic `import('pdfjs-dist')` only when opening CV Vault).
- **Direct Listing Page Fetching for Application Intelligence:** Browser CORS limits reading third-party employer HTML forms directly. True form-field extraction across arbitrary ATS domains requires expanding server-side allowlisted read-only ATS detail fetchers (`SmartRecruiters` posting detail JSON, `Ashby` job detail JSON, `Greenhouse` `questions` API).
- **Server-Side Persistence Sync:** Multi-CV profiles, Tracker items, Saved Searches, and AI budgets live in browser `localStorage` right now rather than syncing with SQLite (`server/.data/huntgrid.db`) or Supabase yet.

---

## 10. Handoff Priority Queue for the Incoming AI Team

1. **Immediate Hotfixes (Low Effort, High User-Facing Accuracy):**
   - Fix `himalayas` `remoteEligibility` → `remote-country` / `remote-region` country mapping in `server/proxy.mjs` and `src/integrations/jobs/himalayasAdapter.ts`.
   - Fix entity-decoding order in `stripHtml()` inside `server/proxy.mjs` so We Work Remotely RSS snippets render clean plain text.
   - Add a 30-minute SQLite response cache in `server/proxy.mjs` to eliminate flaky concurrent `502` / network drops.
2. **Backend Swarm Parity & Vault Usage:**
   - Wire `server/scheduler.mjs` to evaluate `targetCountries`, deduplicate, score against saved profile snapshots, and optionally invoke BYOK APIs server-side using `store.decryptKeyInternal(provider)`.
   - Sync Career Profiles & Tracker items cleanly between the React client and SQLite / Supabase.
3. **Performance & Cloud Auth Hardening:**
   - Lazy-load `pdfjs-dist` in `cvParser.ts` and split view chunks to cut initial JS bundle size.
   - Wire Supabase Auth + JWT verification + strict CORS before public hosting.
