# HuntGrid — QA, Compliance, Responsive & Accessibility Test Plan

**Document Owner:** `auditor-docs`  
**Execution Owner:** `qa-verifier` (unit/integration via Vitest + Testing Library + live browser viewport audit).

---

## 1. Automated Verification Gates

Every release candidate must pass all four CLI gates cleanly with zero warnings/errors in production code:
1. `npx tsc -b` — Strict TypeScript compilation (`noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`).
2. `npm run lint` — `oxlint` across all TypeScript/TSX sources.
3. `npm test` — Vitest unit + integration + `@testing-library/react` component suites under `src/__tests__/`.
4. `npm run build` — Production Vite bundle build.

---

## 2. The 10 Core Functional & Edge-Case Scenarios

| # | Scenario | Verification Criteria & Expected Outcome |
| --- | --- | --- |
| **1** | **Graduate Entry-Level Search (SA / Local)** | Searching entry-level / graduate ICT roles or bursaries works with **0 AI keys** and **0 registration**. Matching prioritizes NQF/qualification + skills without penalizing missing salary/closing fields (`null`). |
| **2** | **USD Remote Role from South Africa** | Filtering/viewing a USD remote role (e.g., `$12–$18/hr` or `$2,000/mo`) preserves the exact original currency + interval (`USD`, `hourly`/`monthly`) and displays approximate ZAR conversion separately with an FX rate timestamp disclaimer. |
| **3** | **Germany Relocation & German Query Variation** | Searching English (`"Junior developer visa Germany"`) or German terms (`"Softwareentwickler"`, `"Werkstudent"`) maps cleanly to Germany (`DE`) / Bundesländer filters, surfaces Arbeitnow live/normalized roles, and displays EU/German work-authorisation notes honestly. |
| **4** | **Social / Community Post Trust Labeling** | A manually imported community/social post (e.g., Facebook-style text or WhatsApp-only apply) is tagged `unverified` with legitimacy warnings (scam/fee/messaging-app flags), never presented as employer-verified. |
| **5** | **Daily Hunt Once-Per-Day Idempotency & Top-20 Cap** | Running Daily Hunt persists one briefing per local calendar date (`YYYY-MM-DD`). Automatic triggers do not duplicate within the same day. Output is capped at **20** curated items with an explicit `"X more in Search"` overflow indicator and **top-5** auto-generated Application Intelligence packs. Foreground mode is honestly labeled. |
| **6** | **ATS Detection & Evidence Tier Separation** | Application Intelligence detects real ATS platforms from URLs (`myworkdayjobs.com`, `boards.greenhouse.io`, `jobs.lever.co`, `jobs.ashbyhq.com`, `taleo.net`, `smartrecruiters.com`, `icims.com`, `workable.com`, `mcidirecthire.com`, etc.) and strictly separates `Confirmed for vacancy`, `Confirmed for employer`, `Reported / Inferred`, and `Unknown`. Missing interview stages are never invented. |
| **7** | **Multi-Provider BYOK Routing & Budget Cap** | Gemini, OpenAI, and OpenRouter work across both AI Scavenger and Cover Letter generation. Per-agent model routing honors user selections. Reaching the configured call/token budget halts further LLM requests cleanly with a notice while preserving search results. Fallback never silently switches paid models. |
| **8** | **Missing AI Credentials Graceful Search** | With zero API keys configured, Discover search, filters, CV matching, ATS detection, Daily Hunt deterministic pipeline, and Tracker work completely; AI Scavenger falls back to transparent local intent parsing without erroring or gating behind a paywall. |
| **9** | **Source Outage Isolation** | If one or more live adapters fail (network error, HTTP 429/500, CORS rejection), healthy adapters still return results, the failed source reports `error`/`degraded` in the Source Registry, and **zero mock listings** are silently substituted. |
| **10** | **Duplicate & Expired Opportunity Handling** | Cross-source duplicates collapse into a single canonical listing retaining multi-source provenance. Past-closing or `expired` / `removed` listings are marked accurately and excluded from fresh Daily Hunt top picks. |

