import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Layers,
  Palette,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { COUNTRIES } from '../config/countries';
import {
  CV_REWRITE_OPTIONS,
  runAiCvDraftAssistantTask,
  runAiCvRewriteTask,
  runAiSuggestSkillsTask,
  type CvRewriteMode,
} from '../services/byokRouter';
import {
  ATS_SAFE_FONTS,
  buildCvDocx,
  buildCvPlainText,
  CV_TEMPLATES,
  cvContent,
  FONT_SIZE_STEPS,
  formatEducationEntries,
  formatJobs,
  type CvEducationEntry,
  type CvExtraSection,
  type CvJob,
  type CvTemplateId,
} from '../services/cvDocx';
import {
  computeCvStrengthScore,
  EXTRA_SECTION_CATALOG,
  LANGUAGE_PROFICIENCY_OPTIONS,
  SKILL_LEVEL_CYCLE,
  suggestSkillsForJobTitle,
  type CvStudioStepId,
} from '../services/cvStudioEngine';
import { loadCvDraft, saveCvDraft, type CvDraft } from '../services/storage';
import type { AiControlCenterState, CareerProfile, CareerProfileKind, CountryCode } from '../types';
import { Sheet } from './ui/EditorialPrimitives';
import '../styles/cvStudio.css';

const EMPTY_JOB: CvJob = { title: '', employer: '', location: '', dates: '', current: false, duties: '' };
const EMPTY_EDU: CvEducationEntry = { degree: '', institution: '', location: '', dates: '', summary: '' };

const STUDIO_STEPS: ReadonlyArray<{ id: CvStudioStepId; number: number; title: string; subtitle: string }> = [
  { id: 'personal', number: 1, title: 'Personal Details', subtitle: 'Your contact info and desired job title' },
  { id: 'work', number: 2, title: 'Work Experience', subtitle: 'Jobs, internships, holiday work, or practical roles' },
  { id: 'education', number: 3, title: 'Education', subtitle: 'School, college, university, or trade certificates' },
  { id: 'skills', number: 4, title: 'Skills', subtitle: 'Tap a skill to set its level or pick role suggestions' },
  { id: 'summary', number: 5, title: 'Profile Summary', subtitle: 'A clear 2–3 sentence introduction for employers' },
  { id: 'languages', number: 6, title: 'Languages', subtitle: 'Languages you speak and your proficiency level' },
  { id: 'extras', number: 7, title: 'Extra Sections', subtitle: 'Certificates, courses, references, hobbies, or custom blocks' },
];

const JOB_CATEGORY_OPTIONS: ReadonlyArray<{ value: CareerProfileKind; label: string }> = [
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
  return <CvStudioWorkspace key={props.profile.id} {...props} />;
}

