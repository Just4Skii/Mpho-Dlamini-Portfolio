import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { COUNTRIES } from '../config/countries';
import type {
  CountryCode,
  CurrencyCode,
  DailyHuntConfig,
  DailyHuntFeedback,
  DailyHuntFeedbackAction,
  DailyHuntRun,
  Opportunity,
} from '../types';
import type {
  BackendDailyHuntStatus,
  BackendHealthPayload,
} from './backendClient';
import { EmptyState, EvidenceBadge, SectionHeader, Sheet } from './ui/EditorialPrimitives';

export interface DailyHuntViewProps {
  config: DailyHuntConfig;
  latestRun: DailyHuntRun | null;
  isRunning: boolean;
  feedback: Record<string, DailyHuntFeedback>;
  targetCurrency: CurrencyCode;
  activeProfileLabel: string;
  onUpdateConfig: (next: DailyHuntConfig) => void;
  onRunNow: (forceRefresh: boolean) => void;
  onRecordFeedback: (opportunityId: string, action: DailyHuntFeedbackAction) => void;
  onInspectOpportunity: (opp: Opportunity) => void;
  onOpenOverflowInSearch: () => void;
  backendHealth?: BackendHealthPayload | null;
  backendStatus?: BackendDailyHuntStatus | null;
  backendNotice?: string | null;
  onRunServerScheduledNow?: () => void;
  onSyncServerSchedule?: () => void;
}

const FEEDBACK_BUTTONS: Array<{
  action: DailyHuntFeedbackAction;
  label: string;
  icon: typeof ThumbsUp;
}> = [
  { action: 'interested', label: 'Interested', icon: ThumbsUp },
  { action: 'not-relevant', label: 'Not Relevant', icon: ThumbsDown },
  { action: 'saved', label: 'Saved', icon: Bookmark },
  { action: 'applied', label: 'Applied', icon: CheckCircle2 },
  { action: 'suspicious', label: 'Suspicious', icon: ShieldAlert },
  { action: 'expired', label: 'Expired', icon: Clock },
];

