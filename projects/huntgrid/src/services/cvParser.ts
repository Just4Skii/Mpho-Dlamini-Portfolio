/**
 * HuntGrid Real CV Parser Service
 *
 * Performs local, in-browser extraction for PDF (via pdfjs-dist), DOCX (via jszip + XML),
 * and TXT/MD resumes. No file bytes ever leave the user's browser.
 *
 * Always returns a reviewable preview (`approved: false`) so the user can inspect and
 * edit extracted skills, languages, qualifications, titles, and summary before applying
 * them to a Career Profile.
 */

import type { CareerProfile, ExtractedCvReview } from '../types';

export const MAX_CV_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const LOW_DENSITY_CHARS_PER_PAGE = 40;
export const LOW_DENSITY_TOTAL_CHARS = 60;

export type CvFileType = 'pdf' | 'docx' | 'txt' | 'md' | 'image' | 'unknown';

export type CvParseErrorCode =
  | 'empty-file'
  | 'file-too-large'
  | 'unsupported-format'
  | 'encrypted-pdf'
  | 'scanned-pdf'
  | 'corrupted-file'
  | 'duplicate-upload'
  | 'read-error';

export type CvParseWarningSeverity = 'info' | 'warning' | 'error';

export interface CvParseWarning {
  code: CvParseErrorCode | 'low-skill-signal' | 'partial-extraction' | 'legacy-doc-unsupported';
  severity: CvParseWarningSeverity;
  message: string;
  recommendation?: string;
}

export interface ParsedCvReview {
  status: 'ready-for-review' | 'warning' | 'error';
  /** Must remain false until the user explicitly confirms in the UI before applying to a profile. */
  approved: boolean;
  fileName: string;
  fileSizeBytes: number;
  fileType: CvFileType;
  fingerprint: string;
  isDuplicate: boolean;
  pageCount?: number;
  charCount: number;
  charsPerPage?: number;
  rawText: string;
  summary: string;
  titles: string[];
  skills: string[];
  languages: string[];
  qualifications: string[];
  warnings: CvParseWarning[];
  errorCode?: CvParseErrorCode;
  errorMessage?: string;
  parsedAt: string;
}

export interface ParseCvOptions {
  /** Existing content fingerprints for duplicate upload detection. */
  existingFingerprints?: string[];
  /** Override max file size in bytes (defaults to 10 MB). */
  maxBytes?: number;
  /** If true, still parse duplicate files while marking `isDuplicate: true`. */
  allowDuplicate?: boolean;
}

export interface CvFileLike {
  name: string;
  size: number;
  type?: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

let workerConfigured = false;

function ensurePdfWorkerConfigured(globalWorkerOptions: { workerSrc: string }): void {
  if (workerConfigured) return;
  if (typeof Worker !== 'undefined' && !globalWorkerOptions.workerSrc) {
    try {
      globalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.mjs',
        import.meta.url
      ).toString();
    } catch {
      // In non-bundler / test environments, pdfjs-dist falls back to main-thread execution.
    }
  }
  workerConfigured = true;
}

/**
 * Computes a deterministic content fingerprint (SHA-256 hex when Web Crypto is available,
 * with a deterministic FNV-1a fallback for restricted test environments).
 */
export async function computeContentFingerprint(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digestInput = bytes.slice().buffer;
      const hashBuffer = await crypto.subtle.digest('SHA-256', digestInput);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall back to deterministic hash below
    }
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.length - 1 - i];
    h2 = Math.imul(h2, 0x01000193);
  }
  return `fnv-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${bytes.length}`;
}

export function detectCvFileType(fileName: string, mimeType = ''): CvFileType {
  const lowerName = fileName.trim().toLowerCase();
  const lowerMime = mimeType.trim().toLowerCase();

  if (lowerName.endsWith('.pdf') || lowerMime === 'application/pdf') {
    return 'pdf';
  }
  if (
    lowerName.endsWith('.docx') ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown') || lowerMime === 'text/markdown') {
    return 'md';
  }
  if (lowerName.endsWith('.txt') || lowerMime === 'text/plain') {
    return 'txt';
  }
  if (
    /\.(?:png|jpe?g|webp)$/i.test(lowerName) ||
    lowerMime === 'image/png' ||
    lowerMime === 'image/jpeg' ||
    lowerMime === 'image/webp'
  ) {
    return 'image';
  }
  return 'unknown';
}

function countNonWhitespace(text: string): number {
  return text.replace(/\s+/g, '').length;
}

function normalizeExtractedText(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\t\f\v]+/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildErrorReview(params: {
  fileName: string;
  fileSizeBytes: number;
  fileType: CvFileType;
  fingerprint: string;
  isDuplicate?: boolean;
  errorCode: CvParseErrorCode;
  errorMessage: string;
  recommendation?: string;
  pageCount?: number;
  charCount?: number;
  charsPerPage?: number;
  rawText?: string;
}): ParsedCvReview {
  const warningCode: CvParseWarning['code'] =
    params.fileName.toLowerCase().endsWith('.doc') && params.errorCode === 'unsupported-format'
      ? 'legacy-doc-unsupported'
      : params.errorCode;

  return {
    status: params.errorCode === 'scanned-pdf' ? 'warning' : 'error',
    approved: false,
    fileName: params.fileName,
    fileSizeBytes: params.fileSizeBytes,
    fileType: params.fileType,
    fingerprint: params.fingerprint,
    isDuplicate: Boolean(params.isDuplicate),
    pageCount: params.pageCount,
    charCount: params.charCount ?? 0,
    charsPerPage: params.charsPerPage,
    rawText: params.rawText ?? '',
    summary: '',
    titles: [],
    skills: [],
    languages: [],
    qualifications: [],
    warnings: [
      {
        code: warningCode,
        severity: params.errorCode === 'scanned-pdf' ? 'warning' : 'error',
        message: params.errorMessage,
        recommendation: params.recommendation,
      },
    ],
    errorCode: params.errorCode,
    errorMessage: params.errorMessage,
    parsedAt: new Date().toISOString(),
  };
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  const probeLength = Math.min(bytes.length, 1024);
  const headerSlice = new TextDecoder('latin1').decode(bytes.subarray(0, probeLength));
  return headerSlice.includes('%PDF-');
}