---

## 3. CV Parser, Privacy & Zero-Paywall Security Checks

- **CV Parser (`src/services/cvParser.ts`):**
  - `.txt` / `.md` extraction returns accurate text and reviewable skill/qualification candidates.
  - `.pdf` (via `pdfjs-dist`) and `.docx` (via `jszip` `word/document.xml`) extract real text and never mutate profile state before user approval.
  - Edge cases return explicit typed errors/warnings: empty file, encrypted/password PDF, scanned image-only PDF (low text density -> recommend OCR/manual entry), corrupted file, `>10MB` file, duplicate upload.
- **Privacy & POPIA/GDPR Audit:**
  - Zero occurrences of hardcoded real personal PII (e.g., `Mpho`, real phone numbers, real personal emails, real medical diagnoses) in `src/` production data or default initial state.
  - API keys default to session-only storage (`sessionStorage`/memory) and require explicit consent for `localStorage`.
  - Disability status/preference is strictly optional, never inferred, and excluded from non-PII analytics.
  - JSON export and full local data wipe operate cleanly.
- **Zero-Paywall Audit:**
  - `PaywallModal.tsx` does not exist; zero occurrences of `R49`, `R99`, `Hunter Pass`, `Pro Career`, `freeTierAllowed`, or locked country icons anywhere in UI or source.

---

## 4. Responsive Viewport Matrix (`320px` – `1440px+`)

Verify rendered live app in browser across all 6 target widths:
- `320px` (Small mobile)
- `375px` (Standard mobile)
- `425px` (Large mobile)
- `768px` (Tablet portrait)
- `1024px` (Tablet landscape / small laptop)
- `1440px` (Desktop)

**Pass Criteria at Every Viewport:**
1. `document.documentElement.scrollWidth <= window.innerWidth` (zero horizontal overflow).
2. Navigation shell adapts cleanly (collapsible drawer / mobile bottom nav below tablet breakpoint; no clipped buttons or overlapping headers).
3. Filter controls, opportunity cards, 3-Area Application Intelligence drawer/view, CV Vault, Tracker, Source Registry, and AI Control Centre remain legible and usable.
4. Zero console errors or uncaught page exceptions.
5. Editorial Intelligence palette (`#F6F4EF` paper, `#FFFFFF` cards, `#14181F` ink, `#0E5A49` pine, `#C2410C` terracotta) verified visually via screenshots.

---

## 5. WCAG 2.2 AA Accessibility Checklist

- **Contrast (1.4.3 / 1.4.11):** Minimum `4.5:1` for body text (`#14181F` on `#F6F4EF` / `#FFFFFF`), `3:1` for large headings, UI borders, and focus indicators.
- **Keyboard Navigation (2.1.1 / 2.4.7 / 2.4.11):** All navigation tabs, filters, modals/drawers, checkboxes, chips, and buttons reachable via `Tab` / `Shift+Tab`, activatable via `Enter`/`Space`, modals dismissible via `Escape` with visible `:focus-visible` outlines.
- **Target Size (2.5.8):** Interactive buttons/chips/toggles meet at least `24x24` CSS px minimum (`44x44` recommended on mobile touch targets).
- **Semantics & ARIA (1.3.1 / 4.1.2):** Proper `<header>`, `<nav>`, `<main>`, `<aside>`, heading hierarchy (`h1` -> `h2` -> `h3`), explicit `<label>` associations on all inputs/selects, `aria-label` on icon-only buttons, `aria-expanded` / `aria-controls` on drawers/accordions, `role="dialog"` + `aria-modal="true"` on modals/drawers, and `aria-live="polite"` for search/scan status updates.
- **Reduced Motion (2.3.3):** Respect `@media (prefers-reduced-motion: reduce)` for transitions and loading indicators.
