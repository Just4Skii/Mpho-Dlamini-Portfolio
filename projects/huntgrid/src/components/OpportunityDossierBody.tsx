import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileCheck2,
  FileText,
  HelpCircle,
  Maximize2,
  PenLine,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  buildCoverLetterAiPrompt,
  runApplicationIntelligenceSummaryTask,
  runCoverLetterTask,
} from '../services/byokRouter';
import { formatCompensationWithConversion } from '../services/currency';
import { buildApplicationIntelligence } from '../swarm/applicationIntelligence';
import { computeExplainableMatch } from '../swarm/matching';
import type {
  AiControlCenterState,
  ApplicationStatus,
  CareerProfile,
  CurrencyCode,
  Opportunity,
  TrackedApplication,
} from '../types';
import { EvidenceBadge, LifecycleBadge, Sheet } from './ui/EditorialPrimitives';
import { isCareerProfileConfigured } from '../utils/profileHelpers';
import { WildernessCanopyBackdrop } from './WildernessCanopyBackdrop';

export interface OpportunityDossierBodyProps {
  opportunity: Opportunity;
  profile: CareerProfile;
  targetCurrency: CurrencyCode;
  aiState: AiControlCenterState;
  onUpdateAiState: (next: AiControlCenterState) => void;
  trackedEntry?: TrackedApplication;
  onUpsertTracked: (entry: TrackedApplication) => void;
  isInlineInspector?: boolean;
  onExpandModal?: () => void;
  onClose?: () => void;
}

type DrawerTab = 'opportunity' | 'intelligence' | 'preparation';

