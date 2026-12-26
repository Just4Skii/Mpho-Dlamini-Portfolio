import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  FileText,
  KeyRound,
  Plus,
  ScanText,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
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

  const [mode, setMode] = useState<'studio' | 'upload'>('studio');
  const [studioRevision, setStudioRevision] = useState(0);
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
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = useState(false);
  const scanAbortRef = useRef<AbortController | null>(null);

  if (!activeProfile) {
    return (
      <div className="page-container">
        <EmptyState
          icon={<FileText size={20} />}
          title="No CV Created Yet"
          description="Start your first guided CV or upload an existing PDF, Word, text, or photo CV."
          action={
            <button
              type="button"
              className="btn-primary"
              onClick={() => onCreateProfile('general', 'My Career Profile')}
            >
              <Plus size={14} /> Create My CV
            </button>
          }
        />
      </div>
    );
  }

  const ocrProvider = aiState?.assignments['cv-matching'].provider ?? 'gemini';
  const hasAiKey = Boolean(aiState && aiState.keys[ocrProvider].apiKey.trim().length >= 8);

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
          status:
            res.data.rawText || res.data.skills.length > 0
              ? 'ready-for-review'
              : stagedReview.status,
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
          ? `Deep AI scan complete using ${res.providerUsed.toUpperCase()} (${res.modelUsed}). Click Apply to open your auto-filled CV in the live split-screen studio.`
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

    const existingDraft = loadCvDraft(activeProfile.id);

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

      const eduLines = (deepResult.education || deepResult.qualification || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      saveCvDraft(activeProfile.id, {
        ...existingDraft,
        desiredJobTitle: deepResult.targetRoles[0] || existingDraft.desiredJobTitle,
        summary: deepResult.summary || existingDraft.summary,
        education: deepResult.education || existingDraft.education,
        educationItems:
          eduLines.length > 0
            ? eduLines.map((degree) => ({
                degree,
                institution: '',
                location: '',
                dates: '',
                summary: '',
              }))
            : existingDraft.educationItems,
        jobs: deepResult.jobs.length > 0 ? deepResult.jobs : existingDraft.jobs,
        completedWizard: true,
      });
    } else {
      saveCvDraft(activeProfile.id, {
        ...existingDraft,
        desiredJobTitle: stagedReview.titles[0] || existingDraft.desiredJobTitle,
        summary: stagedReview.summary || existingDraft.summary,
        education: stagedReview.qualifications.join('\n') || existingDraft.education,
        completedWizard: true,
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
    setStudioRevision((n) => n + 1);
    setMode('studio');
  };

  return (
    <div className="page-container" style={{ maxWidth: '1320px' }}>
      <SectionHeader
        kicker="100% Free CV Studio"
        title="Build or Upload Your CV"
        subtitle="Guided step-by-step CV builder with live preview, role skill suggestions, AI writing & OCR auto-fill, and free Word, PDF, and TXT downloads."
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

      {/* Saved CV Categories + Primary Mode Switch */}
      <Sheet ariaLabel="Saved CVs and entry mode">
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
              <span>New CV</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className={mode === 'studio' ? 'btn-primary' : 'btn-secondary'}
              onClick={() => setMode('studio')}
            >
              <FilePlus2 size={14} aria-hidden="true" />
              <span>Guided CV Studio</span>
            </button>
            <button
              type="button"
              className={mode === 'upload' ? 'btn-primary' : 'btn-secondary'}
              onClick={() => setMode('upload')}
            >
              <Upload size={14} aria-hidden="true" />
              <span>Upload Existing CV</span>
            </button>

            {onDuplicateProfile && (
              <button
                type="button"
                className="btn-ghost"
                aria-label="Duplicate active CV"
                onClick={() => onDuplicateProfile(activeProfile)}
              >
                <Copy size={13} aria-hidden="true" />
              </button>
            )}
            {profiles.length > 1 && !confirmDeleteProfile && (
              <button
                type="button"
                className="btn-ghost"
                aria-label="Delete active CV"
                onClick={() => setConfirmDeleteProfile(true)}
              >
                <Trash2 size={13} aria-hidden="true" />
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
                setMode('studio');
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Create</span>
            </button>
          </div>
        )}
      </Sheet>

      {/* MODE 1: SPLIT-SCREEN GUIDED CV STUDIO */}
      {mode === 'studio' && (
        <div style={{ marginTop: '14px' }}>
          <CvBuilder
            key={`${activeProfile.id}-${studioRevision}`}
            profile={activeProfile}
            aiState={aiState}
            onUpdateAiState={onUpdateAiState}
            onUpdateProfile={onUpdateProfile}
            onOpenAiSettings={onOpenAiSettings}
          />
        </div>
      )}

      {/* MODE 2: UPLOAD & DEEP AI OCR IMPORT INTO STUDIO */}
      {mode === 'upload' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '14px' }}>
          <Sheet ariaLabel="Upload existing CV to import">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '14px',
                padding: '20px',
                borderRadius: 'var(--radius-sm)',
                border: '1.5px dashed var(--border-strong)',
                background: 'var(--bg-tint)',
              }}
            >
              <div style={{ maxWidth: '64ch' }}>
                <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '4px' }}>
                  Upload your CV — we&apos;ll read it and fill the CV Studio for you
                </div>
                <div style={{ fontSize: '13.5px', color: 'var(--ink-secondary)' }}>
                  Supports <strong>PDF, Word (.docx), Text (.txt), and CV Photos (.png / .jpg)</strong>{' '}
                  up to 10 MB. Active file:{' '}
                  <strong>{activeProfile.cvFileName || 'None yet'}</strong>.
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
                  <div className="editorial-kicker">Review Before Importing</div>
                  <h3 className="serif-heading" style={{ fontSize: '20px', fontWeight: 600 }}>
                    {stagedReview.fileName || 'Uploaded CV'}
                  </h3>
                  <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                    {stagedReview.fileType.toUpperCase()} ·{' '}
                    {(stagedReview.fileSizeBytes / 1024).toFixed(1)} KB
                    {stagedReview.pageCount ? ` · ${stagedReview.pageCount} page(s)` : ''}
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
                            Try Deep AI Scan above or add skills inside the CV Studio.
                          </span>
                        ) : (
                          stagedReview.skills.map((sk) => (
                            <button
                              key={sk}
                              type="button"
                              className="chip active"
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
                      {deepResult && deepResult.jobs.length > 0 && (
                        <div style={{ marginTop: '4px' }}>
                          <strong>Work History Found:</strong> {deepResult.jobs.length} role(s)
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
                      <span>Import &amp; Open in CV Studio</span>
                    </button>
                  </div>
                </>
              )}
            </Sheet>
          )}
        </div>
      )}
    </div>
  );
}
