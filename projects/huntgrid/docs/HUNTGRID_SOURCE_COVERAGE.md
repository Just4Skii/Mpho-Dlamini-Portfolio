# HuntGrid — Source Coverage Matrix & Registry Specification

**Document Owner:** `auditor-docs`  
**Status:** Updated with Post-Audit Shared Engine Fixes, 14 Server-Proxied Sources, and Round-3 Discoveries  
**Companion Discovery Reports:** [`docs/HUNTGRID_DISCOVERED_SOURCES_REPORT.md`](./HUNTGRID_DISCOVERED_SOURCES_REPORT.md) (Rounds 1–2) & [`docs/HUNTGRID_ROUND3_SOURCE_DISCOVERY.md`](./HUNTGRID_ROUND3_SOURCE_DISCOVERY.md) (Round 3)

---

## 1. Honest Coverage & Quality Guarantees

- **Strict Source Access Classification (`src/integrations/source-registry/registry.ts`):** Every entry in `SOURCE_REGISTRY` carries an explicit `accessStatus` (`live-api`, `live-ats-board`, `awaiting-credentials`, `rss-or-directory`, `partnership-required`, `developer-terms-restricted`, `api-permission-restricted`, `prohibited-scraping`, `user-submitted`).
- **Browser-Safe Default + Server-Side Proxy:**
  - In static SPA mode, browser fetches call only verified CORS-open endpoints (`ACAO: *`)—preventing console CORS/404 errors—and emit honest `degraded` health records + outbound search links for non-CORS endpoints.
  - When `server/index.mjs` is running (`npm run dev:server`), `/api/sources/fetch` proxies **14 allowlisted non-CORS / RSS / ATS sources** with a 20-minute SQLite `source_cache`, staggered concurrency (max 3), exponential backoff retries, and rich health telemetry (`lastSuccessAt`, `lastFailureAt`, `httpStatus`, `returnedListingCount`, `usableListingCount`, `cacheAgeSeconds`, `failureReason`, `nextRetryAt`).
  - **Usable-Listing Integrity:** HTTP `200` with `0` usable listings is marked `degraded` (HTTP `502`), never `ok`.
- **Post-Audit Data Hygiene (`src/shared/huntEngine.mjs`):**
  - **Himalayas Remote Eligibility:** `normalizeLocationAndWorkMode` parses `locationRestrictions` and restriction text (e.g., `"Must live in the UK"`) into ISO country codes and `remote-country` / `remote-region` instead of falsely tagging country-restricted roles as `remote-worldwide`.
  - **We Work Remotely HTML Sanitisation:** `stripHtmlToText` decodes HTML entities before and after stripping tags so double-encoded `<p>`, `<strong>`, `<br />`, and `<a>` markup never leaks into descriptions.
- **Discovered vs. Integrated Separation:** `DISCOVERED_SOURCES` (`src/integrations/source-registry/discoveredSources.ts`) currently catalogs **51 candidate/audit entries** (`isIntegrated: false`, `newlyDiscovered: true`, including **12 genuinely new Round-3 records**), partitioned cleanly by `sourceScoutAgent.ts`.

---

## 2. Integrated Registry Matrix (24 `SOURCE_REGISTRY` Entries)

