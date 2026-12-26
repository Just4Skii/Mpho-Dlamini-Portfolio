# HuntGrid — Round-3 Global Long-Tail Source Discovery & Content Verification Report

**Owner:** `global-source-scout` (Global Source Intelligence Scout)  
**Verification Date:** `2026-12-25T19:10:00Z`  
**Structured Catalog:** [`discoveredSources.ts`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/integrations/source-registry/discoveredSources.ts)  
**Baseline Registries:** [`registry.ts`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/integrations/source-registry/registry.ts) (`SOURCE_REGISTRY`) & Round 1/2 Report [`HUNTGRID_DISCOVERED_SOURCES_REPORT.md`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/docs/HUNTGRID_DISCOVERED_SOURCES_REPORT.md)

---

## 1. Round-3 Scope & Strict 3-Way Separation

All **12 records** below are **genuinely new** long-tail discoveries not present in `SOURCE_REGISTRY` or Round 1/2 entries. Every endpoint was probed live and **inspected at the payload/listing level** (verifying actual usable employment, graduate, or bursary items rather than accepting HTTP 200 blindly).

| Category | Count | Meaning |
| --- | --- | --- |
| **Connector Candidate — Browser-Direct (`public-api-verified`)** | **2** | Verified HTTP 200 + `Access-Control-Allow-Origin: *` + live usable listings (`personio-xml-feeds`, `ashby-round3-boards`). |
| **Connector Candidate — Server Proxy (`cors-proxy-required`)** | **5** | Verified HTTP 200 + fresh usable listings, no wildcard `ACAO` (`greenhouse-round3-boards`, `bursariesmzansi-za`, `puffandpass-za`, `opportunity-desk-global`, `lobsters-jobs`). |
| **Discovered Only / Permission Assessment (`research-only` / `prohibited-or-restricted`)** | **5** | Legitimate link-outs or negative content audits where HTTP 200 did NOT yield fresh usable vacancies (`devto-hiring-tag`, `mandelarhodes-allangray-za`, `sa-sector-setas-round3`, `uk-public-sector-round3`, `round3-negative-feed-checks`). |

---

## 2. Newly Discovered Connector Candidates — Browser-Direct (`ACAO: *`)

| ID | Source & Countries | Verified Endpoint | Live Usable Count & Sample Listing | Schema & Compliance Notes |
| --- | --- | --- | --- | --- |
| `personio-xml-feeds` | **Personio Public Employer XML** (`personio` — `DE`, `NL`, `GB`, `WORLDWIDE`) | `https://personio.jobs.personio.de/xml` | **68 live positions** (`HTTP 200`, `ACAO: *`, `text/xml`)<br>Sample: `"(Junior) Account Manager - Small Business DACH (d/f/m)"` (`createdAt: 2026-12-03`) | **New ATS family!** `<workzag-jobs><position>` XML nodes with `<id>`, `<subcompany>`, `<office>`, `<department>`, `<name>`, `<employmentType>`, `<seniority>`, `<schedule>`, `<createdAt>`, `<applyUrl>`. (`n26`, `celonis`, `flix`, `taxfix`, `wefox` returned 404.) |
| `ashby-round3-boards` | **Ashby New Employer Tokens** (`ramp`, `notion`, `elevenlabs`, `vanta`, `replit` — `US`, `GB`, `DE`, `CA`, `AU`, `NL`, `WORLDWIDE`) | `https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true` | **486 live positions** (`HTTP 200`, `ACAO: *`, JSON):<br>- `ramp`: **178** (`"Paid Growth Lead, International"`)<br>- `notion`: **174** (`"Head of Global Security Assurance"`)<br>- `elevenlabs`: **66** (`"Full-Stack Engineer (Backend Leaning)"`)<br>- `vanta`: **37** (`"Senior Solutions Engineer, AI Security (EMEA)"`)<br>- `replit`: **31** (`"Senior Software Engineer, Compute Platform"`) | Official Ashby public board JSON; reuses existing `ashbyAdapter.ts` schema. (`raycast` returned 404 and is excluded.) |

---

## 3. Newly Discovered Connector Candidates — Server Proxy Required (`HTTP 200`, No `ACAO`)

