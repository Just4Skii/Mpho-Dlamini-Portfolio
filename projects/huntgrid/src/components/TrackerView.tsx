import { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  Search,
  Trash2,
} from 'lucide-react';
import {
  APPLICATION_STATUS_ORDER,
  exportTrackedApplicationsCsv,
} from '../services/storage';
import type {
  ApplicationStatus,
  CareerProfile,
  Opportunity,
  TrackedApplication,
} from '../types';
import { EmptyState, SectionHeader, Sheet } from './ui/EditorialPrimitives';

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  interested: 'Interested',
  saved: 'Saved',
  preparing: 'Preparing',
  'ready-to-apply': 'Ready to apply',
  applied: 'Applied',
  assessment: 'Assessment',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  expired: 'Expired',
};

export interface TrackerViewProps {
  tracked: Record<string, TrackedApplication>;
  opportunitiesById: Map<string, Opportunity>;
  profiles: CareerProfile[];
  onUpdateApplication: (next: TrackedApplication) => void;
  onRemoveApplication: (opportunityId: string) => void;
  onOpenOpportunity: (opp: Opportunity) => void;
  onGoToDiscover: () => void;
}

export function TrackerView({
  tracked,
  opportunitiesById,
  profiles,
  onUpdateApplication,
  onRemoveApplication,
  onOpenOpportunity,
  onGoToDiscover,
}: TrackerViewProps) {
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all');
  const [employerQuery, setEmployerQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'deadline' | 'employer'>('updated');

  const allItems = useMemo(() => Object.values(tracked), [tracked]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of allItems) {
      counts[item.status] = (counts[item.status] || 0) + 1;
    }
    return counts;
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = employerQuery.trim().toLowerCase();
    const list = allItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.opportunitySnapshot.organization} ${item.opportunitySnapshot.title} ${item.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'deadline') {
        const da = a.opportunitySnapshot.closingAtIso ?? '9999-12-31';
        const db = b.opportunitySnapshot.closingAtIso ?? '9999-12-31';
        return da.localeCompare(db);
      }
      if (sortBy === 'employer') {
        return a.opportunitySnapshot.organization.localeCompare(
          b.opportunitySnapshot.organization
        );
      }
      return b.updatedAtIso.localeCompare(a.updatedAtIso);
    });

    return list;
  }, [allItems, statusFilter, employerQuery, sortBy]);

  const handleExportCsv = () => {
    const subsetMap: Record<string, TrackedApplication> = {};
    for (const item of filteredItems) {
      subsetMap[item.opportunityId] = item;
    }
    const csv = exportTrackedApplicationsCsv(subsetMap);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `huntgrid-applications-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-container" style={{ maxWidth: '1220px' }}>
      <SectionHeader
        kicker="Application Ledger"
        title="Saved & Application Tracker"
        subtitle="Track every role, bursary, or scholarship across all 11 lifecycle stages with follow-up reminders, notes, CV history, and CSV export."
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              disabled={filteredItems.length === 0}
              onClick={handleExportCsv}
            >
              <Download size={14} aria-hidden="true" />
              <span>Export CSV ({filteredItems.length})</span>
            </button>
            <button type="button" className="btn-primary" onClick={onGoToDiscover}>
              <Search size={14} aria-hidden="true" />
              <span>Discover More</span>
            </button>
          </>
        }
      />

      <Sheet ariaLabel="Tracker filters">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            marginBottom: '14px',
          }}
        >
          <button
            type="button"
            className={`chip ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            All ({allItems.length})
          </button>
          {APPLICATION_STATUS_ORDER.map((st) => {
            const count = statusCounts[st] || 0;
            return (
              <button
                key={st}
                type="button"
                className={`chip ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {STATUS_LABELS[st]} ({count})
              </button>
            );
          })}
        </div>

        <div className="grid-2">
          <div>
            <label htmlFor="tracker-employer-filter" className="field-label">
              Filter by Employer, Title, or Note
            </label>
            <input
              id="tracker-employer-filter"
              type="search"
              className="input-control"
              placeholder="e.g. Acme, DAAD, Graduate..."
              value={employerQuery}
              onChange={(e) => setEmployerQuery(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="tracker-sort" className="field-label">
              Sort Order
            </label>
            <select
              id="tracker-sort"
              className="select-control"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'updated' | 'deadline' | 'employer')
              }
            >
              <option value="updated">Recently Updated</option>
              <option value="deadline">Closing Deadline (Earliest First)</option>
              <option value="employer">Employer Name (A–Z)</option>
            </select>
          </div>
        </div>
      </Sheet>

      <div style={{ height: '14px' }} />

      {allItems.length === 0 ? (
        <EmptyState
          icon={<Briefcase size={20} />}
          title="Your Application Ledger is Empty"
          description="Save, mark Interested, or prepare any opportunity from Discover or Daily Hunt to manage deadlines, reminders, and tailored cover notes here."
          action={
            <button type="button" className="btn-primary" onClick={onGoToDiscover}>
              Browse Live Opportunities
            </button>
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<Search size={20} />}
          title="No tracked items match this filter"
          description="Clear the status or employer filter to inspect all tracked applications."
          action={
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setStatusFilter('all');
                setEmployerQuery('');
              }}
            >
              Show All Tracked ({allItems.length})
            </button>
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredItems.map((item) => {
            const liveOpp = opportunitiesById.get(item.opportunityId);
            const matchedProfile = profiles.find((p) => p.id === item.profileId);

            return (
              <Sheet key={item.opportunityId} as="article">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '12px',
                    marginBottom: '12px',
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 300px' }}>
                    <h3
                      className="serif-heading"
                      style={{ fontSize: '19px', fontWeight: 600 }}
                    >
                      {item.opportunitySnapshot.title}
                    </h3>
                    <div
                      style={{
                        fontSize: '13px',
                        color: 'var(--ink-secondary)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '8px',
                        marginTop: '3px',
                      }}
                    >
                      <strong>{item.opportunitySnapshot.organization}</strong>
                      <span>·</span>
                      <span>
                        {item.opportunitySnapshot.countryName ?? 'Remote / Multi-region'}
                      </span>
                      <span>·</span>
                      <span className="badge badge-mono">
                        {item.opportunitySnapshot.sourceName}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <select
                      aria-label={`Status for ${item.opportunitySnapshot.title}`}
                      className="select-control"
                      style={{ width: 'auto', minWidth: '155px', padding: '6px 10px' }}
                      value={item.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as ApplicationStatus;
                        onUpdateApplication({
                          ...item,
                          status: nextStatus,
                          appliedAtIso:
                            nextStatus === 'applied' && !item.appliedAtIso
                              ? new Date().toISOString()
                              : item.appliedAtIso,
                          updatedAtIso: new Date().toISOString(),
                        });
                      }}
                    >
                      {APPLICATION_STATUS_ORDER.map((st) => (
                        <option key={st} value={st}>
                          {STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      className="btn-secondary"
                      aria-label={`Remove ${item.opportunitySnapshot.title} from tracker`}
                      onClick={() => onRemoveApplication(item.opportunityId)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="grid-3" style={{ marginBottom: '12px' }}>
                  <div>
                    <label
                      htmlFor={`followup-${item.opportunityId}`}
                      className="field-label"
                    >
                      <span>Follow-up Reminder</span>
                      <Calendar size={11} aria-hidden="true" />
                    </label>
                    <input
                      id={`followup-${item.opportunityId}`}
                      type="date"
                      className="input-control"
                      value={item.followUpDateIso ? item.followUpDateIso.slice(0, 10) : ''}
                      onChange={(e) =>
                        onUpdateApplication({
                          ...item,
                          followUpDateIso: e.target.value || null,
                          updatedAtIso: new Date().toISOString(),
                        })
                      }
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`profile-${item.opportunityId}`}
                      className="field-label"
                    >
                      <span>CV Profile Used</span>
                    </label>
                    <select
                      id={`profile-${item.opportunityId}`}
                      className="select-control"
                      value={item.profileId ?? ''}
                      onChange={(e) => {
                        const prof = profiles.find((p) => p.id === e.target.value);
                        onUpdateApplication({
                          ...item,
                          profileId: prof?.id ?? null,
                          cvFileName: prof?.cvFileName ?? item.cvFileName,
                          updatedAtIso: new Date().toISOString(),
                        });
                      }}
                    >
                      <option value="">Unassigned</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} ({p.cvFileName || 'No file'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="field-label">
                      <span>Deadline &amp; Prep State</span>
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: '12px',
                        padding: '9px 10px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-tint)',
                      }}
                    >
                      {item.opportunitySnapshot.closingAtIso
                        ? `Closes ${item.opportunitySnapshot.closingAtIso.slice(0, 10)}`
                        : 'Closing date undisclosed'}
                    </div>
                  </div>
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <label
                    htmlFor={`notes-${item.opportunityId}`}
                    className="field-label"
                  >
                    <span>Application Notes</span>
                    {matchedProfile && (
                      <span className="mono">Profile: {matchedProfile.label}</span>
                    )}
                  </label>
                  <textarea
                    id={`notes-${item.opportunityId}`}
                    rows={2}
                    className="textarea-control"
                    placeholder="Recruiter contact, portal reference number, interview prep notes..."
                    value={item.notes}
                    onChange={(e) =>
                      onUpdateApplication({
                        ...item,
                        notes: e.target.value,
                        updatedAtIso: new Date().toISOString(),
                      })
                    }
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    paddingTop: '10px',
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span
                      className={`badge ${
                        item.coverNoteApproved ? 'badge-emerald' : ''
                      }`}
                    >
                      <FileCheck2 size={11} aria-hidden="true" />
                      {item.coverNoteApproved
                        ? 'Cover Note Approved'
                        : item.tailoredCoverNote
                        ? 'Cover Draft Saved (Unapproved)'
                        : 'No Cover Draft Yet'}
                    </span>
                    <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                      Updated {item.updatedAtIso.slice(0, 10)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {liveOpp && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onOpenOpportunity(liveOpp)}
                      >
                        <FileText size={13} strokeWidth={1.75} aria-hidden="true" />
                        <span>View details</span>
                      </button>
                    )}
                    <a
                      href={item.opportunitySnapshot.listingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary"
                      style={{ textDecoration: 'none' }}
                    >
                      <span>Application Portal</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </Sheet>
            );
          })}
        </div>
      )}
    </div>
  );
}
