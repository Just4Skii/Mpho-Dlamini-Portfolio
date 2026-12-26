# HuntGrid — Global Long-Tail Source Discovery & Live Verification Report

**Owner:** `global-source-scout` (Global Source Intelligence Scout)  
**Verification Window:** `2026-12-23T16:50:00Z` – `2026-12-23T18:45:00Z`  
**Structured Catalog:** [`discoveredSources.ts`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/integrations/source-registry/discoveredSources.ts)  
**Integrated Baseline:** [`registry.ts`](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/integrations/source-registry/registry.ts) (`SOURCE_REGISTRY`)

---

## 1. Strict 3-Way Source Status Separation

HuntGrid enforces strict separation across three verification states:

| Status Bucket | Meaning | Sources |
| --- | --- | --- |
| **1. Verified Returning Live Usable Listings (Browser-Direct)** | Connector implemented in `src/integrations/jobs/`, tested live returning real HTTP 200 listings + valid URLs | `remotive`, `arbeitnow`, `jobicy`, `hn-who-is-hiring`, `remoteok-api`, `ashby-public-boards` (`supabase`, `linear`, `posthog`, `primer`, `zapier`), `smartrecruiters-public-boards` (`StandardBankGroup`, `OUTsurance`, `Wise`, `BoschGroup`, `Canva`) |
| **2. Connector Implemented (Non-CORS / Credentialed / Degraded)** | Adapter exists in `src/integrations/jobs/` or `fundingSources.ts`, awaiting keys/proxy or honestly degraded | `adzuna` (`awaiting-credentials`), `himalayas` (HTTP 200, no `ACAO`), `greenhouse-public` (HTTP 200, conditional CORS), `lever-public` (HTTP 200, conditional CORS), `themuse` (**HTTP 403**, flagged failing), plus directory/restricted link-outs (`zabursaries`, `nrf-sa`, `sanpc`, `daad`, `chevening`, `pnet`, `careerjunction`, `careers24`, `linkedin`, `indeed`, `facebook`, `user-submitted`) |
| **3. Discovered Only (Unintegrated Leads in `DISCOVERED_SOURCES`)** | Newly researched, live-probed long-tail leads NOT yet wired as adapters | **12 live proxy-required feeds** (`working-nomads-api`, `we-work-remotely-rss`, `recruitee-public-offers`, `greenhouse-expanded-boards`, `opportunities-for-africans`, `werken-voor-nederland-sitemap`, `youthvillage-za`, `scholars4dev-global`, `opportunities-corners`, `python-org-jobs`, `berlin-startup-jobs`, `4dayweek-api`) + **12 key-gated / restricted / link-only portals** |

---

## 2. Live 12-Source Listing Quality Audit (Read-Only Pipeline Run)

Executed against real live data via `fetchAllLiveSources` + `deduplicateOpportunities` + `applyFreshnessAudit` + HTTP `GET` URL verification on `2026-12-23T18:40:00Z`:

### 2.1 Raw Fetch Breakdown (12 Succeeded, 4 Honest Degraded Skips)
- `remotive`: **12** listings (313 ms)
- `arbeitnow`: **35** listings (1,596 ms)
- `jobicy`: **30** listings (829 ms)
- `hn-who-is-hiring`: **14** listings (4,697 ms)
- `remoteok-api`: **25** listings (2,441 ms)
- `ashby-public-boards`: `Supabase` (**12**, 431 ms), `Linear` (**12**, 672 ms)
- `smartrecruiters-public-boards`: `StandardBankGroup` (**10**, 701 ms), `OUTsurance` (**10**, 677 ms), `Wise` (**10**, 695 ms), `BoschGroup` (**10**, 1,011 ms), `Canva` (**10**, 1,190 ms)
- Degraded/Skipped in browser context: `himalayas`, `themuse`, `greenhouse-public`, `lever-public`

### 2.2 Deduplication, Freshness & URL Sanity Counts
| Metric | Count | Notes |
| --- | --- | --- |
| **Total Raw Fetched** | **190** | Across 12 live browser-open endpoints |
| **URL Syntax Sanity (`http:`/`https:`)** | **190 valid / 0 invalid** | 100% syntactically valid canonical URLs |
| **Deduplication (`deduplicateOpportunities`)** | **171 unique** (**19 duplicates collapsed**) | Cross-board overlap (e.g. Remotive/Jobicy/Remote OK) merged cleanly |
| **Freshness (`applyFreshnessAudit`)** | **119 `new`**, **32 `active`**, **20 `stale`** | **20 stale** listings (>45 days without closing date) flagged & suppressed from Daily Hunt |
| **Live HTTP Listing URL Spot Check** | **7/7 returned HTTP 200** | Tested 1 real listing URL per distinct adapter family (`remotive`, `arbeitnow`, `jobicy`, `hn-who-is-hiring`, `remoteok-api`, `ashby-public-boards`, `smartrecruiters-public-boards`) |

