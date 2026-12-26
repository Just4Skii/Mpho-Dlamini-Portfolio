import { useRef, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FilePlus2,
  FileText,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  ScanText,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { COUNTRIES, getCountryConfig } from '../config/countries';
import {
  runDeepCvOcrAndAutofillTask,
  type DeepCvAutofillResult,
} from '../services/byokRouter';
import {
  applyApprovedCvToCareerProfile,
  parseCvFile,
  type ParsedCvReview,
} from '../services/cvParser';
import { loadCvDraft, saveCvDraft } from '../services/storage';
import type {
  AiControlCenterState,
  CareerProfile,
  CareerProfileKind,
  CountryCode,
  ExperienceLevel,
  WorkMode,
} from '../types';
import { isCareerProfileConfigured } from '../utils/profileHelpers';
import { CvBuilder } from './CvBuilder';
import { EmptyState, SectionHeader, Sheet } from './ui/EditorialPrimitives';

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
  aiState?: AiControlCenterState;
  onUpdateAiState?: (next: AiControlCenterState) => void;
  onOpenAiSettings?: () => void;
}

const JOB_CATEGORIES: Array<{ value: CareerProfileKind; label: string }> = [
  { value: 'general', label: 'General / Any Field' },
  { value: 'support-ops', label: 'Admin, Office & Customer Care' },
  { value: 'healthcare', label: 'Healthcare & Social Care' },
  { value: 'finance-business', label: 'Finance, Business & Sales' },
  { value: 'hospitality-retail', label: 'Hospitality & Retail' },
  { value: 'trades-logistics', label: 'Trades, Logistics & Driving' },
  { value: 'education-public', label: 'Education & Community' },
  { value: 'graduate-bursary', label: 'Students, Graduates & Bursaries' },
  { value: 'it-dev', label: 'Tech & Digital' },
  { value: 'custom', label: 'Other Category' },
];

