import type { CareerProfile } from '../types';

export interface CvJob {
  title: string;
  employer: string;
  dates: string;
  duties: string;
}

export interface CvExtras {
  summary?: string;
  references?: string;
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
  readonly font: string;
  readonly color: string;
  readonly paper: 'a4' | 'letter';
  readonly order: readonly CvSectionKey[];
  readonly headings?: Partial<Record<CvSectionKey, string>>;
}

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
    font: 'Times New Roman',
    color: '000000',
    paper: 'a4',
    order: ['Summary', 'Skills', 'Experience', 'Education', 'Languages'],
  },
  modern: {
    label: 'Modern',
    font: 'Calibri',
    color: '14532D',
    paper: 'a4',
    order: ['Summary', 'Experience', 'Skills', 'Education', 'Languages'],
  },
  graduate: {
    label: 'Graduate / school leaver',
    font: 'Arial',
    color: '1F3A5F',
    paper: 'a4',
    order: ['Summary', 'Education', 'Skills', 'Experience', 'Languages'],
  },
  us: {
    label: 'US / Canada résumé',
    font: 'Calibri',
    color: '000000',
    paper: 'letter',
    order: ['Summary', 'Experience', 'Skills', 'Education', 'Languages'],
  },
  uk: {
    label: 'UK CV',
    font: 'Arial',
    color: '000000',
    paper: 'a4',
    order: ['Summary', 'Skills', 'Experience', 'Education', 'Languages'],
  },
  au: {
    label: 'Australian résumé',
    font: 'Calibri',
    color: '000000',
    paper: 'a4',
    order: ['Summary', 'Skills', 'Experience', 'Education', 'Languages', 'References'],
  },
  de: {
    label: 'German Lebenslauf',
    font: 'Arial',
    color: '000000',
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
      const header = [job.title.trim(), job.employer.trim()].filter(Boolean).join(' — ');
      const headline = [header, job.dates.trim() ? `(${job.dates.trim()})` : '']
        .filter(Boolean)
        .join(' ');
      const duties = job.duties.trim();
      return [headline, duties].filter(Boolean).join('\n');
    })
    .filter(Boolean)
    .join('\n\n');
}

export interface RenderedCvSection {
  key: CvSectionKey;
  title: string;
  lines: string[];
}

export interface RenderedCvContent {
  name: string;
  contact: string;
  template: CvTemplateDefinition;
  sections: RenderedCvSection[];
}

/**
 * Shared structured CV content used by both the live browser preview, print/PDF output,
 * and the Word (.docx) generator so they never drift out of sync.
 */
export function cvContent(
  profile: CareerProfile,
  experience: string,
  education: string,
  templateId: CvTemplateId = 'classic',
  extras: CvExtras = {}
): RenderedCvContent {
  const template: CvTemplateDefinition = CV_TEMPLATES[templateId] ?? CV_TEMPLATES.classic;
  const contact = [profile.city, profile.phone, profile.email, profile.portfolioUrl]
    .filter(Boolean)
    .join(' | ');

  const rawByKey: Record<CvSectionKey, string> = {
    Summary: extras.summary?.trim() ?? '',
    Skills: profile.skills.join(', '),
    Experience: experience.trim(),
    Education: (education || profile.qualification || '').trim(),
    Languages: profile.languages.join(', '),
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

  return {
    name: profile.fullName || 'Your Name',
    contact,
    template,
    sections,
  };
}

const paragraphXml = (
  style: Pick<CvTemplateDefinition, 'font' | 'color'>,
  text: string,
  bold = false,
  size = 22,
  heading = false
): string =>
  `<w:p>${heading ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : ''}<w:r><w:rPr><w:rFonts w:ascii="${style.font}" w:hAnsi="${style.font}"/>${bold ? '<w:b/>' : ''}${heading ? `<w:color w:val="${style.color}"/>` : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;

/**
 * Builds a clean, single-column ATS-friendly Word (.docx) CV with real Word Heading1 styles,
 * selectable text, and region-appropriate page geometry (A4 or US Letter).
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
  const style = content.template;

  const pageSizeXml =
    style.paper === 'letter'
      ? '<w:pgSz w:w="12240" w:h="15840"/>'
      : '<w:pgSz w:w="11906" w:h="16838"/>';
  const sectionPropsXml = `<w:sectPr>${pageSizeXml}<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`;

  const body =
    paragraphXml(style, content.name, true, 36) +
    (content.contact ? paragraphXml(style, content.contact) : '') +
    content.sections
      .map(
        (sec) =>
          paragraphXml(style, sec.title, true, 26, true) +
          sec.lines.map((line) => paragraphXml(style, line)).join('')
      )
      .join('') +
    sectionPropsXml;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="${style.font}" w:hAnsi="${style.font}"/><w:sz w:val="22"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="200" w:after="60"/></w:pPr><w:rPr><w:b/><w:color w:val="${style.color}"/><w:sz w:val="26"/></w:rPr></w:style></w:styles>`;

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