function isPasswordError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const maybeErr = err as { name?: string; message?: string; code?: number };
  if (maybeErr.name === 'PasswordException') return true;
  // PasswordResponses.NEED_PASSWORD (1) / INCORRECT_PASSWORD (2)
  if (maybeErr.code === 1 || maybeErr.code === 2) {
    return true;
  }
  const msg = (maybeErr.message ?? '').toLowerCase();
  return msg.includes('password') || msg.includes('encrypted');
}

export interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  hasEOL?: boolean;
}

/**
 * Reconstructs reading-order lines from PDF text items while keeping two-column
 * layouts separate (prevents right-column emails/contact info from merging into
 * left-column degrees/qualifications).
 */
export function extractPdfLinesFromItems(items: ReadonlyArray<PdfTextItemLike>): string[] {
  const positioned = items
    .filter(
      (item): item is PdfTextItemLike & { str: string } =>
        typeof item.str === 'string' && item.str.trim().length > 0
    )
    .map((item) => ({
      str: item.str,
      x:
        Array.isArray(item.transform) && Number.isFinite(item.transform[4])
          ? item.transform[4]
          : 0,
      y:
        Array.isArray(item.transform) && Number.isFinite(item.transform[5])
          ? item.transform[5]
          : 0,
      hasCoords: Array.isArray(item.transform) && item.transform.length >= 6,
      hasEOL: Boolean(item.hasEOL),
    }));

  if (positioned.length === 0) return [];

  const withCoords = positioned.filter((p) => p.hasCoords);
  let splitX: number | null = null;
  if (withCoords.length >= 4) {
    const xs = withCoords.map((p) => p.x).sort((a, b) => a - b);
    const span = xs[xs.length - 1] - xs[0];
    if (span >= 180) {
      let maxGap = 0;
      let gapMid = 0;
      for (let i = 1; i < xs.length; i += 1) {
        const gap = xs[i] - xs[i - 1];
        if (gap > maxGap) {
          maxGap = gap;
          gapMid = (xs[i] + xs[i - 1]) / 2;
        }
      }
      if (maxGap >= 110) {
        const leftCount = withCoords.filter((p) => p.x < gapMid).length;
        const rightCount = withCoords.length - leftCount;
        if (leftCount >= 2 && rightCount >= 2) {
          splitX = gapMid;
        }
      }
    }
  }

  const buildColumnLines = (colItems: typeof positioned): string[] => {
    if (colItems.length === 0) return [];
    const sorted = [...colItems].sort((a, b) => {
      if (Math.abs(b.y - a.y) > 4) return b.y - a.y;
      return a.x - b.x;
    });
    const out: string[] = [];
    let currentY = sorted[0].y;
    let currentLine = '';
    for (const item of sorted) {
      const sameRow = Math.abs(item.y - currentY) <= 4;
      if (!sameRow) {
        if (currentLine.trim()) out.push(currentLine.trim());
        currentLine = item.str;
        currentY = item.y;
      } else {
        currentLine +=
          currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ')
            ? ` ${item.str}`
            : item.str;
      }
      if (item.hasEOL) {
        if (currentLine.trim()) out.push(currentLine.trim());
        currentLine = '';
      }
    }
    if (currentLine.trim()) out.push(currentLine.trim());
    return out;
  };

  if (splitX !== null) {
    const leftCol = positioned.filter((p) => p.x < splitX);
    const rightCol = positioned.filter((p) => p.x >= splitX);
    return [...buildColumnLines(leftCol), ...buildColumnLines(rightCol)];
  }

  const lines: string[] = [];
  let currentLine = '';
  for (const item of positioned) {
    const piece = item.str;
    currentLine +=
      currentLine && !currentLine.endsWith(' ') && !piece.startsWith(' ')
        ? ` ${piece}`
        : piece;
    if (item.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
    }
  }
  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines;
}

async function extractPdfText(bytes: Uint8Array): Promise<{
  text: string;
  pageCount: number;
}> {
  if (!hasPdfHeader(bytes)) {
    throw new Error('CORRUPTED_PDF: Missing %PDF header.');
  }

  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  ensurePdfWorkerConfigured(GlobalWorkerOptions);

  const loadingTask = getDocument({
    data: bytes.slice(),
    verbosity: 0,
    useWorkerFetch: false,
  });

  const pdfDoc = await loadingTask.promise;
  try {
    const pageCount = pdfDoc.numPages;
    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines = extractPdfLinesFromItems(
        textContent.items as ReadonlyArray<PdfTextItemLike>
      );
      pageTexts.push(lines.join('\n'));
    }

    return {
      text: normalizeExtractedText(pageTexts.join('\n\n')),
      pageCount,
    };
  } finally {
    await pdfDoc.cleanup();
    await loadingTask.destroy();
  }
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractTextFromWordXml(xmlContent: string): string {
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlContent, 'application/xml');
      const parserError = doc.getElementsByTagName('parsererror');
      if (parserError.length === 0) {
        const paragraphs = Array.from(doc.getElementsByTagNameNS('*', 'p'));
        if (paragraphs.length > 0) {
          const lines: string[] = [];
          for (const p of paragraphs) {
            const chunks: string[] = [];
            const walk = (node: Node) => {
              if (node.nodeType === 1) {
                const el = node as Element;
                const local = el.localName || el.nodeName.split(':').pop() || '';
                if (local === 't' || local === 'delText') {
                  chunks.push(el.textContent ?? '');
                  return;
                }
                if (local === 'tab') {
                  chunks.push(' ');
                  return;
                }
                if (local === 'br' || local === 'cr') {
                  chunks.push('\n');
                  return;
                }
              }
              for (const child of Array.from(node.childNodes)) {
                walk(child);
              }
            };
            walk(p);
            const joined = chunks.join('').trim();
            if (joined) lines.push(joined);
          }
          if (lines.length > 0) {
            return normalizeExtractedText(lines.join('\n'));
          }
        }
      }
    } catch {
      // Fall back to deterministic XML tag extraction below
    }
  }

  const withParagraphs = xmlContent
    .replace(/<w:tab\b[^>]*\/>/gi, ' ')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/gi, '\n')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<\/w:tr>/gi, '\n');
  const stripped = withParagraphs.replace(/<[^>]+>/g, '');
  return normalizeExtractedText(decodeXmlEntities(stripped));
}

