import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  KeyRound,
  Link2,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { COUNTRIES } from '../config/countries';
import { createUserSubmittedOpportunity } from '../integrations/funding/fundingSources';
import { DISCOVERED_SOURCES } from '../integrations/source-registry/discoveredSources';
import {
  SOURCE_REGISTRY,
  buildLegitimateSearchUrl,
} from '../integrations/source-registry/registry';
import {
  evaluateSourceHealthAlerts,
  partitionDiscoveredSources,
} from '../swarm/sourceScoutAgent';
import type { AdzunaCredentials } from '../services/storage';
import type {
  AiKeyStorageMode,
  CountryCode,
  Opportunity,
  OpportunityCategory,
  SourceAccessStatus,
  SourceHealthRecord,
  WorkMode,
} from '../types';
import type { BackendHealthPayload } from './backendClient';
import { SectionHeader, Sheet } from './ui/EditorialPrimitives';

export interface SourceRegistryViewProps {
  sourceHealth: SourceHealthRecord[];
  isRefreshing: boolean;
  onRefreshLiveSources: () => void;
  adzunaCreds: AdzunaCredentials;
  onSaveAdzunaCreds: (creds: AdzunaCredentials) => void;
  userSubmitted: Opportunity[];
  onAddUserSubmitted: (opp: Opportunity) => void;
  onDeleteUserSubmitted: (id: string) => void;
  onInspectOpportunity: (opp: Opportunity) => void;
  searchQueryContext: string;
  backendHealth?: BackendHealthPayload | null;
  onRefreshServerProxied?: () => void;
}

const ACCESS_LABELS: Record<SourceAccessStatus, { label: string; cls: string }> = {
  'live-api': { label: 'Live API', cls: 'badge-emerald' },
  'live-ats-board': { label: 'Live ATS Board', cls: 'badge-emerald' },
  'awaiting-credentials': { label: 'Awaiting Credentials', cls: 'badge-amber' },
  'rss-or-directory': { label: 'Directory / RSS Link', cls: 'badge-info' },
  'user-submitted': { label: 'Manual User Import', cls: 'badge-info' },
  'partnership-required': { label: 'Partnership Required', cls: 'badge-amber' },
  'developer-terms-restricted': { label: 'Terms Restricted', cls: 'badge-danger' },
  'prohibited-scraping': { label: 'Prohibited Scraping', cls: 'badge-danger' },
  'api-permission-restricted': { label: 'API Restricted', cls: 'badge-danger' },
};

