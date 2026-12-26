import type { CareerProfile } from '../types';

export interface CvJob {
  title: string;
  employer: string;
  location?: string;
  dates: string;
  current?: boolean;
  duties: string;
}

export interface CvEducationEntry {
  degree: string;
  institution: string;
  location?: string;
  dates: string;
  summary: string;
}

export interface CvExtraSection {
  id: string;
  kind: 'certificates' | 'courses' | 'internships' | 'volunteering' | 'hobbies' | 'references' | 'custom';
  title: string;
  content: string;
  availableUponRequest?: boolean;
}

export interface CvDesignOverrides {
  accentColor?: string;
  fontFamily?: string;
  fontSizeStep?: 1 | 2 | 3 | 4 | 5;
}

export interface CvExtras {
  desiredJobTitle?: string;
  summary?: string;
  references?: string;
  moreContactLines?: string[];
  skillLevels?: Record<string, string>;
  languageLevels?: Record<string, string>;
  extraSections?: CvExtraSection[];
  design?: CvDesignOverrides;
}

export type CvSectionKey =
  | 'Summary'
  | 'Skills'
  | 'Experience'
  | 'Education'
  | 'Languages'
  | 'References';

export interface CvTemplateDefinition {
  readonly label: string;
  readonly description: string;
  readonly font: string;
  readonly color: string;
  readonly swatches: readonly string[];
  readonly paper: 'a4' | 'letter';
  readonly order: readonly CvSectionKey[];
  readonly headings?: Partial<Record<CvSectionKey, string>>;
}

export const ATS_SAFE_FONTS: readonly string[] = [
  'Calibri',
  'Arial',
  'Times New Roman',
  'Georgia',
  'Cambria',
  'Verdana',
  'Tahoma',
  'Garamond',
  'DM Sans',
  'Lato',
];

export const FONT_SIZE_STEPS: Record<1 | 2 | 3 | 4 | 5, { label: string; bodyHalfPt: number; headingHalfPt: number; nameHalfPt: number; previewPx: number }> = {
  1: { label: 'Compact', bodyHalfPt: 19, headingHalfPt: 23, nameHalfPt: 32, previewPx: 11.5 },
  2: { label: 'Small', bodyHalfPt: 20, headingHalfPt: 24, nameHalfPt: 34, previewPx: 12.2 },
  3: { label: 'Standard', bodyHalfPt: 22, headingHalfPt: 26, nameHalfPt: 36, previewPx: 13 },
  4: { label: 'Comfortable', bodyHalfPt: 24, headingHalfPt: 28, nameHalfPt: 38, previewPx: 13.8 },
  5: { label: 'Large', bodyHalfPt: 26, headingHalfPt: 30, nameHalfPt: 40, previewPx: 14.6 },
};

export const GERMAN_HEADINGS: Readonly<Partial<Record<CvSectionKey, string>>> = {
  Summary: 'Profil',
  Experience: 'Berufserfahrung',
  Education: 'Ausbildung',
  Skills: 'Kenntnisse',
  Languages: 'Sprachen',
};

export const CV_TEMPLATES = {
  classic: {
    label: 'Classic',
    description: 'Traditional timeless serif layout for any industry.',
    font: 'Times New Roman',
    color: '000000',
    swatches: ['000000', '1F2937', '1E3A5F', '14532D', '7C2D12'],
    paper: 'a4',
    order: ['Summary', 'Skills', 'Experience', 'Education', 'Languages'],
  },
  modern: {
    label: 'Modern',
    description: 'Clean forest-green accent with experience up front.',
    font: 'Calibri',
    color: '14532D',
    swatches: ['14532D', '0F4C5C', '1F3A5F', '374151', '6D28D9'],
    paper: 'a4',
    order: ['Summary', 'Experience', 'Skills', 'Education', 'Languages'],
  },
  graduate: {
    label: 'Graduate / school leaver',
    description: 'Puts Education & qualifications first for students and entry-level roles.',
    font: 'Arial',
    color: '1F3A5F',
    swatches: ['1F3A5F', '14532D', '0F766E', '334155', '7C3AED'],
    paper: 'a4',
    order: ['Summary', 'Education', 'Skills', 'Experience', 'Languages'],
  },
  us: {
    label: 'US / Canada résumé',
    description: 'Standard North American US Letter page layout, concise & impact-led.',
    font: 'Calibri',
    color: '000000',
    swatches: ['000000', '1E3A8A', '14532D', '374151', '991B1B'],
    paper: 'letter',
    order: ['Summary', 'Experience', 'Skills', 'Education', 'Languages'],
  },
  uk: {
    label: 'UK CV',
    description: 'Clean British A4 format highlighting skills and career history.',
    font: 'Arial',
    color: '000000',
    swatches: ['000000', '1E3A5F', '14532D', '374151', '0F766E'],
    paper: 'a4',
    order: ['Summary', 'Skills', 'Experience', 'Education', 'Languages'],
  },
  au: {
    label: 'Australian résumé',
    description: 'Australian A4 convention including a dedicated References section.',
    font: 'Calibri',
    color: '000000',
    swatches: ['000000', '0F4C5C', '14532D', '1F3A5F', '374151'],
    paper: 'a4',
    order: ['Summary', 'Skills', 'Experience', 'Education', 'Languages', 'References'],
  },
  de: {
    label: 'German Lebenslauf',
    description: 'Structured German headings (Profil, Berufserfahrung, Ausbildung, Kenntnisse).',
    font: 'Arial',
    color: '000000',
    swatches: ['000000', '1F3A5F', '374151', '14532D', '7F1D1D'],
    paper: 'a4',
    order: ['Summary', 'Experience', 'Education', 'Skills', 'Languages'],
    headings: GERMAN_HEADINGS,
  },
} as const satisfies Record<string, CvTemplateDefinition>;