async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(bytes);
  const documentEntry = zip.file('word/document.xml');
  if (!documentEntry) {
    throw new Error('CORRUPTED_DOCX: Missing word/document.xml inside archive.');
  }

  const xmlFiles = [
    ...Object.keys(zip.files)
      .filter((name) => /^word\/header\d*\.xml$/i.test(name))
      .sort(),
    'word/document.xml',
    ...Object.keys(zip.files)
      .filter((name) => /^word\/footer\d*\.xml$/i.test(name))
      .sort(),
  ];

  const sections: string[] = [];
  for (const xmlPath of xmlFiles) {
    const file = zip.file(xmlPath);
    if (!file) continue;
    const xmlString = await file.async('string');
    const extracted = extractTextFromWordXml(xmlString);
    if (extracted) sections.push(extracted);
  }

  return normalizeExtractedText(sections.join('\n\n'));
}

function extractPlainText(bytes: Uint8Array): string {
  // Guard against binary files renamed to .txt or .md
  const probeLimit = Math.min(bytes.length, 4096);
  for (let i = 0; i < probeLimit; i += 1) {
    if (bytes[i] === 0) {
      throw new Error('CORRUPTED_TEXT: Binary null bytes found in text document.');
    }
  }
  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  return normalizeExtractedText(decoded);
}

