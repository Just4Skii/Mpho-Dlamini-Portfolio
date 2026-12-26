import { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  KeyRound,
  Plus,
  Printer,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { runAiCvDraftAssistantTask } from '../services/byokRouter';
import {
  buildCvDocx,
  CV_TEMPLATES,
  cvContent,
  formatJobs,
  type CvJob,
  type CvTemplateId,
} from '../services/cvDocx';
import { loadCvDraft, saveCvDraft, type CvDraft } from '../services/storage';
import type { AiControlCenterState, CareerProfile } from '../types';
import { Sheet } from './ui/EditorialPrimitives';

const EMPTY_JOB: CvJob = { title: '', employer: '', dates: '', duties: '' };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface CvBuilderProps {
  profile: CareerProfile;
  aiState?: AiControlCenterState;
  onUpdateAiState?: (next: AiControlCenterState) => void;
  onUpdateProfile?: (next: CareerProfile) => void;
  onOpenAiSettings?: () => void;
}

export function CvBuilder(props: CvBuilderProps) {
  return <CvBuilderEditor key={props.profile.id} {...props} />;
}

function CvBuilderEditor({
  profile,
  aiState,
  onUpdateAiState,
  onUpdateProfile,
  onOpenAiSettings,
}: CvBuilderProps) {
  const [draft, setDraft] = useState<CvDraft>(() => loadCvDraft(profile.id));
  const [template, setTemplate] = useState<CvTemplateId>('classic');
  const [assistantNotes, setAssistantNotes] = useState('');
  const [draftingAi, setDraftingAi] = useState(false);
  const [building, setBuilding] = useState(false);
  const [showManualSections, setShowManualSections] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeProvider = aiState?.assignments['cover-letter'].provider ?? 'gemini';
  const hasAiKey = Boolean(aiState && aiState.keys[activeProvider].apiKey.trim().length >= 8);

  const jobs: CvJob[] = draft.jobs && draft.jobs.length > 0 ? draft.jobs : [{ ...EMPTY_JOB }];

  const updateDraft = (patch: Partial<CvDraft>) => {
    const next: CvDraft = { ...draft, ...patch };
    setDraft(next);
    saveCvDraft(profile.id, next);
  };

  const updateJob = (index: number, patch: Partial<CvJob>) => {
    const nextJobs = jobs.map((job, idx) => (idx === index ? { ...job, ...patch } : job));
    updateDraft({ jobs: nextJobs });
  };

  const addJob = () => {
    updateDraft({ jobs: [...jobs, { ...EMPTY_JOB }] });
  };

  const removeJob = (index: number) => {
    const nextJobs = jobs.filter((_, idx) => idx !== index);
    updateDraft({ jobs: nextJobs.length > 0 ? nextJobs : [{ ...EMPTY_JOB }] });
  };

  const handleAiDraftCv = async () => {
    if (draftingAi) return;
    if (!assistantNotes.trim() && profile.skills.length === 0 && !profile.qualification) {
      setNotice({
        tone: 'warn',
        text: 'Write a few sentences about your experience, schooling, or strengths first so the assistant has real facts to work with.',
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setDraftingAi(true);
    setNotice(null);

    try {
      const res = await runAiCvDraftAssistantTask({
        userNotes: assistantNotes,
        templateId: template,
        profile,
        state: aiState,
        signal: controller.signal,
        onStateChange: onUpdateAiState,
      });

      const nextDraft: CvDraft = {
        ...draft,
        summary: res.data.summary || draft.summary,
        jobs: res.data.jobs.length > 0 ? res.data.jobs : draft.jobs,
        education: res.data.education || draft.education,
        references: res.data.references || draft.references,
      };
      setDraft(nextDraft);
      saveCvDraft(profile.id, nextDraft);

      if (onUpdateProfile) {
        const mergedSkills = Array.from(new Set([...profile.skills, ...res.data.skills]));
        const mergedRoles = Array.from(new Set([...profile.targetRoles, ...res.data.targetRoles]));
        onUpdateProfile({
          ...profile,
          skills: mergedSkills,
          qualification: res.data.qualification || profile.qualification,
          targetRoles: mergedRoles,
          updatedAtIso: new Date().toISOString(),
        });
      }

      setNotice({
        tone: res.mode === 'live-byok' ? 'info' : 'warn',
        text:
          res.mode === 'live-byok'
            ? `Drafted your ${CV_TEMPLATES[template].label} CV using ${res.providerUsed.toUpperCase()} (${res.modelUsed}). Check the live preview below and adjust anything before downloading.`
            : res.notification ||
              'Organised your notes locally without an AI key. Connect a free Gemini, OpenAI, or OpenRouter key for richer wording and automatic bullet points.',
      });
    } finally {
      setDraftingAi(false);
    }
  };

  const combinedExperience = [formatJobs(jobs), draft.experience.trim()].filter(Boolean).join('\n\n');
  const extras = {
    summary: draft.summary ?? '',
    references: draft.references ?? '',
  };
  const preview = cvContent(profile, combinedExperience, draft.education, template, extras);

  const handleDownload = async () => {
    setBuilding(true);
    setNotice(null);
    try {
      const bytes = await buildCvDocx(profile, combinedExperience, draft.education, template, extras);
      const url = URL.createObjectURL(
        new Blob([bytes.slice().buffer], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      );
      const a = document.createElement('a');
      a.href = url;
      const safeSlug = (profile.fullName || profile.label || 'cv')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      a.download = `${safeSlug || 'huntgrid'}-${template}-cv.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBuilding(false);
    }
  };

  const handlePrintPdf = () => {
    setNotice(null);
    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (!win) {
      setNotice({
        tone: 'warn',
        text: 'Pop-up blocked. Allow pop-ups for this site to print or save as PDF.',
      });
      return;
    }
    const pageSize = preview.template.paper === 'letter' ? 'letter' : 'A4';
    const sectionsHtml = preview.sections
      .map(
        (sec) => `
          <section>
            <h2>${escapeHtml(sec.title)}</h2>
            ${sec.lines.map((line) => `<p>${line ? escapeHtml(line) : '&nbsp;'}</p>`).join('')}
          </section>`
      )
      .join('');

    win.document.open();
    win.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(preview.name)} — CV</title>
    <style>
      @page { size: ${pageSize}; margin: 18mm; }
      body {
        font-family: "${preview.template.font}", sans-serif;
        color: #111111;
        font-size: 11pt;
        line-height: 1.45;
        margin: 0;
      }
      h1 { font-size: 18pt; margin: 0 0 4px 0; }
      .contact { font-size: 10pt; color: #333333; margin: 0 0 14px 0; }
      h2 {
        font-size: 13pt;
        color: #${preview.template.color};
        margin: 14px 0 4px 0;
        border-bottom: 1px solid #d4d4d4;
        padding-bottom: 2px;
      }
      p { margin: 2px 0; white-space: pre-wrap; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(preview.name)}</h1>
    ${preview.contact ? `<p class="contact">${escapeHtml(preview.contact)}</p>` : ''}
    ${sectionsHtml}
  </body>
</html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Step 1: Choose Format */}
      <Sheet ariaLabel="Choose a CV format">
        <div style={{ marginBottom: '10px' }}>
          <div className="editorial-kicker">Step 1 · Choose Format</div>
          <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '4px' }}>
            Pick the CV style &amp; country format you want
          </h3>
          <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
            Every format is clean, single-column, and ATS-friendly — saved privately in your browser.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="CV format templates"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}
        >
          {(Object.entries(CV_TEMPLATES) as Array<[CvTemplateId, (typeof CV_TEMPLATES)[CvTemplateId]]>).map(
            ([id, t]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={template === id}
                className={`chip ${template === id ? 'active' : ''}`}
                onClick={() => setTemplate(id)}
              >
                <span>{t.label}</span>
                <span style={{ fontSize: '11px', opacity: 0.78 }}>
                  ({t.paper === 'letter' ? 'US Letter' : 'A4'})
                </span>
              </button>
            )
          )}
        </div>
      </Sheet>

      {/* Step 2: AI CV Assistant */}
      <Sheet ariaLabel="AI CV writing assistant">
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
            <div className="editorial-kicker">Step 2 · Let AI Help Fill It In</div>
            <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '4px' }}>
              Describe your background in plain words
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
              No need to fill out dozens of boxes. Tell the assistant your experience, schooling,
              and strengths — it will write your CV in the <strong>{CV_TEMPLATES[template].label}</strong>{' '}
              format without inventing anything you didn&apos;t say.
            </p>
          </div>
          {!hasAiKey && onOpenAiSettings && (
            <button type="button" className="btn-secondary" onClick={onOpenAiSettings}>
              <KeyRound size={14} aria-hidden="true" />
              <span>Connect AI Key (Optional)</span>
            </button>
          )}
        </div>

        <label htmlFor="cv-ai-assistant-notes" className="field-label">
          Tell us about your work, school, skills, or what kind of job you want
        </label>
        <textarea
          id="cv-ai-assistant-notes"
          rows={4}
          className="textarea-control"
          placeholder="Example: I finished Matric in 2024 in Durban. I worked for 1 year as a cashier and stock clerk at Shoprite handling customer queries and weekly stock counts. I speak English and isiZulu, use Excel well, and am looking for retail, reception, or admin roles."
          value={assistantNotes}
          onChange={(e) => setAssistantNotes(e.target.value)}
        />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginTop: '10px',
          }}
        >
          <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
            {hasAiKey
              ? `Connected to your ${activeProvider.toUpperCase()} key · sends only the notes above (never saves to HuntGrid servers).`
              : 'Works right away with basic organising — connect a free Gemini, OpenAI, or OpenRouter key for full AI CV drafting.'}
          </span>
          <button
            type="button"
            className="btn-primary"
            disabled={draftingAi}
            onClick={() => void handleAiDraftCv()}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>{draftingAi ? 'Drafting CV...' : hasAiKey ? 'Draft CV with AI' : 'Auto-Fill CV from Notes'}</span>
          </button>
        </div>

        {notice && (
          <p
            role="status"
            style={{
              marginTop: '10px',
              marginBottom: 0,
              padding: '9px 12px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '12.5px',
              background: notice.tone === 'warn' ? 'var(--amber-bg)' : 'var(--emerald-soft)',
              border: `1px solid ${
                notice.tone === 'warn' ? 'var(--amber-border)' : 'var(--emerald-border)'
              }`,
              color: notice.tone === 'warn' ? 'var(--amber-ink)' : 'var(--emerald)',
            }}
          >
            {notice.text}
          </p>
        )}
      </Sheet>

      {/* Step 3: Live Preview, Download & Optional Fine-Tuning */}
      <Sheet ariaLabel="Live CV preview and download">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '12px',
          }}
        >
          <div>
            <div className="editorial-kicker">Step 3 · Preview &amp; Download</div>
            <h3 className="serif-heading" style={{ fontSize: '19px', margin: 0 }}>
              {preview.template.label} ({preview.template.paper === 'letter' ? 'US Letter' : 'A4'})
            </h3>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowManualSections((v) => !v)}
              aria-expanded={showManualSections}
            >
              {showManualSections ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
              <span>{showManualSections ? 'Hide Manual Editor' : 'Edit CV Sections'}</span>
            </button>
            <button type="button" className="btn-secondary" onClick={handlePrintPdf}>
              <Printer size={14} aria-hidden="true" />
              <span>Print or Save PDF</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={building}
              onClick={() => void handleDownload()}
            >
              <Download size={14} aria-hidden="true" />
              <span>{building ? 'Creating Word CV...' : 'Download Word CV'}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Manual Section Fine-Tuning */}
        {showManualSections && (
          <div
            style={{
              marginBottom: '16px',
              padding: '14px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'var(--bg-tint)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div>
              <label htmlFor="cv-builder-summary" className="field-label">
                Short Profile Summary
              </label>
              <textarea
                id="cv-builder-summary"
                rows={2}
                className="textarea-control"
                placeholder="2–3 plain sentences about your background and the kind of work you are applying for."
                value={draft.summary ?? ''}
                onChange={(e) => updateDraft({ summary: e.target.value })}
              />
            </div>

            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                <span className="field-label" style={{ margin: 0 }}>
                  Work History
                </span>
                <button type="button" className="btn-secondary" onClick={addJob}>
                  <Plus size={14} aria-hidden="true" />
                  <span>Add job</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {jobs.map((job, idx) => (
                  <div
                    key={idx}
                    style={{
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '10px',
                      padding: '10px',
                      background: 'var(--bg-paper)',
                    }}
                  >
                    <div className="grid-3" style={{ gap: '8px', marginBottom: '8px' }}>
                      <div>
                        <label htmlFor={`cv-job-title-${idx}`} className="field-label">
                          Job Title
                        </label>
                        <input
                          id={`cv-job-title-${idx}`}
                          type="text"
                          className="input-control"
                          placeholder="e.g. Cashier & Stock Clerk"
                          value={job.title}
                          onChange={(e) => updateJob(idx, { title: e.target.value })}
                        />
                      </div>
                      <div>
                        <label htmlFor={`cv-job-employer-${idx}`} className="field-label">
                          Employer
                        </label>
                        <input
                          id={`cv-job-employer-${idx}`}
                          type="text"
                          className="input-control"
                          placeholder="e.g. Shoprite"
                          value={job.employer}
                          onChange={(e) => updateJob(idx, { employer: e.target.value })}
                        />
                      </div>
                      <div>
                        <label htmlFor={`cv-job-dates-${idx}`} className="field-label">
                          Dates
                        </label>
                        <input
                          id={`cv-job-dates-${idx}`}
                          type="text"
                          className="input-control"
                          placeholder="e.g. 2024–2025"
                          value={job.dates}
                          onChange={(e) => updateJob(idx, { dates: e.target.value })}
                        />
                      </div>
                    </div>
                    <label htmlFor={`cv-job-duties-${idx}`} className="field-label">
                      Key Duties &amp; Achievements
                    </label>
                    <textarea
                      id={`cv-job-duties-${idx}`}
                      rows={2}
                      className="textarea-control"
                      placeholder="Handled till operations, customer queries, and weekly stock counts."
                      value={job.duties}
                      onChange={(e) => updateJob(idx, { duties: e.target.value })}
                    />
                    {jobs.length > 1 && (
                      <div style={{ marginTop: '6px', display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => removeJob(idx)}
                          aria-label={`Remove job ${idx + 1}`}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label htmlFor="cv-builder-experience" className="field-label">
                  Extra Experience or Volunteering (Optional)
                </label>
                <textarea
                  id="cv-builder-experience"
                  rows={3}
                  className="textarea-control"
                  placeholder="Volunteering, holiday work, or extra experience lines."
                  value={draft.experience}
                  onChange={(e) => updateDraft({ experience: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="cv-builder-education" className="field-label">
                  Education &amp; Certificates
                </label>
                <textarea
                  id="cv-builder-education"
                  rows={3}
                  className="textarea-control"
                  placeholder={
                    profile.qualification || 'e.g. National Senior Certificate (Matric) — 2024'
                  }
                  value={draft.education}
                  onChange={(e) => updateDraft({ education: e.target.value })}
                />
              </div>
            </div>

            {template === 'au' && (
              <div>
                <label htmlFor="cv-builder-references" className="field-label">
                  References (Shown on the Australian template only)
                </label>
                <textarea
                  id="cv-builder-references"
                  rows={2}
                  className="textarea-control"
                  placeholder="e.g. Available on request — or list referee name, role, and contact."
                  value={draft.references ?? ''}
                  onChange={(e) => updateDraft({ references: e.target.value })}
                />
              </div>
            )}
          </div>
        )}

        {/* Live Formatted Preview */}
        <div
          aria-label="Live CV preview"
          style={{
            background: '#ffffff',
            color: '#111111',
            border: '1px solid var(--border-subtle)',
            borderRadius: '10px',
            padding: '22px 26px',
            fontFamily: `"${preview.template.font}", sans-serif`,
            fontSize: '13.5px',
            lineHeight: 1.5,
          }}
        >
          <div style={{ fontSize: '20px', fontWeight: 700, marginBottom: '2px' }}>
            {preview.name}
          </div>
          {preview.contact && (
            <div style={{ fontSize: '12px', color: '#444444', marginBottom: '12px' }}>
              {preview.contact}
            </div>
          )}
          {preview.sections.length === 0 ? (
            <p style={{ color: '#666666', margin: 0, fontStyle: 'italic' }}>
              Use the assistant above or click &ldquo;Edit CV Sections&rdquo; to see your formatted
              CV live here.
            </p>
          ) : (
            preview.sections.map((sec) => (
              <div key={sec.key} style={{ marginTop: '10px' }}>
                <div
                  style={{
                    fontSize: '14.5px',
                    fontWeight: 700,
                    color: `#${preview.template.color}`,
                    borderBottom: '1px solid #e5e7eb',
                    paddingBottom: '2px',
                    marginBottom: '4px',
                  }}
                >
                  {sec.title}
                </div>
                {sec.lines.map((line, i) => (
                  <div key={i} style={{ minHeight: line ? undefined : '8px' }}>
                    {line}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </Sheet>
    </div>
  );
}