export type CvTemplateId = keyof typeof CV_TEMPLATES;

const escapeXml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function formatJobs(jobs: CvJob[]): string {
  return jobs
    .map((job) => {
      const titleAndOrg = [job.title.trim(), job.employer.trim()].filter(Boolean).join(' — ');
      const withLocation = [titleAndOrg, job.location?.trim()].filter(Boolean).join(', ');
      const rawDate = job.dates.trim();
      let dateStr = rawDate;
      if (job.current) {
        if (!rawDate) {
          dateStr = 'Present';
        } else if (!/present/i.test(rawDate)) {
          const rangeParts = rawDate.split(/\s*(?:–|—|-|\bto\b)\s*/i);
          dateStr = rangeParts.length >= 2 ? `${rangeParts[0].trim()} – Present` : `${rawDate} – Present`;
        }
      }
      const headline = [withLocation, dateStr ? `(${dateStr})` : '']
        .filter(Boolean)
        .join(' ');
      const duties = job.duties.trim();
      return [headline, duties].filter(Boolean).join('\n');
    })
    .filter(Boolean)
    .join('\n\n');
}

export function formatEducationEntries(items: CvEducationEntry[]): string {
  return items
    .map((item) => {
      const titleAndInst = [item.degree.trim(), item.institution.trim()].filter(Boolean).join(' — ');
      const withLocation = [titleAndInst, item.location?.trim()].filter(Boolean).join(', ');
      const headline = [withLocation, item.dates.trim() ? `(${item.dates.trim()})` : '']
        .filter(Boolean)
        .join(' ');
      const summary = item.summary.trim();
      return [headline, summary].filter(Boolean).join('\n');
    })
    .filter(Boolean)
    .join('\n\n');
}

export interface RenderedCvSection {
  key: string;
  title: string;
  lines: string[];
}

export interface RenderedCvContent {
  name: string;
  subtitle: string;
  contact: string;
  template: CvTemplateDefinition;
  resolvedFont: string;
  resolvedColor: string;
  resolvedSizeStep: 1 | 2 | 3 | 4 | 5;
  sections: RenderedCvSection[];
}

/**
 * Shared structured CV content used by the live split-screen preview, print/PDF output,
 * Word (.docx) generator, and Plain Text (.txt) exporter so they never drift out of sync.
 */