function formatReadableWorkMode(opp: Opportunity): string {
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

function isNamedAtsVendor(vendor: string): boolean {
  return Boolean(vendor && vendor !== 'JobBoardRedirect' && vendor !== 'Unknown');
}

export function OpportunityDossierBody({
  opportunity: opp,
  profile,
  targetCurrency,
  aiState,
  onUpdateAiState,
  trackedEntry,
  onUpsertTracked,
  isInlineInspector = false,
  onExpandModal,
  onClose,
}: OpportunityDossierBodyProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('opportunity');
  const [checkedDocs, setCheckedDocs] = useState<Record<string, boolean>>({});
  const [coverNote, setCoverNote] = useState(trackedEntry?.tailoredCoverNote ?? '');
  const [coverApproved, setCoverApproved] = useState(
    trackedEntry?.coverNoteApproved ?? false
  );
  const [generatingCover, setGeneratingCover] = useState(false);
  const [coverNotice, setCoverNotice] = useState<string | null>(null);
  const [pendingCoverPreview, setPendingCoverPreview] = useState<string | null>(null);
  const [intelSummary, setIntelSummary] = useState<string | null>(null);
  const [generatingIntel, setGeneratingIntel] = useState(false);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const match = useMemo(
    () => computeExplainableMatch(opp, profile),
    [opp, profile]
  );
  const intel = useMemo(
    () => buildApplicationIntelligence(opp, profile),
    [opp, profile]
  );
  const compSummary = useMemo(
    () => formatCompensationWithConversion(opp.compensation, targetCurrency),
    [opp.compensation, targetCurrency]
  );

  const directUrl = opp.provenance.directApplyUrl || opp.provenance.listingUrl;

  const saveTrackedStatus = (
    status: ApplicationStatus,
    nextNote = coverNote,
    nextApproved = coverApproved
  ) => {
    const nowIso = new Date().toISOString();
    onUpsertTracked({
      opportunityId: opp.id,
      opportunitySnapshot: {
        title: opp.title,
        organization: opp.organization,
        listingUrl: directUrl,
        category: opp.category,
        countryName: opp.countryName,
        closingAtIso: opp.closingAtIso,
        sourceName: opp.provenance.sourceName,
      },
      status,
      profileId: profile.id,
      cvFileName: profile.cvFileName || null,
      notes: trackedEntry?.notes ?? '',
      followUpDateIso: trackedEntry?.followUpDateIso ?? null,
      tailoredCoverNote: nextNote,
      coverNoteApproved: nextApproved,
      appliedAtIso:
        status === 'applied'
          ? trackedEntry?.appliedAtIso ?? nowIso
          : trackedEntry?.appliedAtIso ?? null,
      updatedAtIso: nowIso,
    });
  };

  const coverAssignment = aiState.assignments['cover-letter'];
  const hasLiveCoverKey =
    coverAssignment.enabled &&
    aiState.keys[coverAssignment.provider].apiKey.trim().length >= 8;

  const executeCoverNoteDraft = async () => {
    setPendingCoverPreview(null);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setGeneratingCover(true);
    setCoverNotice(null);

    try {
      const res = await runCoverLetterTask({
        opportunity: opp,
        profile,
        match,
        state: aiState,
        signal: controller.signal,
        onStateChange: onUpdateAiState,
      });
      setCoverNote(res.data);
      setCoverApproved(false);
      setCoverNotice(
        res.notification ??
          `Drafted via ${res.providerUsed} (${res.modelUsed}). Review and approve before copying.`
      );
      saveTrackedStatus(trackedEntry?.status ?? 'preparing', res.data, false);
    } finally {
      setGeneratingCover(false);
    }
  };

  const handleGenerateCoverNote = async () => {
    if (hasLiveCoverKey) {
      setPendingCoverPreview(buildCoverLetterAiPrompt({ opportunity: opp, profile, match }));
      return;
    }
    await executeCoverNoteDraft();
  };

  const handleSynthesiseIntel = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setGeneratingIntel(true);
    try {
      const res = await runApplicationIntelligenceSummaryTask({
        opportunity: opp,
        report: intel,
        state: aiState,
        signal: controller.signal,
        onStateChange: onUpdateAiState,
      });
      setIntelSummary(
        `${res.data}${res.notification ? `\n\nNote: ${res.notification}` : ''}`
      );
    } finally {
      setGeneratingIntel(false);
    }
  };

  const handleCopyCover = async () => {
    if (!coverNote) return;
    await navigator.clipboard.writeText(coverNote);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
      <div className="drawer-header">
        <WildernessCanopyBackdrop imageSrc="./assets/wilderness-ridge.jpg" variant="header" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
            {isCareerProfileConfigured(profile) && (
              <span className="badge badge-emerald tabular">
                {match.overallScore}% CV match
              </span>
            )}
            <span className="badge">{opp.category}</span>
            <LifecycleBadge status={opp.listingStatus} />
          </div>
          <h2
            className="serif-heading"
            style={{ fontSize: isInlineInspector ? '22px' : '24px', fontWeight: 600 }}
          >
            {opp.title}
          </h2>
          <p style={{ fontSize: '15px', color: 'var(--ink-secondary)', marginTop: '4px' }}>
            <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{opp.organization}</strong>
            {' · '}
            {opp.city ? `${opp.city}, ` : ''}
            {opp.countryName ?? 'Remote / Multi-region'} · {formatReadableWorkMode(opp)}
          </p>
          <div style={{ marginTop: '14px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <a
              href={directUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-dew"
              style={{ textDecoration: 'none' }}
            >
              <span>Apply on Company Website</span>
              <ExternalLink size={17} strokeWidth={2} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          {isInlineInspector && onExpandModal && (
            <button
              type="button"
              className="btn-secondary"
              aria-label="Expand full details"
              onClick={onExpandModal}
            >
              <Maximize2 size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Expand</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              className="btn-secondary"
              aria-label="Close opportunity details"
              onClick={onClose}
            >
              <X size={16} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {/* Calm Underline Tabs */}
      <div className="drawer-tabs" role="tablist" aria-label="Opportunity details sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'opportunity'}
          className={`underline-tab ${activeTab === 'opportunity' ? 'active' : ''}`}
          onClick={() => setActiveTab('opportunity')}
        >
          1. Opportunity
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'intelligence'}
          className={`underline-tab ${activeTab === 'intelligence' ? 'active' : ''}`}
          onClick={() => setActiveTab('intelligence')}
        >
          2. Application Intelligence
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'preparation'}
          className={`underline-tab ${activeTab === 'preparation' ? 'active' : ''}`}
          onClick={() => setActiveTab('preparation')}
        >
          3. Your Preparation
        </button>
      </div>

      {/* Scrollable Reading Pane */}
      <div className="drawer-body">
        {activeTab === 'opportunity' && (
          <div className="drawer-tab-panel">
            <Sheet>
              <div className="editorial-kicker">Verified listing details</div>
              <div className="kv-row">
                <span>Pay</span>
                <strong className="tabular">
                  {opp.compensation.isDisclosed ? compSummary.originalText : 'Pay not listed'}
                </strong>
              </div>
              {compSummary.convertedText && (
                <div className="kv-row">
                  <span>Approx. {targetCurrency} equivalent</span>
                  <span className="tabular" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                    {compSummary.convertedText}
                    {compSummary.annualisedTargetText
                      ? ` (${compSummary.annualisedTargetText})`
                      : ''}
                  </span>
                </div>
              )}
              <div className="kv-row">
                <span>Posted / Closing</span>
                <span className="tabular">
                  {opp.postedAtIso ? opp.postedAtIso.slice(0, 10) : 'Undisclosed'} to{' '}
                  {opp.closingAtIso ? opp.closingAtIso.slice(0, 10) : 'Undisclosed'}
                </span>
              </div>
              <div className="kv-row">
                <span>Disability inclusion</span>
                <span>
                  {opp.disabilityFriendly === true
                    ? 'Explicitly stated'
                    : opp.disabilityFriendly === false
                    ? 'Explicitly excluded'
                    : 'Unknown (not stated)'}
                </span>
              </div>
              <div className="kv-row">
                <span>Visa sponsorship</span>
                <span>
                  {opp.visaSponsorship === true
                    ? 'Explicitly stated'
                    : opp.visaSponsorship === false
                    ? 'Explicitly not offered'
                    : 'Unknown (not stated)'}
                </span>
              </div>
              <div className="kv-row">
                <span>Source attribution</span>
                <span>{opp.provenance.attributionLabel}</span>
              </div>
            </Sheet>

            {compSummary.disclaimer && (
              <p style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                {compSummary.disclaimer}
              </p>
            )}

            <Sheet>
              <h3 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '10px' }}>
                About this role
              </h3>
              <p
                style={{
                  fontSize: '15.5px',
                  color: 'var(--ink-secondary)',
                  whiteSpace: 'pre-line',
                  marginBottom: '14px',
                  maxWidth: '68ch',
                  lineHeight: 1.65,
                }}
              >
                {opp.description || 'No description was provided on this listing.'}
              </p>

              {opp.requiredSkills.length > 0 && (
                <div style={{ marginBottom: '12px' }}>
                  <div className="field-label">Skills mentioned</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {opp.requiredSkills.map((sk) => {
                      const matched = match.matchedSkills.includes(sk);
                      return (
                        <span
                          key={sk}
                          className={`badge ${matched ? 'badge-emerald' : ''}`}
                        >
                          {sk}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {opp.highlights.length > 0 && (
                <div>
                  <div className="field-label">Highlights</div>
                  <ul
                    style={{
                      paddingLeft: '18px',
                      fontSize: '13.5px',
                      color: 'var(--ink-secondary)',
                      maxWidth: '66ch',
                    }}
                  >
                    {opp.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Sheet>

            <Sheet subtle>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '6px',
                }}
              >
                <strong style={{ fontSize: '13.5px' }}>
                  Source trust &amp; verification
                </strong>
                <span
                  className={`badge tabular ${
                    opp.trust.isSuspicious
                      ? 'badge-danger'
                      : opp.trust.isSocialOrUnverifiedSource
                      ? 'badge-amber'
                      : 'badge-emerald'
                  }`}
                >
                  {opp.trust.tier} · {opp.trust.score}/100
                </span>
              </div>
              {opp.trust.signals.map((s) => (
                <div key={s} style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  ✓ {s}
                </div>
              ))}
              {opp.trust.warnings.map((w) => (
                <div
                  key={w}
                  style={{
                    fontSize: '13px',
                    color: 'var(--warn-ink)',
                    marginTop: '4px',
                    display: 'flex',
                    gap: '5px',
                  }}
                >
                  <AlertTriangle size={14} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{w}</span>
                </div>
              ))}
            </Sheet>
          </div>
        )}

        {activeTab === 'intelligence' && (
          <div className="drawer-tab-panel">
            <Sheet>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                  marginBottom: '10px',
                }}
              >
                <div>
                  <div className="editorial-kicker">Where you apply &amp; what we verified</div>
                  <h3 style={{ fontSize: '18px', fontWeight: 600 }}>
                    {isNamedAtsVendor(intel.ats.vendor)
                      ? `Application portal: ${intel.ats.vendor}`
                      : 'Applies on the company or job board website'}
                  </h3>
                  <p style={{ fontSize: '15px', color: 'var(--ink-secondary)', marginTop: '4px', maxWidth: '64ch' }}>
                    {intel.ats.confidenceNote}
                  </p>
                </div>
                <EvidenceBadge tier={intel.ats.evidenceLevel} />
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={generatingIntel}
                  onClick={() => void handleSynthesiseIntel()}
                >
                  <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {generatingIntel
                      ? 'Summarizing...'
                      : 'Summarize prep brief (BYOK / local)'}
                  </span>
                </button>
              </div>

              {intelSummary && (
                <div
                  style={{
                    marginTop: '10px',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--rule)',
                    fontSize: '13.5px',
                    whiteSpace: 'pre-line',
                    maxWidth: '66ch',
                  }}
                >
                  {intelSummary}
                </div>
              )}
            </Sheet>

            <Sheet>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  marginBottom: '10px',
                }}
              >
                <ShieldCheck size={16} strokeWidth={1.75} color="var(--accent)" aria-hidden="true" />
                <h4 style={{ fontSize: '14px' }}>Confirmed facts</h4>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {intel.confirmedFacts.map((fact, idx) => (
                  <div
                    key={`${fact.label}-${idx}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '10px',
                      paddingBottom: '8px',
                      borderBottom: '1px solid var(--rule-subtle)',
                    }}
                  >
                    <div style={{ fontSize: '13.5px' }}>
                      <strong>{fact.label}:</strong> {fact.detail}
                    </div>
                    <EvidenceBadge tier={fact.evidenceLevel} compact />
                  </div>
                ))}
              </div>
            </Sheet>

            <Sheet>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  marginBottom: '10px',
                }}
              >
                <AlertTriangle size={16} strokeWidth={1.75} color="var(--warn-ink)" aria-hidden="true" />
                <h4 style={{ fontSize: '14px' }}>
                  Employer context &amp; reported patterns (non-authoritative)
                </h4>
              </div>
              {intel.reportedPatterns.length === 0 ? (
                <p style={{ fontSize: '13px', color: 'var(--ink-muted)' }}>
                  No additional ATS or employer patterns reported for this domain.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {intel.reportedPatterns.map((item, idx) => (
                    <div
                      key={`${item.label}-${idx}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '10px',
                        paddingBottom: '8px',
                        borderBottom: '1px solid var(--rule-subtle)',
                      }}
                    >
                      <div style={{ fontSize: '13.5px' }}>
                        <strong>{item.label}:</strong> {item.detail}
                      </div>
                      <EvidenceBadge tier={item.evidenceLevel} compact />
                    </div>
                  ))}
                </div>
              )}
            </Sheet>

            <Sheet subtle>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  marginBottom: '8px',
                }}
              >
                <HelpCircle size={16} strokeWidth={1.75} color="var(--ink-muted)" aria-hidden="true" />
                <h4 style={{ fontSize: '14px' }}>Explicitly unknown (never fabricated)</h4>
              </div>
              <ul
                style={{
                  paddingLeft: '18px',
                  fontSize: '13px',
                  color: 'var(--ink-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  maxWidth: '66ch',
                }}
              >
                {intel.unknowns.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </Sheet>
          </div>
        )}

        {activeTab === 'preparation' && (
          <div className="drawer-tab-panel">
            <Sheet>
              {isCareerProfileConfigured(profile) ? (
                <>
                  <div style={{ marginBottom: '10px' }}>
                    <div className="editorial-kicker">Matched against active profile</div>
                    <h3 style={{ fontSize: '17px', fontWeight: 600 }}>
                      {profile.label} — {match.overallScore}% match
                    </h3>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    {match.dimensions.map((dim) => (
                      <div
                        key={dim.name}
                        style={{
                          padding: '9px 11px',
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--rule-subtle)',
                          background: 'var(--bg-canvas)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '13px',
                            fontWeight: 600,
                          }}
                        >
                          <span>{dim.label}</span>
                          <span className="tabular">
                            {dim.score}% ({dim.status})
                          </span>
                        </div>
                        <div style={{ fontSize: '12.5px', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                          {dim.explanation}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div>
                  <div className="editorial-kicker">Personal match score</div>
                  <h3 style={{ fontSize: '17px', fontWeight: 600, marginBottom: '6px' }}>
                    Add a CV or skills to see your match score
                  </h3>
                  <p style={{ fontSize: '13.5px', color: 'var(--ink-secondary)', margin: 0 }}>
                    No CV or skills are saved yet on your active profile. Upload a PDF or Word CV under{' '}
                    <strong>My CV</strong> to see how your experience lines up with this role.
                  </p>
                </div>
              )}
            </Sheet>

            <Sheet>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  marginBottom: '10px',
                }}
              >
                <ClipboardCheck size={16} strokeWidth={1.75} color="var(--accent)" aria-hidden="true" />
                <h4 style={{ fontSize: '14px' }}>Document checklist</h4>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {intel.documentChecklist.map((doc) => (
                  <label
                    key={doc.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '9px 11px',
                      borderRadius: 'var(--radius)',
                      border: '1px solid var(--rule)',
                      background: 'var(--bg-surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(checkedDocs[doc.id])}
                        onChange={(e) =>
                          setCheckedDocs((prev) => ({
                            ...prev,
                            [doc.id]: e.target.checked,
                          }))
                        }
                        style={{ marginTop: '3px', accentColor: 'var(--accent)' }}
                      />
                      <span>
                        <strong style={{ fontSize: '13.5px' }}>{doc.label}</strong>
                        <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                          {doc.note}
                        </div>
                      </span>
                    </span>
                    <EvidenceBadge tier={doc.evidenceLevel} compact />
                  </label>
                ))}
              </div>
            </Sheet>

            <Sheet>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                <div>
                  <h4 style={{ fontSize: '14px' }}>
                    Tailored cover note (human-approved, never auto-submitted)
                  </h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                    Uses your configured BYOK provider or a deterministic local template.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {coverNote && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleCopyCover()}
                    >
                      <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={generatingCover}
                    onClick={() => void handleGenerateCoverNote()}
                  >
                    <PenLine size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>{generatingCover ? 'Drafting...' : 'Draft Cover Note'}</span>
                  </button>
                </div>
              </div>

              {pendingCoverPreview && (
                <div
                  role="region"
                  aria-label="Review data before sending to AI"
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--radius)',
                    border: '1.5px solid var(--border-strong)',
                    background: 'var(--bg-tint)',
                    marginBottom: '10px',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '13px', marginBottom: '4px' }}>
                    Review what will be sent to {coverAssignment.provider} ({coverAssignment.model})
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--ink-secondary)', marginBottom: '8px' }}>
                    Emails, phone numbers, ID numbers, and street addresses have been stripped automatically.
                  </p>
                  <pre
                    style={{
                      whiteSpace: 'pre-wrap',
                      fontSize: '12px',
                      maxHeight: '160px',
                      overflowY: 'auto',
                      padding: '8px',
                      borderRadius: 'var(--radius-sm)',
                      background: '#ffffff',
                      border: '1px solid var(--rule)',
                      marginBottom: '8px',
                    }}
                  >
                    {pendingCoverPreview}
                  </pre>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setPendingCoverPreview(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void executeCoverNoteDraft()}
                    >
                      Confirm &amp; Send to AI
                    </button>
                  </div>
                </div>
              )}

              {coverNotice && (
                <div
                  style={{
                    fontSize: '12.5px',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--rule)',
                    color: 'var(--ink-secondary)',
                    marginBottom: '8px',
                  }}
                >
                  {coverNotice}
                </div>
              )}

              <textarea
                aria-label="Tailored cover note draft"
                rows={6}
                className="textarea-control"
                placeholder="Click 'Draft Cover Note' to generate a CV-grounded note for human review..."
                value={coverNote}
                onChange={(e) => {
                  setCoverNote(e.target.value);
                  setCoverApproved(false);
                }}
              />

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginTop: '9px',
                  fontSize: '13px',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={coverApproved}
                  disabled={!coverNote.trim()}
                  onChange={(e) => {
                    const nextApproved = e.target.checked;
                    setCoverApproved(nextApproved);
                    saveTrackedStatus(
                      trackedEntry?.status ?? 'ready-to-apply',
                      coverNote,
                      nextApproved
                    );
                  }}
                  style={{ accentColor: 'var(--accent)' }}
                />
                <FileCheck2 size={15} strokeWidth={1.75} color="var(--accent)" aria-hidden="true" />
                <span>I have reviewed and approved this cover note for manual submission</span>
              </label>
            </Sheet>

            <Sheet subtle>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '4px' }}>
                <ShieldAlert size={15} strokeWidth={1.75} color="var(--closing-ink)" aria-hidden="true" />
                <strong style={{ fontSize: '13px' }}>Human-in-the-loop safety</strong>
              </div>
              {intel.complianceAndSafetyNotes.map((note) => (
                <div key={note} style={{ fontSize: '12.5px', color: 'var(--ink-secondary)' }}>
                  • {note}
                </div>
              ))}
            </Sheet>
          </div>
        )}
      </div>

      {/* Footer */}
      <div
        style={{
          flexShrink: 0,
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--rule)',
          padding: '12px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => saveTrackedStatus('saved')}
          >
            <Bookmark size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>{trackedEntry?.status === 'saved' ? 'Saved' : 'Save'}</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => saveTrackedStatus('preparing')}
          >
            <span>Preparing</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => saveTrackedStatus('applied')}
          >
            <CheckCircle2 size={13} strokeWidth={1.75} color="var(--accent)" aria-hidden="true" />
            <span>{trackedEntry?.status === 'applied' ? 'Applied' : 'Mark applied'}</span>
          </button>
        </div>

        <a
          href={directUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-dew"
          style={{ textDecoration: 'none' }}
        >
          <span>Apply on Company Website</span>
          <ExternalLink size={17} strokeWidth={2} aria-hidden="true" />
        </a>
      </div>
    </>
  );
}
