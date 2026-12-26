import { Accessibility, Globe, Info, Plane, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  COUNTRIES,
  REMOTE_ELIGIBILITY_OPTIONS,
  getCountryConfig,
} from '../config/countries';
import type {
  CurrencyCode,
  ExperienceLevel,
  FilterState,
  OpportunityCategory,
  SourceRegistryEntry,
  WorkMode,
} from '../types';

export interface ActiveSourceOption {
  id: string;
  name: string;
  count: number;
}

export interface FilterSidebarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  onReset: () => void;
  sources: SourceRegistryEntry[];
  activeSourceOptions?: ActiveSourceOption[];
}

const CATEGORIES: Array<OpportunityCategory | 'All'> = [
  'All',
  'Job',
  'Bursary',
  'Scholarship',
  'Internship',
  'Learnership',
  'Freelance',
  'Graduate Programme',
];

const EXPERIENCE_LEVELS: Array<{ value: ExperienceLevel | 'All'; label: string }> = [
  { value: 'All', label: 'All Levels' },
  { value: 'student-nqf-6-7', label: 'Student / NQF 6–7' },
  { value: 'graduate-entry', label: 'Graduate / Entry' },
  { value: 'junior-1-2', label: 'Junior (1–2 yrs)' },
  { value: 'mid-3-plus', label: 'Mid-Level (3+ yrs)' },
  { value: 'senior-lead', label: 'Senior / Lead' },
  { value: 'unknown', label: 'Unspecified Level' },
];

const CURRENCIES: CurrencyCode[] = ['ZAR', 'USD', 'GBP', 'EUR', 'CAD', 'AUD'];