| ID | Source & Countries | Verified Endpoint | Live Usable Count, Freshness & Sample | Integration / Trust Notes |
| --- | --- | --- | --- | --- |
| `greenhouse-round3-boards` | **Greenhouse New Tokens** (`stripe`, `coinbase`, `vercel`) | `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | **1,016 live roles** (`stripe`: **721**, `coinbase`: **214**, `vercel`: **81**) | Reuses `atsBoardsAdapter.ts` / `server/proxy.mjs` Greenhouse proxy. (`airwallex`, `revolut` returned 404.) |
| `bursariesmzansi-za` | **BursariesMzansi** (`ZA` bursaries & learnerships) | `https://bursariesmzansi.co.za/wp-json/wp/v2/posts?per_page=20` | **HTTP 200 JSON**, latest `2026-12-23T21:49:29`: `"List of Bursaries for 2027 Studies in South Africa"` | WordPress REST v2 posts; pair with `wp-json` sanitizer & direct canonical backlink. |
| `puffandpass-za` | **Puff & Pass SA** (`ZA` graduate, internship & bursary calls) | `https://www.puffandpass.co.za/wp-json/wp/v2/posts?per_page=20` | **HTTP 200 JSON**, latest `2026-12-24T00:06:43`: `"National Consumer Commission: Graduate / Internship Programme 2027"` | WordPress REST v2 posts; high-signal SA graduate/public-sector calls. |
| `opportunity-desk-global` | **Opportunity Desk** (`WORLDWIDE` fellowships & grants) | `https://opportunitydesk.org/wp-json/wp/v2/posts?per_page=20` | **HTTP 200 JSON**, latest `2026-12-25T03:48:38`: `"Hospital Partnerships Alliance Global Innovation Challenge 2027"` | WordPress REST v2 posts; global fellowships & youth innovation funding. |
| `lobsters-jobs` | **Lobste.rs `#job` Tag** (`WORLDWIDE` systems/tech) | `https://lobste.rs/t/job.json` | **HTTP 200 JSON**, **25 entries**, latest `2026-12-14` | Community computing forum tag; apply `community-unverified` trust tier & `>=30 min` cache. |

---

## 4. Permission Assessment & Negative Content Audits (`Discovered Only`)

| ID | Findings | Why Kept Non-Operational / Link-Out Only |
| --- | --- | --- |
| `devto-hiring-tag` | `https://dev.to/api/articles?tag=hiring&per_page=10` returned **HTTP 200** JSON with `ACAO: *` | **Content audit failed freshness/vacancy bar:** top post was dated `2026-03-17` (`"Top 12 SRE Jobs March 2026"`) — stale editorial listicles rather than structured live job postings. |
| `mandelarhodes-allangray-za` | `mandelarhodes.org/scholarship/` & `allangrayorbis.org` returned **HTTP 200 HTML** | No public RSS/JSON feed; verified SA/Africa fellowship link-out targets. |
| `sa-sector-setas-round3` | `bankseta.org.za` & `fasset.org.za` returned **HTTP 200 HTML**; `mict.org.za/wp-json/wp/v2/posts` returned **HTTP 200 JSON** | **Critical content catch:** MICT SETA's WP REST endpoint returns **procurement RFQs** (`"RFQ/MICT/04/2026"`), NOT learnerships or jobs! Never wire as an opportunity feed. |
| `uk-public-sector-round3` | `jobs.nhs.uk/candidate` (**HTTP 200 HTML**); `civilservicejobs.service.gov.uk` (**HTTP 403**) | Official UK healthcare & civil service portals; outbound search/portal links only. |
| `round3-negative-feed-checks` | `vc4a.com/wp-json` (**401**); `euraxess.ec.europa.eu/jobs/rss` & `academictransfer.com/en/jobs/rss/` (**404**); `careersportal.co.za` (**403**); `munichstartup.de` (TLS error); `youthop.com` WP API (blank `title.rendered`); `SmartRecruiters` (`VodafoneGroup`, `Nedbank`, `Sasol`, `IKEA`) & `Lever` (`wealthsimple`) (**HTTP 200, 0 open roles**) | Honest negative records prevent HuntGrid from ever marking dead, unauthorized, malformed, or 0-listing endpoints as operational. |

---

## 5. Independent Re-Audit of Round-3 Sources & Live Country Coverage (`2026-12-25T19:47Z`)

