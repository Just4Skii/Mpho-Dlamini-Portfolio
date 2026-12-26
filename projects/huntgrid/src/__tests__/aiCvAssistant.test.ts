// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlankCareerProfile } from '../data/demoFixtures';
import {
  runAiCvDraftAssistantTask,
  runDeepCvOcrAndAutofillTask,
} from '../services/byokRouter';
import { parseCvBuffer } from '../services/cvParser';
import { createDefaultAiControlCenterState } from '../services/storage';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AI Deep CV OCR & Guided CV Builder Assistant', () => {
  it('sends scanned PDF bytes natively to Gemini inline_data with x-goog-api-key header', async () => {
    const aiState = createDefaultAiControlCenterState();
    aiState.keys.gemini = {
      provider: 'gemini',
      apiKey: 'fake-gemini-test-key-1234',
      storageMode: 'session-only',
      verifiedAtIso: null,
    };

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      fullName: 'Nomsa Example',
                      email: 'nomsa@example.invalid',
                      phone: '082 555 0100',
                      city: 'Durban',
                      countryCode: 'ZA',
                      category: 'hospitality-retail',
                      qualification: 'National Senior Certificate (Matric)',
                      experienceLevel: 'junior-1-2',
                      summary: 'Reliable retail cashier and stock clerk with 2 years experience.',
                      skills: ['Cash Handling', 'Customer Service', 'Microsoft Excel'],
                      languages: ['English', 'isiZulu'],
                      targetRoles: ['Cashier', 'Store Assistant'],
                      education: 'National Senior Certificate (Matric) — 2023',
                      jobs: [
                        {
                          title: 'Cashier & Stock Clerk',
                          employer: 'Local Mart',
                          dates: '2024–2026',
                          duties: 'Handled point-of-sale checkout and weekly stock counts.',
                        },
                      ],
                      rawText: 'Nomsa Example — Cashier & Stock Clerk at Local Mart.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const fakePdfBytes = new TextEncoder().encode('%PDF-1.4 scanned-page-placeholder');
    const res = await runDeepCvOcrAndAutofillTask({
      fileName: 'nomsa-scanned-cv.pdf',
      mimeType: 'application/pdf',
      bytes: fakePdfBytes,
      extractedText: '',
      state: aiState,
    });

    expect(res.mode).toBe('live-byok');
    expect(res.data.fullName).toBe('Nomsa Example');
    expect(res.data.category).toBe('hospitality-retail');
    expect(res.data.jobs).toHaveLength(1);
    expect(res.data.jobs[0].employer).toBe('Local Mart');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).not.toContain('fake-gemini-test-key');
    const headers = calledInit?.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('fake-gemini-test-key-1234');
    const body = JSON.parse(String(calledInit?.body));
    expect(body.contents[0].parts[0].inline_data.mime_type).toBe('application/pdf');
    expect(body.contents[0].parts[0].inline_data.data.length).toBeGreaterThan(10);
  });

  it('sends CV photo bytes as OpenAI image_url and auto-fills healthcare profile', async () => {
    const aiState = createDefaultAiControlCenterState();
    aiState.assignments['cv-matching'] = {
      role: 'cv-matching',
      provider: 'openai',
      model: 'gpt-4o-mini',
      enabled: true,
    };
    aiState.keys.openai = {
      provider: 'openai',
      apiKey: 'sk-fake-openai-test-key-9999',
      storageMode: 'session-only',
      verifiedAtIso: null,
    };

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  fullName: 'Sipho Nurse',
                  email: '',
                  phone: '',
                  city: 'Johannesburg',
                  countryCode: 'ZA',
                  category: 'healthcare',
                  qualification: 'Diploma in Nursing',
                  experienceLevel: 'mid-3-plus',
                  summary: 'Enrolled nurse experienced in ward care and wound care.',
                  skills: ['Wound Care', 'Patient Care', 'Infection Control'],
                  languages: ['English', 'Sesotho'],
                  targetRoles: ['Enrolled Nurse'],
                  education: 'Diploma in Nursing — 2021',
                  jobs: [
                    {
                      title: 'Enrolled Nurse',
                      employer: 'Community Clinic',
                      dates: '2022–2026',
                      duties: 'Monitored vital signs and performed daily wound dressing.',
                    },
                  ],
                  rawText: 'Sipho Nurse — Enrolled Nurse at Community Clinic.',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const res = await runDeepCvOcrAndAutofillTask({
      fileName: 'cv-photo.png',
      mimeType: 'image/png',
      bytes: fakePng,
      state: aiState,
    });

    expect(res.mode).toBe('live-byok');
    expect(res.data.category).toBe('healthcare');
    expect(res.data.skills).toContain('Wound Care');

    const [, calledInit] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(calledInit?.body));
    expect(body.max_completion_tokens).toBe(1200);
    expect(body.messages[1].content[1].type).toBe('image_url');
    expect(body.messages[1].content[1].image_url.url).toMatch(/^data:image\/png;base64,/);
  });

  it('falls back locally without calling fetch when no BYOK key is set', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await runDeepCvOcrAndAutofillTask({
      fileName: 'plain-cv.txt',
      mimeType: 'text/plain',
      extractedText: 'Summary\nExperienced cashier and stock clerk.\nEducation\nNational Senior Certificate (Matric)\nSkills\nCash Handling, Microsoft Excel',
      state: createDefaultAiControlCenterState(),
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.mode).toBe('local-deterministic');
    expect(res.data.skills).toContain('Cash Handling');
    expect(res.data.qualification).toMatch(/Matric/i);
  });

  it('drafts a structured CV for the selected regional format via AI assistant', async () => {
    const aiState = createDefaultAiControlCenterState();
    aiState.keys.gemini = {
      provider: 'gemini',
      apiKey: 'fake-gemini-test-key-5678',
      storageMode: 'session-only',
      verifiedAtIso: null,
    };

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: 'Engagierter Kundenbetreuer mit Erfahrung im Einzelhandel.',
                      jobs: [
                        {
                          title: 'Verkaufsmitarbeiter',
                          employer: 'Stadtladen',
                          dates: '2023–2025',
                          duties: 'Kundenberatung, Kasse und Warenpflege.',
                        },
                      ],
                      education: 'Abitur — 2022',
                      skills: ['Customer Service', 'Cash Handling'],
                      qualification: 'Abitur',
                      targetRoles: ['Sales Associate'],
                      references: '',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const profile = createBlankCareerProfile({ kind: 'hospitality-retail' });
    const res = await runAiCvDraftAssistantTask({
      userNotes: 'Worked at Stadtladen 2023-2025 doing customer care and till work. Finished Abitur 2022.',
      templateId: 'de',
      profile,
      state: aiState,
    });

    expect(res.mode).toBe('live-byok');
    expect(res.data.jobs[0].employer).toBe('Stadtladen');
    expect(res.data.education).toBe('Abitur — 2022');
    const [, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledInit?.body)).toContain('German Lebenslauf');
  });

  it('recognizes image CV uploads and recommends Deep AI OCR instead of unsupported error', async () => {
    const review = await parseCvBuffer({
      fileName: 'my-cv-photo.jpg',
      mimeType: 'image/jpeg',
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    });
    expect(review.fileType).toBe('image');
    expect(review.status).toBe('warning');
    expect(review.errorCode).toBe('scanned-pdf');
  });
});