function CvStudioWorkspace({
  profile,
  aiState,
  onUpdateAiState,
  onUpdateProfile,
  onOpenAiSettings,
}: CvBuilderProps) {
  const [draft, setDraft] = useState<CvDraft>(() => loadCvDraft(profile.id));
  const [activeTab, setActiveTab] = useState<'content' | 'design'>('content');
  const [viewMode, setViewMode] = useState<'wizard' | 'all'>(() =>
    loadCvDraft(profile.id).completedWizard ? 'all' : 'wizard'
  );
  const [currentStep, setCurrentStep] = useState<CvStudioStepId>('personal');
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [showScorePopover, setShowScorePopover] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [showQuickAiDraft, setShowQuickAiDraft] = useState(false);
  const [mobilePreviewVisible, setMobilePreviewVisible] = useState(false);
  const [zoomPct, setZoomPct] = useState(82);

  const [newSkill, setNewSkill] = useState('');
  const [newLang, setNewLang] = useState('');
  const [aiSkillSuggestions, setAiSkillSuggestions] = useState<string[] | null>(null);
  const [loadingSkillsAi, setLoadingSkillsAi] = useState(false);

  const [openRewriteMenuKey, setOpenRewriteMenuKey] = useState<string | null>(null);
  const [rewritingKey, setRewritingKey] = useState<string | null>(null);

  const [assistantNotes, setAssistantNotes] = useState('');
  const [draftingFullAi, setDraftingFullAi] = useState(false);
  const [buildingDocx, setBuildingDocx] = useState(false);
  const [savedLabel, setSavedLabel] = useState('Saved');
  const [notice, setNotice] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);

  const [customSectionTitle, setCustomSectionTitle] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const activeProvider = aiState?.assignments['cover-letter'].provider ?? 'gemini';
  const hasAiKey = Boolean(aiState && aiState.keys[activeProvider].apiKey.trim().length >= 8);

  const templateId: CvTemplateId = draft.design?.templateId ?? 'classic';
  const templateMeta = CV_TEMPLATES[templateId] ?? CV_TEMPLATES.classic;
  const accentColor = draft.design?.accentColor ?? templateMeta.color;
  const fontFamily = draft.design?.fontFamily ?? templateMeta.font;
  const fontSizeStep: 1 | 2 | 3 | 4 | 5 = draft.design?.fontSizeStep ?? 3;

  const jobs: CvJob[] = draft.jobs && draft.jobs.length > 0 ? draft.jobs : [{ ...EMPTY_JOB }];
  const educationItems: CvEducationEntry[] =
    draft.educationItems && draft.educationItems.length > 0
      ? draft.educationItems
      : draft.education.trim() || profile.qualification.trim()
      ? [
          {
            degree: draft.education.trim() || profile.qualification.trim(),
            institution: '',
            location: '',
            dates: '',
            summary: '',
          },
        ]
      : [{ ...EMPTY_EDU }];
  const extraSections: CvExtraSection[] = draft.extraSections ?? [];

  const updateDraft = (patch: Partial<CvDraft>) => {
    const next: CvDraft = { ...draft, ...patch };
    setDraft(next);
    saveCvDraft(profile.id, next);
    setSavedLabel('Saved just now');
  };

  const updateProfileField = (patch: Partial<CareerProfile>) => {
    if (!onUpdateProfile) return;
    onUpdateProfile({
      ...profile,
      ...patch,
      updatedAtIso: new Date().toISOString(),
    });
    setSavedLabel('Saved just now');
  };

  const updateDesign = (patch: Partial<NonNullable<CvDraft['design']>>) => {
    updateDraft({
      design: {
        templateId,
        accentColor,
        fontFamily,
        fontSizeStep,
        ...patch,
      },
    });
  };

  const handleSelectTemplate = (nextId: CvTemplateId) => {
    const t = CV_TEMPLATES[nextId];
    updateDraft({
      design: {
        templateId: nextId,
        accentColor: t.color,
        fontFamily: t.font,
        fontSizeStep,
      },
    });
  };

  const updateJob = (index: number, patch: Partial<CvJob>) => {
    const nextJobs = jobs.map((j, i) => (i === index ? { ...j, ...patch } : j));
    updateDraft({ jobs: nextJobs });
  };

  const moveJob = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= jobs.length) return;
    const copy = [...jobs];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    updateDraft({ jobs: copy });
  };

  const removeJob = (index: number) => {
    const next = jobs.filter((_, i) => i !== index);
    updateDraft({ jobs: next.length > 0 ? next : [{ ...EMPTY_JOB }] });
  };

  const updateEducation = (index: number, patch: Partial<CvEducationEntry>) => {
    const nextEdu = educationItems.map((e, i) => (i === index ? { ...e, ...patch } : e));
    updateDraft({
      educationItems: nextEdu,
      education: formatEducationEntries(nextEdu),
    });
    if (index === 0 && patch.degree !== undefined) {
      updateProfileField({ qualification: patch.degree });
    }
  };

  const removeEducation = (index: number) => {
    const next = educationItems.filter((_, i) => i !== index);
    const finalEdu = next.length > 0 ? next : [{ ...EMPTY_EDU }];
    updateDraft({
      educationItems: finalEdu,
      education: formatEducationEntries(finalEdu),
    });
  };

  const addSkill = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || profile.skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) return;
    updateProfileField({ skills: [...profile.skills, trimmed] });
  };

  const cycleSkillLevel = (skill: string) => {
    const current = draft.skillLevels?.[skill] ?? 'Standard';
    const nextIdx = (SKILL_LEVEL_CYCLE.indexOf(current) + 1) % SKILL_LEVEL_CYCLE.length;
    updateDraft({
      skillLevels: {
        ...(draft.skillLevels ?? {}),
        [skill]: SKILL_LEVEL_CYCLE[nextIdx],
      },
    });
  };

  const toggleExtraSection = (
    kind: CvExtraSection['kind'],
    defaultTitle: string
  ) => {
    const existing = extraSections.find((s) => s.kind === kind && kind !== 'custom');
    if (existing) {
      updateDraft({
        extraSections: extraSections.filter((s) => s.id !== existing.id),
      });
      return;
    }
    const created: CvExtraSection = {
      id: `${kind}-${Date.now().toString(36)}`,
      kind,
      title: defaultTitle,
      content: '',
      availableUponRequest: kind === 'references',
    };
    updateDraft({ extraSections: [...extraSections, created] });
  };

  const updateExtraSection = (id: string, patch: Partial<CvExtraSection>) => {
    updateDraft({
      extraSections: extraSections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const handlePhotoUpload = (file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 2 * 1024 * 1024) {
      setNotice({ tone: 'warn', text: 'Please pick a photo smaller than 2 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateDraft({ photoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunRewrite = async (params: {
    key: string;
    mode: CvRewriteMode;
    fieldType: 'work' | 'education' | 'summary';
    currentText: string;
    contextTitle?: string;
    contextOrganization?: string;
    onApply: (text: string) => void;
  }) => {
    if (rewritingKey) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setOpenRewriteMenuKey(null);
    setRewritingKey(params.key);
    setNotice(null);
    try {
      const res = await runAiCvRewriteTask({
        mode: params.mode,
        fieldType: params.fieldType,
        currentText: params.currentText,
        contextTitle: params.contextTitle,
        contextOrganization: params.contextOrganization,
        desiredJobTitle: draft.desiredJobTitle,
        profile,
        draft,
        state: aiState,
        signal: controller.signal,
        onStateChange: onUpdateAiState,
      });
      params.onApply(res.data);
      if (res.mode !== 'live-byok' && res.notification) {
        setNotice({
          tone: 'info',
          text: 'Drafted locally using your entered details. Connect a free Gemini, OpenAI, or OpenRouter key for richer AI rewriting.',
        });
      }
    } finally {
      setRewritingKey(null);
    }
  };

  const handleRefreshAiSkills = async () => {
    if (loadingSkillsAi) return;
    setLoadingSkillsAi(true);
    try {
      const res = await runAiSuggestSkillsTask({
        desiredJobTitle: draft.desiredJobTitle || profile.targetRoles[0] || '',
        category: profile.kind,
        existingSkills: profile.skills,
        state: aiState,
        onStateChange: onUpdateAiState,
      });
      setAiSkillSuggestions(res.data);
    } finally {
      setLoadingSkillsAi(false);
    }
  };

  const handleQuickFullAiDraft = async () => {
    if (draftingFullAi) return;
    if (!assistantNotes.trim()) {
      setNotice({
        tone: 'warn',
        text: 'Write a few plain sentences about your work, school, and strengths first.',
      });
      return;
    }
    setDraftingFullAi(true);
    setNotice(null);
    try {
      const res = await runAiCvDraftAssistantTask({
        userNotes: assistantNotes,
        templateId,
        profile,
        state: aiState,
        onStateChange: onUpdateAiState,
      });
      const nextEduItems: CvEducationEntry[] = res.data.education
        ? res.data.education
            .split('\n')
            .filter((l) => l.trim())
            .map((line) => ({ degree: line.trim(), institution: '', location: '', dates: '', summary: '' }))
        : educationItems;

      updateDraft({
        summary: res.data.summary || draft.summary,
        jobs: res.data.jobs.length > 0 ? res.data.jobs : draft.jobs,
        education: res.data.education || draft.education,
        educationItems: nextEduItems,
        references: res.data.references || draft.references,
        desiredJobTitle: draft.desiredJobTitle || res.data.targetRoles[0] || '',
      });
      updateProfileField({
        skills: Array.from(new Set([...profile.skills, ...res.data.skills])),
        qualification: res.data.qualification || profile.qualification,
        targetRoles: Array.from(new Set([...profile.targetRoles, ...res.data.targetRoles])),
      });
      setShowQuickAiDraft(false);
      setNotice({
        tone: 'info',
        text:
          res.mode === 'live-byok'
            ? `Filled your CV using ${res.providerUsed.toUpperCase()} (${res.modelUsed}). Review the live preview on the right!`
            : 'Organised your notes locally into your CV sections. Connect a free Gemini, OpenAI, or OpenRouter key for full AI drafting.',
      });
    } finally {
      setDraftingFullAi(false);
    }
  };

  // Live combined data for Preview, Word, PDF, TXT, and Score
  const combinedExperience = [formatJobs(jobs), draft.experience.trim()].filter(Boolean).join('\n\n');
  const combinedEducation =
    formatEducationEntries(educationItems) || draft.education.trim() || profile.qualification.trim();

  const moreContactLines = [
    [draft.moreDetails?.street, draft.moreDetails?.postalCode].filter(Boolean).join(', '),
    draft.moreDetails?.drivingLicense ? `Licence: ${draft.moreDetails.drivingLicense}` : '',
    draft.moreDetails?.nationality ? `Nationality: ${draft.moreDetails.nationality}` : '',
  ].filter(Boolean);

  const extrasPayload = {
    desiredJobTitle: draft.desiredJobTitle,
    summary: draft.summary ?? '',
    references:
      draft.references ||
      (extraSections.find((s) => s.kind === 'references')?.availableUponRequest
        ? 'Available upon request.'
        : extraSections.find((s) => s.kind === 'references')?.content ?? ''),
    moreContactLines,
    skillLevels: draft.skillLevels,
    languageLevels: draft.languageLevels,
    extraSections,
    design: {
      accentColor,
      fontFamily,
      fontSizeStep,
    },
  };

  const preview = cvContent(profile, combinedExperience, combinedEducation, templateId, extrasPayload);
  const sizeSpec = FONT_SIZE_STEPS[preview.resolvedSizeStep];

  const scoreReport = useMemo(
    () => computeCvStrengthScore(profile, draft),
    [profile, draft]
  );

  const suggestedSkills = useMemo(() => {
    const base =
      aiSkillSuggestions ??
      suggestSkillsForJobTitle(
        draft.desiredJobTitle || profile.targetRoles[0] || '',
        profile.kind,
        profile.skills
      );
    const existingLower = new Set(profile.skills.map((s) => s.toLowerCase()));
    return base.filter((s) => !existingLower.has(s.toLowerCase())).slice(0, 8);
  }, [aiSkillSuggestions, draft.desiredJobTitle, profile.targetRoles, profile.kind, profile.skills]);

  const safeSlug =
    (profile.fullName || draft.desiredJobTitle || profile.label || 'cv')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'huntgrid';

  const handleDownloadWord = async () => {
    setShowDownloadMenu(false);
    setBuildingDocx(true);
    setNotice(null);
    try {
      const bytes = await buildCvDocx(
        profile,
        combinedExperience,
        combinedEducation,
        templateId,
        extrasPayload
      );
      const url = URL.createObjectURL(
        new Blob([bytes.slice().buffer], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeSlug}-${templateId}-cv.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBuildingDocx(false);
    }
  };

  const handleDownloadTxt = () => {
    setShowDownloadMenu(false);
    const text = buildCvPlainText(
      profile,
      combinedExperience,
      combinedEducation,
      templateId,
      extrasPayload
    );
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeSlug}-${templateId}-cv.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    setShowDownloadMenu(false);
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
        font-family: "${escapeHtml(preview.resolvedFont)}", sans-serif;
        color: #111111;
        font-size: ${Math.round(sizeSpec.bodyHalfPt / 2)}pt;
        line-height: 1.48;
        margin: 0;
      }
      .header-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 10px; }
      .photo { width: 68px; height: 68px; border-radius: 8px; object-fit: cover; }
      h1 { font-size: ${Math.round(sizeSpec.nameHalfPt / 2)}pt; margin: 0 0 2px 0; }
      .subtitle { font-size: ${Math.round(sizeSpec.bodyHalfPt / 2) + 1}pt; font-weight: 600; color: #${escapeHtml(preview.resolvedColor)}; margin: 0 0 4px 0; }
      .contact { font-size: ${Math.max(9, Math.round(sizeSpec.bodyHalfPt / 2) - 1)}pt; color: #374151; margin: 0; }
      h2 {
        font-size: ${Math.round(sizeSpec.headingHalfPt / 2)}pt;
        color: #${escapeHtml(preview.resolvedColor)};
        margin: 14px 0 4px 0;
        border-bottom: 1px solid #d1d5db;
        padding-bottom: 2px;
      }
      p { margin: 2px 0; white-space: pre-wrap; }
    </style>
  </head>
  <body>
    <div class="header-row">
      <div>
        <h1>${escapeHtml(preview.name)}</h1>
        ${preview.subtitle ? `<p class="subtitle">${escapeHtml(preview.subtitle)}</p>` : ''}
        ${preview.contact ? `<p class="contact">${escapeHtml(preview.contact)}</p>` : ''}
      </div>
      ${draft.photoDataUrl ? `<img class="photo" src="${draft.photoDataUrl}" alt="" />` : ''}
    </div>
    ${sectionsHtml}
  </body>
</html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  const currentStepIdx = STUDIO_STEPS.findIndex((s) => s.id === currentStep);
  const currentStepMeta = STUDIO_STEPS[currentStepIdx] ?? STUDIO_STEPS[0];

  const jumpToStep = (step: CvStudioStepId) => {
    setActiveTab('content');
    setCurrentStep(step);
    setShowScorePopover(false);
  };

  const renderAiRewriteControls = (cfg: {
    key: string;
    fieldType: 'work' | 'education' | 'summary';
    currentText: string;
    contextTitle?: string;
    contextOrganization?: string;
    onApply: (text: string) => void;
  }) => {
    const busy = rewritingKey === cfg.key;
    const hasText = cfg.currentText.trim().length > 0;
    const menuOpen = openRewriteMenuKey === cfg.key;
    return (
      <div className="cv-rewrite-menu">
        <button
          type="button"
          className="btn-secondary"
          disabled={Boolean(rewritingKey)}
          onClick={() =>
            void handleRunRewrite({
              ...cfg,
              mode: 'write-for-me',
            })
          }
          style={{ padding: '5px 10px', fontSize: '12px' }}
        >
          <Sparkles size={13} aria-hidden="true" />
          <span>{busy ? 'Writing...' : 'Write for me'}</span>
        </button>

        {hasText && (
          <>
            <button
              type="button"
              className="btn-ghost"
              disabled={Boolean(rewritingKey)}
              aria-expanded={menuOpen}
              onClick={() => setOpenRewriteMenuKey(menuOpen ? null : cfg.key)}
              style={{ padding: '5px 9px', fontSize: '12px' }}
            >
              <Wand2 size={13} aria-hidden="true" />
              <span>AI Rewrite</span>
              <ChevronDown size={12} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div className="cv-rewrite-dropdown" role="menu">
                {CV_REWRITE_OPTIONS.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    role="menuitem"
                    onClick={() =>
                      void handleRunRewrite({
                        ...cfg,
                        mode: opt.mode,
                      })
                    }
                  >
                    <div style={{ fontWeight: 600 }}>{opt.label}</div>
                    <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                      {opt.description}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const showSection = (id: CvStudioStepId) => viewMode === 'all' || currentStep === id;

  return (
    <div className="cv-studio-shell">
      {/* Top Studio Command Bar (Content | Design, Step Picker, Score, 100% Free Download) */}
      <div className="cv-studio-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div className="cv-studio-segment" role="tablist" aria-label="CV studio tab">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'content'}
              onClick={() => setActiveTab('content')}
            >
              <FileText size={14} aria-hidden="true" />
              <span>Content</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'design'}
              onClick={() => setActiveTab('design')}
            >
              <Palette size={14} aria-hidden="true" />
              <span>Design</span>
            </button>
          </div>

          {activeTab === 'content' && (
            <>
              <select
                aria-label="Jump to CV step"
                className="select-control"
                style={{ width: 'auto', padding: '6px 10px', fontSize: '13px' }}
                value={viewMode === 'all' ? 'all' : currentStep}
                onChange={(e) => {
                  if (e.target.value === 'all') {
                    setViewMode('all');
                  } else {
                    setViewMode('wizard');
                    setCurrentStep(e.target.value as CvStudioStepId);
                  }
                }}
              >
                {STUDIO_STEPS.map((st) => (
                  <option key={st.id} value={st.id}>
                    Step {st.number} of {STUDIO_STEPS.length}: {st.title}
                  </option>
                ))}
                <option value="all">Full Editor (All Sections)</option>
              </select>

              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: '12.5px' }}
                onClick={() => setShowQuickAiDraft((v) => !v)}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>{showQuickAiDraft ? 'Hide AI Quick-Fill' : 'AI Quick-Fill from Notes'}</span>
              </button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>{savedLabel}</span>

          {/* Interactive CV Strength Score Popover */}
          <div className="cv-score-popover">
            <button
              type="button"
              className={`cv-score-pill ${scoreReport.score < 65 ? 'fair' : ''}`}
              aria-expanded={showScorePopover}
              onClick={() => setShowScorePopover((v) => !v)}
            >
              <span>CV Score: {scoreReport.score}/100</span>
              <span style={{ fontWeight: 500, opacity: 0.85 }}>· {scoreReport.tier}</span>
            </button>

            {showScorePopover && (
              <div className="cv-score-panel" role="dialog" aria-label="CV strength checklist">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '14px' }}>
                      CV Score: {scoreReport.score} / 100 ({scoreReport.tier})
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                      {scoreReport.completedCount} of {scoreReport.totalChecks} checks complete
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label="Close score checklist"
                    onClick={() => setShowScorePopover(false)}
                  >
                    <X size={14} />
                  </button>
                </div>

                {scoreReport.suggestions.length === 0 ? (
                  <p style={{ fontSize: '13px', color: 'var(--emerald)', margin: 0 }}>
                    Every core section is filled in! Review your live preview and download below.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    {scoreReport.suggestions.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '7px 9px',
                          borderRadius: '8px',
                          background: 'var(--bg-tint)',
                          fontSize: '12.5px',
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 700, color: 'var(--emerald)', marginRight: '5px' }}>
                            +{item.points}
                          </span>
                          <span>{item.label}</span>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '4px 9px', fontSize: '11.5px', flexShrink: 0 }}
                          onClick={() => {
                            setViewMode('wizard');
                            jumpToStep(item.step);
                          }}
                        >
                          {item.actionKind === 'suggest' ? 'Improve' : 'Fix'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-secondary cv-mobile-preview-toggle"
            onClick={() => setMobilePreviewVisible((v) => !v)}
          >
            {mobilePreviewVisible ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{mobilePreviewVisible ? 'Hide Preview' : 'Live Preview'}</span>
          </button>

          {/* 100% Free Download Menu (Word, PDF, TXT) */}
          <div className="cv-score-popover">
            <button
              type="button"
              className="btn-primary"
              disabled={buildingDocx}
              aria-expanded={showDownloadMenu}
              onClick={() => setShowDownloadMenu((v) => !v)}
            >
              <Download size={14} aria-hidden="true" />
              <span>{buildingDocx ? 'Creating...' : 'Download Free'}</span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>

            {showDownloadMenu && (
              <div className="cv-rewrite-dropdown" style={{ width: '230px' }} role="menu">
                <button type="button" role="menuitem" onClick={() => void handleDownloadWord()}>
                  <div style={{ fontWeight: 700 }}>Word Document (.docx)</div>
                  <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                    ATS-friendly with real headings
                  </div>
                </button>
                <button type="button" role="menuitem" onClick={handlePrintPdf}>
                  <div style={{ fontWeight: 700 }}>Print or Save as PDF</div>
                  <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                    Clean {preview.template.paper === 'letter' ? 'US Letter' : 'A4'} layout
                  </div>
                </button>
                <button type="button" role="menuitem" onClick={handleDownloadTxt}>
                  <div style={{ fontWeight: 700 }}>Plain Text (.txt)</div>
                  <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                    Easy copy-paste for online forms
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--radius-sm)',
            fontSize: '13px',
            background: notice.tone === 'warn' ? 'var(--amber-bg)' : 'var(--emerald-soft)',
            border: `1px solid ${
              notice.tone === 'warn' ? 'var(--amber-border)' : 'var(--emerald-border)'
            }`,
            color: notice.tone === 'warn' ? 'var(--amber-ink)' : 'var(--emerald)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className="btn-ghost"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Optional One-Box AI Quick-Fill Drawer */}
      {showQuickAiDraft && (
        <Sheet ariaLabel="AI quick fill CV from plain notes">
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: '8px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div className="editorial-kicker">AI Quick-Fill Assistant</div>
              <h3 className="serif-heading" style={{ fontSize: '18px', margin: 0 }}>
                Describe yourself in plain words — we&apos;ll fill the steps for you
              </h3>
            </div>
            {!hasAiKey && onOpenAiSettings && (
              <button type="button" className="btn-secondary" onClick={onOpenAiSettings}>
                <KeyRound size={13} aria-hidden="true" />
                <span>Connect AI Key</span>
              </button>
            )}
          </div>
          <textarea
            rows={3}
            className="textarea-control"
            placeholder="Example: I finished Matric in 2024 in Durban. Worked 1 year as a cashier & stock clerk at Shoprite handling customer queries and weekly stock counts. Speak English and isiZulu, good with Excel, looking for retail or admin roles."
            value={assistantNotes}
            onChange={(e) => setAssistantNotes(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowQuickAiDraft(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={draftingFullAi}
              onClick={() => void handleQuickFullAiDraft()}
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>{draftingFullAi ? 'Filling CV...' : 'Fill My CV Automatically'}</span>
            </button>
          </div>
        </Sheet>
      )}

      {/* SPLIT-SCREEN WORKSPACE: LEFT FORM PANE + RIGHT LIVE A4 PREVIEW */}
      <div className="cv-studio-grid">
        <div className="cv-studio-left">
          {activeTab === 'content' ? (
            <>
              {/* STEP 1: PERSONAL DETAILS */}
              {showSection('personal') && (
                <Sheet ariaLabel="Step 1 Personal details">
                  <div style={{ marginBottom: '12px' }}>
                    <div className="editorial-kicker">
                      {viewMode === 'wizard' ? 'Step 1 of 7' : 'Section 1'}
                    </div>
                    <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '2px' }}>
                      Personal Details
                    </h3>
                    <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
                      Your desired job title helps suggest relevant skills and tailors AI writing.
                    </p>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}>
                    <div>
                      <label htmlFor="studio-desired-role" className="field-label">
                        Desired Job Title
                      </label>
                      <input
                        id="studio-desired-role"
                        className="input-control"
                        placeholder="e.g. Cashier, Enrolled Nurse, Receptionist, Delivery Driver, Electrician..."
                        value={draft.desiredJobTitle ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateDraft({ desiredJobTitle: val });
                          setAiSkillSuggestions(null);
                          if (val.trim()) {
                            updateProfileField({
                              targetRoles: Array.from(
                                new Set([val.trim(), ...profile.targetRoles.slice(1)])
                              ),
                            });
                          }
                        }}
                      />
                    </div>

                    <div className="grid-2">
                      <div>
                        <label htmlFor="studio-fullname" className="field-label">
                          Full Name
                        </label>
                        <input
                          id="studio-fullname"
                          className="input-control"
                          placeholder="e.g. Alex Sample"
                          value={profile.fullName}
                          onChange={(e) => updateProfileField({ fullName: e.target.value })}
                        />
                      </div>
                      <div>
                        <label htmlFor="studio-email" className="field-label">
                          Email Address
                        </label>
                        <input
                          id="studio-email"
                          type="email"
                          className="input-control"
                          placeholder="you@example.com"
                          value={profile.email}
                          onChange={(e) => updateProfileField({ email: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid-2">
                      <div>
                        <label htmlFor="studio-phone" className="field-label">
                          Phone Number
                        </label>
                        <input
                          id="studio-phone"
                          className="input-control"
                          placeholder="e.g. 082 555 0100"
                          value={profile.phone}
                          onChange={(e) => updateProfileField({ phone: e.target.value })}
                        />
                      </div>
                      <div>
                        <label htmlFor="studio-city" className="field-label">
                          City / Town
                        </label>
                        <input
                          id="studio-city"
                          className="input-control"
                          placeholder="e.g. Durban, London, Berlin"
                          value={profile.city}
                          onChange={(e) => updateProfileField({ city: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid-2">
                      <div>
                        <label htmlFor="studio-country" className="field-label">
                          Country
                        </label>
                        <select
                          id="studio-country"
                          className="select-control"
                          value={profile.countryCode}
                          onChange={(e) =>
                            updateProfileField({
                              countryCode: e.target.value as CountryCode,
                              region: '',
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
                        <label htmlFor="studio-portfolio" className="field-label">
                          LinkedIn or Website (Optional)
                        </label>
                        <input
                          id="studio-portfolio"
                          className="input-control"
                          placeholder="https://linkedin.com/in/..."
                          value={profile.portfolioUrl}
                          onChange={(e) => updateProfileField({ portfolioUrl: e.target.value })}
                        />
                      </div>
                    </div>

                    {/* Optional Photo + Collapsible More Details */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                        paddingTop: '4px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <label className="btn-secondary" style={{ cursor: 'pointer', fontSize: '12.5px' }}>
                          <Upload size={13} aria-hidden="true" />
                          <span>{draft.photoDataUrl ? 'Change Photo' : 'Add Photo (Optional)'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            hidden
                            onChange={(e) => {
                              handlePhotoUpload(e.target.files?.[0] ?? null);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {draft.photoDataUrl && (
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => updateDraft({ photoDataUrl: '' })}
                          >
                            Remove photo
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setShowMoreDetails((v) => !v)}
                        aria-expanded={showMoreDetails}
                      >
                        <span>{showMoreDetails ? 'Less details' : 'More details (licence, address)'}</span>
                        {showMoreDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>

                    {showMoreDetails && (
                      <div
                        style={{
                          padding: '12px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-tint)',
                          border: '1px solid var(--border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div className="grid-2">
                          <div>
                            <label htmlFor="studio-street" className="field-label">
                              Street / Suburb (Optional)
                            </label>
                            <input
                              id="studio-street"
                              className="input-control"
                              value={draft.moreDetails?.street ?? ''}
                              onChange={(e) =>
                                updateDraft({
                                  moreDetails: { ...(draft.moreDetails ?? {}), street: e.target.value },
                                })
                              }
                            />
                          </div>
                          <div>
                            <label htmlFor="studio-postal" className="field-label">
                              Postal / ZIP Code
                            </label>
                            <input
                              id="studio-postal"
                              className="input-control"
                              value={draft.moreDetails?.postalCode ?? ''}
                              onChange={(e) =>
                                updateDraft({
                                  moreDetails: { ...(draft.moreDetails ?? {}), postalCode: e.target.value },
                                })
                              }
                            />
                          </div>
                        </div>
                        <div className="grid-2">
                          <div>
                            <label htmlFor="studio-licence" className="field-label">
                              Driving Licence (Optional)
                            </label>
                            <input
                              id="studio-licence"
                              className="input-control"
                              placeholder="e.g. Code 8 / Code 10 + PrDP / Full UK"
                              value={draft.moreDetails?.drivingLicense ?? ''}
                              onChange={(e) =>
                                updateDraft({
                                  moreDetails: {
                                    ...(draft.moreDetails ?? {}),
                                    drivingLicense: e.target.value,
                                  },
                                })
                              }
                            />
                          </div>
                          <div>
                            <label htmlFor="studio-nationality" className="field-label">
                              Nationality / Work Right (Optional)
                            </label>
                            <input
                              id="studio-nationality"
                              className="input-control"
                              placeholder="e.g. South African"
                              value={draft.moreDetails?.nationality ?? ''}
                              onChange={(e) =>
                                updateDraft({
                                  moreDetails: {
                                    ...(draft.moreDetails ?? {}),
                                    nationality: e.target.value,
                                  },
                                })
                              }
                            />
                          </div>
                        </div>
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
                            checked={profile.disabilityPreference.enabled}
                            onChange={(e) =>
                              updateProfileField({
                                disabilityPreference: {
                                  ...profile.disabilityPreference,
                                  enabled: e.target.checked,
                                },
                              })
                            }
                            style={{ accentColor: 'var(--emerald)' }}
                          />
                          <span>
                            Highlight disability-inclusive employers in HuntGrid search (private on this device, never printed on your CV)
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                </Sheet>
              )}

              {/* STEP 2: WORK EXPERIENCE */}
              {showSection('work') && (
                <Sheet ariaLabel="Step 2 Work experience">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '10px',
                      marginBottom: '12px',
                    }}
                  >
                    <div>
                      <div className="editorial-kicker">
                        {viewMode === 'wizard' ? 'Step 2 of 7' : 'Section 2'}
                      </div>
                      <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '2px' }}>
                        Work Experience
                      </h3>
                      <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
                        Include paid jobs, part-time work, holiday shifts, or volunteering.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => updateDraft({ jobs: [...jobs, { ...EMPTY_JOB }] })}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Add Role</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {jobs.map((job, idx) => {
                      const charLen = job.duties.trim().length;
                      return (
                        <div
                          key={idx}
                          style={{
                            border: '1px solid var(--border)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '12px',
                            background: 'var(--bg-tint)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: '8px',
                            }}
                          >
                            <strong style={{ fontSize: '13.5px' }}>
                              {job.title.trim() || `Role #${idx + 1}`}
                              {job.employer.trim() ? ` · ${job.employer.trim()}` : ''}
                            </strong>
                            <div style={{ display: 'flex', gap: '4px' }}>
                              {jobs.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    className="btn-ghost"
                                    aria-label={`Move role ${idx + 1} up`}
                                    disabled={idx === 0}
                                    onClick={() => moveJob(idx, -1)}
                                  >
                                    <ArrowUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-ghost"
                                    aria-label={`Move role ${idx + 1} down`}
                                    disabled={idx === jobs.length - 1}
                                    onClick={() => moveJob(idx, 1)}
                                  >
                                    <ArrowDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-ghost"
                                    aria-label={`Remove role ${idx + 1}`}
                                    onClick={() => removeJob(idx)}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="grid-2" style={{ marginBottom: '8px' }}>
                            <div>
                              <label htmlFor={`cv-job-title-${idx}`} className="field-label">
                                Job Title
                              </label>
                              <input
                                id={`cv-job-title-${idx}`}
                                className="input-control"
                                placeholder="e.g. Cashier & Stock Clerk"
                                value={job.title}
                                onChange={(e) => updateJob(idx, { title: e.target.value })}
                              />
                            </div>
                            <div>
                              <label htmlFor={`cv-job-employer-${idx}`} className="field-label">
                                Employer / Company
                              </label>
                              <input
                                id={`cv-job-employer-${idx}`}
                                className="input-control"
                                placeholder="e.g. Shoprite"
                                value={job.employer}
                                onChange={(e) => updateJob(idx, { employer: e.target.value })}
                              />
                            </div>
                          </div>

                          <div className="grid-2" style={{ marginBottom: '8px' }}>
                            <div>
                              <label htmlFor={`cv-job-location-${idx}`} className="field-label">
                                City / Location (Optional)
                              </label>
                              <input
                                id={`cv-job-location-${idx}`}
                                className="input-control"
                                placeholder="e.g. Durban"
                                value={job.location ?? ''}
                                onChange={(e) => updateJob(idx, { location: e.target.value })}
                              />
                            </div>
                            <div>
                              <div className="field-label">
                                <label htmlFor={`cv-job-dates-${idx}`}>Dates</label>
                                <label
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(job.current)}
                                    onChange={(e) => updateJob(idx, { current: e.target.checked })}
                                  />
                                  <span>Current role</span>
                                </label>
                              </div>
                              <input
                                id={`cv-job-dates-${idx}`}
                                className="input-control"
                                placeholder="e.g. Jan 2024 – Dec 2025"
                                value={job.dates}
                                onChange={(e) => updateJob(idx, { dates: e.target.value })}
                              />
                            </div>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '6px',
                              marginBottom: '6px',
                            }}
                          >
                            <label htmlFor={`cv-job-duties-${idx}`} className="field-label" style={{ margin: 0 }}>
                              Key Duties &amp; Results
                            </label>
                            {renderAiRewriteControls({
                              key: `work-${idx}`,
                              fieldType: 'work',
                              currentText: job.duties,
                              contextTitle: job.title,
                              contextOrganization: job.employer,
                              onApply: (text) => updateJob(idx, { duties: text }),
                            })}
                          </div>
                          <textarea
                            id={`cv-job-duties-${idx}`}
                            rows={4}
                            className="textarea-control"
                            placeholder="• Handled customer checkouts and daily cash balancing&#10;• Restocked shelves and assisted with weekly inventory counts"
                            value={job.duties}
                            onChange={(e) => updateJob(idx, { duties: e.target.value })}
                          />
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontSize: '11.5px',
                              color: 'var(--ink-muted)',
                              marginTop: '4px',
                            }}
                          >
                            <span>Recruiter tip: Aim for 3–4 short bullet points.</span>
                            <span>{charLen} / 200–400 chars</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Sheet>
              )}

              {/* STEP 3: EDUCATION */}
              {showSection('education') && (
                <Sheet ariaLabel="Step 3 Education">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '10px',
                      marginBottom: '12px',
                    }}
                  >
                    <div>
                      <div className="editorial-kicker">
                        {viewMode === 'wizard' ? 'Step 3 of 7' : 'Section 3'}
                      </div>
                      <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '2px' }}>
                        Education &amp; Qualifications
                      </h3>
                      <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
                        High school (Matric), college, university, or accredited trade training.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() =>
                        updateDraft({ educationItems: [...educationItems, { ...EMPTY_EDU }] })
                      }
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Add Education</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {educationItems.map((edu, idx) => (
                      <div
                        key={idx}
                        style={{
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--radius-sm)',
                          padding: '12px',
                          background: 'var(--bg-tint)',
                        }}
                      >
                        <div className="grid-2" style={{ marginBottom: '8px' }}>
                          <div>
                            <label htmlFor={`cv-edu-degree-${idx}`} className="field-label">
                              Qualification / Degree
                            </label>
                            <input
                              id={`cv-edu-degree-${idx}`}
                              className="input-control"
                              placeholder="e.g. National Senior Certificate (Matric) or Diploma in Nursing"
                              value={edu.degree}
                              onChange={(e) => updateEducation(idx, { degree: e.target.value })}
                            />
                          </div>
                          <div>
                            <label htmlFor={`cv-edu-inst-${idx}`} className="field-label">
                              School / College / University
                            </label>
                            <input
                              id={`cv-edu-inst-${idx}`}
                              className="input-control"
                              placeholder="e.g. Durban High School / TVET College"
                              value={edu.institution}
                              onChange={(e) => updateEducation(idx, { institution: e.target.value })}
                            />
                          </div>
                        </div>

                        <div className="grid-2" style={{ marginBottom: '8px' }}>
                          <div>
                            <label htmlFor={`cv-edu-dates-${idx}`} className="field-label">
                              Dates / Year Completed
                            </label>
                            <input
                              id={`cv-edu-dates-${idx}`}
                              className="input-control"
                              placeholder="e.g. 2021 – 2024"
                              value={edu.dates}
                              onChange={(e) => updateEducation(idx, { dates: e.target.value })}
                            />
                          </div>
                          <div>
                            <label htmlFor={`cv-edu-loc-${idx}`} className="field-label">
                              City (Optional)
                            </label>
                            <input
                              id={`cv-edu-loc-${idx}`}
                              className="input-control"
                              placeholder="e.g. Durban"
                              value={edu.location ?? ''}
                              onChange={(e) => updateEducation(idx, { location: e.target.value })}
                            />
                          </div>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '6px',
                            marginBottom: '6px',
                          }}
                        >
                          <label htmlFor={`cv-edu-summary-${idx}`} className="field-label" style={{ margin: 0 }}>
                            Key Subjects or Highlights (Optional)
                          </label>
                          {renderAiRewriteControls({
                            key: `edu-${idx}`,
                            fieldType: 'education',
                            currentText: edu.summary,
                            contextTitle: edu.degree,
                            contextOrganization: edu.institution,
                            onApply: (text) => updateEducation(idx, { summary: text }),
                          })}
                        </div>
                        <textarea
                          id={`cv-edu-summary-${idx}`}
                          rows={2}
                          className="textarea-control"
                          placeholder="e.g. Passed with Bachelor's endorsement; strong in Accounting and English."
                          value={edu.summary}
                          onChange={(e) => updateEducation(idx, { summary: e.target.value })}
                        />

                        {educationItems.length > 1 && (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => removeEducation(idx)}
                            >
                              <Trash2 size={13} />
                              <span>Remove</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </Sheet>
              )}

              {/* STEP 4: SKILLS (+ ROLE-CONTEXTUAL "OFTEN ASKED FOR" PILLS) */}
              {showSection('skills') && (
                <Sheet ariaLabel="Step 4 Skills">
                  <div style={{ marginBottom: '12px' }}>
                    <div className="editorial-kicker">
                      {viewMode === 'wizard' ? 'Step 4 of 7' : 'Section 4'}
                    </div>
                    <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '2px' }}>
                      Skills
                    </h3>
                    <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
                      Add your strengths below. Tap any added skill pill to cycle its level (Standard → Expert).
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <input
                      aria-label="Add a skill"
                      className="input-control"
                      placeholder="Type a skill and press Enter (e.g. Customer Service, Excel, Driving)..."
                      value={newSkill}
                      onChange={(e) => setNewSkill(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addSkill(newSkill);
                          setNewSkill('');
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        addSkill(newSkill);
                        setNewSkill('');
                      }}
                    >
                      Add
                    </button>
                  </div>

                  {profile.skills.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginBottom: '14px' }}>
                      {profile.skills.map((skill) => {
                        const lvl = draft.skillLevels?.[skill] ?? 'Standard';
                        return (
                          <span key={skill} className="chip active" style={{ gap: '6px' }}>
                            <button
                              type="button"
                              title="Tap to change skill level"
                              onClick={() => cycleSkillLevel(skill)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'inherit',
                                cursor: 'pointer',
                                fontWeight: 600,
                                padding: 0,
                              }}
                            >
                              {skill}
                              {lvl !== 'Standard' ? ` · ${lvl}` : ''}
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${skill}`}
                              onClick={() =>
                                updateProfileField({
                                  skills: profile.skills.filter((s) => s !== skill),
                                })
                              }
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'inherit',
                                cursor: 'pointer',
                                padding: 0,
                                display: 'inline-flex',
                              }}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* CVMaker-style "Often asked for <Desired Job Title>" One-Click Skill Pills */}
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-tint)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                        Often asked for{' '}
                        <strong>
                          {draft.desiredJobTitle?.trim() ||
                            JOB_CATEGORY_OPTIONS.find((c) => c.value === profile.kind)?.label ||
                            'your role'}
                        </strong>
                      </span>
                      {hasAiKey && (
                        <button
                          type="button"
                          className="btn-ghost"
                          disabled={loadingSkillsAi}
                          onClick={() => void handleRefreshAiSkills()}
                          style={{ fontSize: '12px', padding: '4px 8px' }}
                        >
                          <Sparkles size={12} />
                          <span>{loadingSkillsAi ? 'Suggesting...' : 'AI Suggestions'}</span>
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {suggestedSkills.length === 0 ? (
                        <span style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                          Great — you&apos;ve added all suggested skills for this role!
                        </span>
                      ) : (
                        suggestedSkills.map((sk) => (
                          <button
                            key={sk}
                            type="button"
                            className="chip"
                            onClick={() => addSkill(sk)}
                          >
                            <Plus size={12} aria-hidden="true" />
                            <span>{sk}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </Sheet>
              )}

              {/* STEP 5: PROFILE SUMMARY */}
              {showSection('summary') && (
                <Sheet ariaLabel="Step 5 Profile summary">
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
                      <div className="editorial-kicker">
                        {viewMode === 'wizard' ? 'Step 5 of 7' : 'Section 5'}
                      </div>
                      <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '2px' }}>
                        Profile Summary
                      </h3>
                      <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
                        A short 2–3 sentence intro combining your experience, schooling, and strengths.
                      </p>
                    </div>
                    {renderAiRewriteControls({
                      key: 'summary',
                      fieldType: 'summary',
                      currentText: draft.summary ?? '',
                      contextTitle: draft.desiredJobTitle,
                      onApply: (text) => updateDraft({ summary: text }),
                    })}
                  </div>

                  <textarea
                    id="cv-builder-summary"
                    aria-label="Profile summary"
                    rows={4}
                    className="textarea-control"
                    placeholder="Click 'Write for me' to draft an honest summary from your experience and skills, or write 2–3 sentences here."
                    value={draft.summary ?? ''}
                    onChange={(e) => updateDraft({ summary: e.target.value })}
                  />
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '11.5px',
                      color: 'var(--ink-muted)',
                      marginTop: '4px',
                    }}
                  >
                    <span>Keep it honest, clear, and focused on the work you want.</span>
                    <span>{(draft.summary ?? '').trim().length} / 200–400 chars</span>
                  </div>
                </Sheet>
              )}

              {/* STEP 6: LANGUAGES */}
              {showSection('languages') && (
                <Sheet ariaLabel="Step 6 Languages">
                  <div style={{ marginBottom: '12px' }}>
                    <div className="editorial-kicker">
                      {viewMode === 'wizard' ? 'Step 6 of 7' : 'Section 6'}
                    </div>
                    <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '2px' }}>
                      Languages
                    </h3>
                    <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
                      List the languages you speak and select your proficiency level.
                    </p>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                    {profile.languages.map((lang) => (
                      <div
                        key={lang}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '8px 10px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border)',
                          background: 'var(--bg-tint)',
                        }}
                      >
                        <strong style={{ fontSize: '13.5px' }}>{lang}</strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <select
                            aria-label={`${lang} proficiency`}
                            className="select-control"
                            style={{ width: 'auto', padding: '5px 8px', fontSize: '12.5px' }}
                            value={draft.languageLevels?.[lang] ?? ''}
                            onChange={(e) =>
                              updateDraft({
                                languageLevels: {
                                  ...(draft.languageLevels ?? {}),
                                  [lang]: e.target.value,
                                },
                              })
                            }
                          >
                            <option value="">No level shown</option>
                            {LANGUAGE_PROFICIENCY_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn-ghost"
                            aria-label={`Remove ${lang}`}
                            onClick={() =>
                              updateProfileField({
                                languages: profile.languages.filter((l) => l !== lang),
                              })
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      aria-label="Add language"
                      className="input-control"
                      placeholder="e.g. isiZulu, Afrikaans, German, French..."
                      value={newLang}
                      onChange={(e) => setNewLang(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const t = newLang.trim();
                          if (!t || profile.languages.includes(t)) return;
                          updateProfileField({ languages: [...profile.languages, t] });
                          setNewLang('');
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        const t = newLang.trim();
                        if (!t || profile.languages.includes(t)) return;
                        updateProfileField({ languages: [...profile.languages, t] });
                        setNewLang('');
                      }}
                    >
                      Add
                    </button>
                  </div>
                </Sheet>
              )}

              {/* STEP 7: EXTRA & CUSTOM SECTIONS */}
              {showSection('extras') && (
                <Sheet ariaLabel="Step 7 Extra sections">
                  <div style={{ marginBottom: '12px' }}>
                    <div className="editorial-kicker">
                      {viewMode === 'wizard' ? 'Step 7 of 7' : 'Section 7'}
                    </div>
                    <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '2px' }}>
                      Extra &amp; Custom Sections
                    </h3>
                    <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
                      Add only the sections that strengthen your application.
                    </p>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
                    {EXTRA_SECTION_CATALOG.map((item) => {
                      const active = extraSections.some((s) => s.kind === item.kind);
                      return (
                        <button
                          key={item.kind}
                          type="button"
                          className={`chip ${active ? 'active' : ''}`}
                          onClick={() => toggleExtraSection(item.kind, item.title)}
                        >
                          {active ? <Check size={12} /> : <Plus size={12} />}
                          <span>{item.title}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Extra Section Editors */}
                  {extraSections.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
                      {extraSections.map((sec) => {
                        const catalogMeta = EXTRA_SECTION_CATALOG.find((c) => c.kind === sec.kind);
                        return (
                          <div
                            key={sec.id}
                            style={{
                              padding: '12px',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--border)',
                              background: 'var(--bg-tint)',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                marginBottom: '8px',
                              }}
                            >
                              <input
                                aria-label="Section heading"
                                className="input-control"
                                style={{ fontWeight: 700, maxWidth: '280px' }}
                                value={sec.title}
                                onChange={(e) => updateExtraSection(sec.id, { title: e.target.value })}
                              />
                              <button
                                type="button"
                                className="btn-ghost"
                                aria-label={`Remove ${sec.title}`}
                                onClick={() =>
                                  updateDraft({
                                    extraSections: extraSections.filter((s) => s.id !== sec.id),
                                  })
                                }
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>

                            {sec.kind === 'references' && (
                              <label
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  fontSize: '12.5px',
                                  fontWeight: 600,
                                  marginBottom: '8px',
                                  cursor: 'pointer',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(sec.availableUponRequest)}
                                  onChange={(e) =>
                                    updateExtraSection(sec.id, {
                                      availableUponRequest: e.target.checked,
                                    })
                                  }
                                />
                                <span>Show &ldquo;Available upon request.&rdquo;</span>
                              </label>
                            )}

                            {!sec.availableUponRequest && (
                              <textarea
                                rows={3}
                                className="textarea-control"
                                placeholder={catalogMeta?.placeholder ?? 'Add entries, one per line...'}
                                value={sec.content}
                                onChange={(e) =>
                                  updateExtraSection(sec.id, { content: e.target.value })
                                }
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add Custom Section */}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      aria-label="Custom section title"
                      className="input-control"
                      placeholder="Add your own section (e.g. Projects, Achievements, Awards)..."
                      value={customSectionTitle}
                      onChange={(e) => setCustomSectionTitle(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        const title = customSectionTitle.trim();
                        if (!title) return;
                        toggleExtraSection('custom', title);
                        setCustomSectionTitle('');
                      }}
                    >
                      <Plus size={14} />
                      <span>Add Custom</span>
                    </button>
                  </div>
                </Sheet>
              )}

              {/* WIZARD NAVIGATION FOOTER */}
              {viewMode === 'wizard' && (
                <div className="cv-step-footer">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={currentStepIdx <= 0}
                    onClick={() => setCurrentStep(STUDIO_STEPS[currentStepIdx - 1].id)}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>Previous</span>
                  </button>

                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => {
                      setViewMode('all');
                      updateDraft({ completedWizard: true });
                    }}
                  >
                    <Layers size={14} aria-hidden="true" />
                    <span>View All Sections</span>
                  </button>

                  {currentStepIdx < STUDIO_STEPS.length - 1 ? (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => setCurrentStep(STUDIO_STEPS[currentStepIdx + 1].id)}
                    >
                      <span>Next: {STUDIO_STEPS[currentStepIdx + 1].title}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        updateDraft({ completedWizard: true });
                        setActiveTab('design');
                      }}
                    >
                      <Palette size={14} aria-hidden="true" />
                      <span>Finish &amp; Customize Design</span>
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            /* DESIGN TAB (Templates, Curated Swatches, Fonts, 5-Step Size, Category & Target Markets) */
            <>
              <Sheet ariaLabel="Choose CV template">
                <div className="editorial-kicker">Templates</div>
                <h3 className="serif-heading" style={{ fontSize: '20px', marginBottom: '10px' }}>
                  Choose a Regional ATS-Friendly Format
                </h3>
                <div className="cv-template-grid" role="radiogroup" aria-label="CV templates">
                  {(
                    Object.entries(CV_TEMPLATES) as Array<
                      [CvTemplateId, (typeof CV_TEMPLATES)[CvTemplateId]]
                    >
                  ).map(([id, t]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={templateId === id}
                      className={`cv-template-card ${templateId === id ? 'active' : ''}`}
                      onClick={() => handleSelectTemplate(id)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '6px',
                        }}
                      >
                        <strong style={{ fontSize: '13.5px' }}>{t.label}</strong>
                        <span className="badge" style={{ fontSize: '10.5px' }}>
                          {t.paper === 'letter' ? 'US Letter' : 'A4'}
                        </span>
                      </div>
                      <span style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                        {t.description}
                      </span>
                    </button>
                  ))}
                </div>
              </Sheet>

              <Sheet ariaLabel="Typography and accent colour">
                <div className="editorial-kicker">Styling</div>
                <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '12px' }}>
                  Colour, Font &amp; Size
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div className="field-label">Accent Colour</div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {templateMeta.swatches.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Select accent colour #${hex}`}
                          className={`cv-swatch-btn ${
                            accentColor.toUpperCase() === hex.toUpperCase() ? 'active' : ''
                          }`}
                          style={{ background: `#${hex}` }}
                          onClick={() => updateDesign({ accentColor: hex })}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="grid-2">
                    <div>
                      <label htmlFor="design-font" className="field-label">
                        Font Family (ATS-Safe)
                      </label>
                      <select
                        id="design-font"
                        className="select-control"
                        value={fontFamily}
                        onChange={(e) => updateDesign({ fontFamily: e.target.value })}
                      >
                        {ATS_SAFE_FONTS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="field-label">
                        <span>Text Size</span>
                        <span>{FONT_SIZE_STEPS[fontSizeStep].label}</span>
                      </div>
                      <div className="cv-size-scale" role="radiogroup" aria-label="Font size scale">
                        {([1, 2, 3, 4, 5] as const).map((step) => (
                          <button
                            key={step}
                            type="button"
                            role="radio"
                            aria-checked={fontSizeStep === step}
                            className={fontSizeStep === step ? 'active' : ''}
                            style={{ fontSize: `${10 + step * 1.5}px` }}
                            onClick={() => updateDesign({ fontSizeStep: step })}
                          >
                            A
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </Sheet>

              <Sheet ariaLabel="Job matching category and target countries">
                <div className="editorial-kicker">Job Matching</div>
                <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '10px' }}>
                  Category &amp; Target Countries
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div className="grid-2">
                    <div>
                      <label htmlFor="design-category" className="field-label">
                        Job Category
                      </label>
                      <select
                        id="design-category"
                        className="select-control"
                        value={profile.kind}
                        onChange={(e) =>
                          updateProfileField({ kind: e.target.value as CareerProfileKind })
                        }
                      >
                        {JOB_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="design-cv-label" className="field-label">
                        Saved CV Name
                      </label>
                      <input
                        id="design-cv-label"
                        className="input-control"
                        value={profile.label}
                        onChange={(e) => updateProfileField({ label: e.target.value })}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="field-label">Countries You Want to Match Jobs In</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      <button
                        type="button"
                        className={`chip ${
                          profile.targetCountries.includes('REMOTE_WORLDWIDE') ? 'active' : ''
                        }`}
                        onClick={() => {
                          const has = profile.targetCountries.includes('REMOTE_WORLDWIDE');
                          updateProfileField({
                            targetCountries: has
                              ? profile.targetCountries.filter((c) => c !== 'REMOTE_WORLDWIDE')
                              : [...profile.targetCountries, 'REMOTE_WORLDWIDE'],
                          });
                        }}
                      >
                        Remote Worldwide
                      </button>
                      {COUNTRIES.map((c) => {
                        const active = profile.targetCountries.includes(c.code);
                        return (
                          <button
                            key={c.code}
                            type="button"
                            className={`chip ${active ? 'active' : ''}`}
                            onClick={() =>
                              updateProfileField({
                                targetCountries: active
                                  ? profile.targetCountries.filter((x) => x !== c.code)
                                  : [...profile.targetCountries, c.code],
                              })
                            }
                          >
                            {c.flag} {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </Sheet>
            </>
          )}
        </div>

        {/* RIGHT PANE: PERSISTENT LIVE A4 / US LETTER PREVIEW + FLOATING CONTROL BAR */}
        <aside
          aria-label="Live CV preview"
          className={`cv-studio-preview-col ${mobilePreviewVisible ? '' : 'mobile-hidden'}`}
        >
          <div className="cv-preview-stage">
            <div
              className="cv-preview-paper-wrap"
              style={{
                transform: `scale(${zoomPct / 100})`,
                marginBottom: `${Math.round(((zoomPct - 100) / 100) * 842)}px`,
              }}
            >
              <article
                className={`cv-preview-paper ${preview.template.paper === 'letter' ? 'letter' : ''}`}
                style={{
                  fontFamily: `"${preview.resolvedFont}", sans-serif`,
                  fontSize: `${sizeSpec.previewPx}px`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '16px',
                    marginBottom: '12px',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: `${Math.round(sizeSpec.previewPx * 1.65)}px`,
                        fontWeight: 800,
                        lineHeight: 1.2,
                      }}
                    >
                      {preview.name}
                    </div>
                    {preview.subtitle && (
                      <div
                        style={{
                          fontSize: `${Math.round(sizeSpec.previewPx * 1.08)}px`,
                          fontWeight: 600,
                          color: `#${preview.resolvedColor}`,
                          marginTop: '2px',
                        }}
                      >
                        {preview.subtitle}
                      </div>
                    )}
                    {preview.contact && (
                      <div
                        style={{
                          fontSize: `${Math.max(10.5, sizeSpec.previewPx - 1.5)}px`,
                          color: '#4b5563',
                          marginTop: '4px',
                        }}
                      >
                        {preview.contact}
                      </div>
                    )}
                  </div>
                  {draft.photoDataUrl && (
                    <img
                      src={draft.photoDataUrl}
                      alt=""
                      style={{
                        width: '68px',
                        height: '68px',
                        borderRadius: '8px',
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                  )}
                </div>

                {preview.sections.length === 0 ? (
                  <p style={{ color: '#6b7280', fontStyle: 'italic', marginTop: '24px' }}>
                    Start filling {currentStepMeta.title} on the left — your CV updates live here on every keystroke.
                  </p>
                ) : (
                  preview.sections.map((sec) => (
                    <section key={sec.key} style={{ marginTop: '12px' }}>
                      <div
                        style={{
                          fontSize: `${Math.round(sizeSpec.previewPx * 1.12)}px`,
                          fontWeight: 700,
                          color: `#${preview.resolvedColor}`,
                          borderBottom: '1px solid #d1d5db',
                          paddingBottom: '2px',
                          marginBottom: '5px',
                          letterSpacing: '0.01em',
                        }}
                      >
                        {sec.title}
                      </div>
                      {sec.lines.map((line, i) => (
                        <div key={i} style={{ minHeight: line ? undefined : '8px' }}>
                          {line}
                        </div>
                      ))}
                    </section>
                  ))
                )}
              </article>
            </div>
          </div>

          <div className="cv-preview-floating-bar" role="toolbar" aria-label="Preview controls">
            <button
              type="button"
              aria-label="Zoom out preview"
              onClick={() => setZoomPct((z) => Math.max(55, z - 10))}
            >
              <ZoomOut size={13} />
            </button>
            <span style={{ minWidth: '38px', textAlign: 'center', fontWeight: 700 }}>
              {zoomPct}%
            </span>
            <button
              type="button"
              aria-label="Zoom in preview"
              onClick={() => setZoomPct((z) => Math.min(115, z + 10))}
            >
              <ZoomIn size={13} />
            </button>
            <button type="button" onClick={() => setZoomPct(82)}>
              Fit
            </button>
            <span style={{ opacity: 0.45 }}>|</span>
            <span>{preview.template.paper === 'letter' ? 'US Letter' : 'A4'}</span>
            <span style={{ opacity: 0.45 }}>|</span>
            <button type="button" onClick={handlePrintPdf}>
              <Printer size={12} />
              <span>PDF</span>
            </button>
            <button type="button" onClick={() => void handleDownloadWord()}>
              <Download size={12} />
              <span>Word</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
