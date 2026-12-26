import { useState } from 'react';
import { Download, Plus, Printer, Trash2 } from 'lucide-react';
import {
  buildCvDocx,
  CV_TEMPLATES,
  cvContent,
  formatJobs,
  type CvJob,
  type CvTemplateId,
} from '../services/cvDocx';
import { loadCvDraft, saveCvDraft, type CvDraft } from '../services/storage';
import type { CareerProfile } from '../types';
import { Sheet } from './ui/EditorialPrimitives';

const EMPTY_JOB: CvJob = { title: '', employer: '', dates: '', duties: '' };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function CvBuilder({ profile }: { profile: CareerProfile }) {
  return <CvBuilderEditor key={profile.id} profile={profile} />;
}

function CvBuilderEditor({ profile }: { profile: CareerProfile }) {
  const [draft, setDraft] = useState<CvDraft>(() => loadCvDraft(profile.id));
  const [template, setTemplate] = useState<CvTemplateId>('classic');
  const [building, setBuilding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
      setNotice('Pop-up blocked. Allow pop-ups for this site to print or save as PDF.');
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
    <div style={{ marginTop: '14px' }}>
      <Sheet ariaLabel="Build and download an ATS-friendly CV">
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '12px',
          }}
        >
          <div>
            <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '4px' }}>
              Build &amp; Download an ATS-Friendly CV
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
              Creates a clean single-column Word (.docx) or printable PDF CV using your saved
              profile details and skills. Everything you type below is saved locally in this browser.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handlePrintPdf}
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print or save as PDF</span>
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

        {notice && (
          <p
            role="status"
            style={{
              fontSize: '12.5px',
              color: 'var(--vermilion)',
              marginBottom: '10px',
            }}
          >
            {notice}
          </p>
        )}

        <div className="grid-2" style={{ marginBottom: '12px' }}>
          <div>
            <label htmlFor="cv-builder-template" className="field-label">
              Template &amp; Regional Format
            </label>
            <select
              id="cv-builder-template"
              className="select-control"
              value={template}
              onChange={(e) => setTemplate(e.target.value as CvTemplateId)}
            >
              {Object.entries(CV_TEMPLATES).map(([id, t]) => (
                <option key={id} value={id}>
                  {t.label} ({t.paper === 'letter' ? 'US Letter' : 'A4'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cv-builder-summary" className="field-label">
              Short Profile (Optional)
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
        </div>

        <div style={{ marginBottom: '12px' }}>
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
              Work Experience — Structured Roles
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
                  background: 'var(--surface-paper)',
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

        <div className="grid-2" style={{ marginBottom: '12px' }}>
          <div>
            <label htmlFor="cv-builder-experience" className="field-label">
              Additional Experience Notes (Optional)
            </label>
            <textarea
              id="cv-builder-experience"
              rows={4}
              className="textarea-control"
              placeholder="Volunteering, holiday work, or extra experience lines."
              value={draft.experience}
              onChange={(e) => updateDraft({ experience: e.target.value })}
            />
          </div>

          <div>
            <label htmlFor="cv-builder-education" className="field-label">
              Education &amp; Certificates (Optional)
            </label>
            <textarea
              id="cv-builder-education"
              rows={4}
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
          <div style={{ marginBottom: '12px' }}>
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

        <div>
          <div className="field-label" style={{ marginBottom: '6px' }}>
            Live Preview ({preview.template.label} ·{' '}
            {preview.template.paper === 'letter' ? 'US Letter' : 'A4'})
          </div>
          <div
            aria-label="Live CV preview"
            style={{
              background: '#ffffff',
              color: '#111111',
              border: '1px solid var(--border-subtle)',
              borderRadius: '10px',
              padding: '20px 24px',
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
                Add skills, experience, or education above to preview your CV here.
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
        </div>
      </Sheet>
    </div>
  );
}
