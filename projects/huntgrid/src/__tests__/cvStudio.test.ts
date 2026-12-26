// @vitest-environment node
import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlankCareerProfile } from '../data/demoFixtures';
import {
  runAiCvRewriteTask,
  runAiSuggestSkillsTask,
} from '../services/byokRouter';
import { buildCvDocx, buildCvPlainText } from '../services/cvDocx';
import {
  computeCvStrengthScore,
  suggestSkillsForJobTitle,
} from '../services/cvStudioEngine';
import { createDefaultAiControlCenterState } from '../services/storage';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('HuntGrid Guided CV Studio engine, AI rewrite, and multi-format export', () => {
  it('suggests role-contextual everyday skills and excludes already added skills', () => {
    const cashierSkills = suggestSkillsForJobTitle('Cashier & Stock Clerk', 'hospitality-retail', [
      'Cash Handling',
    ]);
    expect(cashierSkills).toContain('POS Operation');
    expect(cashierSkills).not.toContain('Cash Handling');

    const nurseSkills = suggestSkillsForJobTitle('Enrolled Nurse', 'healthcare', []);
    expect(nurseSkills).toContain('Wound Care');
    expect(nurseSkills).toContain('Patient Care');

    const driverSkills = suggestSkillsForJobTitle('Delivery Driver', 'trades-logistics', []);
    expect(driverSkills).toContain('Valid Driver Licence');
  });

  it('computes live 0-100 CV Strength Score with actionable Fix targets', () => {
    const blank = createBlankCareerProfile();
    const initial = computeCvStrengthScore(blank, { experience: '', education: '' });
    expect(initial.score).toBeLessThan(20);
    expect(initial.suggestions.some((s) => s.step === 'personal')).toBe(true);
    expect(initial.suggestions.some((s) => s.step === 'work')).toBe(true);

    const strongProfile = createBlankCareerProfile({
      fullName: 'Alex Sample',
      email: 'alex@example.invalid',
      city: 'Durban',
      qualification: 'National Senior Certificate (Matric)',
      skills: ['Cash Handling', 'POS Operation', 'Customer Service', 'Excel', 'Inventory Counts'],
      languages: ['English', 'isiZulu'],
    });
    const strongDraft = {
      desiredJobTitle: 'Cashier & Stock Clerk',
      experience: '',
      education: 'National Senior Certificate (Matric)',
      summary:
        'Dependable retail cashier and stock clerk based in Durban with strong customer service, till balancing, and inventory accuracy.',
      jobs: [
        {
          title: 'Cashier & Stock Clerk',
          employer: 'Sample Store',
          dates: '2024–2026',
          duties:
            'Handled daily point-of-sale checkouts, balanced cash drawer accurately, assisted customers with enquiries, and ran weekly stock counts.',
        },
      ],
    };
    const strongReport = computeCvStrengthScore(strongProfile, strongDraft);
    expect(strongReport.score).toBe(100);
    expect(strongReport.tier).toBe('Excellent');
    expect(strongReport.suggestions).toHaveLength(0);
  });

  it('supports 6-mode AI Rewrite and AI skill suggestions via BYOK and falls back locally without a key', async () => {
    const profile = createBlankCareerProfile({
      fullName: 'Alex Sample',
      city: 'Durban',
      skills: ['Customer Service', 'Cash Handling'],
    });

    // Zero-key fallback does not call fetch
    const noFetch = vi.fn();
    vi.stubGlobal('fetch', noFetch);
    const localRes = await runAiCvRewriteTask({
      mode: 'write-for-me',
      fieldType: 'summary',
      currentText: '',
      desiredJobTitle: 'Cashier',
      profile,
      state: createDefaultAiControlCenterState(),
    });
    expect(noFetch).not.toHaveBeenCalled();
    expect(localRes.mode).toBe('local-deterministic');
    expect(localRes.data).toContain('Cashier');

    // Live BYOK rewrite & AI skill suggestions
    const aiState = createDefaultAiControlCenterState();
    aiState.keys.gemini = {
      provider: 'gemini',
      apiKey: 'fake-gemini-key-studio-test',
      storageMode: 'session-only',
      verifiedAtIso: null,
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: '• Processed high-volume POS checkouts accurately and resolved customer queries calmly.',
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify(['Till Balancing', 'Stock Rotation', 'Loss Prevention']),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const rewriteRes = await runAiCvRewriteTask({
      mode: 'impact',
      fieldType: 'work',
      currentText: 'Worked on till and helped customers',
      contextTitle: 'Cashier',
      profile,
      state: aiState,
    });
    expect(rewriteRes.mode).toBe('live-byok');
    expect(rewriteRes.data).toContain('POS checkouts');

    const skillsRes = await runAiSuggestSkillsTask({
      desiredJobTitle: 'Retail Cashier',
      category: 'hospitality-retail',
      existingSkills: ['Cash Handling'],
      state: aiState,
    });
    expect(skillsRes.mode).toBe('live-byok');
    expect(skillsRes.data).toEqual(['Till Balancing', 'Stock Rotation', 'Loss Prevention']);
  });

  it('applies custom design styles, extra sections, and exports clean Word (.docx) + Plain Text (.txt)', async () => {
    const profile = createBlankCareerProfile({
      fullName: 'Alex Sample',
      city: 'Durban',
      email: 'alex@example.invalid',
      skills: ['Customer Service'],
      languages: ['English'],
    });
    const extras = {
      desiredJobTitle: 'Cashier & Stock Clerk',
      summary: 'Reliable retail team member.',
      languageLevels: { English: 'Native speaker' },
      design: {
        accentColor: '1E3A5F',
        fontFamily: 'Georgia',
        fontSizeStep: 4 as const,
      },
      extraSections: [
        {
          id: 'cert-1',
          kind: 'certificates' as const,
          title: 'Certificates & Licences',
          content: 'First Aid Level 1 (2025)',
        },
        {
          id: 'ref-1',
          kind: 'references' as const,
          title: 'References',
          content: '',
          availableUponRequest: true,
        },
      ],
    };

    const bytes = await buildCvDocx(profile, 'Sample Store (2024–2025)', 'Matric', 'modern', extras);
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('w:ascii="Georgia"');
    expect(xml).toContain('w:val="1E3A5F"');
    expect(xml).toContain('First Aid Level 1 (2025)');
    expect(xml).toContain('Available upon request.');

    const txt = buildCvPlainText(profile, 'Sample Store (2024–2025)', 'Matric', 'modern', extras);
    expect(txt).toContain('ALEX SAMPLE');
    expect(txt).toContain('Cashier & Stock Clerk');
    expect(txt).toContain('English — Native speaker');
    expect(txt).toContain('CERTIFICATES & LICENCES');
    expect(txt).toContain('Available upon request.');
  });
});