---

## 3. Application Intelligence Verification on 5 Real Employer Pages

Fetched live ATS posting details + hosted HTML pages, then ran `buildApplicationIntelligence(opp, profile)`:

| Employer & Role | Live ATS Posting & Hosted Page Check | `buildApplicationIntelligence` Output | Accuracy & Gap Notes |
| --- | --- | --- | --- |
| **Standard Bank Group** (`ZA`/IM) — *Money Laundering Reporting Officer* | `jobs.smartrecruiters.com/StandardBankGroup/744000168785029-...` (**HTTP 200**); SmartRecruiters detail API exposes `companyDescription`, `jobDescription`, `qualifications`, `additionalInformation` + `?oga=true` apply URL | `vendor: SmartRecruiters` (`confirmed-vacancy`), `matchedHost: jobs.smartrecruiters.com`, `confirmedFacts: 2`, `reportedPatterns: 1`, `unknowns: 5`, `docs: cv-tailored(req=true), cover-note(req=false)` | **Accurate ATS & fact/unknown separation.** Note: `smartRecruitersAdapter.ts` uses the summary `/postings` list, so `qualifications` detail sections remain in `unknowns` rather than being fabricated. |
| **OUTsurance** (`ZA`) — *OUTsurance Broker (Bloemfontein)* | `jobs.smartrecruiters.com/OUTsurance/744000168223620-...` (**HTTP 200**); `postingUrl` & `?oga=true` `applyUrl` verified | `vendor: SmartRecruiters` (`confirmed-vacancy`), `matchedHost: jobs.smartrecruiters.com`, `confirmedFacts: 2`, `reportedPatterns: 2`, `unknowns: 5` | **Accurate.** Includes SA-specific qualification/compliance unknowns honestly. |
| **Supabase** (`Remote`) — *Head of Ecosystem* | `jobs.ashbyhq.com/supabase/a0b46de3-5617-41cc-8623-2be9b6fd6b49` (**HTTP 200**); `/application` `applyUrl` + `compensation` present in Ashby JSON | `vendor: Ashby` (`confirmed-vacancy`), `matchedHost: jobs.ashbyhq.com`, `confirmedFacts: 2`, `reportedPatterns: 1`, `unknowns: 5` | **Accurate.** Direct Ashby `jobUrl`/`applyUrl` and compensation summary detected cleanly. |
| **Bosch Group** (`DE`/Global) — *Electric, Electronic, Hw Design Engineer* | `jobs.smartrecruiters.com/BoschGroup/744000168798809-...` (**HTTP 200**); detail sections verified | `vendor: SmartRecruiters` (`confirmed-vacancy`), `matchedHost: jobs.smartrecruiters.com`, `confirmedFacts: 2`, `reportedPatterns: 1`, `unknowns: 5` | **Accurate.** |
| **Wise** (`GB`) — *Senior Software Engineer - Machine Learning Platform* | `jobs.smartrecruiters.com/Wise/744000168768299-...` (**HTTP 200**); London `gb` location + detail sections verified | `vendor: SmartRecruiters` (`confirmed-vacancy`), `matchedHost: jobs.smartrecruiters.com`, `confirmedFacts: 2`, `reportedPatterns: 2`, `unknowns: 5` | **Accurate.** |

---

## 4. Newly Discovered Long-Tail Sources (Ready for Server Proxy or Link-Out)

