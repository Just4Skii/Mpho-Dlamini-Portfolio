import { beforeEach, describe, expect, it } from 'vitest';
import { createBlankCareerProfile } from '../data/demoFixtures';
import {
  STORAGE_KEYS,
  buildTrackerCsv,
  exportAllUserDataJson,
  loadAggregateAnalytics,
  loadAiControlCenterState,
  loadAiProviderKeys,
  loadCareerProfiles,
  loadTrackedApplications,
  migrateLegacyStorageIfNeeded,
  recordSearchHistory,
  saveAiControlCenterState,
  saveAiProviderKeys,
  saveCareerProfiles,
  upsertTrackedApplication,
  wipeAllUserData,
} from '../services/storage';
import type { TrackedApplication } from '../types';

describe('storage service & POPIA/GDPR privacy controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('defaults BYOK keys to session-only storage and honors explicit persistent opt-in', () => {
    const state = loadAiControlCenterState();
    expect(state.keys.gemini.storageMode).toBe('session-only');
    expect(state.keys.openai.storageMode).toBe('session-only');
    expect(state.keys.openrouter.storageMode).toBe('session-only');

    saveAiProviderKeys({
      ...state.keys,
      gemini: {
        provider: 'gemini',
        apiKey: 'AIza-test-session-key-1234',
        storageMode: 'session-only',
        verifiedAtIso: null,
      },
      openai: {
        provider: 'openai',
        apiKey: 'sk-test-persistent-key-5678',
        storageMode: 'persistent-local-opt-in',
        verifiedAtIso: null,
      },
    });

    const sessionRaw = window.sessionStorage.getItem(STORAGE_KEYS.aiKeysSession) ?? '';
    const localRaw = window.localStorage.getItem(STORAGE_KEYS.aiKeysPersistent) ?? '';

    expect(sessionRaw).toContain('AIza-test-session-key-1234');
    expect(localRaw).not.toContain('AIza-test-session-key-1234');
    expect(localRaw).toContain('sk-test-persistent-key-5678');

    const loaded = loadAiProviderKeys();
    expect(loaded.gemini.apiKey).toBe('AIza-test-session-key-1234');
    expect(loaded.gemini.storageMode).toBe('session-only');
    expect(loaded.openai.apiKey).toBe('sk-test-persistent-key-5678');
    expect(loaded.openai.storageMode).toBe('persistent-local-opt-in');
  });

  it('purges legacy paywall keys during storage migration', () => {
    window.localStorage.setItem('huntgrid_tier', 'pro');
    window.localStorage.setItem('huntgrid_hunts_used', '3');
    migrateLegacyStorageIfNeeded();
    expect(window.localStorage.getItem('huntgrid_tier')).toBeNull();
    expect(window.localStorage.getItem('huntgrid_hunts_used')).toBeNull();
  });

  it('exports RFC 4180 CSV for tracked applications with formula-injection protection', () => {
    const app: TrackedApplication = {
      opportunityId: 'opp-1',
      opportunitySnapshot: {
        title: '=SUM(A1:A2) Junior Developer',
        organization: 'Acme, Inc.',
        listingUrl: 'https://boards.greenhouse.io/acme/jobs/1',
        category: 'Job',
        countryName: 'South Africa',
        closingAtIso: '2027-02-01',
        sourceName: 'Greenhouse',
      },
      status: 'interview',
      profileId: 'default-it-dev',
      cvFileName: 'dev-cv.pdf',
      notes: 'Prepared "STAR" answers',
      followUpDateIso: '2027-01-20',
      tailoredCoverNote: 'Note',
      coverNoteApproved: true,
      appliedAtIso: '2027-01-10T09:00:00Z',
      updatedAtIso: '2027-01-11T09:00:00Z',
    };

    upsertTrackedApplication(app);
    const loaded = loadTrackedApplications();
    expect(loaded['opp-1'].status).toBe('interview');

    const csv = buildTrackerCsv(loaded);
    expect(csv).toContain('"Opportunity ID","Title","Organization"');
    expect(csv).toContain('"\'=SUM(A1:A2) Junior Developer"');
    expect(csv).toContain('"Acme, Inc."');
    expect(csv).toContain('"Prepared ""STAR"" answers"');
  });

  it('omits API keys from JSON export, keeps analytics non-PII, and wipes all data cleanly', () => {
    const secretProfile = createBlankCareerProfile({
      id: 'p-1',
      label: 'Dev Profile',
      fullName: 'Test Candidate',
      email: 'candidate@example.invalid',
      cvText: 'Confidential CV details',
      disabilityPreference: {
        enabled: true,
        preferInclusiveEmployers: true,
        accommodationNote: 'Private screen reader note',
      },
    });
    saveCareerProfiles([secretProfile]);

    const aiState = loadAiControlCenterState();
    aiState.keys.openai.apiKey = 'sk-super-secret-api-key';
    aiState.keys.openai.storageMode = 'persistent-local-opt-in';
    saveAiControlCenterState(aiState);

    recordSearchHistory({ query: 'react', country: 'ZA', resultCount: 5 });

    const analytics = loadAggregateAnalytics();
    const analyticsStr = JSON.stringify(analytics);
    expect(analytics.totalSearches).toBe(1);
    expect(analyticsStr).not.toContain('Confidential CV details');
    expect(analyticsStr).not.toContain('Private screen reader note');
    expect(analyticsStr).not.toContain('sk-super-secret-api-key');

    const jsonExport = exportAllUserDataJson();
    expect(jsonExport).not.toContain('sk-super-secret-api-key');
    expect(jsonExport).toContain('Dev Profile');

    wipeAllUserData();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(loadCareerProfiles().length).toBe(4); // falls back cleanly to blank starter profiles
  });
});