### 5.1 Round-3 Source Re-Verification Matrix (12 Entries — Strictly NOT Counted as Operational)
| ID | Genuinely New vs Known | Live Usable Listings Now | Country / Industry Coverage | Permission Status | Reusable Connector Exists | Promoted to Operational | Latest Verified Timestamp |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `personio-xml-feeds` | **New** | **68** (HTTP 200, `ACAO: *`) | `DE`, `NL`, `GB`, `WORLDWIDE` / Tech & GTM | `public-api-verified` | No | **No** | `2026-12-25T19:47:11Z` |
| `ashby-round3-boards` | **New** tokens (`ramp`, `notion`, `elevenlabs`, `vanta`, `replit`) | **486** (178+174+66+37+31, `ACAO: *`) | `US`, `GB`, `DE`, `CA`, `AU`, `NL`, `WORLDWIDE` / Tech & AI | `public-api-verified` | Yes (`ashbyAdapter.ts`, tokens not promoted) | **No** | `2026-12-25T19:47:11Z` |
| `greenhouse-round3-boards` | **New** tokens (`stripe`, `coinbase`, `vercel`) | **1,016** (721+214+81, no `ACAO`) | `US`, `GB`, `DE`, `NL`, `CA`, `AU`, `WORLDWIDE` / Fintech & Cloud | `cors-proxy-required` | Yes (`atsBoardsAdapter.ts` / proxy, tokens not promoted) | **No** | `2026-12-25T19:47:11Z` |
| `bursariesmzansi-za` | **New** | **20** (HTTP 200 JSON) | `ZA` / Bursaries & Learnerships | `cors-proxy-required` | No (WP REST generic pattern only) | **No** | `2026-12-25T19:47:11Z` |
| `puffandpass-za` | **New** | **20** (HTTP 200 JSON) | `ZA` / Graduate, Internships & Bursaries | `cors-proxy-required` | No | **No** | `2026-12-25T19:47:11Z` |
| `opportunity-desk-global` | **New** | **20** (HTTP 200 JSON) | `WORLDWIDE` + all 7 / Fellowships & Grants | `cors-proxy-required` | No | **No** | `2026-12-25T19:47:11Z` |
| `lobsters-jobs` | **New** | **25** (HTTP 200 JSON) | `WORLDWIDE` / Systems Engineering | `cors-proxy-required` | No | **No** | `2026-12-25T19:47:11Z` |
| `devto-hiring-tag` | **New** | **0 usable** (10 stale blog posts, Mar 2026) | `WORLDWIDE` / Tech Community | `research-only` | No | **No** | `2026-12-25T19:47:11Z` |
| `mandelarhodes-allangray-za` | **New** | **0** (HTML portals only) | `ZA` / Fellowships & Bursaries | `research-only` | No | **No** | `2026-12-25T19:47:11Z` |
| `sa-sector-setas-round3` | **New** | **0** (`MICT` WP API returns 5 procurement RFQs) | `ZA` / Banking, Finance, ICT SETAs | `research-only` | No | **No** | `2026-12-25T19:47:11Z` |
| `uk-public-sector-round3` | **New** | **0** (`NHS` HTML; `Civil Service` 403) | `GB` / Public Health & Civil Service | `prohibited-or-restricted` | No | **No** | `2026-12-25T19:47:11Z` |
| `round3-negative-feed-checks` | **New** | **0** (401/403/404 or 0-role boards) | `ZA`, `DE`, `NL`, `GB`, `WORLDWIDE` | `research-only` | No | **No** | `2026-12-25T19:47:11Z` |

### 5.2 Exact Unique Live Opportunities Per Country Across Operational Connectors (`2026-12-25T19:48Z`)
Measured live via `fetchAllLiveSources` (15 browser-direct endpoints) + all **14** `ALLOWLISTED_PROXY_SOURCES` (`server/proxy.mjs`) passed through `deduplicateOpportunities`:
- **Browser-Direct Only (15 endpoints):** `208` raw -> **`194` unique** (`14` duplicates collapsed).
- **Full Operational Stack (15 browser-direct + 14 server-proxied = 29/29 succeeded):** `523` raw -> **`499` unique** (`24` duplicates collapsed).

| Country / Scope | Browser-Direct Strict `countryCode` | Full Stack (Direct + 14 Proxy) Strict `countryCode` | Full Stack Including `remote-worldwide` (`44`) Eligible |
| --- | --- | --- | --- |
| **South Africa (`ZA`)** | `12` | **`60`** | **`104`** |
| **United Kingdom (`GB`)** | `8` | **`22`** | **`66`** |
| **United States (`US`)** | `42` | **`89`** | **`133`** |
| **Canada (`CA`)** | `3` | **`9`** | **`53`** |
| **Germany (`DE`)** | `28` | **`48`** | **`92`** |
| **Australia (`AU`)** | `3` | **`6`** | **`50`** |
| **Netherlands (`NL`)** | `0` | **`43`** | **`87`** |
| **Worldwide / Multi-Region (`countryCode: null`)** | `98` | **`222`** | — |
| **Total Unique Deduplicated** | **`194`** | **`499`** | — |

Work-mode distribution across all `499` unique listings: `onsite: 181`, `remote-region: 99`, `hybrid: 88`, `remote-country: 87`, `remote-worldwide: 44`.