export function SourceRegistryView({
  sourceHealth,
  isRefreshing,
  onRefreshLiveSources,
  adzunaCreds,
  onSaveAdzunaCreds,
  userSubmitted,
  onAddUserSubmitted,
  onDeleteUserSubmitted,
  onInspectOpportunity,
  searchQueryContext,
  backendHealth = null,
  onRefreshServerProxied,
}: SourceRegistryViewProps) {
  const [adzunaAppId, setAdzunaAppId] = useState(adzunaCreds.appId);
  const [adzunaAppKey, setAdzunaAppKey] = useState(adzunaCreds.appKey);
  const [adzunaStorage, setAdzunaStorage] = useState<AiKeyStorageMode>(
    adzunaCreds.storageMode
  );
  const [adzunaSavedNotice, setAdzunaSavedNotice] = useState<string | null>(null);

  // Manual User-Submitted URL Importer state
  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [listingUrl, setListingUrl] = useState('');
  const [category, setCategory] = useState<OpportunityCategory>('Job');
  const [countryCode, setCountryCode] = useState<CountryCode | ''>('ZA');
  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [workMode, setWorkMode] = useState<WorkMode>('hybrid');
  const [closingAtIso, setClosingAtIso] = useState('');
  const [description, setDescription] = useState('');
  const [sourceNote, setSourceNote] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const healthBySourceId = new Map(sourceHealth.map((h) => [h.sourceId, h]));
  const { newlyDiscoveredSources } = partitionDiscoveredSources(
    DISCOVERED_SOURCES,
    SOURCE_REGISTRY
  );
  const { alerts: sourceHealthAlerts } = evaluateSourceHealthAlerts(sourceHealth);

  const handleAdzunaSave = () => {
    onSaveAdzunaCreds({
      appId: adzunaAppId.trim(),
      appKey: adzunaAppKey.trim(),
      storageMode: adzunaStorage,
    });
    setAdzunaSavedNotice(
      adzunaAppId.trim() && adzunaAppKey.trim()
        ? 'Adzuna credentials saved. Refresh Live Feeds to fetch regional listings.'
        : 'Adzuna credentials cleared.'
    );
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    const trimmedUrl = listingUrl.trim();
    if (!title.trim() || !organization.trim() || !trimmedUrl) {
      setImportError('Title, Organization, and Listing URL are required.');
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setImportError('Listing URL must start with http:// or https://');
      return;
    }

    const opp = createUserSubmittedOpportunity({
      title,
      organization,
      listingUrl: trimmedUrl,
      category,
      countryCode: countryCode === '' ? null : countryCode,
      region: region || null,
      city: city || null,
      workMode,
      closingAtIso: closingAtIso || null,
      description,
      sourceNote,
    });

    onAddUserSubmitted(opp);
    setTitle('');
    setOrganization('');
    setListingUrl('');
    setRegion('');
    setCity('');
    setClosingAtIso('');
    setDescription('');
    setSourceNote('');
  };

  return (
    <div className="page-container" style={{ maxWidth: '1240px' }}>
      <SectionHeader
        kicker="Data Access Compliance & Live Feed Diagnostics"
        title="Source Registry & Manual Importer"
        subtitle="Transparent status for every integrated API, credential-gated connector, verified funding directory, and restricted platform (which HuntGrid never scrapes)."
        actions={
          <button
            type="button"
            className="btn-primary"
            disabled={isRefreshing}
            onClick={onRefreshLiveSources}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>{isRefreshing ? 'Scanning Live Feeds...' : 'Refresh Live Feeds'}</span>
          </button>
        }
      />

      {/* Server Proxy Status Banner */}
      <div style={{ marginBottom: '12px' }}>
        <Sheet subtle ariaLabel="Server-side proxy status">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '12.5px' }}>
              <strong>Server-Proxied Feeds:</strong>{' '}
              {backendHealth ? (
                <span>
                  Online (<span className="mono">{backendHealth.mode}</span> ·{' '}
                  {backendHealth.proxy.allowlistedSourceCount} allowlisted non-CORS feeds incl. Working Nomads, We Work Remotely, YouthVillage ZA, Scholars4Dev, Opportunities For Africans, Python.org, 4DayWeek, Himalayas, Greenhouse &amp; Lever). Prohibited platforms still return HTTP 403.
                </span>
              ) : (
                <span style={{ color: 'var(--ink-secondary)' }}>
                  Cloud feed proxy active — HuntGrid automatically fetches public job and bursary feeds while respecting restricted platforms.
                </span>
              )}
            </div>
            {backendHealth && onRefreshServerProxied && (
              <button
                type="button"
                className="btn-secondary"
                disabled={isRefreshing}
                onClick={onRefreshServerProxied}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Fetch Server-Proxied Feeds</span>
              </button>
            )}
          </div>
        </Sheet>
      </div>

      {/* Health Alerts Banner */}
      {sourceHealthAlerts.length > 0 && (
        <div
          style={{
            marginBottom: '12px',
            padding: '10px 14px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--amber-bg)',
            border: '1px solid var(--amber-border)',
            color: 'var(--amber-ink)',
            fontSize: '12.5px',
          }}
        >
          <strong>Source Health Alerts ({sourceHealthAlerts.length}):</strong>{' '}
          {sourceHealthAlerts.map((a) => `${a.sourceName} (${a.reason})`).join(' · ')}
        </div>
      )}

      {/* Live & Restricted Source Matrix */}
      <Sheet ariaLabel="Source Registry Table">
        <div className="table-scroll">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Access Classification</th>
                <th>Live Health &amp; Telemetry</th>
                <th>Returned / Usable</th>
                <th>Cache &amp; Timestamps</th>
                <th>Compliance &amp; Attribution</th>
                <th>Outbound Action</th>
              </tr>
            </thead>
            <tbody>
              {SOURCE_REGISTRY.map((src) => {
                const accessBadge = ACCESS_LABELS[src.accessStatus];
                const health = healthBySourceId.get(src.id);
                const searchHref = src.supportsDirectSearchUrlBuilder
                  ? buildLegitimateSearchUrl(src.id, searchQueryContext, 'ZA')
                  : null;
                const returnedCount = health?.returnedListingCount ?? health?.itemCount;
                const usableCount = health?.usableListingCount ?? health?.itemCount;

                return (
                  <tr key={src.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{src.name}</div>
                      <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                        {src.countriesSupported.join(', ')}
                      </div>
                    </td>
                    <td>
                      <span className={`badge badge-mono ${accessBadge.cls}`}>
                        {accessBadge.label}
                      </span>
                    </td>
                    <td>
                      {health ? (
                        <div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                            <span
                              className={`badge badge-mono ${
                                health.status === 'ok'
                                  ? 'badge-emerald'
                                  : health.status === 'degraded' ||
                                    health.status === 'awaiting-credentials'
                                  ? 'badge-amber'
                                  : health.status === 'failed'
                                  ? 'badge-danger'
                                  : ''
                              }`}
                            >
                              {health.status}
                            </span>
                            {health.httpStatus != null && (
                              <span className="badge badge-mono">
                                HTTP {health.httpStatus}
                              </span>
                            )}
                          </div>
                          {(health.failureReason || health.errorMessage) && (
                            <div
                              style={{
                                fontSize: '11.5px',
                                color: 'var(--danger-ink)',
                                marginTop: '4px',
                                maxWidth: '220px',
                              }}
                            >
                              {health.failureReason ?? health.errorMessage}
                            </div>
                          )}
                          {health.nextRetryAt && (
                            <div className="mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)', marginTop: '2px' }}>
                              Next Retry: {health.nextRetryAt.slice(11, 19)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                          Not polled yet
                        </span>
                      )}
                    </td>
                    <td className="mono" style={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                      {health
                        ? `${returnedCount ?? 0} ret / ${usableCount ?? 0} usable`
                        : '—'}
                    </td>
                    <td className="mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
                      <div>
                        Cache:{' '}
                        {health?.cacheAgeSeconds != null
                          ? `${health.cacheAgeSeconds}s`
                          : health?.fromCache
                          ? 'cached'
                          : 'live'}
                      </div>
                      {health?.lastSuccessAt && (
                        <div>OK: {health.lastSuccessAt.slice(11, 19)}</div>
                      )}
                      {health?.lastFailureAt && (
                        <div style={{ color: 'var(--danger-ink)' }}>
                          Fail: {health.lastFailureAt.slice(11, 19)}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--ink-secondary)', maxWidth: '300px' }}>
                      {src.complianceNote}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {searchHref && (
                          <a
                            href={searchHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-ghost"
                          >
                            <span>Open Official Search</span>
                            <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        )}
                        {src.docsOrTermsUrl && (
                          <a
                            href={src.docsOrTermsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mono"
                            style={{ fontSize: '11px', color: 'var(--ink-muted)' }}
                          >
                            API / Terms Docs
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Sheet>

      {/* Newly Discovered Long-Tail Candidate Sources (Separated from Integrated Registry) */}
      {newlyDiscoveredSources.length > 0 && (
        <div style={{ marginTop: '16px' }}>
          <Sheet ariaLabel="Newly discovered candidate sources">
            <div style={{ marginBottom: '10px' }}>
              <div className="editorial-kicker">
                Live Source Directory
              </div>
              <h3 style={{ fontSize: '17px', fontWeight: 600 }}>
                Newly discovered candidate sources ({newlyDiscoveredSources.length} unintegrated leads)
              </h3>
              <p style={{ fontSize: '12.5px', color: 'var(--ink-secondary)' }}>
                Kept strictly separate from integrated connectors until live CORS, schema, and terms permit promotion.
              </p>
            </div>
            <div className="table-scroll">
              <table className="editorial-table">
                <thead>
                  <tr>
                    <th>Candidate Source</th>
                    <th>Permission Status</th>
                    <th>HTTP / CORS</th>
                    <th>Markets &amp; Categories</th>
                    <th>Assessment Notes</th>
                    <th>Portal</th>
                  </tr>
                </thead>
                <tbody>
                  {newlyDiscoveredSources.map((cand) => (
                    <tr key={cand.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{cand.name}</div>
                        <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                          {cand.domain}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge badge-mono ${
                            cand.permissionStatus === 'public-api-verified' ||
                            cand.permissionStatus === 'rss-feed-verified'
                              ? 'badge-emerald'
                              : cand.permissionStatus === 'cors-proxy-required' ||
                                cand.permissionStatus === 'api-awaiting-key'
                              ? 'badge-amber'
                              : 'badge-danger'
                          }`}
                        >
                          {cand.permissionStatus}
                        </span>
                      </td>
                      <td className="mono" style={{ fontSize: '11.5px' }}>
                        {cand.testedHttpStatus ?? '—'} ·{' '}
                        {cand.corsBrowserAccessible ? 'CORS OK' : 'No Browser CORS'}
                      </td>
                      <td style={{ fontSize: '11.5px' }}>
                        <div className="mono">{cand.countries.join(', ')}</div>
                        <div style={{ color: 'var(--ink-muted)' }}>
                          {cand.categories.join(', ')}
                        </div>
                      </td>
                      <td style={{ fontSize: '12px', color: 'var(--ink-secondary)', maxWidth: '300px' }}>
                        {cand.notes}
                      </td>
                      <td>
                        <a
                          href={cand.portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-ghost"
                        >
                          <span>Visit</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Sheet>
        </div>
      )}

      <div className="grid-2" style={{ marginTop: '16px' }}>
        {/* Adzuna Optional Credentials */}
        <Sheet ariaLabel="Adzuna optional developer credentials">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <KeyRound size={17} color="var(--emerald)" aria-hidden="true" />
            <h3 className="serif-heading" style={{ fontSize: '19px' }}>
              Adzuna Regional API (Optional BYO Credentials)
            </h3>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', marginBottom: '12px' }}>
            Adzuna covers South Africa (ZA), UK, US, Canada, Germany, Australia, and Netherlands via official developer keys. Without keys, HuntGrid marks Adzuna honestly as <span className="mono">awaiting-credentials</span>.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div className="grid-2">
              <div>
                <label htmlFor="adzuna-appid" className="field-label">
                  Adzuna App ID
                </label>
                <input
                  id="adzuna-appid"
                  className="input-control mono"
                  placeholder="Your Adzuna app_id"
                  value={adzunaAppId}
                  onChange={(e) => setAdzunaAppId(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="adzuna-appkey" className="field-label">
                  Adzuna App Key
                </label>
                <input
                  id="adzuna-appkey"
                  type="password"
                  className="input-control mono"
                  placeholder="Your Adzuna app_key"
                  value={adzunaAppKey}
                  onChange={(e) => setAdzunaAppKey(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="adzuna-storage" className="field-label">
                Credential Storage
              </label>
              <select
                id="adzuna-storage"
                className="select-control"
                value={adzunaStorage}
                onChange={(e) => setAdzunaStorage(e.target.value as AiKeyStorageMode)}
              >
                <option value="session-only">Tab only (cleared when tab closes)</option>
                <option value="persistent-local-opt-in">
                  Remember on this browser
                </option>
              </select>
            </div>

            {adzunaSavedNotice && (
              <div
                style={{
                  fontSize: '12.5px',
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--emerald-soft)',
                  color: 'var(--emerald)',
                  border: '1px solid var(--emerald-border)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <CheckCircle2 size={14} />
                <span>{adzunaSavedNotice}</span>
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn-primary" onClick={handleAdzunaSave}>
                Save Adzuna Credentials
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setAdzunaAppId('');
                  setAdzunaAppKey('');
                  onSaveAdzunaCreds({
                    appId: '',
                    appKey: '',
                    storageMode: 'session-only',
                  });
                  setAdzunaSavedNotice('Adzuna credentials cleared.');
                }}
              >
                Clear
              </button>
            </div>
          </div>
        </Sheet>

        {/* Manual User-Submitted Opportunity URL Importer */}
        <Sheet ariaLabel="Manual opportunity URL importer">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <Link2 size={17} color="var(--terracotta)" aria-hidden="true" />
            <h3 className="serif-heading" style={{ fontSize: '19px' }}>
              Manual Opportunity URL Importer
            </h3>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', marginBottom: '12px' }}>
            Found a role or bursary on LinkedIn, Indeed, PNet, Facebook, ZA Bursaries, or a company portal? Import its direct URL here for ATS detection, CV matching, and tracking without automated scraping.
          </p>

          <form
            noValidate
            onSubmit={handleImportSubmit}
            style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
          >
            <div className="grid-2">
              <div>
                <label htmlFor="imp-title" className="field-label">
                  Opportunity Title *
                </label>
                <input
                  id="imp-title"
                  className="input-control"
                  placeholder="e.g. Store Manager / Registered Nurse / Developer / 2027 Bursary"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="imp-org" className="field-label">
                  Employer / Issuer *
                </label>
                <input
                  id="imp-org"
                  className="input-control"
                  placeholder="e.g. Standard Bank / NRF"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="imp-url" className="field-label">
                Original Listing / Portal URL *
              </label>
              <input
                id="imp-url"
                type="url"
                className="input-control mono"
                style={{ fontSize: '12.5px' }}
                placeholder="https://boards.greenhouse.io/..."
                value={listingUrl}
                onChange={(e) => setListingUrl(e.target.value)}
              />
            </div>

            <div className="grid-3">
              <div>
                <label htmlFor="imp-cat" className="field-label">
                  Category
                </label>
                <select
                  id="imp-cat"
                  className="select-control"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as OpportunityCategory)}
                >
                  <option value="Job">Job</option>
                  <option value="Bursary">Bursary</option>
                  <option value="Scholarship">Scholarship</option>
                  <option value="Internship">Internship</option>
                  <option value="Learnership">Learnership</option>
                  <option value="Freelance">Freelance</option>
                  <option value="Graduate Programme">Graduate Programme</option>
                </select>
              </div>
              <div>
                <label htmlFor="imp-country" className="field-label">
                  Country
                </label>
                <select
                  id="imp-country"
                  className="select-control"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value as CountryCode | '')}
                >
                  <option value="">Worldwide / Unspecified</option>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="imp-mode" className="field-label">
                  Work Mode
                </label>
                <select
                  id="imp-mode"
                  className="select-control"
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value as WorkMode)}
                >
                  <option value="hybrid">Hybrid</option>
                  <option value="onsite">On-site</option>
                  <option value="remote-country">Remote (Country)</option>
                  <option value="remote-region">Remote (Regional)</option>
                  <option value="remote-worldwide">Remote Worldwide</option>
                </select>
              </div>
            </div>

            <div className="grid-3">
              <div>
                <label htmlFor="imp-city" className="field-label">
                  City
                </label>
                <input
                  id="imp-city"
                  className="input-control"
                  placeholder="Optional"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="imp-closing" className="field-label">
                  Closing Date
                </label>
                <input
                  id="imp-closing"
                  type="date"
                  className="input-control"
                  value={closingAtIso}
                  onChange={(e) => setClosingAtIso(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="imp-source-note" className="field-label">
                  Where You Found It
                </label>
                <input
                  id="imp-source-note"
                  className="input-control"
                  placeholder="e.g. LinkedIn / ZA Bursaries"
                  value={sourceNote}
                  onChange={(e) => setSourceNote(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="imp-desc" className="field-label">
                Key Requirements / Description Snippet
              </label>
              <textarea
                id="imp-desc"
                rows={2}
                className="textarea-control"
                placeholder="Paste key requirements, skills, or NQF/eligibility notes for CV matching..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {importError && (
              <div
                style={{
                  fontSize: '12.5px',
                  color: 'var(--danger-ink)',
                  background: 'var(--danger-bg)',
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <ShieldAlert size={14} />
                <span>{importError}</span>
              </div>
            )}

            <button type="submit" className="btn-accent" style={{ alignSelf: 'flex-start' }}>
              <PlusCircle size={14} aria-hidden="true" />
              <span>Import into HuntGrid Feed</span>
            </button>
          </form>
        </Sheet>
      </div>

      {/* User-Submitted List */}
      {userSubmitted.length > 0 && (
        <div style={{ marginTop: '16px' }}>
          <Sheet ariaLabel="Imported user-submitted opportunities">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
              <Database size={16} color="var(--emerald)" />
              <h3 className="serif-heading" style={{ fontSize: '19px' }}>
                Imported Manual Opportunities ({userSubmitted.length})
              </h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {userSubmitted.map((opp) => (
                <div
                  key={opp.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-tint)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '13.5px' }}>{opp.title}</div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                      {opp.organization} · {opp.provenance.sourceName}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onInspectOpportunity(opp)}
                    >
                      Inspect Intelligence
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onDeleteUserSubmitted(opp.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Sheet>
        </div>
      )}
    </div>
  );
}
