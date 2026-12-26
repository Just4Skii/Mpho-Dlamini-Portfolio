import { useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Lock,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { COUNTRIES, getCountryConfig } from '../config/countries';
import {
  applyApprovedCvToCareerProfile,
  parseCvFile,
  type ParsedCvReview,
} from '../services/cvParser';
import type {
  CareerProfile,
  CareerProfileKind,
  CountryCode,
  ExperienceLevel,
  WorkMode,
} from '../types';
import { EmptyState, SectionHeader, Sheet } from './ui/EditorialPrimitives';
import { isCareerProfileConfigured } from '../utils/profileHelpers';
import { CvBuilder } from './CvBuilder';

export interface CvVaultViewProps {
  profiles: CareerProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onUpdateProfile: (profile: CareerProfile) => void;
  onCreateProfile: (kind: CareerProfileKind, label: string) => void;
  onDuplicateProfile?: (profile: CareerProfile) => void;
  onDeleteProfile: (id: string) => void;
  onExportAllJson: () => void;
  onWipeAllData: () => void;
}

const PROFILE_KINDS: Array<{ value: CareerProfileKind; label: string }> = [
  { value: 'general', label: 'General Career' },
  { value: 'support-ops', label: 'Admin, Customer Care & Ops' },
  { value: 'healthcare', label: 'Healthcare & Social Care' },
  { value: 'finance-business', label: 'Finance, Business & Sales' },
  { value: 'hospitality-retail', label: 'Hospitality & Retail' },
  { value: 'trades-logistics', label: 'Trades, Logistics & Operations' },
  { value: 'education-public', label: 'Education & Community' },
  { value: 'graduate-bursary', label: 'Student / Graduate / Bursary' },
  { value: 'it-dev', label: 'IT & Digital' },
  { value: 'custom', label: 'Custom Track' },
];

const WORK_MODES: Array<{ value: WorkMode; label: string }> = [
  { value: 'remote-worldwide', label: 'Remote Worldwide' },
  { value: 'remote-country', label: 'Remote (Country)' },
  { value: 'remote-region', label: 'Remote (Regional)' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' },
];

export function CvVaultView({
  profiles,
  activeProfileId,
  onSelectProfile,
  onUpdateProfile,
  onCreateProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onExportAllJson,
  onWipeAllData,
}: CvVaultViewProps) {
  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  const [parsing, setParsing] = useState(false);
  const [stagedReview, setStagedReview] = useState<ParsedCvReview | null>(null);
  const [knownFingerprints, setKnownFingerprints] = useState<string[]>([]);
  const [newSkill, setNewSkill] = useState('');
  const [newLang, setNewLang] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newProfileKind, setNewProfileKind] = useState<CareerProfileKind>('general');
  const [newProfileLabel, setNewProfileLabel] = useState('');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = useState(false);

  if (!activeProfile) {
    return (
      <div className="page-container">
        <EmptyState
          icon={<FileText size={20} />}
          title="No Career Profile Created Yet"
          description="Create your first local career profile or upload a PDF, DOCX, or TXT CV."
          action={
            <button
              type="button"
              className="btn-primary"
              onClick={() => onCreateProfile('general', 'Primary Career Profile')}
            >
              <Plus size={14} /> Create Primary Profile
            </button>
          }
        />
      </div>
    );
  }

  const countryMeta = getCountryConfig(activeProfile.countryCode);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setParsing(true);
    try {
      const parsed = await parseCvFile(file, {
        existingFingerprints: knownFingerprints,
        allowDuplicate: true,
      });
      setStagedReview(parsed);
    } finally {
      setParsing(false);
    }
  };

  const handleApproveReview = () => {
    if (!stagedReview || stagedReview.status === 'error') return;
    const approvedReview: ParsedCvReview = {
      ...stagedReview,
      approved: true,
    };
    const updated = applyApprovedCvToCareerProfile(approvedReview, activeProfile);
    onUpdateProfile(updated);
    if (stagedReview.fingerprint && !knownFingerprints.includes(stagedReview.fingerprint)) {
      setKnownFingerprints((prev) => [...prev, stagedReview.fingerprint]);
    }
    setStagedReview(null);
  };

  const toggleTargetCountry = (code: CountryCode | 'REMOTE_WORLDWIDE') => {
    const exists = activeProfile.targetCountries.includes(code);
    const next = exists
      ? activeProfile.targetCountries.filter((c) => c !== code)
      : [...activeProfile.targetCountries, code];
    onUpdateProfile({
      ...activeProfile,
      targetCountries: next,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const toggleWorkMode = (mode: WorkMode) => {
    const exists = activeProfile.targetWorkModes.includes(mode);
    const next = exists
      ? activeProfile.targetWorkModes.filter((m) => m !== mode)
      : [...activeProfile.targetWorkModes, mode];
    onUpdateProfile({
      ...activeProfile,
      targetWorkModes: next,
      updatedAtIso: new Date().toISOString(),
    });
  };

  return (
    <div className="page-container" style={{ maxWidth: '1220px' }}>
      <SectionHeader
        kicker="Profiles & CV parsing"
        title="CV & Career Profiles"
        subtitle="Maintain separate tailored CVs for any career path — admin, healthcare, trades, retail, finance, tech, or bursaries. Document reading runs privately in your browser and requires your approval before updating a profile."
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={onExportAllJson}>
              <Download size={14} aria-hidden="true" />
              <span>Download Backup</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmWipe((v) => !v)}
              style={{ color: 'var(--danger-ink)', borderColor: 'var(--danger-border)' }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Wipe Local Data</span>
            </button>
          </>
        }
      />

      {confirmWipe && (
        <Sheet
          subtle
          ariaLabel="Confirm local data wipe"
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <ShieldAlert size={18} color="var(--danger-ink)" />
              <span style={{ fontSize: '13.5px', fontWeight: 600 }}>
                Erase all local CV profiles, tracked applications, saved searches, and BYOK keys?
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmWipe(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-accent"
                onClick={() => {
                  onWipeAllData();
                  setConfirmWipe(false);
                  setStagedReview(null);
                }}
              >
                Confirm Permanent Wipe
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {/* Multi-CV Profile Switcher */}
      <Sheet ariaLabel="Profile switcher">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {profiles.map((p) => {
              const configured = isCareerProfileConfigured(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`chip ${p.id === activeProfile.id ? 'active' : ''}`}
                  onClick={() => {
                    setConfirmDeleteProfile(false);
                    onSelectProfile(p.id);
                  }}
                >
                  <FileText size={12} aria-hidden="true" />
                  <span>{p.label}</span>
                  <span
                    style={{
                      fontSize: '11px',
                      opacity: 0.78,
                      marginLeft: '2px',
                    }}
                  >
                    ({p.cvFileName ? 'CV' : configured ? 'Saved' : 'Template'})
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <select
              aria-label="New profile template type"
              className="select-control"
              style={{ width: 'auto' }}
              value={newProfileKind}
              onChange={(e) => setNewProfileKind(e.target.value as CareerProfileKind)}
            >
              {PROFILE_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="input-control"
              style={{ width: '175px' }}
              placeholder="New profile label..."
              value={newProfileLabel}
              onChange={(e) => setNewProfileLabel(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const label =
                  newProfileLabel.trim() ||
                  PROFILE_KINDS.find((k) => k.value === newProfileKind)?.label ||
                  'Custom Profile';
                onCreateProfile(newProfileKind, label);
                setNewProfileLabel('');
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add Profile</span>
            </button>
          </div>
        </div>

        {/* Upload CV Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            padding: '12px 14px',
            borderRadius: 'var(--radius-sm)',
            border: '1px dashed var(--border-strong)',
            background: 'var(--bg-tint)',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: '13.5px' }}>
              Upload CV for Local Extraction (.pdf, .docx, .txt, .md · Max 10 MB)
            </div>
            <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              Active file: <span className="mono">{activeProfile.cvFileName || 'None uploaded'}</span>
              {' · '}Files are read privately inside your browser and never uploaded to a HuntGrid server.
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <label className="btn-primary" style={{ cursor: 'pointer' }}>
              <Upload size={14} aria-hidden="true" />
              <span>{parsing ? 'Parsing Document...' : 'Choose CV File'}</span>
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md"
                hidden
                disabled={parsing}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  void handleFileChange(file);
                  e.target.value = '';
                }}
              />
            </label>
            {onDuplicateProfile && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onDuplicateProfile(activeProfile)}
              >
                <Copy size={14} aria-hidden="true" />
                <span>Duplicate Profile</span>
              </button>
            )}
            {profiles.length > 1 && !confirmDeleteProfile && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmDeleteProfile(true)}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete Profile</span>
              </button>
            )}
            {profiles.length > 1 && confirmDeleteProfile && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  className="btn-accent"
                  onClick={() => {
                    onDeleteProfile(activeProfile.id);
                    setConfirmDeleteProfile(false);
                  }}
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setConfirmDeleteProfile(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </Sheet>

      {/* Review-Before-Apply Staging Panel */}
      {stagedReview && (
        <div style={{ marginTop: '14px' }}>
          <Sheet ariaLabel="Review extracted CV before applying">
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div>
                <div className="editorial-kicker">Review-Before-Apply Gate</div>
                <h3 className="serif-heading" style={{ fontSize: '20px', fontWeight: 600 }}>
                  Extraction Preview: {stagedReview.fileName || 'Uploaded File'}
                </h3>
                <div className="mono" style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                  Type: {stagedReview.fileType.toUpperCase()} · Size:{' '}
                  {(stagedReview.fileSizeBytes / 1024).toFixed(1)} KB · Characters:{' '}
                  {stagedReview.charCount}
                  {stagedReview.pageCount ? ` · Pages: ${stagedReview.pageCount}` : ''}
                  {stagedReview.isDuplicate ? ' · Duplicate file detected' : ''}
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                aria-label="Discard CV preview"
                onClick={() => setStagedReview(null)}
              >
                <X size={15} />
              </button>
            </div>

            {stagedReview.errorMessage && (
              <div
                className="badge-danger"
                style={{
                  padding: '12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--danger-border)',
                  marginBottom: '12px',
                  fontSize: '13px',
                }}
              >
                <strong>Extraction Blocked ({stagedReview.errorCode}):</strong>{' '}
                {stagedReview.errorMessage}
              </div>
            )}

            {stagedReview.warnings.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  marginBottom: '12px',
                }}
              >
                {stagedReview.warnings.map((w, idx) => (
                  <div
                    key={`${w.code}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '8px',
                      padding: '9px 12px',
                      borderRadius: 'var(--radius-sm)',
                      background:
                        w.severity === 'error' ? 'var(--danger-bg)' : 'var(--amber-bg)',
                      border: `1px solid ${
                        w.severity === 'error'
                          ? 'var(--danger-border)'
                          : 'var(--amber-border)'
                      }`,
                      color:
                        w.severity === 'error'
                          ? 'var(--danger-ink)'
                          : 'var(--amber-ink)',
                      fontSize: '12.5px',
                    }}
                  >
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <strong>{w.message}</strong>
                      {w.recommendation && <div>{w.recommendation}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {stagedReview.status !== 'error' && (
              <>
                <div className="grid-2" style={{ marginBottom: '12px' }}>
                  <div>
                    <div className="field-label">
                      Extracted Skills ({stagedReview.skills.length})
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                      {stagedReview.skills.length === 0 ? (
                        <span style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                          No skills auto-detected yet — you can add your own skills manually after applying.
                        </span>
                      ) : (
                        stagedReview.skills.map((sk) => (
                          <button
                            key={sk}
                            type="button"
                            className="chip active"
                            title="Click to remove before applying"
                            onClick={() =>
                              setStagedReview({
                                ...stagedReview,
                                skills: stagedReview.skills.filter((s) => s !== sk),
                              })
                            }
                          >
                            {sk} ×
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="field-label">
                      Detected Qualifications &amp; Titles
                    </div>
                    <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                      <div>
                        <strong>Qualifications:</strong>{' '}
                        {stagedReview.qualifications.join(', ') || 'None detected'}
                      </div>
                      <div style={{ marginTop: '4px' }}>
                        <strong>Role Titles:</strong>{' '}
                        {stagedReview.titles.join(', ') || 'None detected'}
                      </div>
                      <div style={{ marginTop: '4px' }}>
                        <strong>Languages:</strong>{' '}
                        {stagedReview.languages.join(', ') || 'None detected'}
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <label htmlFor="staged-raw-text" className="field-label">
                    Extracted Text Preview (Editable before Approval)
                  </label>
                  <textarea
                    id="staged-raw-text"
                    rows={5}
                    className="textarea-control mono"
                    style={{ fontSize: '12px' }}
                    value={stagedReview.rawText}
                    onChange={(e) =>
                      setStagedReview({ ...stagedReview, rawText: e.target.value })
                    }
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setStagedReview(null)}
                  >
                    Discard Extraction
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!stagedReview.rawText.trim()}
                    onClick={handleApproveReview}
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>Approve &amp; Apply to &ldquo;{activeProfile.label}&rdquo;</span>
                  </button>
                </div>
              </>
            )}
          </Sheet>
        </div>
      )}

      {/* Active Profile Editor */}
      <div className="grid-2" style={{ marginTop: '14px' }}>
        <Sheet ariaLabel="Profile identity and qualifications">
          <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '12px' }}>
            Profile Identity &amp; Credentials
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="grid-2">
              <div>
                <label htmlFor="prof-label" className="field-label">
                  Profile Name
                </label>
                <input
                  id="prof-label"
                  className="input-control"
                  value={activeProfile.label}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      label: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                />
              </div>
              <div>
                <label htmlFor="prof-kind" className="field-label">
                  Track Kind
                </label>
                <select
                  id="prof-kind"
                  className="select-control"
                  value={activeProfile.kind}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      kind: e.target.value as CareerProfileKind,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                >
                  {PROFILE_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label htmlFor="prof-fullname" className="field-label">
                  Full Name (Optional · Local Only)
                </label>
                <input
                  id="prof-fullname"
                  className="input-control"
                  placeholder="For your local cover-note drafts"
                  value={activeProfile.fullName}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      fullName: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                />
              </div>
              <div>
                <label htmlFor="prof-email" className="field-label">
                  Email (Optional · Local Only)
                </label>
                <input
                  id="prof-email"
                  type="email"
                  className="input-control"
                  placeholder="you@example.com"
                  value={activeProfile.email}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      email: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                />
              </div>
            </div>

            <div className="grid-3">
              <div>
                <label htmlFor="prof-country" className="field-label">
                  Base Country
                </label>
                <select
                  id="prof-country"
                  className="select-control"
                  value={activeProfile.countryCode}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      countryCode: e.target.value as CountryCode,
                      region: '',
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="prof-region" className="field-label">
                  {countryMeta?.divisionType ?? 'Region'}
                </label>
                <select
                  id="prof-region"
                  className="select-control"
                  value={activeProfile.region}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      region: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                >
                  <option value="">Select...</option>
                  {(countryMeta?.divisions ?? []).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="prof-city" className="field-label">
                  City
                </label>
                <input
                  id="prof-city"
                  className="input-control"
                  placeholder="e.g. Durban, Berlin"
                  value={activeProfile.city}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      city: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                />
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label htmlFor="prof-qual" className="field-label">
                  Primary Qualification
                </label>
                <input
                  id="prof-qual"
                  className="input-control"
                  placeholder="e.g. Matric, National Diploma, BCom, Nursing, Trade Certificate"
                  value={activeProfile.qualification}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      qualification: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                />
              </div>
              <div>
                <label htmlFor="prof-nqf" className="field-label">
                  Framework / NQF Level
                </label>
                <input
                  id="prof-nqf"
                  className="input-control"
                  placeholder="e.g. NQF 7 / RQF 6"
                  value={activeProfile.nqfOrFrameworkLevel}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      nqfOrFrameworkLevel: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                />
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label htmlFor="prof-exp" className="field-label">
                  Experience Level
                </label>
                <select
                  id="prof-exp"
                  className="select-control"
                  value={activeProfile.experienceLevel}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      experienceLevel: e.target.value as ExperienceLevel,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                >
                  <option value="student-nqf-6-7">Student / NQF 6–7</option>
                  <option value="graduate-entry">Graduate / Entry</option>
                  <option value="junior-1-2">Junior (1–2 yrs)</option>
                  <option value="mid-3-plus">Mid-Level (3+ yrs)</option>
                  <option value="senior-lead">Senior / Lead</option>
                </select>
              </div>
              <div>
                <label htmlFor="prof-portfolio" className="field-label">
                  Portfolio, LinkedIn, or Website (Optional)
                </label>
                <input
                  id="prof-portfolio"
                  type="url"
                  className="input-control"
                  placeholder="https://linkedin.com/in/..."
                  value={activeProfile.portfolioUrl}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      portfolioUrl: e.target.value,
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                />
              </div>
            </div>
          </div>
        </Sheet>

        {/* Skills, Target Markets & Private Inclusion */}
        <Sheet ariaLabel="Skills, target markets and private preferences">
          <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '12px' }}>
            Skills, Targets &amp; Private Inclusion
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Skills */}
            <div>
              <div className="field-label">
                <span>Skills ({activeProfile.skills.length})</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '8px' }}>
                {activeProfile.skills.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip active"
                    title="Click to remove"
                    onClick={() =>
                      onUpdateProfile({
                        ...activeProfile,
                        skills: activeProfile.skills.filter((k) => k !== s),
                        updatedAtIso: new Date().toISOString(),
                      })
                    }
                  >
                    {s} ×
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  className="input-control"
                  placeholder="Add skill (e.g. Customer Service, Excel, Bookkeeping, Driving, Nursing, Sales)..."
                  value={newSkill}
                  onChange={(e) => setNewSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const t = newSkill.trim();
                      if (!t || activeProfile.skills.includes(t)) return;
                      onUpdateProfile({
                        ...activeProfile,
                        skills: [...activeProfile.skills, t],
                        updatedAtIso: new Date().toISOString(),
                      });
                      setNewSkill('');
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    const t = newSkill.trim();
                    if (!t || activeProfile.skills.includes(t)) return;
                    onUpdateProfile({
                      ...activeProfile,
                      skills: [...activeProfile.skills, t],
                      updatedAtIso: new Date().toISOString(),
                    });
                    setNewSkill('');
                  }}
                >
                  Add
                </button>
              </div>
            </div>

            {/* Target Roles & Languages */}
            <div className="grid-2">
              <div>
                <div className="field-label">Target Roles</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '6px' }}>
                  {activeProfile.targetRoles.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className="chip"
                      onClick={() =>
                        onUpdateProfile({
                          ...activeProfile,
                          targetRoles: activeProfile.targetRoles.filter((x) => x !== r),
                          updatedAtIso: new Date().toISOString(),
                        })
                      }
                    >
                      {r} ×
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <input
                    className="input-control"
                    placeholder="e.g. Receptionist, Nurse, Electrician..."
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const t = newRole.trim();
                      if (!t || activeProfile.targetRoles.includes(t)) return;
                      onUpdateProfile({
                        ...activeProfile,
                        targetRoles: [...activeProfile.targetRoles, t],
                        updatedAtIso: new Date().toISOString(),
                      });
                      setNewRole('');
                    }}
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <div className="field-label">Languages</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '6px' }}>
                  {activeProfile.languages.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      className="chip"
                      onClick={() =>
                        onUpdateProfile({
                          ...activeProfile,
                          languages: activeProfile.languages.filter((x) => x !== lang),
                          updatedAtIso: new Date().toISOString(),
                        })
                      }
                    >
                      {lang} ×
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <input
                    className="input-control"
                    placeholder="Add language..."
                    value={newLang}
                    onChange={(e) => setNewLang(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const t = newLang.trim();
                      if (!t || activeProfile.languages.includes(t)) return;
                      onUpdateProfile({
                        ...activeProfile,
                        languages: [...activeProfile.languages, t],
                        updatedAtIso: new Date().toISOString(),
                      });
                      setNewLang('');
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Target Countries & Work Modes */}
            <div>
              <div className="field-label">Target Countries &amp; Remote Eligibility</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                <button
                  type="button"
                  className={`chip ${
                    activeProfile.targetCountries.includes('REMOTE_WORLDWIDE')
                      ? 'active'
                      : ''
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
                      activeProfile.targetCountries.includes(c.code) ? 'active' : ''
                    }`}
                    onClick={() => toggleTargetCountry(c.code)}
                  >
                    {c.flag} {c.code}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="field-label">Preferred Work Modes</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                {WORK_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    className={`chip ${
                      activeProfile.targetWorkModes.includes(m.value) ? 'active' : ''
                    }`}
                    onClick={() => toggleWorkMode(m.value)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Strictly Private Disability Preference */}
            <div
              style={{
                padding: '12px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--emerald-border)',
                background: 'var(--emerald-soft)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginBottom: '6px',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontWeight: 700,
                    fontSize: '13px',
                    color: 'var(--emerald)',
                  }}
                >
                  <Accessibility size={15} aria-hidden="true" />
                  <span>Optional Inclusion / Disability Preference</span>
                </span>
                <span className="badge badge-mono">
                  <Lock size={10} aria-hidden="true" /> Strictly Private
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--ink-secondary)', marginBottom: '8px' }}>
                POPIA/GDPR Special Personal Info: strictly optional, stored only on your device, never inferred automatically, and never included in aggregate analytics.
              </p>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  marginBottom: '6px',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={activeProfile.disabilityPreference.enabled}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      disabilityPreference: {
                        ...activeProfile.disabilityPreference,
                        enabled: e.target.checked,
                      },
                      updatedAtIso: new Date().toISOString(),
                    })
                  }
                  style={{ accentColor: 'var(--emerald)' }}
                />
                <span>Enable disability-inclusion preference for this profile</span>
              </label>

              {activeProfile.disabilityPreference.enabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={activeProfile.disabilityPreference.preferInclusiveEmployers}
                      onChange={(e) =>
                        onUpdateProfile({
                          ...activeProfile,
                          disabilityPreference: {
                            ...activeProfile.disabilityPreference,
                            preferInclusiveEmployers: e.target.checked,
                          },
                          updatedAtIso: new Date().toISOString(),
                        })
                      }
                      style={{ accentColor: 'var(--emerald)' }}
                    />
                    <span>Boost listings that explicitly state disability-inclusive hiring</span>
                  </label>

                  <input
                    className="input-control"
                    placeholder="Optional private accommodation note (only used when you approve cover drafts)"
                    value={activeProfile.disabilityPreference.accommodationNote}
                    onChange={(e) =>
                      onUpdateProfile({
                        ...activeProfile,
                        disabilityPreference: {
                          ...activeProfile.disabilityPreference,
                          accommodationNote: e.target.value,
                        },
                        updatedAtIso: new Date().toISOString(),
                      })
                    }
                  />
                </div>
              )}
            </div>
          </div>
        </Sheet>
      </div>

      {/* Editable CV Text */}
      <div style={{ marginTop: '14px' }}>
        <Sheet ariaLabel="Editable CV text">
          <label htmlFor="prof-cvtext" className="field-label">
            <span>Active CV Text ({activeProfile.cvFileName || 'Manual Entry'})</span>
            <span className="mono">{activeProfile.cvText.length} chars</span>
          </label>
          <textarea
            id="prof-cvtext"
            rows={7}
            className="textarea-control"
            placeholder="Upload a PDF/DOCX/TXT CV above or paste your CV text here..."
            value={activeProfile.cvText}
            onChange={(e) =>
              onUpdateProfile({
                ...activeProfile,
                cvText: e.target.value,
                updatedAtIso: new Date().toISOString(),
              })
            }
          />
        </Sheet>
      </div>

      {/* Simple Single-Column Word CV Builder & Download */}
      <CvBuilder key={activeProfile.id} profile={activeProfile} />
    </div>
  );
}