export function DailyHuntView({
  config,
  latestRun,
  isRunning,
  feedback,
  activeProfileLabel,
  onUpdateConfig,
  onRunNow,
  onRecordFeedback,
  onInspectOpportunity,
  onOpenOverflowInSearch,
  backendHealth = null,
  backendStatus = null,
  backendNotice = null,
  onRunServerScheduledNow,
  onSyncServerSchedule,
}: DailyHuntViewProps) {
  const [showStageLog, setShowStageLog] = useState(false);
  const [queryTermsText, setQueryTermsText] = useState(config.queryTerms.join(', '));

  const toggleTargetCountry = (code: CountryCode | 'REMOTE_WORLDWIDE') => {
    const exists = config.targetCountries.includes(code);
    const next = exists
      ? config.targetCountries.filter((c) => c !== code)
      : [...config.targetCountries, code];
    onUpdateConfig({ ...config, targetCountries: next });
  };

  const handleSaveQueryTerms = () => {
    const parsed = queryTermsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onUpdateConfig({ ...config, queryTerms: parsed });
  };

  return (
    <div className="page-container" style={{ maxWidth: '1240px' }}>
      <SectionHeader
        kicker="Automated daily review"
        title="Daily Picks"
        subtitle={`Curated once-per-day shortlist matched against "${activeProfileLabel}" with automatic top-5 application preparation notes.`}
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onUpdateConfig({ ...config, paused: !config.paused })}
            >
              {config.paused ? (
                <>
                  <Play size={14} aria-hidden="true" />
                  <span>Resume Daily Picks</span>
                </>
              ) : (
                <>
                  <Pause size={14} aria-hidden="true" />
                  <span>Pause Daily Picks</span>
                </>
              )}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={isRunning || config.paused}
              onClick={() => onRunNow(Boolean(latestRun))}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>
                {isRunning
                  ? 'Scanning live sources...'
                  : latestRun
                  ? 'Refresh picks today'
                  : 'Run daily check'}
              </span>
            </button>
          </>
        }
      />

      {/* Schedule Controls & Honest Foreground vs Scheduled Status */}
      <Sheet ariaLabel="Daily Hunt schedule and status">
        <div className="grid-3" style={{ marginBottom: '12px' }}>
          <div>
            <label htmlFor="dh-time" className="field-label">
              Preferred Local Briefing Time
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                id="dh-time"
                type="time"
                className="input-control mono"
                value={config.preferredLocalTime}
                onChange={(e) =>
                  onUpdateConfig({ ...config, preferredLocalTime: e.target.value })
                }
              />
              <span className="badge badge-mono">{config.timezone}</span>
            </div>
          </div>

          <div>
            <label htmlFor="dh-terms" className="field-label">
              Briefing Focus Keywords (Comma-Separated)
            </label>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                id="dh-terms"
                className="input-control"
                placeholder="e.g. admin, customer service, nurse, driver, graduate, bursary"
                value={queryTermsText}
                onChange={(e) => setQueryTermsText(e.target.value)}
                onBlur={handleSaveQueryTerms}
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={handleSaveQueryTerms}
              >
                Apply
              </button>
            </div>
          </div>

          <div>
            <div className="field-label">Execution Mode &amp; Cadence</div>
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border)',
                background: 'var(--bg-tint)',
                fontSize: '12px',
              }}
            >
              <div>
                <strong>Foreground (Browser Session):</strong>{' '}
                {config.paused ? 'Paused' : 'Active (1x/day per timezone)'}
              </div>
              {backendHealth ? (
                <div style={{ color: 'var(--jade)', marginTop: '4px' }}>
                  <strong>Server-Side Scheduled (Active):</strong>{' '}
                  {backendHealth.scheduler.running ? 'Daemon running' : 'Idle'} ·{' '}
                  {backendStatus?.ranToday
                    ? `Ran today (${backendStatus.localDateKey})`
                    : `Ready for ${backendStatus?.localDateKey ?? config.timezone}`}
                  <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                    {onSyncServerSchedule && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '4px 8px', fontSize: '11.5px' }}
                        onClick={onSyncServerSchedule}
                      >
                        Save Server Schedule
                      </button>
                    )}
                    {onRunServerScheduledNow && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: '4px 8px', fontSize: '11.5px' }}
                        disabled={isRunning || config.paused}
                        onClick={onRunServerScheduledNow}
                      >
                        Run via Server (1x/Day DB Guard)
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ color: 'var(--ink-muted)', marginTop: '2px' }}>
                  <strong>Server-Side Scheduled:</strong> Static SPA mode — run{' '}
                  <span className="mono">npm run dev:server</span> for Node + SQLite background scheduling.
                </div>
              )}
              {backendNotice && (
                <div
                  className="mono"
                  style={{
                    marginTop: '6px',
                    fontSize: '11px',
                    color: 'var(--amber-ink)',
                    background: 'var(--amber-bg)',
                    padding: '4px 7px',
                    borderRadius: '2px',
                  }}
                >
                  {backendNotice}
                </div>
              )}
            </div>
          </div>
        </div>

        <div>
          <div className="field-label">Briefing Target Markets</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            <button
              type="button"
              className={`chip ${
                config.targetCountries.includes('REMOTE_WORLDWIDE') ? 'active' : ''
              }`}
              onClick={() => toggleTargetCountry('REMOTE_WORLDWIDE')}
            >
              Remote Worldwide
            </button>
            {COUNTRIES.map((c) => (
              <button
                key={c.code}
                type="button"
                className={`chip ${
                  config.targetCountries.includes(c.code) ? 'active' : ''
                }`}
                onClick={() => toggleTargetCountry(c.code)}
              >
                {c.flag} {c.name}
              </button>
            ))}
          </div>
        </div>
      </Sheet>

      <div style={{ height: '14px' }} />

      {!latestRun ? (
        <EmptyState
          icon={<Calendar size={20} />}
          title="No daily check run yet today"
          description="Runs automated source, duplicate, freshness, and fit checks across permitted public feeds to build your top-20 shortlist."
          action={
            <button
              type="button"
              className="btn-primary"
              disabled={isRunning || config.paused}
              onClick={() => onRunNow(false)}
            >
              <Calendar size={14} /> Run today&apos;s check
            </button>
          }
        />
      ) : (
        <>
          {/* Real Scan Counts & Idempotency Telemetry */}
          <Sheet subtle ariaLabel="Daily Hunt real scan metrics">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                  <div className="field-label" style={{ marginBottom: 2 }}>
                    Date Key ({latestRun.timezone})
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: '14px' }}>
                    {latestRun.localDateKey}{' '}
                    {latestRun.wasCachedForToday ? '(1x/day Cached)' : '(Fresh Scan)'}
                  </div>
                </div>
                <div>
                  <div className="field-label" style={{ marginBottom: 2 }}>
                    Raw Scanned
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: '14px' }}>
                    {latestRun.totalScannedRaw}
                  </div>
                </div>
                <div>
                  <div className="field-label" style={{ marginBottom: 2 }}>
                    Unique Active
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: '14px' }}>
                    {latestRun.uniqueAfterDedupe - latestRun.filteredExpiredOrRemoved}
                  </div>
                </div>
                <div>
                  <div className="field-label" style={{ marginBottom: 2 }}>
                    Briefing / Top-5 Intel
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: '14px' }}>
                    {latestRun.curatedBriefingCount} / {latestRun.deepIntelligenceGeneratedCount}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {latestRun.overflowSearchCount > 0 && (
                  <button
                    type="button"
                    className="btn-accent"
                    onClick={onOpenOverflowInSearch}
                  >
                    <span>{latestRun.overflowSearchCount} more in Search</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowStageLog((v) => !v)}
                >
                  {showStageLog ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  <span>Scan log</span>
                </button>
              </div>
            </div>

            {showStageLog && (
              <div className="table-scroll" style={{ marginTop: '12px' }}>
                <table className="editorial-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Stage</th>
                      <th>Agent</th>
                      <th>Status</th>
                      <th>ms</th>
                      <th>Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {latestRun.stages.map((st) => (
                      <tr key={st.stageNumber}>
                        <td className="mono">{st.stageNumber}</td>
                        <td>{st.stageName}</td>
                        <td className="mono">{st.agentId}</td>
                        <td>
                          <span
                            className={`badge badge-mono ${
                              st.status === 'completed'
                                ? 'badge-emerald'
                                : st.status === 'degraded'
                                ? 'badge-amber'
                                : 'badge-danger'
                            }`}
                          >
                            {st.status}
                          </span>
                        </td>
                        <td className="mono">{st.durationMs}</td>
                        <td style={{ fontSize: '12px' }}>{st.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Sheet>

          {latestRun.errors.length > 0 && (
            <div
              style={{
                marginTop: '12px',
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--amber-bg)',
                border: '1px solid var(--amber-border)',
                color: 'var(--amber-ink)',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertTriangle size={15} />
              <span>{latestRun.errors.join(' | ')}</span>
            </div>
          )}

          {latestRun.sourceScoutReport &&
            (latestRun.sourceScoutReport.healthAlerts.length > 0 ||
              latestRun.sourceScoutReport.newlyDiscoveredSources.length > 0) && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-tint)',
                  border: '1px solid var(--border)',
                  fontSize: '12.5px',
                  color: 'var(--ink-secondary)',
                }}
              >
                <div>
                  <strong>Source discovery status:</strong>{' '}
                  {latestRun.sourceScoutReport.newlyDiscoveredSources.length} unintegrated candidate lead(s) tracked separately from integrated connectors
                  {latestRun.sourceScoutReport.healthAlerts.length > 0
                    ? ` · ${latestRun.sourceScoutReport.healthAlerts.length} source health alert(s): ${latestRun.sourceScoutReport.healthAlerts
                        .map((a) => `${a.sourceName} (${a.severity})`)
                        .join(', ')}`
                    : '.'}
                </div>
              </div>
            )}

          {/* Top-20 Curated Feed */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '14px' }}>
            {latestRun.curatedItems.map((item) => {
              const currentFeedback = feedback[item.opportunity.id]?.action;
              return (
                <Sheet key={item.opportunity.id} as="article">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: '1 1 320px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '5px' }}>
                        <span className="badge badge-mono">Rank #{item.rank}</span>
                        <span className="badge badge-emerald badge-mono">
                          {item.match.overallScore}% Fit
                        </span>
                        <span className="badge badge-mono">
                          {item.opportunity.provenance.sourceName}
                        </span>
                        {item.intelligence && (
                          <span className="badge badge-info badge-mono">
                            Deep Intel: {item.intelligence.ats.vendor}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        className="opp-dispatch-title"
                        onClick={() => onInspectOpportunity(item.opportunity)}
                      >
                        {item.opportunity.title}
                      </button>
                      <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                        <strong>{item.opportunity.organization}</strong> ·{' '}
                        {item.opportunity.countryName ?? 'Remote / Multi-region'} (
                        {item.opportunity.workMode})
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => onInspectOpportunity(item.opportunity)}
                    >
                      <FileText size={13} aria-hidden="true" />
                      <span>View details</span>
                    </button>
                  </div>

                  {item.match.reasons.length > 0 && (
                    <div
                      style={{
                        marginTop: '8px',
                        fontSize: '12.5px',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      {item.match.reasons.join(' · ')}
                    </div>
                  )}

                  {item.intelligence && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '9px 11px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-tint)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                        fontSize: '12.5px',
                      }}
                    >
                      <span>
                        <strong>ATS Intelligence:</strong>{' '}
                        {item.intelligence.ats.confidenceNote}
                      </span>
                      <EvidenceBadge tier={item.intelligence.ats.evidenceLevel} compact />
                    </div>
                  )}

                  {/* Feedback Buttons */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '6px',
                      marginTop: '12px',
                      paddingTop: '10px',
                      borderTop: '1px solid var(--border)',
                    }}
                  >
                    <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)', marginRight: '4px' }}>
                      Feedback:
                    </span>
                    {FEEDBACK_BUTTONS.map((fb) => {
                      const Icon = fb.icon;
                      const active = currentFeedback === fb.action;
                      return (
                        <button
                          key={fb.action}
                          type="button"
                          className={`chip ${active ? 'active' : ''}`}
                          onClick={() => onRecordFeedback(item.opportunity.id, fb.action)}
                        >
                          <Icon size={11} aria-hidden="true" />
                          <span>{fb.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </Sheet>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
