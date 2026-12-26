import { Bookmark, Check, ExternalLink } from 'lucide-react';
import type {
  CurrencyCode,
  MatchExplanation,
  Opportunity,
  TrackedApplication,
} from '../types';
import { formatCompensationWithConversion } from '../services/currency';

export interface OpportunityCardProps {
  opportunity: Opportunity;
  match?: MatchExplanation;
  targetCurrency: CurrencyCode;
  tracked?: TrackedApplication;
  isHighlighted?: boolean;
  isSelected?: boolean;
  onSelectRow?: (opp: Opportunity) => void;
  onOpenDetail: (opp: Opportunity) => void;
  onSaveToggle: (opp: Opportunity) => void;
}

function formatWorkMode(opp: Opportunity): string {
  switch (opp.workMode) {
    case 'remote-worldwide':
      return 'Work from home (anywhere)';
    case 'remote-country':
      return opp.countryName
        ? `Work from home (${opp.countryName} only)`
        : 'Work from home (one country)';
    case 'remote-region':
      return opp.region
        ? `Work from home (${opp.region})`
        : 'Work from home (regional)';
    case 'hybrid':
      return 'Hybrid';
    case 'onsite':
      return 'In person';
  }
}

function formatLocationLine(opp: Opportunity): string {
  const parts = [opp.city, opp.region, opp.countryName].filter(
    (p): p is string => Boolean(p && p.trim())
  );
  if (parts.length > 0) return parts.join(', ');
  if (opp.remoteEligibility.length > 0) {
    return opp.remoteEligibility.slice(0, 2).join(', ');
  }
  return 'Location not listed';
}

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-ZA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function OpportunityCard({
  opportunity: opp,
  match,
  targetCurrency,
  tracked,
  onSelectRow,
  onOpenDetail,
  onSaveToggle,
}: OpportunityCardProps) {
  const compSummary = formatCompensationWithConversion(opp.compensation, targetCurrency);
  const directUrl = opp.provenance.directApplyUrl || opp.provenance.listingUrl;
  const closingFormatted = formatShortDate(opp.closingAtIso);
  const locationLine = formatLocationLine(opp);

  const handleOpen = () => {
    if (onSelectRow) {
      onSelectRow(opp);
    } else {
      onOpenDetail(opp);
    }
  };

  // Max 2 clear semantic flags alongside Category
  const semanticFlags: Array<{ label: string; cls: string }> = [];
  if (opp.trust.isSuspicious) {
    semanticFlags.push({ label: 'Trust caution', cls: 'badge badge-danger' });
  } else if (opp.trust.isSocialOrUnverifiedSource) {
    semanticFlags.push({ label: 'Unverified source', cls: 'badge badge-amber' });
  }
  if (opp.listingStatus === 'closing-soon' && semanticFlags.length < 2) {
    semanticFlags.push({ label: 'Closing soon', cls: 'badge badge-terracotta' });
  }
  if (opp.disabilityFriendly === true && semanticFlags.length < 2) {
    semanticFlags.push({ label: 'Disability-inclusive', cls: 'badge badge-emerald' });
  }
  if (opp.visaSponsorship === true && semanticFlags.length < 2) {
    semanticFlags.push({ label: 'Visa sponsorship', cls: 'badge badge-info' });
  }

  return (
    <article
      className="opp-row"
      aria-label={`${opp.title} at ${opp.organization}`}
    >
      <div className="opp-row-grid">
        {/* Left Main Classifieds Column */}
        <div className="opp-row-main">
          <button
            type="button"
            className="opp-row-title"
            onClick={handleOpen}
          >
            {opp.title}
          </button>

          <div className="opp-row-meta">
            <span className="opp-row-org">{opp.organization}</span>
            <span aria-hidden="true">·</span>
            <span>{locationLine}</span>
            <span aria-hidden="true">·</span>
            <span>{formatWorkMode(opp)}</span>
          </div>

          {opp.description && <p className="opp-row-desc">{opp.description}</p>}

          <div className="opp-row-pay-line">
            <span className="opp-row-pay">
              {opp.compensation.isDisclosed ? compSummary.originalText : 'Pay not listed'}
              {opp.compensation.isDisclosed && compSummary.convertedText && (
                <span
                  style={{
                    fontWeight: 600,
                    color: 'var(--canopy-mid)',
                    marginLeft: '8px',
                    fontSize: '15px',
                  }}
                  title={compSummary.disclaimer ?? undefined}
                >
                  {compSummary.convertedText}
                  {compSummary.annualisedTargetText
                    ? ` (${compSummary.annualisedTargetText})`
                    : ''}
                </span>
              )}
            </span>

            <span className="badge">{opp.category}</span>
            {semanticFlags.map((flag) => (
              <span key={flag.label} className={flag.cls}>
                {flag.label}
              </span>
            ))}
            <span
              className="tabular"
              style={{ fontSize: '14px', color: 'var(--ink-muted)' }}
            >
              {opp.postedDaysAgo !== null
                ? `Posted ${opp.postedDaysAgo === 0 ? 'today' : `${opp.postedDaysAgo}d ago`}`
                : 'Date not listed'}
              {closingFormatted ? ` · Closes ${closingFormatted}` : ''}
            </span>
          </div>
        </div>

        {/* Right Action Rail */}
        <div className="opp-row-rail">
          {match && (
            <div
              className="match-sky-pill"
              title={`Explainable CV match: ${match.overallScore}%`}
            >
              {match.overallScore}% match
            </div>
          )}

          <div className="opp-row-rail-actions">
            <button
              type="button"
              className="btn-primary"
              aria-label={`Intelligence & Prep for ${opp.title}`}
              onClick={() => onOpenDetail(opp)}
            >
              <span>See Details &amp; Prep</span>
            </button>

            <button
              type="button"
              className={`btn-secondary ${tracked ? 'active-soft' : ''}`}
              style={
                tracked
                  ? {
                      background: 'var(--bg-subtle)',
                      borderColor: 'var(--canopy-mid)',
                      color: 'var(--canopy-deep)',
                    }
                  : undefined
              }
              onClick={() => onSaveToggle(opp)}
            >
              {tracked ? (
                <>
                  <Check size={16} strokeWidth={2} aria-hidden="true" />
                  <span style={{ textTransform: 'capitalize' }}>{tracked.status}</span>
                </>
              ) : (
                <>
                  <Bookmark size={16} strokeWidth={2} aria-hidden="true" />
                  <span>Save</span>
                </>
              )}
            </button>
          </div>

          {directUrl && (
            <a
              href={directUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="opp-row-rail-apply"
              aria-label={`Open original listing for ${opp.title}`}
            >
              <span>Apply directly</span>
              <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
