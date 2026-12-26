import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createBlankCareerProfile, DEV_SAMPLE_CAREER_PROFILES, STARTER_BLANK_PROFILES } from '../data/demoFixtures';
import { DEFAULT_USER_PROFILE } from '../data/opportunities';
import {
  MAX_CV_FILE_BYTES,
  applyApprovedCvReview,
  applyApprovedCvToCareerProfile,
  parseCvBuffer,
  parseCvFile,
  toExtractedCvReview,
} from '../services/cvParser';

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('cvParser service & PII compliance', () => {
  it('parses TXT and MD resumes and keeps approved=false until explicit user review', async () => {
    const cvText = [
      'Jordan Example',
      'Summary',
      'Junior Full-Stack Software Developer building TypeScript, React, C#, ASP.NET Core, and SQL Server web apps.',
      'Education',
      'Advanced Diploma in Information Technology (NQF Level 7)',
      'Languages: English, isiZulu',
    ].join('\n');

    const review = await parseCvBuffer({
      fileName: 'jordan-cv.txt',
      bytes: encodeUtf8(cvText),
      mimeType: 'text/plain',
    });

    expect(review.status).toBe('ready-for-review');
    expect(review.approved).toBe(false);
    expect(review.fileType).toBe('txt');
    expect(review.skills).toEqual(
      expect.arrayContaining(['TypeScript', 'React', 'C#', 'ASP.NET Core', 'SQL Server'])
    );
    expect(review.languages).toEqual(expect.arrayContaining(['English', 'isiZulu']));
    expect(review.qualifications.length).toBeGreaterThan(0);
    expect(review.titles).toContain('Full-Stack Developer');
    expect(review.summary).toContain('Junior Full-Stack Software Developer');

    const uiContract = toExtractedCvReview(review);
    expect(uiContract.approved).toBe(false);
    expect(uiContract.status).toBe('ready-for-review');
    expect(uiContract.suggestedSkills).toEqual(review.skills);
  });

  it('extracts real XML text from a DOCX zip archive (word/document.xml)', async () => {
    const zip = new JSZip();
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>Technical Support Specialist &amp; QA Analyst</w:t></w:r></w:p>
          <w:p><w:r><w:t>Skills: Python, Playwright, Vitest, Jira, Troubleshooting, Active Directory</w:t></w:r></w:p>
          <w:p><w:r><w:t>BSc Computer Science, English and German</w:t></w:r></w:p>
        </w:body>
      </w:document>`;
    zip.file('word/document.xml', xml);
    const docxBytes = await zip.generateAsync({ type: 'uint8array' });

    const review = await parseCvBuffer({
      fileName: 'support-cv.docx',
      bytes: docxBytes,
    });

    expect(review.status).toBe('ready-for-review');
    expect(review.fileType).toBe('docx');
    expect(review.rawText).toContain('Technical Support Specialist & QA Analyst');
    expect(review.skills).toEqual(
      expect.arrayContaining(['Python', 'Playwright', 'Jira', 'Troubleshooting', 'Active Directory'])
    );
    expect(review.languages).toEqual(expect.arrayContaining(['English', 'German']));
  });

  it('handles empty, oversized (>10MB), unsupported, corrupted, and duplicate uploads cleanly', async () => {
    const empty = await parseCvBuffer({
      fileName: 'empty.txt',
      bytes: new Uint8Array(0),
    });
    expect(empty.status).toBe('error');
    expect(empty.errorCode).toBe('empty-file');

    const oversized = await parseCvFile({
      name: 'huge.pdf',
      size: MAX_CV_FILE_BYTES + 1024,
      type: 'application/pdf',
      arrayBuffer: async () => new ArrayBuffer(0),
    });
    expect(oversized.status).toBe('error');
    expect(oversized.errorCode).toBe('file-too-large');

    const legacyDoc = await parseCvBuffer({
      fileName: 'old-resume.doc',
      bytes: encodeUtf8('binary doc bytes'),
    });
    expect(legacyDoc.status).toBe('error');
    expect(legacyDoc.errorCode).toBe('unsupported-format');
    expect(legacyDoc.warnings[0]?.code).toBe('legacy-doc-unsupported');

    const corruptedPdf = await parseCvBuffer({
      fileName: 'broken.pdf',
      bytes: encodeUtf8('not actually a pdf header'),
    });
    expect(corruptedPdf.status).toBe('error');
    expect(corruptedPdf.errorCode).toBe('corrupted-file');

    const corruptedDocx = await parseCvBuffer({
      fileName: 'broken.docx',
      bytes: encodeUtf8('not a zip'),
    });
    expect(corruptedDocx.status).toBe('error');
    expect(corruptedDocx.errorCode).toBe('corrupted-file');

    const sampleBytes = encodeUtf8('Software Developer with React, TypeScript, and SQL experience.');
    const first = await parseCvBuffer({ fileName: 'cv1.txt', bytes: sampleBytes });
    const dup = await parseCvBuffer(
      { fileName: 'cv1-copy.txt', bytes: sampleBytes },
      { existingFingerprints: [first.fingerprint] }
    );
    expect(dup.status).toBe('error');
    expect(dup.isDuplicate).toBe(true);
    expect(dup.errorCode).toBe('duplicate-upload');
  });

  it('blocks unapproved or errored CV extraction from mutating profiles', async () => {
    const review = await parseCvBuffer({
      fileName: 'unapproved.txt',
      bytes: encodeUtf8('Software Developer skilled in C#, React, and SQL.'),
    });
    const baseProfile = createBlankCareerProfile({ id: 'test-p', label: 'Test' });

    expect(() => applyApprovedCvReview(review, {
      skills: [],
      cvFileName: '',
      cvText: '',
    })).toThrow(/approved/i);

    expect(() => applyApprovedCvToCareerProfile(review, baseProfile)).toThrow(/approved/i);

    const approvedReview = { ...review, approved: true };
    const updated = applyApprovedCvToCareerProfile(approvedReview, baseProfile);
    expect(updated.cvFileName).toBe('unapproved.txt');
    expect(updated.skills).toEqual(expect.arrayContaining(['C#', 'React', 'SQL']));

    const errorReview = await parseCvBuffer({ fileName: 'empty.txt', bytes: new Uint8Array(0) });
    expect(() => applyApprovedCvToCareerProfile({ ...errorReview, approved: true }, baseProfile)).toThrow();
  });

  it('contains zero hardcoded Mpho personal PII in starter profiles or dev fixtures', () => {
    const serialized = JSON.stringify({
      DEFAULT_USER_PROFILE,
      STARTER_BLANK_PROFILES,
      DEV_SAMPLE_CAREER_PROFILES,
    });
    expect(serialized).not.toMatch(/mpho/i);
    expect(serialized).not.toMatch(/khumalo/i);
    expect(DEFAULT_USER_PROFILE.fullName).toBe('');
    expect(DEFAULT_USER_PROFILE.email).toBe('');
    expect(DEFAULT_USER_PROFILE.phone).toBe('');
    expect(DEFAULT_USER_PROFILE.disabilityPreference.enabled).toBe(false);
  });
});