const WORK_MODES: Array<{ value: WorkMode; label: string }> = [
  { value: 'remote-worldwide', label: 'Remote Worldwide' },
  { value: 'remote-country', label: 'Remote (Same Country)' },
  { value: 'remote-region', label: 'Remote (Regional)' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' },
];

function categoryLabelFor(kind: CareerProfileKind): string {
  return JOB_CATEGORIES.find((c) => c.value === kind)?.label ?? 'General / Any Field';
}

interface PendingUploadBuffer {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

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
  aiState,
  onUpdateAiState,
  onOpenAiSettings,
}: CvVaultViewProps) {
  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  const [mode, setMode] = useState<'upload' | 'create'>('upload');
  const [parsing, setParsing] = useState(false);
  const [deepScanning, setDeepScanning] = useState(false);
  const [stagedReview, setStagedReview] = useState<ParsedCvReview | null>(null);
  const [deepResult, setDeepResult] = useState<DeepCvAutofillResult | null>(null);
  const [deepNotice, setDeepNotice] = useState<string | null>(null);
  const [pendingUpload, setPendingUpload] = useState<PendingUploadBuffer | null>(null);
  const [knownFingerprints, setKnownFingerprints] = useState<string[]>([]);

  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newProfileKind, setNewProfileKind] = useState<CareerProfileKind>('general');
  const [newProfileLabel, setNewProfileLabel] = useState('');

  const [showManualEditor, setShowManualEditor] = useState(false);
  const [newSkill, setNewSkill] = useState('');
  const [newLang, setNewLang] = useState('');
  const [newRole, setNewRole] = useState('');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = useState(false);
  const scanAbortRef = useRef<AbortController | null>(null);

  if (!activeProfile) {
    return (
      <div className="page-container">
        <EmptyState
          icon={<FileText size={20} />}
          title="No CV Profile Yet"
          description="Create your first CV profile or upload a PDF, Word, text, or photo CV."
          action={
            <button
              type="button"
              className="btn-primary"
              onClick={() => onCreateProfile('general', 'My Career Profile')}
            >
              <Plus size={14} /> Create My Profile
            </button>
          }
        />
      </div>
    );
  }

  const countryMeta = getCountryConfig(activeProfile.countryCode);
  const ocrProvider = aiState?.assignments['cv-matching'].provider ?? 'gemini';
  const hasAiKey = Boolean(aiState && aiState.keys[ocrProvider].apiKey.trim().length >= 8);
  const profileConfigured = isCareerProfileConfigured(activeProfile);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setParsing(true);
    setDeepResult(null);
    setDeepNotice(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      setPendingUpload({
        fileName: file.name,
        mimeType: file.type || '',
        bytes,
      });

      const parsed = await parseCvFile(file, {
        existingFingerprints: knownFingerprints,
        allowDuplicate: true,
      });
      setStagedReview(parsed);
    } finally {
      setParsing(false);
    }
  };

  const handleRunDeepAiOcr = async () => {
    if (!pendingUpload || deepScanning) return;
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    setDeepScanning(true);
    setDeepNotice(null);
    try {
      const res = await runDeepCvOcrAndAutofillTask({
        fileName: pendingUpload.fileName,
        mimeType: pendingUpload.mimeType,
        bytes: pendingUpload.bytes,
        extractedText: stagedReview?.rawText ?? '',
        state: aiState,
        signal: controller.signal,
        onStateChange: onUpdateAiState,
      });

      setDeepResult(res.data);
      if (stagedReview) {
        setStagedReview({
          ...stagedReview,
          status: res.data.rawText || res.data.skills.length > 0 ? 'ready-for-review' : stagedReview.status,
          errorMessage:
            res.mode === 'live-byok' && (res.data.rawText || res.data.skills.length > 0)
              ? undefined
              : stagedReview.errorMessage,
          rawText: res.data.rawText || stagedReview.rawText,
          summary: res.data.summary || stagedReview.summary,
          skills: res.data.skills.length > 0 ? res.data.skills : stagedReview.skills,
          languages: res.data.languages.length > 0 ? res.data.languages : stagedReview.languages,
          qualifications: res.data.qualification
            ? [res.data.qualification]
            : stagedReview.qualifications,
          titles: res.data.targetRoles.length > 0 ? res.data.targetRoles : stagedReview.titles,
        });
      }

      setDeepNotice(
        res.mode === 'live-byok'
          ? `Deep AI scan complete using ${res.providerUsed.toUpperCase()} (${res.modelUsed}). Review the extracted details below and click Apply to fill your profile and CV builder.`
          : res.notification ||
            'No AI key connected yet. Connect a free Gemini key (reads scanned PDFs and photos natively) or OpenAI/OpenRouter key for deep OCR.'
      );
    } finally {
      setDeepScanning(false);
    }
  };

  const handleApproveReview = () => {
    if (!stagedReview) return;
    const hasDeepData = Boolean(
      deepResult &&
        (deepResult.fullName ||
          deepResult.skills.length > 0 ||
          deepResult.jobs.length > 0 ||
          deepResult.rawText.trim())
    );
    if (stagedReview.status === 'error' && !hasDeepData) return;

    let updated: CareerProfile;
    if (stagedReview.rawText.trim()) {
      const approvedReview: ParsedCvReview = {
        ...stagedReview,
        status: 'ready-for-review',
        approved: true,
      };
      updated = applyApprovedCvToCareerProfile(approvedReview, activeProfile);
    } else {
      updated = { ...activeProfile, cvFileName: stagedReview.fileName };
    }

    if (deepResult) {
      updated = {
        ...updated,
        fullName: deepResult.fullName || updated.fullName,
        email: deepResult.email || updated.email,
        phone: deepResult.phone || updated.phone,
        city: deepResult.city || updated.city,
        countryCode: deepResult.countryCode || updated.countryCode,
        kind: deepResult.category || updated.kind,
        qualification: deepResult.qualification || updated.qualification,
        experienceLevel:
          deepResult.experienceLevel !== 'unknown'
            ? deepResult.experienceLevel
            : updated.experienceLevel,
        skills:
          deepResult.skills.length > 0
            ? Array.from(new Set([...deepResult.skills]))
            : updated.skills,
        languages:
          deepResult.languages.length > 0
            ? Array.from(new Set([...deepResult.languages]))
            : updated.languages,
        targetRoles:
          deepResult.targetRoles.length > 0
            ? Array.from(new Set([...deepResult.targetRoles]))
            : updated.targetRoles,
        updatedAtIso: new Date().toISOString(),
      };

      const existingDraft = loadCvDraft(activeProfile.id);
      saveCvDraft(activeProfile.id, {
        ...existingDraft,
        summary: deepResult.summary || existingDraft.summary,
        education: deepResult.education || existingDraft.education,
        jobs: deepResult.jobs.length > 0 ? deepResult.jobs : existingDraft.jobs,
      });
    }

    onUpdateProfile(updated);
    if (stagedReview.fingerprint && !knownFingerprints.includes(stagedReview.fingerprint)) {
      setKnownFingerprints((prev) => [...prev, stagedReview.fingerprint]);
    }
    setStagedReview(null);
    setDeepResult(null);
    setPendingUpload(null);
    setDeepNotice(null);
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

  const toggleWorkMode = (workMode: WorkMode) => {
    const exists = activeProfile.targetWorkModes.includes(workMode);
    const next = exists
      ? activeProfile.targetWorkModes.filter((m) => m !== workMode)
      : [...activeProfile.targetWorkModes, workMode];
    onUpdateProfile({
      ...activeProfile,
      targetWorkModes: next,
      updatedAtIso: new Date().toISOString(),
    });
  };

  return (
    <div className="page-container" style={{ maxWidth: '1080px' }}>
      <SectionHeader
        kicker="My CV & Categories"
        title="Your CV, Made Simple"
        subtitle="Upload an existing CV (PDF, Word, or photo) to auto-fill your profile with AI OCR, or create a brand-new CV in the format you choose."
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={onExportAllJson}>
              <Download size={14} aria-hidden="true" />
              <span>Backup</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmWipe((v) => !v)}
              style={{ color: 'var(--danger-ink)', borderColor: 'var(--danger-border)' }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Clear All Data</span>
            </button>
          </>
        }
      />

      {confirmWipe && (
        <div style={{ marginBottom: '14px' }}>
          <Sheet subtle ariaLabel="Confirm local data wipe">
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
                  Erase all saved CVs, saved jobs, searches, and browser AI keys?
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
                    setDeepResult(null);
                  }}
                >
                  Confirm Clear All
                </button>
              </div>
            </div>
          </Sheet>
        </div>
      )}

      {/* Compact Saved Categories Bar */}
      <Sheet ariaLabel="Saved CV categories">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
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
                  {p.cvFileName ? (
                    <span style={{ fontSize: '11px', opacity: 0.78 }}>(CV)</span>
                  ) : configured ? (
                    <span style={{ fontSize: '11px', opacity: 0.78 }}>(Ready)</span>
                  ) : null}
                </button>
              );
            })}
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setShowAddCategory((v) => !v)}
            >
              <Plus size={14} aria-hidden="true" />
              <span>New Category CV</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {onDuplicateProfile && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => onDuplicateProfile(activeProfile)}
              >
                <Copy size={13} aria-hidden="true" />
                <span>Duplicate</span>
              </button>
            )}
            {profiles.length > 1 && !confirmDeleteProfile && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setConfirmDeleteProfile(true)}
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Delete</span>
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

        {showAddCategory && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              marginTop: '12px',
              paddingTop: '12px',
              borderTop: '1px solid var(--border)',
            }}
          >
            <select
              aria-label="Job category"
              className="select-control"
              style={{ width: 'auto' }}
              value={newProfileKind}
              onChange={(e) => setNewProfileKind(e.target.value as CareerProfileKind)}
            >
              {JOB_CATEGORIES.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="input-control"
              style={{ width: '210px' }}
              placeholder="Name this CV (e.g. Retail CV)..."
              value={newProfileLabel}
              onChange={(e) => setNewProfileLabel(e.target.value)}
            />
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                const label =
                  newProfileLabel.trim() ||
                  JOB_CATEGORIES.find((k) => k.value === newProfileKind)?.label ||
                  'My CV';
                onCreateProfile(newProfileKind, label);
                setNewProfileLabel('');
                setShowAddCategory(false);
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Create</span>
            </button>
          </div>
        )}
      </Sheet>

      {/* Primary Two-Choice Mode Switch */}
      <div
        role="tablist"
        aria-label="CV workflow mode"
        style={{
          display: 'flex',
          gap: '8px',
          marginTop: '14px',
          marginBottom: '14px',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'upload'}
          className={mode === 'upload' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setMode('upload')}
        >
          <Upload size={15} aria-hidden="true" />
          <span>Upload &amp; Scan Existing CV</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'create'}
          className={mode === 'create' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setMode('create')}
        >
          <FilePlus2 size={15} aria-hidden="true" />
          <span>Create a New CV with AI</span>
        </button>
      </div>

      {/* MODE 1: UPLOAD & DEEP AI OCR AUTO-FILL */}
      {mode === 'upload' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <Sheet ariaLabel="Upload and scan CV">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '14px',
                padding: '16px',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border-strong)',
                background: 'var(--bg-tint)',
              }}
            >
              <div style={{ maxWidth: '62ch' }}>
                <div style={{ fontWeight: 700, fontSize: '15px', marginBottom: '4px' }}>
                  Upload your CV — PDF, Word (.docx), Text, or a clear Photo (.png / .jpg)
                </div>
                <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  Active file:{' '}
                  <strong>{activeProfile.cvFileName || 'None uploaded yet'}</strong>. Text PDFs and
                  Word files are read right in your browser; connect your optional AI key for deep
                  OCR on scanned PDFs, complex layouts, and photos.
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <label className="btn-primary" style={{ cursor: 'pointer' }}>
                  <Upload size={14} aria-hidden="true" />
                  <span>{parsing ? 'Reading CV...' : 'Choose CV File'}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
                    hidden
                    disabled={parsing}
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      void handleFileChange(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {!hasAiKey && onOpenAiSettings && (
                  <button type="button" className="btn-secondary" onClick={onOpenAiSettings}>
                    <KeyRound size={14} aria-hidden="true" />
                    <span>Connect AI Key for OCR</span>
                  </button>
                )}
              </div>
            </div>
          </Sheet>

          {/* Review-Before-Apply Panel + Deep AI OCR Action */}
          {stagedReview && (
            <Sheet ariaLabel="Review extracted CV before applying">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginBottom: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div className="editorial-kicker">Review Before Saving</div>
                  <h3 className="serif-heading" style={{ fontSize: '20px', fontWeight: 600 }}>
                    {stagedReview.fileName || 'Uploaded CV'}
                  </h3>
                  <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                    {stagedReview.fileType.toUpperCase()} ·{' '}
                    {(stagedReview.fileSizeBytes / 1024).toFixed(1)} KB
                    {stagedReview.pageCount ? ` · ${stagedReview.pageCount} page(s)` : ''}
                    {stagedReview.isDuplicate ? ' · Matches an already saved CV' : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {pendingUpload && (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={deepScanning}
                      onClick={() => void handleRunDeepAiOcr()}
                    >
                      <ScanText size={14} aria-hidden="true" />
                      <span>
                        {deepScanning
                          ? 'Scanning with AI...'
                          : hasAiKey
                          ? `Deep AI Scan & Auto-Fill (${ocrProvider.toUpperCase()})`
                          : 'Deep AI Scan & Auto-Fill'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    aria-label="Discard CV preview"
                    onClick={() => {
                      setStagedReview(null);
                      setDeepResult(null);
                      setPendingUpload(null);
                      setDeepNotice(null);
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {pendingUpload && (
                <p style={{ fontSize: '12px', color: 'var(--ink-muted)', marginBottom: '10px' }}>
                  {hasAiKey
                    ? `Deep AI Scan sends "${pendingUpload.fileName}" directly from your browser to your ${ocrProvider.toUpperCase()} key to OCR scanned pages and auto-fill your name, category, skills, education, and work history.`
                    : 'Tip: A free Google Gemini key can OCR scanned PDFs and photos directly from your browser. OpenAI and OpenRouter keys work on photos, Word files, and text PDFs.'}
                </p>
              )}

              {deepNotice && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--emerald-soft)',
                    border: '1px solid var(--emerald-border)',
                    color: 'var(--emerald)',
                    fontSize: '12.5px',
                    marginBottom: '12px',
                  }}
                >
                  {deepNotice}
                </div>
              )}

              {stagedReview.errorMessage && !deepResult && (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--amber-border)',
                    background: 'var(--amber-bg)',
                    color: 'var(--amber-ink)',
                    marginBottom: '12px',
                    fontSize: '13px',
                  }}
                >
                  <strong>Notice:</strong> {stagedReview.errorMessage}
                  {stagedReview.warnings[0]?.recommendation && (
                    <div style={{ marginTop: '4px' }}>{stagedReview.warnings[0].recommendation}</div>
                  )}
                </div>
              )}

              {stagedReview.warnings.length > 0 && !stagedReview.errorMessage && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
                  {stagedReview.warnings.map((w, idx) => (
                    <div
                      key={`${w.code}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '8px',
                        padding: '9px 12px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--amber-bg)',
                        border: '1px solid var(--amber-border)',
                        color: 'var(--amber-ink)',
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

              {(stagedReview.status !== 'error' || deepResult) && (
                <>
                  <div className="grid-2" style={{ marginBottom: '12px' }}>
                    <div>
                      <div className="field-label">
                        Detected Skills ({stagedReview.skills.length})
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                        {stagedReview.skills.length === 0 ? (
                          <span style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                            No skills detected yet — try Deep AI Scan above or add them after saving.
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

                    <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                      {deepResult?.fullName && (
                        <div>
                          <strong>Name:</strong> {deepResult.fullName}
                        </div>
                      )}
                      {deepResult?.category && (
                        <div style={{ marginTop: '4px' }}>
                          <strong>Category:</strong> {categoryLabelFor(deepResult.category)}
                        </div>
                      )}
                      <div style={{ marginTop: '4px' }}>
                        <strong>Education:</strong>{' '}
                        {stagedReview.qualifications.join(', ') || 'None detected'}
                      </div>
                      <div style={{ marginTop: '4px' }}>
                        <strong>Roles:</strong>{' '}
                        {stagedReview.titles.join(', ') || 'None detected'}
                      </div>
                      {deepResult && deepResult.jobs.length > 0 && (
                        <div style={{ marginTop: '4px' }}>
                          <strong>Work History Found:</strong> {deepResult.jobs.length} role(s) ready
                          for your CV Builder
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setStagedReview(null);
                        setDeepResult(null);
                        setPendingUpload(null);
                      }}
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={!stagedReview.rawText.trim() && !deepResult}
                      onClick={handleApproveReview}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>Apply to &ldquo;{activeProfile.label}&rdquo;</span>
                    </button>
                  </div>
                </>
              )}
            </Sheet>
          )}

          {/* Clean, Minimalist Profile Summary Card (No Wall of 25 Inputs!) */}
          <Sheet ariaLabel="Your current CV summary">
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h3 className="serif-heading" style={{ fontSize: '20px', margin: 0 }}>
                    {activeProfile.fullName || activeProfile.label}
                  </h3>
                  <span className="badge">{categoryLabelFor(activeProfile.kind)}</span>
                </div>
                <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: '4px 0 0 0' }}>
                  {[
                    activeProfile.city,
                    countryMeta?.name,
                    activeProfile.qualification || null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No personal details added yet — upload a CV or create one with AI.'}
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setMode('create')}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>Open CV Builder</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowManualEditor((v) => !v)}
                  aria-expanded={showManualEditor}
                >
                  <Pencil size={14} aria-hidden="true" />
                  <span>{showManualEditor ? 'Hide Manual Fields' : 'Edit Details Manually'}</span>
                  {showManualEditor ? (
                    <ChevronUp size={14} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {!profileConfigured ? (
              <p style={{ fontSize: '13.5px', color: 'var(--ink-muted)', margin: 0 }}>
                Upload a CV above to auto-fill your skills and background, or switch to{' '}
                <strong>Create a New CV with AI</strong> to build one from scratch.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {activeProfile.skills.length > 0 && (
                  <div>
                    <div className="field-label">Skills ({activeProfile.skills.length})</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {activeProfile.skills.map((skill) => (
                        <span key={skill} className="badge">
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {activeProfile.targetRoles.length > 0 && (
                  <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                    <strong>Looking for:</strong> {activeProfile.targetRoles.join(', ')}
                  </div>
                )}

                <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                  <strong>Languages:</strong> {activeProfile.languages.join(', ') || 'English'}
                  {' · '}
                  <strong>Searching in:</strong>{' '}
                  {activeProfile.targetCountries.length > 0
                    ? activeProfile.targetCountries.join(', ')
                    : 'Any country'}
                </div>
              </div>
            )}
          </Sheet>

          {/* Collapsible Manual Editor (Hidden by Default for Minimalism) */}
          {showManualEditor && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="grid-2">
                <Sheet ariaLabel="Profile identity and category">
                  <h3 className="serif-heading" style={{ fontSize: '18px', marginBottom: '12px' }}>
                    Basics &amp; Category
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div className="grid-2">
                      <div>
                        <label htmlFor="prof-label" className="field-label">
                          CV Label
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
                          Job Category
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
                          {JOB_CATEGORIES.map((k) => (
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
                          Full Name (Optional)
                        </label>
                        <input
                          id="prof-fullname"
                          className="input-control"
                          placeholder="Your name"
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
                          Email (Optional)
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
                          Country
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
                          placeholder="e.g. Durban, London"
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
                          Highest Qualification
                        </label>
                        <input
                          id="prof-qual"
                          className="input-control"
                          placeholder="e.g. Matric, Diploma, BCom, Nursing, Trade Certificate"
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
                          <option value="unknown">Any / Not set</option>
                          <option value="student-nqf-6-7">Student</option>
                          <option value="graduate-entry">Graduate / Entry-level</option>
                          <option value="junior-1-2">1–2 years</option>
                          <option value="mid-3-plus">3+ years</option>
                          <option value="senior-lead">Senior / Manager</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid-2">
                      <div>
                        <label htmlFor="prof-phone" className="field-label">
                          Phone (Optional)
                        </label>
                        <input
                          id="prof-phone"
                          className="input-control"
                          placeholder="For your downloaded CV only"
                          value={activeProfile.phone}
                          onChange={(e) =>
                            onUpdateProfile({
                              ...activeProfile,
                              phone: e.target.value,
                              updatedAtIso: new Date().toISOString(),
                            })
                          }
                        />
                      </div>
                      <div>
                        <label htmlFor="prof-portfolio" className="field-label">
                          Website or LinkedIn (Optional)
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

                <Sheet ariaLabel="Skills, preferences and privacy">
                  <h3 className="serif-heading" style={{ fontSize: '18px', marginBottom: '12px' }}>
                    Skills, Countries &amp; Privacy
                  </h3>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <div className="field-label">Skills ({activeProfile.skills.length})</div>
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
                          placeholder="Add skill (e.g. Customer Service, Excel, Nursing, Driving)..."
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

                    <div className="grid-2">
                      <div>
                        <div className="field-label">Jobs I Want</div>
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
                            placeholder="e.g. Receptionist, Nurse..."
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

                    <div>
                      <div className="field-label">Where I Want to Work</div>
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
                      <div className="field-label">Work Style</div>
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

                    <div
                      style={{
                        padding: '10px 12px',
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
                          <span>Optional Disability-Inclusive Preference</span>
                        </span>
                        <span className="badge badge-mono">
                          <Lock size={10} aria-hidden="true" /> Private
                        </span>
                      </div>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '12.5px',
                          fontWeight: 600,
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
                        <span>Highlight disability-inclusive employers (kept private on your device)</span>
                      </label>
                    </div>
                  </div>
                </Sheet>
              </div>

              <Sheet ariaLabel="Paste or edit raw CV text">
                <label htmlFor="prof-cvtext" className="field-label">
                  <span>Full CV Text ({activeProfile.cvFileName || 'Manual'})</span>
                  <span className="mono">{activeProfile.cvText.length} chars</span>
                </label>
                <textarea
                  id="prof-cvtext"
                  rows={5}
                  className="textarea-control"
                  placeholder="Optional: paste your CV text here directly..."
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
          )}
        </div>
      )}

      {/* MODE 2: CREATE A NEW CV WITH AI ASSISTANT & FORMAT PICKER */}
      {mode === 'create' && (
        <CvBuilder
          key={activeProfile.id}
          profile={activeProfile}
          aiState={aiState}
          onUpdateAiState={onUpdateAiState}
          onUpdateProfile={onUpdateProfile}
          onOpenAiSettings={onOpenAiSettings}
        />
      )}
    </div>
  );
}