### 4.1 Verified Live Public Feeds (`cors-proxy-required` — HTTP 200, No `ACAO`)
| ID | Source & Countries | Exact Endpoint(s) Verified | Observed HTTP / Format / Freshness |
| --- | --- | --- | --- |
| `youthvillage-za` | **Youth Village SA** (`ZA`: jobs, bursaries, learnerships) | `https://www.youthvillage.co.za/wp-json/wp/v2/posts?per_page=20` & `/feed/` | **HTTP 200** JSON (63.9 KB, `2026-12-18`) & RSS (149 KB) |
| `scholars4dev-global` | **Scholars4Dev** (`ZA`, `GB`, `DE`, `NL`, `US`, `CA`, `AU`, `WORLDWIDE`) | `https://www.scholars4dev.com/wp-json/wp/v2/posts?per_page=20` & `/feed/` | **HTTP 200** JSON (92.9 KB, `2026-12-21`) & RSS (140 KB) |
| `opportunities-corners` | **Opportunities Corners** (`WORLDWIDE` scholarships/fellowships) | `https://opportunitiescorners.com/wp-json/wp/v2/posts?per_page=20` & `/feed/` | **HTTP 200** JSON (80.4 KB, `2026-12-23`) & RSS (8.4 KB) |
| `opportunities-for-africans` | **Opportunities For Africans** (`ZA`/Africa & Global) | `https://www.opportunitiesforafricans.com/wp-json/wp/v2/posts?per_page=20` & `/feed/` | **HTTP 200** JSON (122 KB, `2026-12-22`) & RSS (19.8 KB) |
| `python-org-jobs` | **Python.org Jobs** (`WORLDWIDE` Python roles) | `https://www.python.org/jobs/feed/rss/` | **HTTP 200** RSS XML (46.1 KB) |
| `berlin-startup-jobs` | **Berlin Startup Jobs** (`DE` English-friendly tech) | `https://berlinstartupjobs.com/wp-json/wp/v2/posts?per_page=20` & `/feed/` | **HTTP 200** JSON (64 KB, `2026-12-17`) & RSS (12.8 KB) |
| `4dayweek-api` | **4 Day Week Jobs** (`WORLDWIDE`, `US`, `GB`, `DE`, `CA`, `AU`, `NL`) | `https://4dayweek.io/api` | **HTTP 200** JSON (291 KB, 25 jobs/page; backlink required) |
| `working-nomads-api` | **Working Nomads** (`WORLDWIDE` remote) | `https://www.workingnomads.com/api/exposed_jobs/` | **HTTP 200** JSON (213 KB, 37 items) |
| `we-work-remotely-rss` | **We Work Remotely** (`WORLDWIDE` remote) | `https://weworkremotely.com/remote-jobs.rss` | **HTTP 200** RSS XML (909 KB) |
| `recruitee-public-offers` | **Recruitee ATS** (`bunq` `NL`) | `https://bunq.recruitee.com/api/offers` | **HTTP 200** JSON (555 KB, 20 offers; `mollie` 404) |
| `greenhouse-expanded-boards` | **Greenhouse New Tokens** (`takealotgroup`, `luno`, `adyen`, `cloudflare`, `monzo`, `datadog`) | `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | **HTTP 200** JSON (`takealot` w/o `group` was 404) |
| `werken-voor-nederland-sitemap` | **Werken voor Nederland** (`NL` gov XML sitemap) | `https://www.werkenvoornederland.nl/sitemap-vacatures.xml` | **HTTP 200** XML (330 KB URL index) |

### 4.2 Credentialed, Restricted, Community & Negative Verifications
- **Awaiting API Keys (`api-awaiting-key`):** `data.usajobs.gov/api/search` (**401**), `rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobs` (**403** even with `X-API-Key: jobboerse-jobsuche`), `api.reliefweb.int/v1/jobs` (**410 Gone**; `/v2/jobs` requires approved `?appname=`), `reed.co.uk/api/1.0/search`, `api.startup.jobs/v1/jobs`.
- **SA Regional, Bursary, Community & University Portals (Link-Out Only):**
  - Public sector & youth: `dpsa.gov.za/newsroom/psvc/` (**200** HTML), `govpage.co.za` (**200** HTML; `/1/feed` timed out), `erecruitment.ecotp.gov.za` (**200** HTML), `eservices.gov.za` (**200** HTML), `e-recruitment.westerncape.gov.za` (timeout), `sayouth.mobi` (timeout), `studysa.co.za` (**200** HTML).
  - SA tech communities: `zatech.co.za` (**200** HTML; Slack workspace `#jobpostings` has no open API), `offerzen.com` (**200** HTML; curated marketplace with no open job API).
  - SA University Bursary Offices: Rhodes `ru.ac.za/studentfeesandfinancialaid/` (**200** HTML); Stellenbosch (`sun.ac.za`), UJ (`uj.ac.za`), UWC (`uwc.ac.za`), Wits (`wits.ac.za`), UP (`up.ac.za`) returned **HTTP 403**; UCT/UKZN/UNISA tested paths returned **HTTP 404**. Never scrape; link out to official portals only.
  - International study/scholarship directories: `studyinnl.org/finances` (**200** HTML), `educanada.ca/scholarships-bourses/index.aspx?lang=eng` (**200** HTML), `cscuk.fcdo.gov.uk/scholarships/` (timeout), `erasmus-plus.ec.europa.eu` (timeout).
- **Social / Community Restrictions:** Reddit (`r/za_jobs`, `r/Scholarships`, `r/remotejs`, `r/cscareerquestionsEU`) returned **403/429/404** unauthenticated; Facebook Groups API was permanently deprecated April 22, 2024 (manual user-submitted links only).
- **Negative Feed Checks (Do Not Build Connectors):** `devitjobs.uk/job_feed.xml` & `germantechjobs.de/api/jobsLight` (HTML Sign Up `noindex`), `afterschoolafrica.com/feed/` (HTML, not XML), `allbursaries.co.za/feed/` (**404**), `bursariesportal.co.za/feed` (**404**), `larajobs.com/feed` (**404**), `ngopulse.org/rss.xml` (**404**), `charityjob.co.uk` (**403**), `climatebase.org` (**403**), `workable` (`yoco`/`stitch` HTTP 200 `jobs: []`).
