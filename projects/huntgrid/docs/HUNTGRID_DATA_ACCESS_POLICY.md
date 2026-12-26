# HuntGrid — Data Access, Platform Compliance & Privacy Policy

**Document Owner:** `auditor-docs`  
**Scope:** Legal/ToS compliance for job & funding data sources, Schema.org `JobPosting` alignment, and POPIA (South Africa) / GDPR (EU/UK) data protection requirements.

---

## 1. Core Data Access Rule

HuntGrid **must never** perform unauthorized HTML scraping, bypass anti-bot protections, spoof authenticated user sessions, or violate platform Developer Terms of Service. Where an external platform prohibits automated collection or requires a commercial/partner API agreement, HuntGrid registers that source transparently as `prohibited-scraping`, `developer-terms-restricted`, `api-permission-restricted`, or `partnership-required`, and provides **compliant outbound search-link builders or user-submitted URL imports** instead of scraping.

---

## 2. Platform-by-Platform Compliance Review

### 2.1 LinkedIn — **Prohibited Scraping / Partnership Required**
- **Restriction:** LinkedIn's User Agreement (Section 8.2) explicitly prohibits automated scraping, bots, crawlers, or browser extensions/scripts extracting member or job data without written permission. Unauthenticated job scraping violates ToS and triggers anti-bot defenses.
- **API Access:** LinkedIn Jobs APIs are restricted to approved Talent Solutions / ATS partners.
- **HuntGrid Policy:** Status = `prohibited-scraping` / `partnership-required`. HuntGrid does **not** fetch, proxy, or scrape LinkedIn job pages. Users may:
  1. Launch a pre-formatted LinkedIn Jobs search URL in their own browser.
  2. Manually paste a specific job URL/description they viewed into HuntGrid's **Manual Opportunity Importer** for local CV matching and Application Intelligence.

### 2.2 Facebook / Meta Jobs & Community Groups — **Graph API Permission Restricted**
- **Restriction:** Meta discontinued the dedicated Facebook Jobs product outside select contexts and restricts automated reading of groups, pages, and posts via the Graph API unless an app undergoes App Review with explicit Page/Group permissions (`pages_read_engagement`, etc.), and even then private/local community job posts are inaccessible without user/admin authorization.
- **HuntGrid Policy:** Status = `api-permission-restricted`. HuntGrid does **not** scrape Facebook pages or groups. Any community/social post imported manually by the user is tagged `unverified` with reduced trust weight and clear scam-check warnings (never automatically trusted like a verified employer ATS).

### 2.3 Indeed — **Developer Terms & Competing-Marketplace Restriction**
- **Restriction:** Indeed's Developer Terms / Publisher & API agreements strictly govern API key usage, require attribution/click tracking compliance, and prohibit using Indeed data to power a **competing job-search aggregator/marketplace** or bulk-caching/re-indexing listings without an active Indeed Partner Agreement.
- **HuntGrid Policy:** Status = `developer-terms-restricted`. HuntGrid does **not** scrape `*.indeed.com` or re-host Indeed listings. HuntGrid may only generate compliant outbound search links to regional Indeed domains (`za.indeed.com`, `uk.indeed.com`, etc.) or process a user-pasted listing locally.

### 2.4 South African Regional Portals (PNet, CareerJunction, Careers24, SA Bursary Portals) — **Partnership Required / Link-Only**
- **Restriction:** Commercial SA job boards (PNet, CareerJunction, Careers24) do not expose public unauthenticated CORS JSON APIs for third-party aggregators and prohibit unauthorized scraping in their terms.
- **HuntGrid Policy:** Status = `partnership-required` / `link-only`. HuntGrid provides legitimate search-URL builder links pre-filled with the user's keywords/province, and supports manual URL/text import. Official public bursary/funding portals (e.g., NRF, SANPC, DAAD, Chevening, ZABursaries) are exposed as verified directory links or compliant RSS/feed routes where publicly permitted—never pretending live scraping.