| Source ID | Name | Category | Countries Supported | `accessStatus` | Browser CORS / Server Proxy | Adapter / Integration Route | Empirical & Post-Audit Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `remotive` | **Remotive** | `global-remote-api` | `WORLDWIDE`, `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL` | `live-api` | Browser-Direct (`ACAO: *`) | `remotiveAdapter.ts` (`remotive.com/api/remote-jobs`) | 24h delayed public feed; requires attribution & direct vacancy link |
| `arbeitnow` | **Arbeitnow** | `regional-job-api` | `DE`, `NL`, `GB`, `WORLDWIDE` | `live-api` | Browser-Direct (`ACAO: *`) | `arbeitnowAdapter.ts` (`arbeitnow.com/api/job-board-api`) | Strong Germany/EU coverage, visa-friendly tags, German & English terms |
| `jobicy` | **Jobicy** | `global-remote-api` | `WORLDWIDE`, `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL` | `live-api` | Browser-Direct (`ACAO: *`) | `jobicyAdapter.ts` (`jobicy.com/api/jobs?count=30`) | Migrated to unified `/api/jobs`; direct backlink required |
| `hn-who-is-hiring` | **Hacker News (Who is hiring?)** | `global-remote-api` | `WORLDWIDE`, `US`, `GB`, `DE`, `NL`, `CA`, `AU`, `ZA` | `live-api` | Browser-Direct (`ACAO: *`) | `hnWhoIsHiringAdapter.ts` (`hn.algolia.com/api/v1/search_by_date`) | Filters `parent_id === story_id` to exclude replies; links to `news.ycombinator.com/item?id={id}` |
| `remoteok-api` | **Remote OK** | `global-remote-api` | `WORLDWIDE`, `US`, `GB`, `CA`, `DE`, `AU`, `NL`, `ZA` | `live-api` | Browser-Direct (`ACAO: *`) | `remoteOkAdapter.ts` (`remoteok.com/api`) | Skips `array[0]` legal notice (`array.slice(1)`), preserves attribution & follow link |
| `ashby-public-boards` | **Ashby Open Company Boards** | `employer-ats` | `WORLDWIDE`, `US`, `GB`, `CA`, `DE`, `NL`, `AU` | `live-ats-board` | Browser-Direct (`ACAO: *`) | `ashbyAdapter.ts` (`api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true`) | Active tokens: `supabase`, `linear`, `posthog`, `primer`, `zapier` |
| `smartrecruiters-public-boards` | **SmartRecruiters Open Company Boards** | `employer-ats` | `ZA`, `GB`, `DE`, `AU`, `US`, `CA`, `NL`, `WORLDWIDE` | `live-ats-board` | Browser-Direct (`ACAO: *`) | `smartRecruitersAdapter.ts` (`api.smartrecruiters.com/v1/companies/{company}/postings`) | Active tokens: `StandardBankGroup` (ZA), `OUTsurance` (ZA), `Wise` (GB), `BoschGroup` (DE), `Canva` (AU) |
| `himalayas` | **Himalayas** | `global-remote-api` | `WORLDWIDE`, `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL` | `live-api` | **Server Proxy** (Allowlisted #1) | `himalayasAdapter.ts` / `server/proxy.mjs` | Fixed `locationRestrictions` mapping (`remote-country`/`remote-region` instead of false `remote-worldwide`) |
| `greenhouse-public` | **Greenhouse Open Company Boards** | `employer-ats` | `WORLDWIDE`, `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL` | `live-ats-board` | **Server Proxy** (Allowlisted #2) | `atsBoardsAdapter.ts` / `server/proxy.mjs` | Public board JSON; degrades honestly in static browser mode |
| `lever-public` | **Lever Open Company Boards** | `employer-ats` | `WORLDWIDE`, `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL` | `live-ats-board` | **Server Proxy** (Allowlisted #3) | `atsBoardsAdapter.ts` / `server/proxy.mjs` | Public postings JSON; degrades honestly in static browser mode |
| `themuse` | **The Muse** | `global-remote-api` | `US`, `GB`, `CA`, `DE`, `AU`, `NL`, `WORLDWIDE` | `live-api` | Degraded (`403`/`404`) | `theMuseAdapter.ts` | Flagged `failing-needs-attention`; skipped in default browser fetch with outbound search link |
| `adzuna` | **Adzuna Global Search API** | `aggregator-api` | `ZA`, `GB`, `US`, `CA`, `DE`, `AU`, `NL` | `awaiting-credentials` | Browser/Vault (`app_id` + `app_key`) | `adzunaAdapter.ts` | Inactive until user supplies `appId` + `appKey` (or stores them in encrypted vault) |
| `zabursaries` | **ZA Bursaries Directory** | `funding-portal` | `ZA` | `rss-or-directory` | Link-out / Manual Import | `fundingSources.ts` | Verified SA bursary directory link-out; zero scraping |
| `nrf-sa` | **NRF South Africa** | `funding-portal` | `ZA` | `rss-or-directory` | Link-out / Manual Import | `fundingSources.ts` | Official SA postgraduate/research portal link-out |
| `sanpc` | **SANPC / SA Bursary Portals** | `funding-portal` | `ZA` | `rss-or-directory` | Link-out / Manual Import | `fundingSources.ts` | Official bursary portal link-out & manual URL import |
| `daad` | **DAAD Scholarship Database** | `funding-portal` | `DE` | `rss-or-directory` | Link-out / Manual Import | `fundingSources.ts` | Official German scholarship query builder |
| `chevening` | **Chevening Scholarships** | `funding-portal` | `GB` | `rss-or-directory` | Link-out / Manual Import | `fundingSources.ts` | Official UK FCDO scholarship portal reference |
| `pnet` | **PNet (South Africa)** | `south-africa-board` | `ZA` | `partnership-required` | Link-out Only (**403 on proxy**) | `buildLegitimateSearchUrl('pnet', ...)` | Commercial SA board; search-URL builder only |
| `careerjunction` | **CareerJunction (SA)** | `south-africa-board` | `ZA` | `partnership-required` | Link-out Only (**403 on proxy**) | `buildLegitimateSearchUrl('careerjunction', ...)` | Commercial SA board; search-URL builder only |
| `careers24` | **Careers24 (SA)** | `south-africa-board` | `ZA` | `partnership-required` | Link-out Only (**403 on proxy**) | `buildLegitimateSearchUrl('careers24', ...)` | Commercial SA board; search-URL builder only |
| `linkedin` | **LinkedIn Jobs** | `restricted-platform` | All | `prohibited-scraping` | Link-out Only (**403 on proxy**) | `buildLegitimateSearchUrl('linkedin', ...)` | Prohibited by User Agreement; outbound search link + manual paste |
| `indeed` | **Indeed** | `restricted-platform` | All | `developer-terms-restricted` | Link-out Only (**403 on proxy**) | `buildLegitimateSearchUrl('indeed', ...)` | Terms prohibit competing aggregators; regional search link only |
| `facebook` | **Facebook / Meta Local Jobs** | `restricted-platform` | All | `api-permission-restricted` | Manual Import (**403 on proxy**) | Manual paste/import only | Restricted Graph API; manual imports flagged `unverified` |
| `user-submitted` | **User-Submitted Link** | `user-import` | All | `user-submitted` | Local | `createUserSubmittedOpportunity` | Parses user-pasted URL/text locally for ATS detection & scam checks |

---

## 3. Additional 11 Server-Proxied Sources (`server/proxy.mjs` `ALLOWLISTED_PROXY_SOURCES`)

Alongside `himalayas`, `greenhouse-public`, and `lever-public` above, `server/proxy.mjs` serves **11 additional verified non-CORS feeds** (14 total allowlisted proxy sources):

| Proxy `sourceId` | Name | Countries | Format | Notes |
| --- | --- | --- | --- | --- |
| `working-nomads` | Working Nomads | `WORLDWIDE`, `US`, `GB`, `DE`, `NL`, `CA`, `AU` | JSON API | Remote job feed |
| `we-work-remotely` | We Work Remotely | `WORLDWIDE`, `US`, `GB`, `CA`, `DE`, `AU`, `NL` | RSS XML | Uses multi-pass `stripHtmlToText` (zero double-encoded HTML tag leaks) |
| `recruitee-bunq` | bunq (Recruitee) | `NL` | JSON API | Direct Amsterdam fintech offers |
| `opportunities-for-africans` | Opportunities For Africans | `ZA`, `WORLDWIDE` | WP REST / RSS | Scholarships, fellowships, internships |
| `werken-voor-nederland` | Werken voor Nederland | `NL` | XML Sitemap | Dutch public sector vacancy links |
| `youthvillage-za` | Youth Village ZA | `ZA` | WP REST v2 | SA jobs, bursaries & learnerships |
| `scholars4dev-global` | Scholars4Dev | `WORLDWIDE`, `ZA`, `GB`, `DE`, `NL` | WP REST v2 | Global & African scholarships |
| `opportunities-corners` | Opportunities Corners | `WORLDWIDE`, `DE`, `GB`, `US` | WP REST v2 | Fellowships, internships & scholarships |
| `python-org-jobs` | Python.org Jobs | `WORLDWIDE`, `US`, `GB`, `DE`, `CA`, `AU`, `NL` | RSS XML | Python Software Foundation job board |
| `berlin-startup-jobs` | Berlin Startup Jobs | `DE` | WP REST v2 | English-friendly Berlin tech roles |
| `4dayweek-api` | 4 Day Week | `WORLDWIDE`, `GB`, `US`, `DE`, `CA`, `AU`, `NL` | JSON API | Requires backlink to `https://4dayweek.io` |

---

## 4. Round-3 Newly Discovered Candidates (`DISCOVERED_SOURCES`, Not Yet Promoted)

Verified at payload/content level by `global-source-scout` (`docs/HUNTGRID_ROUND3_SOURCE_DISCOVERY.md`):
- **2 Browser-Direct Candidates (`ACAO: *`):**
  - `personio-xml-feeds` (`https://personio.jobs.personio.de/xml`, 68 live DACH/EU positions, `<workzag-jobs><position>` XML).
  - `ashby-round3-boards` (`ramp` 178, `notion` 174, `elevenlabs` 66, `vanta` 37, `replit` 31 = **486 live positions**).
- **5 Server-Proxy Candidates (`HTTP 200`, no `ACAO`):**
  - `greenhouse-round3-boards` (`stripe` 721, `coinbase` 214, `vercel` 81 = **1,016 positions**), `bursariesmzansi-za`, `puffandpass-za`, `opportunity-desk-global`, `lobsters-jobs`.
- **5 Permission / Negative Content Audits (Kept Non-Operational):**
  - `devto-hiring-tag` (stale roundup posts), `mandelarhodes-allangray-za` (HTML link-out), `sa-sector-setas-round3` (including `MICT SETA` WP API returning procurement RFQs instead of jobs), `uk-public-sector-round3`, and `round3-negative-feed-checks`.
