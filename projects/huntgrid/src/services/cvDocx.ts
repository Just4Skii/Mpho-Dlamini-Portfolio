import type { CareerProfile } from '../types';

const escapeXml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const paragraphXml = (text: string, bold = false, size = 22): string =>
  `<w:p><w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;

/**
 * Builds a clean, single-column Word (.docx) CV with standard headings and selectable text
 * directly in the browser using lazy-loaded JSZip.
 */
export async function buildCvDocx(
  profile: CareerProfile,
  experience: string,
  education: string
): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const section = (title: string, body: string): string =>
    body.trim()
      ? paragraphXml(title, true, 26) +
        body
          .trim()
          .split('\n')
          .map((line) => paragraphXml(line))
          .join('')
      : '';

  const contactLine = [profile.city, profile.phone, profile.email, profile.portfolioUrl]
    .filter(Boolean)
    .join(' | ');

  const body =
    paragraphXml(profile.fullName || 'Your Name', true, 36) +
    (contactLine ? paragraphXml(contactLine) : '') +
    section('Skills', profile.skills.join(', ')) +
    section('Experience', experience) +
    section('Education', education || profile.qualification) +
    section('Languages', profile.languages.join(', '));

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return zip.generateAsync({ type: 'uint8array' });
}
