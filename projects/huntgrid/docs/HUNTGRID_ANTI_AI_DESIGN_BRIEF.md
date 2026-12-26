# HuntGrid Anti-AI-Slop Design Brief & Specification

**Status:** Ready for `@frontend-ui` implementation  
**Target:** `C:\Users\mphoj\.gemini\antigravity\scratch\huntgrid`  
**Audience:** Senior product engineering (`@frontend-ui`) implementing a calm, authoritative, unmistakably human-crafted interface for real job seekers.  
**Scope:** Visual system, layout architecture, typography, color tokens, copy/microcopy cleanup, and component rules. Zero functional regressions, zero test regressions, zero mobile horizontal overflow.

---

## 1. Why AI-Generated UIs Look Identical (2025–2026 Clichés)

Across 2025–2026, frontend audits of v0, Bolt, Lovable, Cursor, and default LLM outputs converged on a recognizable starter pack widely called **"AI slop" / "vibe-coded UI"**:

1. **The Typography Trio:** `Space Grotesk` + `Instrument Serif` (specifically a **single italicized serif word inside an `<h1>`**) + `IBM Plex Mono` for decorative labels, dates, prices, and kickers.
2. **Decorative Monospace Kickers & Slash Syntax:** Uppercase tracked labels like `SYS.01 // OVERVIEW`, `DOSSIER //`, `HUNTGRID // INDEX`, and `SIGNAL DESK 02` used as shorthand for "technical taste."
3. **Neon-on-Dark or Purple Glows:** Either Tailwind-default purple/indigo gradients OR the 2025–2026 pivot: dark charcoal/obsidian (`#111`) paired with **acid/neon lime chartreuse (`#c9ff2e`)** buttons, badges, and focus rings.
4. **Pseudo-Brutalist Sticker Depth:** Thick `1.5px–2px` solid black borders on every card/input, harsh zero-blur offset shadows (`box-shadow: 3px 3px 0 #111`), and `translate(-1px, -1px)` hover hops.
5. **Dark Numbered Sidebar Rails:** A narrow fixed dark rail with numbered `01–07` monospace tabs and glowing/high-contrast active tiles.
6. **Pill Badge Soup:** Every card/row crammed with 6–11 bordered pill boxes (category + mode + status + source + tags + skills), destroying scannability.
7. **Buzzword / Faux-Editorial Jargon & `Sparkles` Spam:** Words like *Atelier*, *Signal Desk*, *Dispatch*, *Dossier*, *Scavenger*, and *Intelligence* stamped on ordinary job-board controls, accompanied by Lucide `<Sparkles />` icons on buttons, lenses, tabs, and empty states.

---

## 2. Human-Crafted Reference Benchmarks

Rather than mimicking SaaS/AI templates, HuntGrid should draw from high-trust, calm utility products built by real product teams:

- **GOV.UK Design System:** Radical plainness, literal labels, zero clever jargon, accessibility as baseline infrastructure, crisp ink-on-paper contrast with one restrained institutional accent.
- **Financial Times:** Warm-neutral paper surface (never harsh stark white, never muddy yellow), `1px` solid hairline rules instead of nested boxes/shadows, typography doing the structural hierarchy.
- **SBB (Swiss Federal Railways):** Mathematical grid discipline, `tabular-nums` alignment on times/salaries/scores, strict functional color semantics (green = open/verified, amber = caution/review, red = closed/risk).
- **Things 3 & Read.cv:** Calm technology, generous whitespace rhythm, quiet hairline-divided list rows instead of chunky shadowed cards, zero red-dot/badge anxiety.
- **Greenhouse / Wellfound / iA Writer:** Effortless scan-and-read split workbench with a clean `65–68ch` reading measure and restrained inline metadata.

---

## 3. Line-by-Line Audit of Current HuntGrid UI

