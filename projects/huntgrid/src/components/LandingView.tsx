import {
  ArrowRight,
  Compass,
  FileText,
  Globe,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { WildernessCanopyBackdrop } from './WildernessCanopyBackdrop';

export interface LandingViewProps {
  totalActiveOpportunities: number;
  onStartSearching: () => void;
  onOpenMyCv: () => void;
  onOpenSources: () => void;
  onOpenAiSettings: () => void;
}

export function LandingView({
  totalActiveOpportunities,
  onStartSearching,
  onOpenMyCv,
  onOpenSources,
  onOpenAiSettings,
}: LandingViewProps) {
  return (
    <div>
      {/* Wilderness Brand Hero */}
      <section className="search-header-band" aria-label="About HuntGrid">
        <WildernessCanopyBackdrop imageSrc="./assets/wilderness-hero.jpg" variant="hero" />

        <div className="search-header-inner" style={{ paddingBottom: '36px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img
              src="./favicon.svg"
              alt="HuntGrid brand mark"
              width={44}
              height={44}
              style={{ borderRadius: '12px', display: 'block', flexShrink: 0 }}
            />
            <span
              style={{
                fontSize: '13.5px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#76FFCA',
              }}
            >
              Opportunities for Everyone · 100% Free
            </span>
          </div>

          <h1 className="page-title-serif" style={{ maxWidth: '22ch' }}>
            Find real jobs, internships, and bursaries — without paywalls or guesswork.
          </h1>

          <p
            style={{
              fontSize: '16.5px',
              lineHeight: 1.6,
              color: '#d9ece5',
              maxWidth: '64ch',
            }}
          >
            HuntGrid brings together live public opportunities across 7 countries and remote
            worldwide — built for everyday careers in healthcare, admin, retail, finance, trades,
            teaching, driving, hospitality, bursaries, and tech. Search immediately with zero
            sign-up required.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '6px' }}>
            <button
              type="button"
              className="search-seam-submit"
              style={{ borderRadius: 'var(--radius)', padding: '12px 22px' }}
              onClick={onStartSearching}
            >
              <Search size={17} aria-hidden="true" />
              <span>
                Start Searching
                {totalActiveOpportunities > 0 ? ` (${totalActiveOpportunities} live)` : ''}
              </span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="btn-secondary"
              style={{
                background: 'rgba(255,255,255,0.1)',
                color: '#f4f7f5',
                borderColor: 'rgba(255,255,255,0.28)',
              }}
              onClick={onOpenMyCv}
            >
              <FileText size={16} aria-hidden="true" />
              <span>Upload My CV Privately</span>
            </button>
          </div>
        </div>
      </section>

      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* 3-Step Plain-English Walkthrough */}
        <section aria-label="How HuntGrid works">
          <div style={{ marginBottom: '14px' }}>
            <div className="editorial-kicker">How It Works</div>
            <h2 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--ink)' }}>
              Three simple steps from search to application
            </h2>
          </div>

          <div className="grid-3">
            <article className="sheet">
              <div className="landing-step-badge">1</div>
              <h3 style={{ fontSize: '17.5px', fontWeight: 700, marginBottom: '6px' }}>
                Search real public listings
              </h3>
              <p style={{ fontSize: '14.5px', color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                Filter by country, category, or remote eligibility. HuntGrid never labels a
                country-locked remote role as &ldquo;Worldwide&rdquo; and never substitutes fake
                listings when a feed is offline.
              </p>
            </article>

            <article className="sheet">
              <div className="landing-step-badge">2</div>
              <h3 style={{ fontSize: '17.5px', fontWeight: 700, marginBottom: '6px' }}>
                Match your CV privately
              </h3>
              <p style={{ fontSize: '14.5px', color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                Upload a PDF, Word, or text CV under <strong>My CV</strong>. Reading happens right
                inside your browser, asks for your approval first, and never uploads your document
                to a HuntGrid server.
              </p>
            </article>

            <article className="sheet">
              <div className="landing-step-badge">3</div>
              <h3 style={{ fontSize: '17.5px', fontWeight: 700, marginBottom: '6px' }}>
                Apply prepared, on your terms
              </h3>
              <p style={{ fontSize: '14.5px', color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                Open any listing to see the verified employer link, application system (ATS),
                document checklist, and match breakdown — separating confirmed facts from unknowns.
              </p>
            </article>
          </div>
        </section>

        {/* Built for Everyone + Trust Guarantees */}
        <section className="grid-2" aria-label="Who HuntGrid serves and trust guarantees">
          <article className="sheet">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
              <Users size={18} color="var(--canopy-mid)" aria-hidden="true" />
              <h2 style={{ fontSize: '19px', fontWeight: 700 }}>Built for every career path</h2>
            </div>
            <p style={{ fontSize: '14.5px', color: 'var(--ink-secondary)', lineHeight: 1.6, marginBottom: '12px' }}>
              Whether you are looking for your first job, a university bursary, a skilled trade,
              hospitality or healthcare work, customer care, accounting, or international remote
              employment, HuntGrid keeps ordinary search fast and free.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {[
                'South Africa (ZA)',
                'United Kingdom (GB)',
                'United States (US)',
                'Canada (CA)',
                'Germany (DE)',
                'Australia (AU)',
                'Netherlands (NL)',
                'Remote Worldwide',
              ].map((market) => (
                <span key={market} className="badge">
                  <Globe size={11} aria-hidden="true" />
                  <span>{market}</span>
                </span>
              ))}
            </div>
          </article>

          <article className="sheet">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
              <ShieldCheck size={18} color="var(--canopy-mid)" aria-hidden="true" />
              <h2 style={{ fontSize: '19px', fontWeight: 700 }}>Honest &amp; privacy-first by design</h2>
            </div>
            <ul
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontSize: '14.5px',
                color: 'var(--ink-secondary)',
                paddingLeft: '18px',
                margin: 0,
              }}
            >
              <li>
                <strong>Zero paywalls:</strong> All 7 countries, CV parsing, and application
                tracking are free.
              </li>
              <li>
                <strong>Zero unauthorized scraping:</strong> Restricted platforms (LinkedIn,
                Indeed, Facebook, PNet) are never scraped — you can paste any job link manually.
              </li>
              <li>
                <strong>Optional AI (bring your own key):</strong> Ordinary search, filters, CV
                reading, and tracking work completely free with zero AI keys. If you connect your
                own Gemini, OpenAI, or OpenRouter key, AI adds:
                <ul style={{ marginTop: '6px', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li>Smarter plain-language search for complex requests (e.g. licences, shifts, relocation).</li>
                  <li>Deeper CV-to-job gap advice and transferable-skill suggestions.</li>
                  <li>Editable cover-note drafts grounded in your real CV (never sent without your approval).</li>
                  <li>Plain-English preparation checklists summarized from long job descriptions.</li>
                </ul>
              </li>
            </ul>
          </article>
        </section>

        {/* Bottom Quick Actions */}
        <section
          className="sheet"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Compass size={20} color="var(--canopy-mid)" aria-hidden="true" />
            <div>
              <div style={{ fontWeight: 700, fontSize: '16px' }}>Ready to explore open roles?</div>
              <div style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
                Browse live listings immediately, or inspect every connected source.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="button" className="btn-primary" onClick={onStartSearching}>
              <Search size={15} aria-hidden="true" />
              <span>Browse Open Jobs</span>
            </button>
            <button type="button" className="btn-secondary" onClick={onOpenSources}>
              <Lock size={15} aria-hidden="true" />
              <span>Inspect Live Sources</span>
            </button>
            <button type="button" className="btn-ghost" onClick={onOpenAiSettings}>
              <KeyRound size={15} aria-hidden="true" />
              <span>Optional AI Keys</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
