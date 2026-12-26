// @vitest-environment node
import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { createBlankCareerProfile } from '../data/demoFixtures';
import { buildCvDocx } from '../services/cvDocx';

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