| File & Line(s) | Current Implementation | AI-Slop Tell |
| :--- | :--- | :--- |
| [index.html](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/index.html#L9-L19) | Loads `Space Grotesk`, `Instrument Serif`, `IBM Plex Mono`; title `"Signal Atelier & Global Opportunity Desk"` | Exact 2025–2026 LLM typography trio + `"Atelier"` buzzword |
| [src/index.css](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/index.css#L2-L54) | `--bg-chalk: #f2efe9`, `--obsidian: #111315`, `--chartreuse: #c9ff2e`, `--offset-shadow: 3px 3px 0 var(--obsidian)`, `--spine-width: 68px` | Neon-lime-on-obsidian neo-brutalist cliché + fake brutalist offset shadow |
| [src/index.css](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/index.css#L140-L144) | `:focus-visible { box-shadow: 0 0 0 4px var(--chartreuse); }` | Aggressive neon focus ring |
| [src/index.css](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/index.css#L166-L315) | `.command-spine` fixed `#111315` `68px` rail, chartreuse `HG` square, `01–07` monospace indices, hover tooltips | Numbered dark sidebar rail cliché |
| [src/index.css](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/index.css#L540-L590) | `.btn-primary` obsidian bg + chartreuse text + `translate(-1px,-1px)` + offset shadow | Neo-brutalist gimmick button |
| [src/App.css](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/App.css#L29-L44) | `.broadsheet-headline em { font-family: var(--font-serif); font-style: italic; color: var(--jade); }` | Single italicized `Instrument Serif` word in `<h1>` |
| [src/App.css](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/App.css#L46-L55) | `.search-bar-unified { border: 1.5px solid var(--obsidian); box-shadow: var(--offset-shadow); }` | Heavy black border + hard offset shadow on search bar |
| [src/App.css](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/App.css#L180-L236) | `.workbench-inspector` & `.opp-dispatch` thick black borders, offset shadows, `-1px,-1px` hover jump, `border-left: 3.5px solid var(--jade)`, dashed footer dividers | Cramped card-box overload & jumpy hover physics |
| [src/components/ui/NavigationShell.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/ui/NavigationShell.tsx#L67-L87) | `indexCode: '01'..'07'`, `'Discover Desk'`, `'AI Scavenger'`, `'HUNTGRID // INDEX'`, `Signal Atelier`, `Sparkles` icon | Dark numbered rail, `//` jargon, `Sparkles` icon, `"Atelier"` |
| [src/components/OpportunityCard.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/OpportunityCard.tsx#L129-L162) | 4 permanent bordered pills + up to 2 semantic pills + trust pill + up to 3 terracotta skill pills = **up to 10 pills per card** + `<Sparkles />` CTA | Classic pill badge soup + `Sparkles` spam |
| [src/components/OpportunityDossierBody.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/OpportunityDossierBody.tsx#L189-L191) | ``DOSSIER // ${opp.title}`` + `chip` black-pill tabs + `<Sparkles />` buttons + dashed `kv-row` rules | `//` monospace header syntax & boxy tabs |
| [src/App.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/App.tsx#L772-L808) | `"HUNTGRID // SIGNAL DESK 02"`, `"Global Opportunity Dispatch & <em>Application Intelligence</em>"`, `"DISPATCH INDEX (N ACTIVE)"`, `"Precision Control"`, `<Sparkles />` on Bursaries lens | Jargon overload + italic serif hero word + monospace telemetry |
| [src/components/FilterSidebar.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/FilterSidebar.tsx#L78) | `"Refine Dispatch"` | Faux-military/editorial jargon |
| [src/components/CvVaultView.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/CvVaultView.tsx#L158) | `"Candidate Dossier & Multi-CV Vault"` | `"Dossier"` jargon |
| [src/components/SourceRegistryView.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/SourceRegistryView.tsx#L347-L348) | `"Agent 01 · Global Source Intelligence Scout"` | Robotic `"Agent 01"` kicker jargon |
| [src/components/AiScavengerView.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/AiScavengerView.tsx#L182) | `"AI Scavenger"` + repeated `<Sparkles />` | Weird/gimmicky product naming + `Sparkles` spam |
| [src/components/DailyHuntView.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/components/DailyHuntView.tsx#L106-L304) | `"Morning Briefing"`, `<Sparkles />`, `"10-stage swarm pipeline"` leaked to end users | Internal engineering jargon exposed in job-seeker UI |

> **What is already genuinely strong (KEEP):** zero-paywall honesty, explicit evidence-tier separation (`Confirmed` / `Reported` / `Unknown`), honest degraded-API banner (never fakes listings), direct original employer apply links, accessible `aria-label` associations, `skip-link`, `tabular-nums`, sticky master–detail split view idea, and clean `React.lazy()` code splitting.

---

## 4. Target Aesthetic: Calm Editorial Utility ("Zurich / London Newsroom")

Think **GOV.UK clarity + Financial Times paper restraint + SBB grid precision + Read.cv lightness**.

- Quiet, light, open, breathable, trustworthy for someone applying for a real job, internship, or bursary.
- **Zero** dark obsidian sidebar rail. **Zero** chartreuse/neon lime. **Zero** purple/indigo gradients. **Zero** offset `3px 3px 0` shadows. **Zero** single italic serif words in `<h1>`. **Zero** `//` kickers. **Zero** `01–07` index numbers. **Zero** `<Sparkles />` icons.

---

## 5. Exact Color System (WCAG 2.2 AA/AAA Verified)

Replace `:root` tokens in `src/index.css` with:

```css
:root {
  /* Surfaces — quiet warm-neutral paper (never stark white canvas, never yellow beige) */
  --bg-canvas: #f7f7f5;
  --bg-surface: #ffffff;
  --bg-subtle: #efefec;
  --bg-hover: #f2f3f1;
  --bg-selected: #eef4f2;

  /* Ink — deep graphite, zero pure #000 harshness */
  --ink: #14191f;            /* ~17.6:1 on #ffffff, ~16.4:1 on #f7f7f5 (AAA) */
  --ink-secondary: #3d4652;  /* ~9.5:1 on #ffffff, ~8.8:1 on #f7f7f5 (AAA) */
  --ink-muted: #596370;      /* ~6.1:1 on #ffffff, ~5.6:1 on #f7f7f5 (AA+) */

  /* Hairlines — structural restraint */
  --rule: #dcdfe3;
  --rule-subtle: #e9ebee;
  --rule-strong: #b4bcc5;

  /* Primary Accent — Mineral Pine (calm, authoritative, unmistakable) */
  --accent: #0f5c4d;         /* ~7.9:1 on #ffffff (AAA) */
  --accent-hover: #0b463a;   /* ~10.4:1 with #ffffff (AAA) */
  --accent-soft: #e7f2ef;    /* --accent text on this = ~6.9:1 (AA+/AAA) */
  --accent-border: #b6d4cd;

  /* Functional Semantics ONLY (never decorative) */
  --ok-ink: #0f5c4d;
  --ok-bg: #e7f2ef;
  --ok-border: #b6d4cd;

  --closing-ink: #9a4a0b;    /* ~5.7:1 on #fcf1e8 (AA+) */
  --closing-bg: #fcf1e8;
  --closing-border: #e6c5a7;

  --warn-ink: #7a5200;       /* ~6.3:1 on #fef7e6 (AA+) */
  --warn-bg: #fef7e6;
  --warn-border: #e6cf92;

  --danger-ink: #9b2c2c;     /* ~6.2:1 on #fdf2f2 (AA+) */
  --danger-bg: #fdf2f2;
  --danger-border: #e8bcbc;

  --info-ink: #1e4e79;       /* ~7.8:1 on #ecf3f9 (AAA) */
  --info-bg: #ecf3f9;
  --info-border: #b9cfe4;

  /* Radii & Elevation — subtle, real, never neo-brutalist */
  --radius-sm: 4px;
  --radius: 6px;
  --radius-lg: 8px;
  --shadow-popover: 0 4px 16px rgba(20, 25, 31, 0.08), 0 1px 3px rgba(20, 25, 31, 0.05);
  --shadow-modal: 0 20px 50px rgba(20, 25, 31, 0.16);
  --focus-ring: 0 0 0 3px rgba(15, 92, 77, 0.22);

  /* Layout Rhythm */
  --topnav-height: 56px;
  --content-max: 1380px;
}
```

**Focus rule:**
```css
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  box-shadow: var(--focus-ring);
}
```

---

## 6. Exact Typography System

Drop `Space Grotesk`, `Instrument Serif`, and `IBM Plex Mono` completely from `index.html` and `src/index.css`.

Load Adobe's natively matched humanist/editorial superfamily:
```html
<link
  href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap"
  rel="stylesheet"
/>
```

```css
:root {
  --font-sans: 'Source Sans 3', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-serif: 'Source Serif 4', Georgia, 'Times New Roman', serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
```

### Usage & Scale Rules
- **Base:** `html { font-size: 15px; }` (renders comfortable crisp 15px body text).
- **Page `<h1>`:** `var(--font-serif)`, `font-weight: 600`, `clamp(24px, 2.4vw, 30px)`, `line-height: 1.18`, `letter-spacing: -0.015em`, **upright roman — NO italic accent word, NO accent color inside heading**.
- **Section `<h2>`:** `var(--font-serif)` or `var(--font-sans)` (`font-weight: 600`, `19px–22px`, `letter-spacing: -0.015em`).
- **Row / Card Title (`<h3>` / `.opp-row-title`):** `var(--font-sans)`, `font-weight: 600`, `15.5px`, `line-height: 1.3`, `letter-spacing: -0.01em`.
- **Body / Prose:** `var(--font-sans)`, `14px–14.5px`, `line-height: 1.55`, constrained to `max-width: 68ch` in the reading pane and modals.
- **Metadata / Prices / Dates / Fit Scores:** `var(--font-sans)` with `font-variant-numeric: tabular-nums` (`12.5px–13px`). **Never use monospace for prices, dates, kickers, table headers, badges, or nav numbers.**
- **Monospace (`--font-mono`):** Restricted strictly to API key inputs, URLs, JSON exports, and shell commands (`npm run dev:server`).
- **Field labels:** Plain sentence case or light uppercase `12px`, `font-weight: 600`, `letter-spacing: 0.01em`, `var(--ink-secondary)` (no tiny `9.5px` uppercase mono!).
- **Vertical spacing rhythm:** `4px` base (`4 / 8 / 12 / 16 / 24 / 32px`). Generous whitespace separates groups instead of heavy borders.

---

## 7. Layout Architecture (Desktop & Mobile)

### Desktop (`>= 1024px`) — Light Top Navigation + Calm Split Workbench
1. **Sticky Light Top Bar (`height: 56px`, `#FFFFFF`, `border-bottom: 1px solid var(--rule)`):**
   - **Left:** Simple geometric wordmark (`HuntGrid`, `17px`, `font-weight: 700`, small `18px` solid Pine monogram dot/mark — no square chartreuse icon) + primary horizontal nav links (plain text, `14px`, `font-weight: 500`, active link uses `var(--ink)` + `2px` bottom `var(--accent)` border — **no `01–07` numbers, no boxes**):
     - `Jobs` (`discover`)
     - `Daily Picks` (`daily-hunt`) + subtle inline count `(5)`
     - `Assistant` (`scavenger`)
     - `Saved` (`tracker`) + subtle inline count `(3)`
     - `Profiles` (`vault`)
     - `Sources` (`sources`)
     - `AI Settings` (`ai-control`)
   - **Right:** Compact quiet utility cluster:
     - Active Profile `<select>` (quiet bordered select, `height: 34px`)
     - `Account` button (shows signed-in status subtly with a small green indicator when synced)
     - `API Keys` button (quiet secondary button; subtle Pine tint when live BYOK key is configured)
2. **Quiet Search Header (`#F7F7F5`, `border-bottom: 1px solid var(--rule)`):**
   - Single-row compact sub-header (no giant marketing hero!):
     - Upright serif `<h1>`: `Open opportunities across work, study, and remote roles`
     - Right-aligned quiet trust line: `Zero Paywalls · Public APIs · Local-first` *(keep exact casing `Zero Paywalls` for test assertion — see Section 9!)*
   - Clean unified search bar (`background: #FFFFFF`, `border: 1px solid var(--rule-strong)`, `border-radius: 6px`, **no hard offset shadow**, subtle focus ring on `:focus-within`): Search input · Country `<select>` · `Filters` button · Pine `Search` button.
   - Quiet horizontal lens strip directly underneath (`All`, `Jobs`, `Remote`, `Internships & Grads`, `Bursaries & Scholarships`, `Freelance` — plain underline or soft `#EFEFEC` active pill, NO black/chartreuse inversion, NO `<Sparkles />`), with `Save search` and `Sort` right-aligned.
3. **Lightweight Master–Detail Split Workbench (`>= 1100px`: `grid-template-columns: minmax(0, 44fr) minmax(0, 56fr); gap: 20px;`):**
   - **Left Results Column:** Single white bordered sheet (`border: 1px solid var(--rule); border-radius: 8px; overflow: hidden;`) containing **hairline-divided flat rows** (`border-bottom: 1px solid var(--rule-subtle)`). Zero card-in-card borders, zero drop shadows, zero hover transform jumps.
     - Active/selected row: `background: var(--bg-selected)` + `box-shadow: inset 3px 0 0 var(--accent)`.
     - Hover row: `background: var(--bg-hover)`.
   - **Right Sticky Reading Pane:** White surface (`border: 1px solid var(--rule); border-radius: 8px; position: sticky; top: calc(var(--topnav-height) + 16px); max-height: calc(100vh - var(--topnav-height) - 32px);`). No black border, no offset shadow. Subtle hairline-underlined tabs (`1. Overview` / `2. Application Intelligence` / `3. Your Preparation` — see Section 9 for exact test tab strings).

### Mobile (`< 1024px`) — Clean Light Header + Bottom Tab Bar
- **Top Sticky Header (`#FFFFFF`, `border-bottom: 1px solid var(--rule)`):** `HuntGrid` wordmark on left; compact `Account`, `API Keys`, and `Menu` icon buttons (`min-width: 40px; min-height: 40px`) on right. Slide-out navigation drawer is **light (`#FFFFFF`)**, clean hairline rows, `44px` tap targets.
- **Bottom Tab Bar (`#FFFFFF`, `border-top: 1px solid var(--rule)`):** 5 primary tabs (`Jobs`, `Daily`, `Assistant`, `Saved`, `Profiles`) with crisp `18px` icons and `11px` labels. Active tab uses `var(--accent)` text/icon (no chartreuse highlight block).
- Ensure `overflow-x: clip` and `min-width: 0` on all flex/grid children (`0px` horizontal overflow).

---

## 8. Component-Level Design Rules

### A. Opportunity List Row (`OpportunityCard.tsx`) — Strict Anti-Clutter Rules
Eliminate pill soup. **Every row has a clean 3-line scannable structure:**
1. **Header line:** Job title (`15.5px`, semibold, `var(--ink)`) on left; quiet match figure on right (`82% match` in `var(--accent)`, `13px`, `tabular-nums`, with an optional subtle `56px × 3px` hairline progress bar — no box, no all-caps `FIT` badge).
2. **Metadata line (plain dot-separated inline text, NO pill borders!):**
   `Organization · City, Country · Work mode`  
   Example: `Cape Remote Studio · Remote, Worldwide · Remotive`
3. **Quiet Status & Action footer line:**
   - **MAX 2–3 quiet semantic inline cues/chips** ONLY when meaningful (never 10 bordered pills!):
     - Primary quiet cue: `Category` (plain subtle text or single muted chip if not implied) + **at most 1–2** high-signal flags (`Closing soon`, `Visa sponsorship`, `Disability-inclusive`, `Trust caution`, or `Unverified source`).
     - **Remove** matched-skill terracotta pill boxes from list rows — show matched/missing skills inside the Reading Pane instead!
   - Compensation line directly below/left (`$15 – $22/hr` in `var(--ink)` semibold `tabular-nums`, muted conversion `≈ R278 – R408/hr (annualised)`).
   - Right-aligned quiet actions:
     - `Save` (subtle text/outline button, turns solid soft Pine `Saved` when tracked)
     - `Intelligence & Prep` (subtle outlined or primary Pine text button — **no `<Sparkles />` icon**)
     - `Apply ↗` (quiet link)

### B. Reading Pane & Modal (`OpportunityDossierBody.tsx`)
- Remove `DOSSIER // ` prefix — render the plain opportunity title (`20px–22px`, `var(--font-serif)` or semibold `var(--font-sans)`).
- Replace solid black chip tabs with **calm underline tabs** (`border-bottom: 2px solid var(--accent)` on active tab, `1px solid var(--rule)` track below).
- Replace dashed `border-bottom: 1px dashed` on `.kv-row` with crisp `1px solid var(--rule-subtle)`.
- Replace `<Sparkles />` icons on buttons with `FileText`, `PenLine`, or no icon at all.
- Keep **Confirmed / Reported / Unknown** evidence separation crystal clear using our calm semantic tint pills (`--ok-*`, `--warn-*`, neutral `--bg-subtle`).

### C. Filters Drawer (`FilterSidebar.tsx`)
- Rename header kicker/title to plain **`Filters`** (delete `"Refine Dispatch"` and `"Precision Control"`).
- Light white panel (`width: min(400px, 94vw)`), `1px solid var(--rule)` border, `var(--shadow-modal)`.
- Crisp `6px` rounded selects/inputs, clean `1px solid var(--rule-strong)` border, calm checkboxes (`accent-color: var(--accent)`).

### D. Tables (`TrackerView.tsx`, `SourceRegistryView.tsx`, `AiControlCentreView.tsx`)
- White background, light `#F7F7F5` header row (`12px`, `font-weight: 600`, `var(--ink-secondary)`, `border-bottom: 1px solid var(--rule)` — **NO uppercase monospace headers, NO heavy black border**).
- `1px solid var(--rule-subtle)` row dividers, generous `11px 14px` cell padding, `tabular-nums` on numbers/dates.

### E. Icons Policy
- **Banned:** `<Sparkles />` anywhere in navigation, lenses, cards, CTAs, empty states, or headings.
- **Replacements:**
  - Bursaries & Scholarships lens → `<Award />` or `<GraduationCap />`
  - Search Assistant (`scavenger`) → `<MessageSquareText />` or `<Compass />`
  - Prep / Draft actions → `<FileText />` or `<PenLine />`
  - Daily Picks → `<Calendar />` or `<Sunrise />`
  - All icons `15px–16px`, `strokeWidth={1.75}`, color inherited from text/muted ink.

---

## 9. Copy & Microcopy Cleanup + Test Guardrail Matrix

Replace gimmicky AI jargon with dignified, plain employment language:

| Location | Current Copy (AI Jargon) | New Copy (Plain Human) |
| :--- | :--- | :--- |
| `index.html` `<title>` | `HuntGrid — Signal Atelier & Global Opportunity Desk` | `HuntGrid — Global Jobs, Internships & Bursaries` |
| `NavigationShell.tsx` | `Discover Desk` (`01`) | `Jobs` |
| `NavigationShell.tsx` | `Daily Hunt Briefing` (`02`) | `Daily Picks` |
| `NavigationShell.tsx` | `AI Scavenger` (`03`) | `Search Assistant` (short: `Assistant`) |
| `NavigationShell.tsx` | `Application Tracker` (`04`) | `Saved` (page title: `Saved & Applications`) |
| `NavigationShell.tsx` | `CV Vault & Profiles` (`05`) | `Profiles` (page title: `CV & Career Profiles`) |
| `NavigationShell.tsx` | `Source Registry` (`06`) | `Sources` |
| `NavigationShell.tsx` | `AI Control Centre` (`07`) | `AI Settings` |
| `NavigationShell.tsx` | `HUNTGRID // INDEX` / `Signal Atelier` | `HuntGrid` |
| `App.tsx` top strip | `HUNTGRID // SIGNAL DESK 02 · Zero Paywalls · Deterministic & BYOK Intelligence` | `Zero Paywalls · Live public sources · Optional BYOK AI` |
| `App.tsx` `<h1>` | `Global Opportunity Dispatch & <em>Application Intelligence</em>` | `Jobs, internships, and bursaries in one place` |
| `App.tsx` results bar | `DISPATCH INDEX (N ACTIVE)` | `N results` · `Currency: ZAR` |
| `App.tsx` filter drawer | `Precision Control` / `Filter Matrix` | `Filters` |
| `FilterSidebar.tsx` | `Refine Dispatch` | `Filter results` |
| `OpportunityDossierBody.tsx` | `DOSSIER // {title}` | `{title}` |
| `CvVaultView.tsx` | `Candidate Dossier & Multi-CV Vault` | `CV & Career Profiles` |
| `SourceRegistryView.tsx` | `Agent 01 · Global Source Intelligence Scout` | `Live Source Directory` |
| `DailyHuntView.tsx` | `Morning Briefing` / `10-stage swarm pipeline` | `Daily Picks` / `Runs automated source, duplicate, and fit checks` |
| `AiScavengerView.tsx` | `AI Scavenger` | `Search Assistant` |
| `AccountSyncModal.tsx` | `Optional Sync · Always Zero Paywalls` | `Account & Sync · Zero Paywalls` |

### Mandatory Existing Test Assertions (DO NOT BREAK)
Verified directly against [appIntegration.test.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/__tests__/appIntegration.test.tsx) and [uiComponents.test.tsx](file:///C:/Users/mphoj/.gemini/antigravity/scratch/huntgrid/src/__tests__/uiComponents.test.tsx):

- **Exact case-sensitive string:** `Zero Paywalls` must remain rendered in `App`.
- **Forbidden strings:** Must never render `Hunter Pass`, `Pro Career`, `R49/mo`, `R99/mo`, `Unlock`, `Mpho`, `mphokhumalo`.
- **Discover controls:**
  - `aria-label` matching `/Filter by country or remote scope/i`
  - `aria-label` matching `/Search job titles, skills, bursaries, or employers/i`
  - Degraded banner text matching `/never substitutes fake listings/i`
- **OpportunityCard & Dossier Drawer:**
  - Button name matching `/Intelligence & Prep/i` (keep visible label `"Intelligence & Prep"` or set clean `aria-label` — recommended: keep `"Intelligence & Prep"` plain text without `Sparkles`, clean and accurate!)
  - Link `aria-label`: ``Open original listing for ${opp.title}``
  - Tab names matching `/Application Intelligence/i` and `/Your Preparation/i`
  - Evidence tier labels containing `Confirmed`, `Reported`/`Inferred`, and `Unknown`
  - Button name matching `/Draft Cover Note/i`
  - Compensation format: `$15 – $22/hr`, `/≈ R.*\/hr/`, `/annualised/`
- **FilterSidebar:** Contains `All Open`, buttons `/South Africa/i`, `/Germany/i`, `/Remote Worldwide Eligible/i`, select label `/Opportunity Type/i`.
- **TrackerView:** Button `/Export CSV \(1\)/i`, input label `/Filter by Employer, Title, or Note/i`, empty filter text `/No tracked items match this filter/i`.
- **SourceRegistryView:** Contains `LinkedIn`, `Indeed`, and `/Prohibited Scraping/i`.

---

## 10. Implementation Checklist for `@frontend-ui`

1. **`index.html`:** Swap Google Fonts link to `Source Sans 3` + `Source Serif 4`; update `<title>` & `<meta name="description">`.
2. **`src/index.css`:** Replace palette/font/shadow/focus tokens with Section 5 & 6. Convert `.command-spine` / `.atelier-shell` to the light topnav shell (keeping class/compatibility aliases minimal so no broken imports occur). Update buttons, inputs, chips, badges to flat, crisp, subtle-radius styles (`--radius: 6px`, zero offset shadows, zero hover transform jumps).
3. **`src/App.css`:** Restyle header, unified search bar, lens strip, split workbench, flat hairline-divided `.opp-dispatch` rows, underline tabs, drawers, modals, and tables.
4. **`src/components/ui/NavigationShell.tsx`:** Replace dark `01–07` rail with light sticky topnav (`56px`), clean labels, light mobile drawer & light bottom tab bar, zero `Sparkles`.
5. **`src/components/OpportunityCard.tsx`:** Apply 3-line scannable row layout, max 2–3 inline semantic cues, move skill pill tags out of list row, drop `Sparkles`, keep `Intelligence & Prep` accessible label/button & compensation conversion format intact.
6. **`src/components/OpportunityDossierBody.tsx`:** Remove `DOSSIER // `, switch to underline tabs, replace dashed `kv-row` rules with solid hairline `--rule-subtle`, drop `Sparkles`, preserve all test tab names and evidence labels.
7. **`src/App.tsx` + secondary views:** Apply Section 9 copy cleanup (preserving `Zero Paywalls` and all test labels), remove `Sparkles` imports everywhere, confirm `React.lazy()` splits and `AccountSyncModal` styling inherit the new light tokens.
8. **Verify:** Run `npm run test` (Vitest), `npx tsc --noEmit`, `npm run build`, and visually check desktop (`1440px`), tablet (`1024px`), and mobile (`390px`) for `0px` horizontal overflow and AA/AAA readability.
