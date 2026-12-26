// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCoverLetterAiPrompt,
  discoverProviderModels,
  sanitizeCvExcerptForAi,
  verifyProviderKey,
} from '../services/byokRouter';
import {
  STORAGE_KEYS,
  clearAiModelMigrationNotice,
  clearAiProviderKey,
  createDefaultAiControlCenterState,
  getAiModelMigrationNotice,
  loadAiControlCenterState,
  saveAiProviderKeys,
} from '../services/storage';
import { createBlankCareerProfile } from '../data/demoFixtures';
import { AiControlCentreView } from '../components/AiControlCentreView';
import { OpportunityDossierBody } from '../components/OpportunityDossierBody';
import type { Opportunity } from '../types';

function makeFictionalOpp(): Opportunity {
  return {
    id: 'opp-byok-1',
    title: 'Customer Support Coordinator',
    organization: 'Savanna Health',
    organizationLogoUrl: null,
    category: 'Job',
    countryCode: 'ZA',
    countryName: 'South Africa',
    region: 'KwaZulu-Natal',
    city: 'Durban',
    workMode: 'hybrid',
    remoteEligibility: ['South Africa'],
    experienceLevel: 'junior-1-2',
    disabilityFriendly: null,
    visaSponsorship: null,
    compensation: {
      minAmount: null,
      maxAmount: null,
      currency: null,
      interval: null,
      rawText: null,
      isDisclosed: false,
    },
    postedAtIso: new Date().toISOString(),
    closingAtIso: null,
    postedDaysAgo: 1,
    listingStatus: 'active',
    description: 'Support patients and coordinate appointments.',
    highlights: [],
    requiredSkills: ['Customer Support'],
    qualifications: [],
    languages: ['English'],
    provenance: {
      sourceId: 'remotive',
      sourceName: 'Remotive',
      sourceCategory: 'global-remote-api',
      accessStatus: 'live-api',
      listingUrl: 'https://example.com/jobs/1',
      directApplyUrl: 'https://example.com/jobs/1',
      attributionLabel: 'Remotive',
      attributionUrl: 'https://example.com/jobs/1',
      fetchedAtIso: new Date().toISOString(),
      postedAtIso: new Date().toISOString(),
      closingAtIso: null,
      rawExternalId: '1',
      dedupeKey: 'savanna-health::support::ZA',
      mergedFromSources: [],
    },
    trust: {
      tier: 'reputable-board',
      score: 85,
      signals: [],
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: [],
    isUserSubmitted: false,
  };
}

describe('BYOK Hardening: Models, Headers, Request Format, PII Stripping, and Hidden Vault', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearAiModelMigrationNotice();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('migrates retired saved Gemini/OpenRouter model IDs and records a user notice', () => {
    window.localStorage.setItem(
      STORAGE_KEYS.aiAssignmentsAndBudget,
      JSON.stringify({
        assignments: {
          'search-intent': { role: 'search-intent', provider: 'gemini', model: 'gemini-2.5-flash', enabled: true },
          'query-expansion': { role: 'query-expansion', provider: 'gemini', model: 'gemini-2.5-pro', enabled: true },
          'cv-matching': { role: 'cv-matching', provider: 'gemini', model: 'gemini-2.0-flash', enabled: true },
          'application-intelligence': { role: 'application-intelligence', provider: 'openrouter', model: 'google/gemini-2.5-flash', enabled: true },
          'cover-letter': { role: 'cover-letter', provider: 'openai', model: 'gpt-4o-mini', enabled: true },
        },
      })
    );

    const loaded = loadAiControlCenterState();
    expect(loaded.assignments['search-intent'].model).toBe('gemini-3.5-flash-lite');
    expect(loaded.assignments['query-expansion'].model).toBe('gemini-3.8-flash');
    expect(loaded.assignments['cv-matching'].model).toBe('gemini-3.5-flash-lite');
    expect(loaded.assignments['application-intelligence'].model).toBe('google/gemini-3.5-flash-lite');
    expect(loaded.assignments['cover-letter'].model).toBe('gpt-4o-mini');
    expect(getAiModelMigrationNotice()).toContain('gemini-2.5-flash -> gemini-3.5-flash-lite');
  });

  it('sends Gemini key strictly in x-goog-api-key header (never URL) for both listing and generation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1beta/models?')) {
        throw new Error('Key leaked in URL query string');
      }
      if (url.endsWith('/v1beta/models')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-3.5-flash-lite',
                displayName: 'Gemini 3.5 Flash-Lite',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'OK' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const disc = await discoverProviderModels('gemini', 'test-fake-gemini-key-1234');
    expect(disc.source).toBe('live-api');
    const [listUrl, listInit] = fetchSpy.mock.calls[0];
    expect(String(listUrl)).not.toContain('key=');
    const listHeaders = (listInit?.headers ?? {}) as Record<string, string>;
    expect(listHeaders['x-goog-api-key']).toBe('test-fake-gemini-key-1234');

    const verify = await verifyProviderKey({
      provider: 'gemini',
      apiKey: 'test-fake-gemini-key-1234',
      model: 'gemini-3.5-flash-lite',
    });
    expect(verify.ok).toBe(true);
    const [genUrl, genInit] = fetchSpy.mock.calls[1];
    expect(String(genUrl)).not.toContain('key=');
    const genHeaders = (genInit?.headers ?? {}) as Record<string, string>;
    expect(genHeaders['x-goog-api-key']).toBe('test-fake-gemini-key-1234');
  });

  it('sends max_completion_tokens for OpenAI and omits temperature for reasoning models like o4-mini', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      capturedBodies.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    await verifyProviderKey({
      provider: 'openai',
      apiKey: 'test-fake-openai-key-1234',
      model: 'o4-mini',
    });
    expect(capturedBodies[0]).toHaveProperty('max_completion_tokens');
    expect(capturedBodies[0]).not.toHaveProperty('max_tokens');
    expect(capturedBodies[0]).not.toHaveProperty('temperature');

    await verifyProviderKey({
      provider: 'openai',
      apiKey: 'test-fake-openai-key-1234',
      model: 'gpt-4o-mini',
    });
    expect(capturedBodies[1]).toHaveProperty('max_completion_tokens');
    expect(capturedBodies[1]).not.toHaveProperty('max_tokens');
    expect(capturedBodies[1]).toHaveProperty('temperature');
  });

  it('forgets a provider key from BOTH sessionStorage and localStorage', () => {
    const base = createDefaultAiControlCenterState().keys;
    saveAiProviderKeys({
      ...base,
      gemini: {
        provider: 'gemini',
        apiKey: 'test-fake-key-local-9999',
        storageMode: 'persistent-local-opt-in',
        verifiedAtIso: null,
      },
    });
    // Also place a stale copy in sessionStorage to ensure BOTH are cleared
    window.sessionStorage.setItem(
      STORAGE_KEYS.aiKeysSession,
      JSON.stringify({
        gemini: {
          provider: 'gemini',
          apiKey: 'test-fake-key-session-8888',
          storageMode: 'session-only',
          verifiedAtIso: null,
        },
      })
    );

    clearAiProviderKey('gemini');
    expect(window.localStorage.getItem(STORAGE_KEYS.aiKeysPersistent)).toBeNull();
    expect(window.sessionStorage.getItem(STORAGE_KEYS.aiKeysSession)).toBeNull();
  });

  it('strips fictional emails, phones, IDs, and street addresses and shows preview before sending cover note', async () => {
    const rawCv = [
      'Thabo Fiction',
      'Email: thabo.fiction@example.invalid',
      'Phone: +27 82 555 0199',
      'ID Number: 9901015800084',
      'Address: 42 Acacia Avenue, Polokwane, 0699',
      'Skills: Customer Support, Scheduling, Microsoft Excel.',
    ].join('\n');

    const cleaned = sanitizeCvExcerptForAi(rawCv);
    expect(cleaned).not.toContain('thabo.fiction@example.invalid');
    expect(cleaned).not.toContain('555 0199');
    expect(cleaned).not.toContain('9901015800084');
    expect(cleaned).not.toContain('42 Acacia Avenue');
    expect(cleaned).toContain('Customer Support');

    const profile = createBlankCareerProfile({
      label: 'Support CV',
      fullName: 'Thabo Fiction',
      email: 'thabo.fiction@example.invalid',
      phone: '+27 82 555 0199',
      skills: ['Customer Support'],
      cvText: rawCv,
    });
    const prompt = buildCoverLetterAiPrompt({
      opportunity: makeFictionalOpp(),
      profile,
    });
    expect(prompt).not.toContain('thabo.fiction@example.invalid');
    expect(prompt).not.toContain('9901015800084');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Dear Savanna Health...' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const aiState = createDefaultAiControlCenterState();
    aiState.keys.gemini.apiKey = 'test-fake-gemini-key-5678';

    render(
      createElement(OpportunityDossierBody, {
        opportunity: makeFictionalOpp(),
        profile,
        targetCurrency: 'ZAR',
        aiState,
        onUpdateAiState: () => {},
        onUpsertTracked: () => {},
      })
    );

    fireEvent.click(screen.getByRole('tab', { name: /3\. Your Preparation/i }));
    fireEvent.click(screen.getByRole('button', { name: /Draft Cover Note/i }));

    // Preview appears first — fetch must NOT have been called yet
    expect(screen.getByRole('region', { name: /Review data before sending to AI/i })).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Cancel closes preview without calling fetch
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('region', { name: /Review data before sending to AI/i })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Confirm sends sanitized payload
    fireEvent.click(screen.getByRole('button', { name: /Draft Cover Note/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Send to AI/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('hides server vault UI options in browser-only BYOK mode', () => {
    render(
      createElement(AiControlCentreView, {
        state: createDefaultAiControlCenterState(),
        onUpdateState: () => {},
        onClearProviderKey: () => {},
      })
    );
    expect(screen.queryByText(/Encrypted Background Vault/i)).toBeNull();
  });
});