### 2.5 Permitted Live Unauthenticated Public APIs & Configurable APIs
- **Permitted Public APIs (Browser-Accessible JSON):** Remotive, Arbeitnow, Jobicy, Himalayas, The Muse, and public Greenhouse/Lever company job-board endpoints are designed for public job-board consumption. HuntGrid honors rate limits, preserves source attribution, and links directly to the canonical listing URL.
- **Configurable Credentialed APIs (Adzuna):** Adzuna provides an official developer API (`api.adzuna.com`) supporting `za`, `gb`, `us`, `ca`, `de`, `au`, and `nl`. HuntGrid ships `AdzunaAdapter` in `awaiting-credentials` state until the user supplies their own `app_id` and `app_key` (never bundling or exposing shared developer secrets in client code).

---

## 3. Schema.org `JobPosting` Reference Alignment

HuntGrid's normalized `Opportunity` model aligns with [Schema.org `JobPosting`](https://schema.org/JobPosting) structured data fields for consistency and user-submitted URL parsing:

| Schema.org `JobPosting` Field | HuntGrid Normalized Field(s) | Handling of Missing Data |
| --- | --- | --- |
| `title` | `title` | Required (reject empty) |
| `hiringOrganization.name` / `sameAs` | `organization`, `organizationUrl` | `null` if unknown (never invented) |
| `jobLocation` / `jobLocationType` (`TELECOMMUTE`) | `country`, `region`, `city`, `workMode` | Explicit distinction between `remote-worldwide`, `remote-country`, `remote-region`, `hybrid`, `onsite` |
| `applicantLocationRequirements` | `remoteEligibleCountries` | `null` if unspecified |
| `baseSalary` (`MonetaryAmount` + `unitText`) | `compensation` (`min`, `max`, `currency`, `interval`, `rawText`) | `null` if undisclosed; never guessed |
| `datePosted` / `validThrough` | `postedAt` (ISO), `closingAt` (ISO) | `null` if absent; freshness auditor marks `unverified`/`stale` accordingly |
| `url` / `directApply` | `applyUrl`, `canonicalUrl`, `sourceUrl` | Must link to original vacancy or verified board URL—never substitute generic domain homepages |
| `employmentType` / `qualifications` | `category`, `experienceLevel`, `qualifications` | Preserved verbatim where available |

---

## 4. Privacy & Data Protection: POPIA (South Africa) & GDPR (EU/UK)

HuntGrid processes personal CVs, contact details, and optional disability/inclusion preferences. Under **POPIA** (Protection of Personal Information Act 4 of 2013, South Africa) and **GDPR** (EU/UK):

1. **No Hardcoded PII in Repository:** Source code and fixtures must contain **zero real personal data** (names, ID numbers, emails, phone numbers, medical disclosures). Dev/test fixtures in `demoFixtures.ts` must be clearly fictional and isolated from production user onboarding.
2. **Local-First & Purpose Limitation:** User profiles, CVs, and application notes stay in the user's browser. When a user opts into BYOK AI calls, only the minimum required prompt context is sent directly from the browser to the user's chosen AI provider (`Gemini`, `OpenAI`, or `OpenRouter`).
3. **Special Personal Information (Disability / Health Status):**
   - Under POPIA Section 26–32 and GDPR Article 9, health/disability status is **Special Personal Information**.
   - Disability preference/status in HuntGrid is **strictly optional**, **never inferred** from CV text, **never shared** in aggregate analytics, and **excluded from external prompts unless the user explicitly enables inclusion in a cover note/filter**.
4. **BYOK Key & Storage Consent:**
   - API keys default to **session-only** storage (`sessionStorage` / memory) and are wiped on tab close.
   - Persisting keys to `localStorage` requires explicit informed user consent with a clear warning about browser XSS/shared-device risks.
5. **Data Subject Rights (Access, Portability, Erasure):**
   - **Export:** Users can export all Career Profiles, Tracked Applications (CSV/JSON), and Settings at any time.
   - **Wipe / Delete:** One-click deletion for individual CV profiles, cleared API keys, and full **"Delete All Local Data"** erasure.
6. **Non-PII Analytics:** Any usage/telemetry log tracks only aggregate counts (e.g., source call counts, token estimates, latency)—never CV contents, personal names, emails, or API keys.