// Curated skill lexicon spanning general public industries, trades, business, healthcare, education, and IT.
const SKILL_CATALOG: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  // Office, Administration & Business
  { label: 'Administration', pattern: /\b(?:office\s+)?admin(?:istration|istrative)?\b/i },
  { label: 'Data Entry', pattern: /\bdata\s+entry\b/i },
  { label: 'Scheduling & Diary Management', pattern: /\b(?:diary|calendar|scheduling)\s+management\b/i },
  { label: 'Bookkeeping', pattern: /\bbook\s*keeping\b|\bpastel\b|\bxero\b|\bquickbooks\b|\bsage\b/i },
  { label: 'Accounting & Finance', pattern: /\b(?:accounting|financial\s+reporting|accounts\s+(?:payable|receivable)|reconciliation|invoicing|budgeting)\b/i },
  { label: 'Payroll', pattern: /\bpayroll\b/i },
  { label: 'Human Resources', pattern: /\b(?:human\s+resources|hr\s+admin|recruitment|talent\s+acquisition|onboarding)\b/i },
  { label: 'Sales & Retail', pattern: /\b(?:retail\s+sales|sales\s+management|point\s+of\s+sale|pos\b|merchandising|cold\s+calling|lead\s+generation)\b/i },
  { label: 'Cash Handling', pattern: /\bcash\s+handling\b|\bcashier\b/i },
  { label: 'Marketing & Social Media', pattern: /\b(?:digital\s+marketing|social\s+media|seo\b|content\s+creation|copywriting|brand\s+management|canva)\b/i },
  { label: 'Call Centre / BPO', pattern: /\b(?:call\s*cent(?:re|er)|contact\s*cent(?:re|er)|inbound\s+calls|outbound\s+calls)\b/i },
  { label: 'Communication', pattern: /\b(?:verbal|written|interpersonal)\s+communication\b|\bcommunication\s+skills\b/i },
  { label: 'Microsoft Office', pattern: /\b(?:ms|microsoft)\s+(?:office|word|powerpoint|outlook)\b/i },
  // Healthcare, Education & Social Services
  { label: 'Patient Care & Nursing', pattern: /\b(?:patient\s+care|nursing|vital\s+signs|medication\s+administration|wound\s+care|triage|clinical)\b/i },
  { label: 'First Aid / CPR', pattern: /\b(?:first\s+aid|cpr\b|basic\s+life\s+support)\b/i },
  { label: 'Teaching & Tutoring', pattern: /\b(?:teaching|lesson\s+planning|curriculum|tutoring|classroom\s+management|early\s+childhood|ecd\b)\b/i },
  { label: 'Childcare / Caregiving', pattern: /\b(?:child\s*care|care\s*giv(?:er|ing)|elder\s+care|home[- ]based\s+care)\b/i },
  // Logistics, Hospitality, Security & Skilled Trades
  { label: 'Driving & Delivery', pattern: /\b(?:driver'?s?\s+licen[cs]e|code\s*(?:8|10|14)\b|prdp\b|pdp\b|delivery\s+driving|fleet)\b/i },
  { label: 'Warehouse & Inventory', pattern: /\b(?:warehouse|stock\s*taking|inventory\s+management|picking\s+and\s+packing|dispatch|forklift|supply\s+chain)\b/i },
  { label: 'Hospitality & Food Service', pattern: /\b(?:hospitality|food\s+(?:service|safety|handling)|haccp\b|catering|barista|bartend(?:er|ing)|housekeeping|front\s+desk|reception)\b/i },
  { label: 'Health & Safety (OHS)', pattern: /\b(?:health\s+(?:and|&)\s+safety|ohs\b|sheq\b|safety\s+officer|iso\s*45001)\b/i },
  { label: 'Security & Access Control', pattern: /\b(?:access\s+control|cctv\b|psira\b|patrol|guarding|security\s+operations)\b/i },
  { label: 'Electrical / Plumbing / Trades', pattern: /\b(?:electrical|electrician|plumbing|plumber|welding|welder|carpentry|carpenter|mechanic|hvac\b|maintenance|artisan|fitting\s+and\s+turning)\b/i },
  // Legal & Compliance
  { label: 'Legal & Compliance', pattern: /\b(?:legal\s+research|contract\s+drafting|compliance|popia\b|gdpr\b|fica\b|kyc\b)\b/i },
  // IT, Data & Software
  { label: 'C#', pattern: /(?:^|[\s,;/|(])c#(?=$|[\s,;.)/|])/i },
  { label: 'C++', pattern: /(?:^|[\s,;/|(])c\+\+(?=$|[\s,;.)/|])/i },
  { label: 'ASP.NET Core', pattern: /\basp\.net(?:\s+core)?\b/i },
  { label: '.NET', pattern: /(?:^|[\s,;/|(])\.net(?:\s*(?:core|framework|\d+))?(?=$|[\s,;.)/|])/i },
  { label: 'Entity Framework Core', pattern: /\bentity\s+framework(?:\s+core)?\b/i },
  // Specific clinical, trade, and framework skills preserved alongside broad categories
  { label: 'Wound Care', pattern: /\bwound\s+care\b/i },
  { label: 'Infection Control', pattern: /\binfection\s+(?:control|prevention)\b/i },
  { label: 'Medication Administration', pattern: /\bmedication\s+administration\b/i },
  { label: 'Solar PV', pattern: /\bsolar\s+pv\b|\bphotovoltaic\b/i },
  { label: 'Django', pattern: /\bdjango\b/i },
  { label: 'Flask', pattern: /\bflask\b/i },
  { label: 'FastAPI', pattern: /\bfastapi\b/i },
  { label: 'React Native', pattern: /\breact\s+native\b/i },
  { label: 'TypeScript', pattern: /\btypescript\b/i },
  { label: 'JavaScript', pattern: /\bjavascript\b/i },
  {
    label: 'React',
    pattern:
      /\breact\.?js\b|\b(?:skills?|stack|experience|proficient|frameworks?|built\s+with|using)\b[^.\n]{0,60}\breact\b(?!\s+(?:native|quickly|calmly|well|promptly|positively|effectively|to|under|with|in)\b)|\breact\b(?=\s*[,/|&]\s*(?:typescript|javascript|node|next|redux|html|css|c#|sql|django|python|tailwind))|\b(?:typescript|javascript|node\.?js|next\.?js|redux|tailwind|c#|sql|django|python)\s*[,/|&]\s*react\b(?!\s+native\b)/i,
  },
  { label: 'Next.js', pattern: /\bnext\.?js\b/i },
  { label: 'Angular', pattern: /\bangular\b/i },
  { label: 'Vue.js', pattern: /\bvue(?:\.?js)?\b/i },
  { label: 'Node.js', pattern: /\bnode\.?js\b/i },
  { label: 'Python', pattern: /\bpython\b/i },
  { label: 'Java', pattern: /\bjava\b(?!script)/i },
  {
    label: 'Go',
    pattern:
      /\bgolang\b|\bgo\s+(?:developer|engineer|programmer|programming|lang|microservices?|apis?)\b|\b(?:python|rust|java|typescript|c\+\+|c#|node\.?js|docker|kubernetes)\s*[,/|&]\s*go\b/i,
  },
  { label: 'PHP', pattern: /\bphp\b/i },
  { label: 'HTML5', pattern: /\bhtml5?\b/i },
  { label: 'CSS3', pattern: /\bcss3?\b|\btailwind\b/i },
  { label: 'SQL', pattern: /\b(?:sql|t-sql|pl\/sql)\b/i },
  { label: 'SQL Server', pattern: /\bsql\s+server\b|\bmssql\b/i },
  { label: 'PostgreSQL', pattern: /\bpostgres(?:ql)?\b/i },
  { label: 'MySQL', pattern: /\bmysql\b/i },
  { label: 'Supabase', pattern: /\bsupabase\b/i },
  { label: 'Firebase', pattern: /\bfirebase\b/i },
  { label: 'REST APIs', pattern: /\brest(?:ful)?\s*apis?\b/i },
  { label: 'GraphQL', pattern: /\bgraphql\b/i },
  { label: 'Docker', pattern: /\bdocker\b/i },
  { label: 'Kubernetes', pattern: /\bkubernetes\b|\bk8s\b/i },
  { label: 'Microsoft Azure', pattern: /\bazure\b/i },
  { label: 'AWS', pattern: /\baws\b|\bamazon\s+web\s+services\b/i },
  { label: 'Linux', pattern: /\blinux\b|\bubuntu\b/i },
  { label: 'Git', pattern: /\bgit\b|\bgithub\b|\bgitlab\b/i },
  { label: 'CI/CD', pattern: /\bci\/cd\b|\bgithub\s+actions\b/i },
  { label: 'QA Testing', pattern: /\bqa\s+testing\b|\bquality\s+assurance\b|\bmanual\s+testing\b|\bautomated\s+testing\b/i },
  { label: 'Playwright', pattern: /\bplaywright\b/i },
  { label: 'Vitest / Jest', pattern: /\bvitest\b|\bjest\b/i },
  { label: 'xUnit', pattern: /\bxunit\b|\bnunit\b/i },
  { label: 'Technical Support', pattern: /\btechnical\s+support\b|\bhelp\s*desk\b|\bservice\s+desk\b|\btier\s*[123]\b/i },
  { label: 'Troubleshooting', pattern: /\btroubleshooting\b|\broot\s+cause\b|\bbug\s+triage\b/i },
  { label: 'Customer Support', pattern: /\bcustomer\s+(?:support|service|success)\b/i },
  { label: 'Jira', pattern: /\bjira\b|\bconfluence\b/i },
  { label: 'Zendesk', pattern: /\bzendesk\b|\bfreshdesk\b|\bservicenow\b/i },
  { label: 'ITIL', pattern: /\bitil\b/i },
  { label: 'Active Directory', pattern: /\bactive\s+directory\b|\bmicrosoft\s+365\b|\boffice\s+365\b/i },
  { label: 'Networking', pattern: /\btcp\/ip\b|\bdns\b|\bdhcp\b|\bvpn\b|\bnetworking\b/i },
  { label: 'Cybersecurity', pattern: /\bcyber\s*security\b|\binformation\s+security\b|\bowasp\b/i },
  { label: 'Data Analysis', pattern: /\bdata\s+analysis\b|\bpower\s*bi\b|\btableau\b/i },
  { label: 'Microsoft Excel', pattern: /\b(?:ms|microsoft)?\s*excel\b/i },
  { label: 'Agile / Scrum', pattern: /\bagile\b|\bscrum\b/i },
  { label: 'Project Coordination', pattern: /\bproject\s+(?:coordination|management)\b/i },
];

const LANGUAGE_CATALOG: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'English', pattern: /\benglish\b/i },
  { label: 'Afrikaans', pattern: /\bafrikaans\b/i },
  { label: 'isiZulu', pattern: /\b(?:isi)?zulu\b/i },
  { label: 'isiXhosa', pattern: /\b(?:isi)?xhosa\b/i },
  { label: 'Sesotho', pattern: /\b(?:se)?sotho\b/i },
  { label: 'Setswana', pattern: /\b(?:se)?tswana\b/i },
  { label: 'Sepedi', pattern: /\b(?:se)?pedi\b/i },
  { label: 'Tshivenda', pattern: /\b(?:tshi)?venda\b/i },
  { label: 'Xitsonga', pattern: /\b(?:xi)?tsonga\b/i },
  { label: 'siSwati', pattern: /\b(?:si)?swati\b/i },
  { label: 'isiNdebele', pattern: /\b(?:isi)?ndebele\b/i },
  { label: 'German', pattern: /\bgerman\b|\bdeutsch\b/i },
  { label: 'Dutch', pattern: /\bdutch\b|\bnederlands\b/i },
  { label: 'French', pattern: /\bfrench\b|\bfran[çc]ais\b/i },
  { label: 'Spanish', pattern: /\bspanish\b|\bespa[ñn]ol\b/i },
  { label: 'Portuguese', pattern: /\bportuguese\b|\bportugu[êe]s\b/i },
  { label: 'Mandarin', pattern: /\bmandarin\b/i },
];

const QUALIFICATION_PATTERN =
  /\b(?:advanced\s+diploma|national\s+diploma|diploma\s+in|bachelor(?:'s)?|bsc|bcom|btech|beng|bed\b|pgce\b|llb\b|ba\b|honours|masters|msc|mba|phd|doctorate|nqf\s+level\s*\d|matric|national\s+senior\s+certificate|n[1-6]\s+(?:certificate|diploma|in)|ncv\b|tvet\b|trade\s+test|red\s+seal|sace\b|sanc\b|ca\(sa\)|saipa|acca|cima|psira|first\s+aid|code\s*(?:8|10|14)\s*licen[cs]e|prdp|forklift\s+certificate|aws\s+certified|microsoft\s+certified|azure\s+fundamentals|comptia|itil|ccna|istqb)\b/i;

const TITLE_CATALOG: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  // General Public Roles
  { label: 'Registered Nurse / Caregiver', pattern: /\b(?:registered|enrolled|staff)\s+nurse\b|\bcare\s*giver\b/i },
  { label: 'Teacher / Educator', pattern: /\b(?:teacher|educator|lecturer|tutor|teaching\s+assistant)\b/i },
  { label: 'Accountant / Bookkeeper', pattern: /\b(?:accountant|bookkeeper|accounts\s+clerk|financial\s+analyst|auditor|payroll\s+(?:clerk|administrator))\b/i },
  { label: 'Administrative Assistant', pattern: /\b(?:admin(?:istrative)?\s+(?:assistant|clerk|officer)|office\s+(?:manager|administrator)|receptionist|personal\s+assistant|secretary)\b/i },
  { label: 'Customer Service Representative', pattern: /\b(?:customer\s+(?:service|care|success)\s+(?:representative|agent|advisor|specialist)|call\s*cent(?:re|er)\s+agent)\b/i },
  { label: 'Sales / Retail Associate', pattern: /\b(?:sales\s+(?:representative|consultant|executive|associate)|store\s+manager|retail\s+assistant|cashier|merchandiser)\b/i },
  { label: 'HR / Recruitment Officer', pattern: /\b(?:hr|human\s+resources)\s+(?:officer|coordinator|manager|administrator|assistant)\b|\brecruiter\b/i },
  { label: 'Marketing Coordinator', pattern: /\b(?:marketing|social\s+media|brand)\s+(?:coordinator|specialist|manager|assistant)\b/i },
  { label: 'Driver / Logistics Coordinator', pattern: /\b(?:delivery\s+driver|truck\s+driver|driver|warehouse\s+(?:manager|assistant|clerk)|logistics\s+coordinator|forklift\s+operator)\b/i },
  { label: 'Chef / Hospitality Staff', pattern: /\b(?:chef|sous\s+chef|cook|waiter|waitress|barista|bartender|hotel\s+receptionist|housekeeper)\b/i },
  { label: 'Security Officer', pattern: /\bsecurity\s+(?:officer|guard|supervisor)\b/i },
  { label: 'Skilled Trades / Technician', pattern: /\b(?:electrician|plumber|mechanic|welder|carpenter|artisan|maintenance\s+technician|hvac\s+technician)\b/i },
  { label: 'Project / Operations Manager', pattern: /\b(?:project|operations)\s+(?:manager|coordinator)\b/i },
  // IT & Digital Roles
  { label: 'Full-Stack Developer', pattern: /\bfull[- ]?stack\s+(?:software\s+)?(?:developer|engineer)\b/i },
  { label: 'Software Developer', pattern: /\bsoftware\s+(?:developer|engineer)\b/i },
  { label: 'Frontend Developer', pattern: /\bfront[- ]?end\s+(?:developer|engineer)\b/i },
  { label: 'Backend Developer', pattern: /\bback[- ]?end\s+(?:developer|engineer)\b/i },
  { label: 'Web Developer', pattern: /\bweb\s+developer\b/i },
  { label: 'QA / Test Engineer', pattern: /\b(?:qa|quality\s+assurance|test)\s+(?:specialist|engineer|analyst|tester)\b/i },
  { label: 'Technical Support Specialist', pattern: /\b(?:technical|it|application)\s+support\s+(?:specialist|engineer|technician|analyst)\b/i },
  { label: 'Help Desk Analyst', pattern: /\b(?:help\s*desk|service\s*desk)\s+(?:analyst|technician|agent)\b/i },
  { label: 'Graduate / Intern', pattern: /\b(?:graduate|intern(?:ship)?|trainee|learnership)\s+(?:developer|engineer|analyst|candidate)?\b/i },
  { label: 'Data Analyst', pattern: /\bdata\s+analyst\b/i },
  { label: 'Systems Administrator', pattern: /\bsystems?\s+administrator\b/i },
  { label: 'Cloud / DevOps Engineer', pattern: /\b(?:cloud|devops)\s+engineer\b/i },
];

export interface ExtractedCvFields {
  skills: string[];
  languages: string[];
  qualifications: string[];
  titles: string[];
  summary: string;
}

const NEGATED_SKILL_CLAUSE_RE =
  /\b(?:no\s+(?:prior\s+|commercial\s+|professional\s+)?experience\s+(?:with|in)|not\s+(?:familiar|experienced|proficient)\s+(?:with|in)|lack(?:s|ing)?\s+(?:experience\s+(?:with|in)|knowledge\s+of)|without\s+(?:experience\s+(?:with|in)|knowledge\s+of)|never\s+(?:used|worked\s+with)|do\s+not\s+(?:know|have\s+experience\s+(?:with|in))|don't\s+(?:know|have\s+experience\s+(?:with|in)))[^.\n;]{0,120}/gi;

const SUMMARY_SECTION_HEADER_RE =
  /^(?:summary|profile|professional\s+summary|about(?:\s+me)?|objective|career\s+objective|personal\s+statement)\s*:?$/i;

const OTHER_SECTION_HEADER_RE =
  /^(?:education|qualifications?|academic\s+background|certifications?|experience|work\s+experience|employment\s+history|skills?|technical\s+skills|languages?|references?|projects?|contact)\s*:?$/i;

const NARRATIVE_PROSE_RE =
  /\b(?:i\s+am|i\s+have|eager\s+to|seeking\s+a|looking\s+for|passionate\s+about|motivated\s+\w+\s+who)\b/i;

export function extractStructuredCvFields(rawText: string): ExtractedCvFields {
  // Remove explicitly negated skill statements (e.g. "No experience with Python or AWS")
  const affirmativeSkillText = rawText.replace(NEGATED_SKILL_CLAUSE_RE, ' ');
  const skills = SKILL_CATALOG.filter((entry) => entry.pattern.test(affirmativeSkillText)).map((e) => e.label);
  const languages = LANGUAGE_CATALOG.filter((entry) => entry.pattern.test(rawText)).map((e) => e.label);
  const titles = TITLE_CATALOG.filter((entry) => entry.pattern.test(rawText)).map((e) => e.label);

  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const qualifications: string[] = [];
  let inSummarySection = false;
  for (const line of lines) {
    if (SUMMARY_SECTION_HEADER_RE.test(line)) {
      inSummarySection = true;
      continue;
    }
    if (OTHER_SECTION_HEADER_RE.test(line)) {
      inSummarySection = false;
      continue;
    }
    if (inSummarySection) continue;
    if (NARRATIVE_PROSE_RE.test(line)) continue;
    if (QUALIFICATION_PATTERN.test(line)) {
      const cleaned = line.replace(/^[-•*]\s*/, '').slice(0, 140);
      if (!qualifications.includes(cleaned)) {
        qualifications.push(cleaned);
      }
      if (qualifications.length >= 6) break;
    }
  }

  let summary = '';
  const summaryHeaderIdx = lines.findIndex((l) =>
    /^(?:summary|profile|professional\s+summary|about(?:\s+me)?|objective)\s*:?$/i.test(l)
  );
  if (summaryHeaderIdx >= 0 && summaryHeaderIdx + 1 < lines.length) {
    summary = lines
      .slice(summaryHeaderIdx + 1, summaryHeaderIdx + 4)
      .join(' ')
      .slice(0, 400);
  } else {
    const contentLines = lines.filter(
      (l) => l.length > 25 && !/@/.test(l) && !/^\+?\d[\d\s()-]{6,}$/.test(l)
    );
    summary = contentLines.slice(0, 3).join(' ').slice(0, 400);
  }

  return {
    skills: Array.from(new Set(skills)),
    languages: Array.from(new Set(languages)),
    qualifications,
    titles: Array.from(new Set(titles)),
    summary: summary.trim(),
  };
}

/**
 * Parses a raw CV byte buffer into a reviewable structured extraction.
 */
export async function parseCvBuffer(
  input: { fileName: string; bytes: Uint8Array; mimeType?: string },
  options: ParseCvOptions = {}
): Promise<ParsedCvReview> {
  const { fileName, bytes, mimeType = '' } = input;
  const maxBytes = options.maxBytes ?? MAX_CV_FILE_BYTES;
  const fileType = detectCvFileType(fileName, mimeType);
  const fingerprint = await computeContentFingerprint(bytes);
  const isDuplicate = Boolean(options.existingFingerprints?.includes(fingerprint));

  if (bytes.byteLength === 0) {
    return buildErrorReview({
      fileName,
      fileSizeBytes: 0,
      fileType,
      fingerprint,
      isDuplicate,
      errorCode: 'empty-file',
      errorMessage: 'The uploaded file is empty (0 bytes). Please upload a non-empty PDF, DOCX, TXT, or MD CV.',
      recommendation: 'Export your CV again and verify its file size is greater than 0 bytes.',
    });
  }

  if (bytes.byteLength > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1);
    return buildErrorReview({
      fileName,
      fileSizeBytes: bytes.byteLength,
      fileType,
      fingerprint,
      isDuplicate,
      errorCode: 'file-too-large',
      errorMessage: `File exceeds the ${maxMb} MB browser parsing limit (${(bytes.byteLength / (1024 * 1024)).toFixed(2)} MB).`,
      recommendation: 'Compress embedded images or upload a text-based PDF, DOCX, or TXT CV under 10 MB.',
    });
  }

  if (fileType === 'unknown') {
    const isLegacyDoc = fileName.trim().toLowerCase().endsWith('.doc');
    return buildErrorReview({
      fileName,
      fileSizeBytes: bytes.byteLength,
      fileType,
      fingerprint,
      isDuplicate,
      errorCode: 'unsupported-format',
      errorMessage: isLegacyDoc
        ? 'Legacy binary .doc files cannot be parsed reliably in the browser.'
        : `Unsupported file format for "${fileName}". Supported formats are PDF (.pdf), Word (.docx), Plain Text (.txt), and Markdown (.md).`,
      recommendation: isLegacyDoc
        ? 'Save or export the document as .docx, text-based .pdf, or .txt, then upload again.'
        : 'Convert the file to .pdf, .docx, .txt, or .md.',
    });
  }

  if (isDuplicate && !options.allowDuplicate) {
    return buildErrorReview({
      fileName,
      fileSizeBytes: bytes.byteLength,
      fileType,
      fingerprint,
      isDuplicate: true,
      errorCode: 'duplicate-upload',
      errorMessage: `Duplicate CV detected: "${fileName}" matches a CV already stored in your vault.`,
      recommendation: 'Switch to the existing profile or confirm if you want to create a separate career track copy.',
    });
  }

  if (fileType === 'image') {
    return buildErrorReview({
      fileName,
      fileSizeBytes: bytes.byteLength,
      fileType,
      fingerprint,
      isDuplicate,
      errorCode: 'scanned-pdf',
      errorMessage:
        'Image CV detected. Basic offline text reading cannot read text inside photos or scans.',
      recommendation:
        'Click "Deep AI Scan & Auto-Fill" using your Gemini, OpenAI, or OpenRouter key to OCR this image and fill your profile automatically.',
    });
  }

  let rawText = '';
  let pageCount: number | undefined;

  try {
    if (fileType === 'pdf') {
      const pdfResult = await extractPdfText(bytes);
      rawText = pdfResult.text;
      pageCount = pdfResult.pageCount;
    } else if (fileType === 'docx') {
      rawText = await extractDocxText(bytes);
    } else {
      rawText = extractPlainText(bytes);
    }
  } catch (err) {
    if (fileType === 'pdf' && isPasswordError(err)) {
      return buildErrorReview({
        fileName,
        fileSizeBytes: bytes.byteLength,
        fileType,
        fingerprint,
        isDuplicate,
        errorCode: 'encrypted-pdf',
        errorMessage: 'This PDF is password-protected or encrypted and cannot be read automatically.',
        recommendation: 'Remove the password protection, export an unencrypted PDF, or upload a .docx / .txt version.',
      });
    }

    const detail = err instanceof Error ? err.message : 'Unknown file decoding failure';
    return buildErrorReview({
      fileName,
      fileSizeBytes: bytes.byteLength,
      fileType,
      fingerprint,
      isDuplicate,
      errorCode: 'corrupted-file',
      errorMessage: `Could not read "${fileName}" — the file appears corrupted or invalid (${detail}).`,
      recommendation: 'Re-export the CV from your word processor or paste your CV text manually into the profile editor.',
    });
  }

  const charCount = countNonWhitespace(rawText);
  const charsPerPage = pageCount && pageCount > 0 ? Math.round(charCount / pageCount) : undefined;

  if (fileType === 'pdf' && pageCount && pageCount > 0) {
    if (charCount === 0 || charCount < LOW_DENSITY_TOTAL_CHARS || (charsPerPage ?? 0) < LOW_DENSITY_CHARS_PER_PAGE) {
      return buildErrorReview({
        fileName,
        fileSizeBytes: bytes.byteLength,
        fileType,
        fingerprint,
        isDuplicate,
        pageCount,
        charCount,
        charsPerPage,
        rawText,
        errorCode: 'scanned-pdf',
        errorMessage:
          `Low selectable text density detected (${charCount} characters across ${pageCount} page${pageCount === 1 ? '' : 's'}). This PDF appears to be a scanned image-only document.`,
        recommendation:
          'Run OCR on the PDF, export directly from Word/Google Docs as a text PDF or .docx, or enter your skills and summary manually.',
      });
    }
  }

  if (charCount === 0) {
    return buildErrorReview({
      fileName,
      fileSizeBytes: bytes.byteLength,
      fileType,
      fingerprint,
      isDuplicate,
      pageCount,
      charCount: 0,
      charsPerPage,
      errorCode: 'empty-file',
      errorMessage: `No readable text was found inside "${fileName}".`,
      recommendation: 'Check that the document contains selectable text (not only images) or paste your CV text manually.',
    });
  }

  const extracted = extractStructuredCvFields(rawText);
  const warnings: CvParseWarning[] = [];

  if (isDuplicate) {
    warnings.push({
      code: 'duplicate-upload',
      severity: 'info',
      message: 'This file matches the content of an existing CV in your vault.',
    });
  }

  if (extracted.skills.length === 0) {
    warnings.push({
      code: 'low-skill-signal',
      severity: 'warning',
      message: 'Few standard skills were auto-detected. Review and add your skills manually before applying.',
      recommendation: 'Add domain-specific skills in the review preview below before saving to your profile.',
    });
  }

  return {
    status: warnings.some((w) => w.severity === 'warning') ? 'warning' : 'ready-for-review',
    approved: false,
    fileName,
    fileSizeBytes: bytes.byteLength,
    fileType,
    fingerprint,
    isDuplicate,
    pageCount,
    charCount,
    charsPerPage,
    rawText,
    summary: extracted.summary,
    titles: extracted.titles,
    skills: extracted.skills,
    languages: extracted.languages,
    qualifications: extracted.qualifications,
    warnings,
    parsedAt: new Date().toISOString(),
  };
}

/**
 * Browser `File` wrapper around `parseCvBuffer`.
 */
export async function parseCvFile(
  file: CvFileLike | null | undefined,
  options: ParseCvOptions = {}
): Promise<ParsedCvReview> {
  if (!file) {
    return buildErrorReview({
      fileName: '',
      fileSizeBytes: 0,
      fileType: 'unknown',
      fingerprint: '',
      errorCode: 'empty-file',
      errorMessage: 'No file was selected.',
    });
  }

  try {
    const maxBytes = options.maxBytes ?? MAX_CV_FILE_BYTES;
    if (file.size > maxBytes) {
      const maxMb = (maxBytes / (1024 * 1024)).toFixed(1);
      return buildErrorReview({
        fileName: file.name,
        fileSizeBytes: file.size,
        fileType: detectCvFileType(file.name, file.type),
        fingerprint: '',
        errorCode: 'file-too-large',
        errorMessage: `File exceeds the ${maxMb} MB browser parsing limit (${(file.size / (1024 * 1024)).toFixed(2)} MB).`,
        recommendation: 'Upload a PDF, DOCX, or TXT CV smaller than 10 MB.',
      });
    }

    const buffer = await file.arrayBuffer();
    return await parseCvBuffer(
      {
        fileName: file.name,
        bytes: new Uint8Array(buffer),
        mimeType: file.type,
      },
      options
    );
  } catch (err) {
    return buildErrorReview({
      fileName: file.name,
      fileSizeBytes: file.size,
      fileType: detectCvFileType(file.name, file.type),
      fingerprint: '',
      errorCode: 'read-error',
      errorMessage: `Failed to read file "${file.name}": ${err instanceof Error ? err.message : 'Read error'}.`,
    });
  }
}

/**
 * Guards against unapproved automatic profile overwriting.
 * Only applies extracted fields when `review.approved === true` and status is not `'error'`.
 */
export function applyApprovedCvReview<
  T extends {
    skills: string[];
    qualification?: string;
    cvFileName: string;
    cvText: string;
  },
>(review: ParsedCvReview, targetProfile: T): T & { cvFingerprint: string; languages?: string[]; titles?: string[]; summary?: string } {
  if (!review.approved) {
    throw new Error('CV extraction must be reviewed and explicitly approved by the user before applying to a profile.');
  }
  if (review.status === 'error' || !review.rawText.trim()) {
    throw new Error(review.errorMessage || 'Cannot apply a failed or empty CV extraction to a profile.');
  }

  return {
    ...targetProfile,
    cvFileName: review.fileName,
    cvFingerprint: review.fingerprint,
    cvText: review.rawText,
    skills: review.skills.length > 0 ? [...review.skills] : [...targetProfile.skills],
    qualification:
      review.qualifications[0] || targetProfile.qualification || '',
    languages: [...review.languages],
    titles: [...review.titles],
    summary: review.summary,
  };
}

/**
 * Converts a `ParsedCvReview` into the canonical `ExtractedCvReview` UI contract in `src/types.ts`.
 */
export function toExtractedCvReview(review: ParsedCvReview): ExtractedCvReview {
  return {
    id: review.fingerprint || `cv-${Date.now().toString(36)}`,
    fileName: review.fileName,
    fileSizeBytes: review.fileSizeBytes,
    fileType: review.fileType,
    extractedAtIso: review.parsedAt,
    rawText: review.rawText,
    suggestedTitle: review.titles[0] ?? '',
    suggestedSkills: [...review.skills],
    suggestedQualifications: [...review.qualifications],
    suggestedLanguages: [...review.languages],
    suggestedSummary: review.summary,
    warnings: review.warnings.map((w) =>
      w.recommendation ? `${w.message} (${w.recommendation})` : w.message
    ),
    approved: review.approved,
    status:
      review.status === 'error'
        ? 'error'
        : review.approved
        ? 'approved'
        : 'ready-for-review',
    errorMessage: review.errorMessage ?? null,
  };
}

/**
 * Applies an explicitly approved `ParsedCvReview` or `ExtractedCvReview` to a canonical `CareerProfile`.
 * Rejects unapproved or errored extractions so CV parsing never silently overwrites user data.
 */
export function applyApprovedCvToCareerProfile(
  review: ParsedCvReview | ExtractedCvReview,
  profile: CareerProfile
): CareerProfile {
  if (!review.approved) {
    throw new Error('CV extraction must be reviewed and approved before applying to a CareerProfile.');
  }
  if (review.status === 'error' || !review.rawText.trim()) {
    throw new Error(review.errorMessage || 'Cannot apply a failed or empty CV extraction.');
  }

  const skills = 'skills' in review ? review.skills : review.suggestedSkills;
  const qualifications = 'qualifications' in review ? review.qualifications : review.suggestedQualifications;
  const languages = 'languages' in review ? review.languages : review.suggestedLanguages;
  const titles = 'titles' in review ? review.titles : review.suggestedTitle ? [review.suggestedTitle] : [];

  return {
    ...profile,
    cvFileName: review.fileName,
    cvText: review.rawText,
    skills: skills.length > 0 ? Array.from(new Set([...skills])) : [...profile.skills],
    qualification: qualifications[0] || profile.qualification,
    languages: languages.length > 0 ? Array.from(new Set([...languages])) : [...profile.languages],
    targetRoles: titles.length > 0 ? Array.from(new Set([...titles])) : [...profile.targetRoles],
    updatedAtIso: new Date().toISOString(),
  };
}
