// @vitest-environment node
import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { createBlankCareerProfile } from '../data/demoFixtures';
import { buildCvDocx, formatJobs } from '../services/cvDocx';

it('builds a clean single-column Word CV and escapes XML special characters', async () => {
  const profile = createBlankCareerProfile({
    fullName: 'Test <Person>',
    skills: ['SQL', 'Customer Service'],
    languages: ['English'],
    qualification: 'National Senior Certificate (Matric)',
  });
  const bytes = await buildCvDocx(profile, 'Cashier & clerk at local store', '');
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file('word/document.xml')!.async('string');
  expect(xml).toContain('Test &lt;Person&gt;');
  expect(xml).toContain('Cashier &amp; clerk at local store');
  expect(xml).toContain('National Senior Certificate (Matric)');
  expect(xml).toContain('SQL, Customer Service');
});

it('orders sections by template and marks real Word headings', async () => {
  const profile = createBlankCareerProfile({ skills: ['SQL'] });
  const zip = await JSZip.loadAsync(await buildCvDocx(profile, 'Cashier', 'Matric', 'graduate'));
  const xml = await zip.file('word/document.xml')!.async('string');
  expect(xml.indexOf('>Education<')).toBeLessThan(xml.indexOf('>Skills<'));
  expect(xml).toContain('<w:pStyle w:val="Heading1"/>');
  expect(zip.file('word/styles.xml')).not.toBeNull();
});

it('formats structured jobs and skips completely empty rows', () => {
  const formatted = formatJobs([
    { title: '', employer: '', dates: '', duties: '' },
    {
      title: 'Cashier',
      employer: 'Shoprite',
      dates: '2024–2025',
      duties: 'Handled till and stock.',
    },
  ]);
  expect(formatted).toBe('Cashier — Shoprite (2024–2025)\nHandled till and stock.');
});

it('uses US Letter for US/Canada, A4 for UK/AU/DE, Australian references only on AU, and German headings on DE', async () => {
  const profile = createBlankCareerProfile({ skills: ['SQL'], languages: ['English'] });

  const usZip = await JSZip.loadAsync(
    await buildCvDocx(profile, 'Retail assistant', 'High School', 'us', {
      references: 'Ref: Jane Doe',
    })
  );
  const usXml = await usZip.file('word/document.xml')!.async('string');
  expect(usXml).toContain('w:w="12240"');
  expect(usXml).not.toContain('Ref: Jane Doe');

  const auZip = await JSZip.loadAsync(
    await buildCvDocx(profile, 'Retail assistant', 'High School', 'au', {
      references: 'Ref: Jane Doe',
    })
  );
  const auXml = await auZip.file('word/document.xml')!.async('string');
  expect(auXml).toContain('w:w="11906"');
  expect(auXml).toContain('Ref: Jane Doe');

  const deZip = await JSZip.loadAsync(
    await buildCvDocx(profile, 'Verkäufer', 'Abitur', 'de')
  );
  const deXml = await deZip.file('word/document.xml')!.async('string');
  expect(deXml).toContain('w:w="11906"');
  expect(deXml).toContain('>Berufserfahrung<');
  expect(deXml).toContain('>Ausbildung<');
});