export function cvContent(
  profile: CareerProfile,
  experience: string,
  education: string,
  templateId: CvTemplateId = 'classic',
  extras: CvExtras = {}
): RenderedCvContent {
  const template: CvTemplateDefinition = CV_TEMPLATES[templateId] ?? CV_TEMPLATES.classic;
  const resolvedFont = extras.design?.fontFamily?.trim() || template.font;
  const resolvedColor = (extras.design?.accentColor || template.color).replace(/^#/, '').toUpperCase();
  const resolvedSizeStep: 1 | 2 | 3 | 4 | 5 = extras.design?.fontSizeStep ?? 3;

  const contact = [
    profile.city,
    profile.phone,
    profile.email,
    profile.portfolioUrl,
    ...(extras.moreContactLines ?? []),
  ]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(' | ');

  const skillsLine = profile.skills
    .map((sk) => {
      const level = extras.skillLevels?.[sk];
      return level && level !== 'Standard' ? `${sk} (${level})` : sk;
    })
    .join(', ');

  const languagesLine = profile.languages
    .map((lang) => {
      const level = extras.languageLevels?.[lang];
      return level ? `${lang} — ${level}` : lang;
    })
    .join(', ');

  const rawByKey: Record<CvSectionKey, string> = {
    Summary: extras.summary?.trim() ?? '',
    Skills: skillsLine,
    Experience: experience.trim(),
    Education: (education || profile.qualification || '').trim(),
    Languages: languagesLine,
    References: extras.references?.trim() ?? '',
  };

  const sections: RenderedCvSection[] = [];
  for (const key of template.order) {
    const body = rawByKey[key];
    if (!body) continue;
    const title = template.headings?.[key] ?? key;
    sections.push({
      key,
      title,
      lines: body.split('\n'),
    });
  }

  // Append user-added extra sections (Certificates, Courses, Volunteering, Hobbies, References, Custom)
  if (extras.extraSections && extras.extraSections.length > 0) {
    for (const extra of extras.extraSections) {
      // Avoid duplicating Australian References if already included via template.order
      if (extra.kind === 'references' && sections.some((s) => s.key === 'References')) {
        continue;
      }
      const body = extra.availableUponRequest
        ? 'Available upon request.'
        : extra.content.trim();
      if (!body) continue;
      sections.push({
        key: `extra-${extra.id}`,
        title: extra.title.trim() || 'Additional Information',
        lines: body.split('\n'),
      });
    }
  }

  return {
    name: profile.fullName || 'Your Name',
    subtitle: extras.desiredJobTitle?.trim() ?? '',
    contact,
    template,
    resolvedFont,
    resolvedColor,
    resolvedSizeStep,
    sections,
  };
}

/**
 * Builds a clean ATS-ready Plain Text (.txt) export — 100% free in HuntGrid.
 */
export function buildCvPlainText(
  profile: CareerProfile,
  experience: string,
  education: string,
  templateId: CvTemplateId = 'classic',
  extras: CvExtras = {}
): string {
  const content = cvContent(profile, experience, education, templateId, extras);
  const lines: string[] = [content.name.toUpperCase()];
  if (content.subtitle) lines.push(content.subtitle);
  if (content.contact) lines.push(content.contact);

  for (const sec of content.sections) {
    lines.push('', sec.title.toUpperCase(), '-'.repeat(Math.min(40, sec.title.length + 4)));
    lines.push(...sec.lines);
  }
  return lines.join('\n').trim() + '\n';
}

const paragraphXml = (
  style: { font: string; color: string },
  text: string,
  bold = false,
  size = 22,
  heading = false
): string =>
  `<w:p>${heading ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : ''}<w:r><w:rPr><w:rFonts w:ascii="${escapeXml(style.font)}" w:hAnsi="${escapeXml(style.font)}"/>${bold ? '<w:b/>' : ''}${heading ? `<w:color w:val="${escapeXml(style.color)}"/>` : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;

/**
 * Builds a clean, single-column ATS-friendly Word (.docx) CV with real Word Heading1 styles,
 * selectable text, curated styling, and region-appropriate page geometry (A4 or US Letter).
 */
export async function buildCvDocx(
  profile: CareerProfile,
  experience: string,
  education: string,
  templateId: CvTemplateId = 'classic',
  extras: CvExtras = {}
): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const content = cvContent(profile, experience, education, templateId, extras);
  const sizeSpec = FONT_SIZE_STEPS[content.resolvedSizeStep];
  const style = { font: content.resolvedFont, color: content.resolvedColor };

  const pageSizeXml =
    content.template.paper === 'letter'
      ? '<w:pgSz w:w="12240" w:h="15840"/>'
      : '<w:pgSz w:w="11906" w:h="16838"/>';
  const sectionPropsXml = `<w:sectPr>${pageSizeXml}<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`;

  const body =
    paragraphXml(style, content.name, true, sizeSpec.nameHalfPt) +
    (content.subtitle ? paragraphXml(style, content.subtitle, true, sizeSpec.bodyHalfPt + 2) : '') +
    (content.contact ? paragraphXml(style, content.contact, false, sizeSpec.bodyHalfPt - 2) : '') +
    content.sections
      .map(
        (sec) =>
          paragraphXml(style, sec.title, true, sizeSpec.headingHalfPt, true) +
          sec.lines.map((line) => paragraphXml(style, line, false, sizeSpec.bodyHalfPt)).join('')
      )
      .join('') +
    sectionPropsXml;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="${escapeXml(style.font)}" w:hAnsi="${escapeXml(style.font)}"/><w:sz w:val="${sizeSpec.bodyHalfPt}"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="200" w:after="60"/></w:pPr><w:rPr><w:b/><w:color w:val="${escapeXml(style.color)}"/><w:sz w:val="${sizeSpec.headingHalfPt}"/></w:rPr></w:style></w:styles>`;

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  zip.file(
    'word/_rels/document.xml.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
  );
  zip.file('word/styles.xml', stylesXml);
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return zip.generateAsync({ type: 'uint8array' });
}