export function FilterSidebar({
  filters,
  onChange,
  onReset,
  sources,
  activeSourceOptions,
}: FilterSidebarProps) {
  const activeCountry =
    filters.country !== 'All' && filters.country !== 'REMOTE_WORLDWIDE'
      ? getCountryConfig(filters.country)
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingBottom: '8px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            fontWeight: 600,
            fontSize: '14px',
          }}
        >
          <SlidersHorizontal size={15} strokeWidth={1.75} color="var(--accent)" aria-hidden="true" />
          <span>Filter results</span>
        </span>
        <button type="button" className="btn-ghost" onClick={onReset}>
          <RotateCcw size={12} aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Country & Remote Worldwide Eligibility */}
      <div>
        <div className="field-label">
          <span>Country &amp; Remote Scope</span>
          <span className="mono">All Open</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <button
            type="button"
            className={`chip ${filters.country === 'All' ? 'active' : ''}`}
            style={{ justifyContent: 'flex-start', borderRadius: 'var(--radius-sm)' }}
            onClick={() => onChange({ ...filters, country: 'All', region: 'All' })}
          >
            <Globe size={13} aria-hidden="true" />
            <span>All Countries &amp; Remote</span>
          </button>
          <button
            type="button"
            className={`chip ${filters.country === 'REMOTE_WORLDWIDE' ? 'active' : ''}`}
            style={{ justifyContent: 'flex-start', borderRadius: 'var(--radius-sm)' }}
            onClick={() =>
              onChange({
                ...filters,
                country: 'REMOTE_WORLDWIDE',
                region: 'All',
              })
            }
          >
            <Globe size={13} aria-hidden="true" />
            <span>Remote Worldwide Eligible</span>
          </button>
          {COUNTRIES.map((c) => (
            <button
              key={c.code}
              type="button"
              className={`chip ${filters.country === c.code ? 'active' : ''}`}
              style={{ justifyContent: 'space-between', borderRadius: 'var(--radius-sm)' }}
              onClick={() => onChange({ ...filters, country: c.code, region: 'All' })}
            >
              <span>
                {c.flag} {c.name}
              </span>
              <span className="mono" style={{ fontSize: '10.5px', opacity: 0.85 }}>
                {c.currency}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Regional Division (when country selected) */}
      {activeCountry && (
        <div>
          <label htmlFor="filter-region" className="field-label">
            <span>{activeCountry.divisionType}</span>
            <span className="mono">{activeCountry.qualificationFramework.code}</span>
          </label>
          <select
            id="filter-region"
            className="select-control"
            value={filters.region}
            onChange={(e) => onChange({ ...filters, region: e.target.value })}
          >
            <option value="All">All {activeCountry.divisionType}s in {activeCountry.name}</option>
            {activeCountry.divisions.map((div) => (
              <option key={div} value={div}>
                {div}
              </option>
            ))}
          </select>
          <p
            style={{
              marginTop: '6px',
              fontSize: '11.5px',
              color: 'var(--ink-muted)',
              display: 'flex',
              gap: '5px',
              alignItems: 'flex-start',
            }}
          >
            <Info size={12} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
            <span>{activeCountry.workAuthorisation.summary}</span>
          </p>
        </div>
      )}

      {/* Opportunity Category */}
      <div>
        <label htmlFor="filter-category" className="field-label">
          <span>Opportunity Type</span>
        </label>
        <select
          id="filter-category"
          className="select-control"
          value={filters.category}
          onChange={(e) =>
            onChange({
              ...filters,
              category: e.target.value as OpportunityCategory | 'All',
            })
          }
        >
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat === 'All' ? 'All Categories' : cat}
            </option>
          ))}
        </select>
      </div>

      {/* Work Mode */}
      <div>
        <label htmlFor="filter-workmode" className="field-label">
          <span>Remote &amp; Attendance Mode</span>
        </label>
        <select
          id="filter-workmode"
          className="select-control"
          value={filters.workMode}
          onChange={(e) =>
            onChange({
              ...filters,
              workMode: e.target.value as WorkMode | 'All',
            })
          }
        >
          {REMOTE_ELIGIBILITY_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id === 'all' ? 'All' : opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Experience / Qualification Level */}
      <div>
        <label htmlFor="filter-level" className="field-label">
          <span>Experience / Qualification</span>
        </label>
        <select
          id="filter-level"
          className="select-control"
          value={filters.experienceLevel}
          onChange={(e) =>
            onChange({
              ...filters,
              experienceLevel: e.target.value as ExperienceLevel | 'All',
            })
          }
        >
          {EXPERIENCE_LEVELS.map((lvl) => (
            <option key={lvl.value} value={lvl.value}>
              {lvl.label}
            </option>
          ))}
        </select>
      </div>

      {/* Source Filter */}
      <div>
        <label htmlFor="filter-source" className="field-label">
          <span>Source Feed</span>
        </label>
        <select
          id="filter-source"
          className="select-control"
          value={filters.sourceId}
          onChange={(e) => onChange({ ...filters, sourceId: e.target.value })}
        >
          <option value="All">All Live &amp; Saved Sources</option>
          {activeSourceOptions && activeSourceOptions.length > 0
            ? activeSourceOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.count})
                </option>
              ))
            : sources
                .filter(
                  (s) =>
                    s.accessStatus === 'live-api' ||
                    s.accessStatus === 'live-ats-board' ||
                    s.accessStatus === 'awaiting-credentials' ||
                    s.accessStatus === 'rss-or-directory' ||
                    s.accessStatus === 'user-submitted'
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
        </select>
      </div>

      {/* Currency & Compensation Target */}
      <div>
        <div className="field-label">
          <span>Display Currency</span>
          <span className="mono">{filters.targetCurrency}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}>
          {CURRENCIES.map((cur) => (
            <button
              key={cur}
              type="button"
              className={`chip mono ${filters.targetCurrency === cur ? 'active' : ''}`}
              onClick={() => onChange({ ...filters, targetCurrency: cur })}
            >
              {cur}
            </button>
          ))}
        </div>

        <label htmlFor="filter-min-comp" className="field-label">
          <span>Min Annualised ({filters.targetCurrency})</span>
          <span className="mono">
            {filters.minAnnualCompensationTarget === 0
              ? 'Any'
              : `${filters.minAnnualCompensationTarget.toLocaleString()}+`}
          </span>
        </label>
        <input
          id="filter-min-comp"
          type="range"
          min={0}
          max={1200000}
          step={50000}
          value={filters.minAnnualCompensationTarget}
          onChange={(e) =>
            onChange({
              ...filters,
              minAnnualCompensationTarget: Number(e.target.value),
            })
          }
          style={{ width: '100%', accentColor: 'var(--emerald)' }}
        />
      </div>

      {/* Explicit Attribute Toggles */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <span className="field-label" style={{ marginBottom: 0 }}>
          <span>Explicit Vacancy Signals</span>
        </span>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
            background: 'var(--bg-tint)',
            fontSize: '12.5px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Accessibility size={14} color="var(--emerald)" aria-hidden="true" />
            <span>Disability-Inclusive Stated</span>
          </span>
          <input
            type="checkbox"
            checked={filters.disabilityFriendlyOnly}
            onChange={(e) =>
              onChange({ ...filters, disabilityFriendlyOnly: e.target.checked })
            }
            style={{ accentColor: 'var(--emerald)' }}
          />
        </label>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
            background: 'var(--bg-tint)',
            fontSize: '12.5px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Plane size={14} color="var(--info-ink)" aria-hidden="true" />
            <span>Visa Sponsorship Stated</span>
          </span>
          <input
            type="checkbox"
            checked={filters.visaSponsorshipOnly}
            onChange={(e) =>
              onChange({ ...filters, visaSponsorshipOnly: e.target.checked })
            }
            style={{ accentColor: 'var(--emerald)' }}
          />
        </label>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
            background: 'var(--bg-tint)',
            fontSize: '12.5px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <span>Hide Expired / Unavailable</span>
          <input
            type="checkbox"
            checked={filters.hideExpiredAndUnavailable}
            onChange={(e) =>
              onChange({ ...filters, hideExpiredAndUnavailable: e.target.checked })
            }
            style={{ accentColor: 'var(--emerald)' }}
          />
        </label>
      </div>
    </div>
  );
}
