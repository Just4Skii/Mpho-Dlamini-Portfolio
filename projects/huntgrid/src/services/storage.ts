/**
 * HuntGrid POPIA / GDPR Privacy-First Storage Service
 *
 * Manages browser-local persistence with:
 * - Versioned schema & corrupted-state recovery
 * - Session-only default storage for API keys & external credentials (explicit opt-in for localStorage)
 * - Multi-CV career profiles, saved searches, search history, 11-status application tracker
 * - Daily Hunt runs & feedback, manual user-submitted opportunities, CV fingerprints
 * - Aggregate non-PII analytics (never stores CV text, contact info, disability notes, or API keys)
 * - Full JSON export, RFC 4180 CSV tracker export, and complete wipe/delete controls
 */

import {
  DEFAULT_USER_PREFERENCES,
  STARTER_BLANK_PROFILES,
  createBlankCareerProfile,
} from '../data/demoFixtures';
import type {
  AiAgentRole,
  AiControlCenterState,
  AiKeyStorageMode,
  AiModelAssignment,
  AiUsageRecord,
  ApplicationStatus,
  ByokProvider,
  ByokProviderKey,
  CareerProfile,
  CountryCode,
  DailyHuntFeedback,
  DailyHuntFeedbackAction,
  DailyHuntRun,
  FilterState,
  Opportunity,
  SavedSearch,
  SearchHistoryEntry,
  TrackedApplication,
  UserPreferences,
} from '../types';

export const STORAGE_SCHEMA_VERSION = 1;

export const STORAGE_KEYS = {
  schemaVersion: 'huntgrid:v1:schema_version',
  profiles: 'huntgrid:v1:profiles',
  preferences: 'huntgrid:v1:preferences',
  savedSearches: 'huntgrid:v1:saved_searches',
  searchHistory: 'huntgrid:v1:search_history',
  trackedApplications: 'huntgrid:v1:tracked_applications',
  dailyHuntFeedback: 'huntgrid:v1:daily_hunt_feedback',
  dailyHuntRuns: 'huntgrid:v1:daily_hunt_runs',
  userSubmittedOpportunities: 'huntgrid:v1:user_submitted_opportunities',
  cvFingerprints: 'huntgrid:v1:cv_fingerprints',
  aiAssignmentsAndBudget: 'huntgrid:v1:ai_control_config',
  aiUsageLog: 'huntgrid:v1:ai_usage_log',
  aiKeysSession: 'huntgrid:v1:ai_keys_session',
  aiKeysPersistent: 'huntgrid:v1:ai_keys_persistent',
  adzunaCredsSession: 'huntgrid:v1:adzuna_session',
  adzunaCredsPersistent: 'huntgrid:v1:adzuna_persistent',
  analytics: 'huntgrid:v1:aggregate_analytics',
  savedOpportunities: 'huntgrid:v1:saved_opportunities',
  syncMeta: 'huntgrid:v1:sync_meta',
  syncSession: 'huntgrid:v1:sync_session',
  syncOfflineQueue: 'huntgrid:v1:sync_offline_queue',
  cvBuilder: 'huntgrid:v1:cv_builder',
} as const;

const LEGACY_KEYS = {
  profile: 'huntgrid_profile',
  byok: 'huntgrid_byok',
  tracked: 'huntgrid_tracked',
  tier: 'huntgrid_tier',
  huntsUsed: 'huntgrid_hunts_used',
} as const;

export const APPLICATION_STATUS_ORDER: ReadonlyArray<ApplicationStatus> = [
  'interested',
  'saved',
  'preparing',
  'ready-to-apply',
  'applied',
  'assessment',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
  'expired',
];

export const ALL_APPLICATION_STATUSES = APPLICATION_STATUS_ORDER;

export interface AdzunaCredentials {
  appId: string;
  appKey: string;
  storageMode: AiKeyStorageMode;
}

export interface AggregateAnalyticsState {
  schemaVersion: number;
  totalSearches: number;
  totalDailyHuntRuns: number;
  searchesByCountry: Record<string, number>;
  trackerStatusCounts: Record<ApplicationStatus, number>;
  feedbackCounts: Record<DailyHuntFeedbackAction, number>;
  lastUpdatedIso: string;
}

export interface SavedOpportunityRecord {
  opportunityId: string;
  opportunity: Opportunity;
  savedAtIso: string;
  updatedAtIso: string;
}

export interface SyncMetadata {
  preferencesUpdatedAtIso: string;
  aiControlUpdatedAtIso: string;
  lastSyncedAtIso: string | null;
  deletedProfileIds: Record<string, string>;
  deletedSavedSearchIds: Record<string, string>;
  deletedSavedOpportunityIds: Record<string, string>;
  deletedTrackedIds: Record<string, string>;
}

export interface HuntGridDataExport {
  exportedAtIso: string;
  schemaVersion: number;
  privacyNote: string;
  profiles: CareerProfile[];
  preferences: UserPreferences;
  savedSearches: SavedSearch[];
  searchHistory: SearchHistoryEntry[];
  trackedApplications: Record<string, TrackedApplication>;
  dailyHuntFeedback: Record<string, DailyHuntFeedback>;
  dailyHuntRuns: Record<string, DailyHuntRun>;
  userSubmittedOpportunities: Opportunity[];
  aiAssignments: AiControlCenterState['assignments'];
  aiBudget: AiControlCenterState['budget'];
  aiUsageLog: AiUsageRecord[];
  analytics: AggregateAnalyticsState;
}

const MAX_SEARCH_HISTORY = 30;
const MAX_AI_USAGE_LOG = 100;
const MAX_DAILY_HUNT_RUNS = 14;

function getStorageArea(area: 'local' | 'session'): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return area === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readJson<T>(area: 'local' | 'session', key: string, fallback: T): T {
  const store = getStorageArea(area);
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(area: 'local' | 'session', key: string, value: unknown): void {
  const store = getStorageArea(area);
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(value));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Browser storage limit reached — changes could not be saved.';
    console.warn(`[HuntGrid storage] Failed to persist "${key}":`, message);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(
          new CustomEvent('huntgrid:storage-error', {
            detail: { key, area, message },
          })
        );
      } catch {
        // Ignore environments without CustomEvent support
      }
    }
  }
}

function removeKey(area: 'local' | 'session', key: string): void {
  const store = getStorageArea(area);
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // Ignore
  }
}

const RETIRED_STORAGE_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'google/gemini-2.5-flash': 'google/gemini-3.5-flash-lite',
  'google/gemini-2.5-pro': 'google/gemini-3.8-flash',
  'google/gemini-2.0-flash': 'google/gemini-3.5-flash-lite',
  'google/gemini-2.0-flash-001': 'google/gemini-3.5-flash-lite',
};

let lastAiModelMigrationNotice: string | null = null;

export function getAiModelMigrationNotice(): string | null {
  return lastAiModelMigrationNotice;
}

export function clearAiModelMigrationNotice(): void {
  lastAiModelMigrationNotice = null;
}

export function createDefaultAiAssignments(): Record<AiAgentRole, AiModelAssignment> {
  return {
    'search-intent': {
      role: 'search-intent',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
    },
    'query-expansion': {
      role: 'query-expansion',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
    },
    'cv-matching': {
      role: 'cv-matching',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
    },
    'application-intelligence': {
      role: 'application-intelligence',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
    },
    'cover-letter': {
      role: 'cover-letter',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      enabled: true,
    },
  };
}

export function createDefaultAiControlCenterState(): AiControlCenterState {
  return {
    keys: {
      gemini: { provider: 'gemini', apiKey: '', storageMode: 'session-only', verifiedAtIso: null },
      openai: { provider: 'openai', apiKey: '', storageMode: 'session-only', verifiedAtIso: null },
      openrouter: { provider: 'openrouter', apiKey: '', storageMode: 'session-only', verifiedAtIso: null },
    },
    assignments: createDefaultAiAssignments(),
    budget: {
      maxCallsPerSession: 25,
      maxEstimatedTokensPerSession: 60000,
      callsUsedThisSession: 0,
      estimatedTokensUsedThisSession: 0,
      allowFallbackToLocalDeterministic: true,
      notifyOnFallback: true,
    },
    usageLog: [],
  };
}

function createEmptyAnalytics(): AggregateAnalyticsState {
  const statusCounts = {} as Record<ApplicationStatus, number>;
  for (const st of APPLICATION_STATUS_ORDER) {
    statusCounts[st] = 0;
  }
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    totalSearches: 0,
    totalDailyHuntRuns: 0,
    searchesByCountry: {},
    trackerStatusCounts: statusCounts,
    feedbackCounts: {
      interested: 0,
      'not-relevant': 0,
      saved: 0,
      applied: 0,
      suspicious: 0,
      expired: 0,
    },
    lastUpdatedIso: new Date().toISOString(),
  };
}

/**
 * One-time safe migration from legacy v0 keys (`huntgrid_profile`, `huntgrid_tracked`, `huntgrid_byok`).
 * Strips legacy paywall keys (`huntgrid_tier`, `huntgrid_hunts_used`) permanently.
 */
export function migrateLegacyStorageIfNeeded(): void {
  const local = getStorageArea('local');
  if (!local) return;

  // Always purge legacy paywall remnants
  removeKey('local', LEGACY_KEYS.tier);
  removeKey('local', LEGACY_KEYS.huntsUsed);

  const currentVersion = Number(local.getItem(STORAGE_KEYS.schemaVersion) || '0');
  if (currentVersion >= STORAGE_SCHEMA_VERSION) return;

  // Migrate legacy single profile if v1 profiles are not set yet
  const legacyProfileRaw = local.getItem(LEGACY_KEYS.profile);
  if (legacyProfileRaw && !local.getItem(STORAGE_KEYS.profiles)) {
    try {
      const legacy = JSON.parse(legacyProfileRaw) as {
        fullName?: string;
        email?: string;
        phone?: string;
        country?: string;
        city?: string;
        qualification?: string;
        nqfLevel?: string;
        skills?: string[];
        disabilityStatus?: boolean;
        disabilityNote?: string;
        portfolioUrl?: string;
        cvFileName?: string;
        cvText?: string;
      };
      const migrated = createBlankCareerProfile({
        id: 'default-general',
        label: 'Migrated Profile',
        kind: 'general',
        fullName: legacy.fullName ?? '',
        email: legacy.email ?? '',
        phone: legacy.phone ?? '',
        city: legacy.city ?? '',
        qualification: legacy.qualification ?? '',
        nqfOrFrameworkLevel: legacy.nqfLevel ?? '',
        skills: Array.isArray(legacy.skills) ? legacy.skills : [],
        portfolioUrl: legacy.portfolioUrl ?? '',
        disabilityPreference: {
          enabled: Boolean(legacy.disabilityStatus),
          preferInclusiveEmployers: Boolean(legacy.disabilityStatus),
          accommodationNote: legacy.disabilityNote ?? '',
        },
        cvFileName: legacy.cvFileName ?? '',
        cvText: legacy.cvText ?? '',
      });
      const seeded = [
        ...STARTER_BLANK_PROFILES.filter((p) => p.id !== 'default-general'),
        migrated,
      ];
      writeJson('local', STORAGE_KEYS.profiles, seeded);
    } catch {
      // Ignore malformed legacy profile
    }
  }

  // Migrate legacy BYOK key into sessionStorage ONLY (safer session-only default)
  const legacyByokRaw = local.getItem(LEGACY_KEYS.byok);
  if (legacyByokRaw) {
    try {
      const legacyByok = JSON.parse(legacyByokRaw) as {
        provider?: ByokProvider;
        apiKey?: string;
        model?: string;
      };
      if (legacyByok.provider && legacyByok.apiKey) {
        const state = createDefaultAiControlCenterState();
        state.keys[legacyByok.provider] = {
          provider: legacyByok.provider,
          apiKey: legacyByok.apiKey,
          storageMode: 'session-only',
          verifiedAtIso: null,
        };
        saveAiProviderKeys(state.keys);
      }
      removeKey('local', LEGACY_KEYS.byok);
    } catch {
      removeKey('local', LEGACY_KEYS.byok);
    }
  }

  // Migrate legacy tracked applications
  const legacyTrackedRaw = local.getItem(LEGACY_KEYS.tracked);
  if (legacyTrackedRaw && !local.getItem(STORAGE_KEYS.trackedApplications)) {
    try {
      const legacyTracked = JSON.parse(legacyTrackedRaw) as Record<
        string,
        {
          opportunityId: string;
          status: string;
          tailoredPitch?: string;
          updatedAt?: string;
        }
      >;
      const migratedMap: Record<string, TrackedApplication> = {};
      for (const [oppId, entry] of Object.entries(legacyTracked)) {
        const mappedStatus: ApplicationStatus =
          entry.status === 'prefilled'
            ? 'preparing'
            : APPLICATION_STATUS_ORDER.includes(entry.status as ApplicationStatus)
            ? (entry.status as ApplicationStatus)
            : 'saved';
        migratedMap[oppId] = {
          opportunityId: oppId,
          opportunitySnapshot: {
            title: oppId,
            organization: 'Migrated Entry',
            listingUrl: '',
            category: 'Job',
            countryName: null,
            closingAtIso: null,
            sourceName: 'Migrated',
          },
          status: mappedStatus,
          profileId: 'default-general',
          cvFileName: null,
          notes: '',
          followUpDateIso: null,
          tailoredCoverNote: entry.tailoredPitch ?? '',
          coverNoteApproved: false,
          appliedAtIso: mappedStatus === 'applied' ? new Date().toISOString() : null,
          updatedAtIso: new Date().toISOString(),
        };
      }
      writeJson('local', STORAGE_KEYS.trackedApplications, migratedMap);
    } catch {
      // Ignore malformed legacy tracked map
    }
  }

  local.setItem(STORAGE_KEYS.schemaVersion, String(STORAGE_SCHEMA_VERSION));
}

/* -------------------------------------------------------------------------- */
/* Multi-CV Career Profiles                                                   */
/* -------------------------------------------------------------------------- */

function isUntouchedLegacyStarterProfile(profile: CareerProfile): boolean {
  return (
    !profile.cvFileName &&
    !profile.cvText.trim() &&
    profile.skills.length === 0 &&
    !profile.fullName.trim() &&
    !profile.email.trim() &&
    !profile.qualification.trim()
  );
}

export function loadCareerProfiles(): CareerProfile[] {
  migrateLegacyStorageIfNeeded();
  const stored = readJson<CareerProfile[]>('local', STORAGE_KEYS.profiles, []);
  if (!Array.isArray(stored) || stored.length === 0) {
    return STARTER_BLANK_PROFILES.map((p) => ({ ...p, updatedAtIso: new Date().toISOString() }));
  }

  // Upgrade untouched legacy IT-focused starter tabs from earlier versions without losing any user-edited profile
  let changed = false;
  const cleaned = stored.map((p) => {
    if (!isUntouchedLegacyStarterProfile(p)) return p;
    if (p.id === 'default-it-dev') {
      changed = true;
      return {
        ...p,
        id: 'default-everyday-trades',
        label: 'Healthcare, Retail & Trades',
        kind: 'trades-logistics' as const,
        targetRoles: [],
      };
    }
    if (p.id === 'default-support' && p.label === 'Technical Support & QA') {
      changed = true;
      return {
        ...p,
        label: 'Customer Care, Admin & Ops',
        targetRoles: [],
      };
    }
    if (
      p.id === 'default-general' &&
      (p.label === 'General / Multi-Track' || p.label === 'General Career')
    ) {
      changed = true;
      return { ...p, label: 'My Career Profile' };
    }
    return p;
  });

  if (changed) {
    saveCareerProfiles(cleaned);
  }
  return cleaned;
}

export function saveCareerProfiles(profiles: CareerProfile[]): void {
  writeJson('local', STORAGE_KEYS.profiles, profiles);
}

export function upsertCareerProfile(profile: CareerProfile): CareerProfile[] {
  const existing = loadCareerProfiles();
  const updated: CareerProfile = { ...profile, updatedAtIso: new Date().toISOString() };
  const idx = existing.findIndex((p) => p.id === updated.id);
  const next = idx >= 0 ? existing.map((p, i) => (i === idx ? updated : p)) : [...existing, updated];
  saveCareerProfiles(next);
  return next;
}

export function deleteCareerProfile(profileId: string): CareerProfile[] {
  const existing = loadCareerProfiles();
  const next = existing.filter((p) => p.id !== profileId);
  const finalProfiles = next.length > 0 ? next : [createBlankCareerProfile({ id: 'default-general', label: 'General / Multi-Track', kind: 'general' })];
  saveCareerProfiles(finalProfiles);
  recordDeletionTombstone('deletedProfileIds', profileId);
  const prefs = loadUserPreferences();
  if (prefs.activeProfileId === profileId) {
    saveUserPreferences({ ...prefs, activeProfileId: finalProfiles[0].id });
  }
  return finalProfiles;
}

/* -------------------------------------------------------------------------- */
/* Preferences, Saved Searches & Search History                               */
/* -------------------------------------------------------------------------- */

export function loadUserPreferences(): UserPreferences {
  migrateLegacyStorageIfNeeded();
  const stored = readJson<Partial<UserPreferences>>('local', STORAGE_KEYS.preferences, {});
  return {
    ...DEFAULT_USER_PREFERENCES,
    ...stored,
    dailyHunt: {
      ...DEFAULT_USER_PREFERENCES.dailyHunt,
      ...(stored.dailyHunt ?? {}),
    },
    notifications: {
      ...DEFAULT_USER_PREFERENCES.notifications,
      ...(stored.notifications ?? {}),
    },
  };
}

export function saveUserPreferences(prefs: UserPreferences): void {
  writeJson('local', STORAGE_KEYS.preferences, prefs);
  touchSyncTimestamp('preferencesUpdatedAtIso');
}

export function loadSavedSearches(): SavedSearch[] {
  const list = readJson<SavedSearch[]>('local', STORAGE_KEYS.savedSearches, []);
  return Array.isArray(list) ? list : [];
}

export function saveSavedSearch(name: string, filters: FilterState): SavedSearch[] {
  const existing = loadSavedSearches();
  const item: SavedSearch = {
    id: `ss-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || 'Saved Search',
    filters,
    createdAtIso: new Date().toISOString(),
    lastRunAtIso: new Date().toISOString(),
  };
  const next = [item, ...existing];
  writeJson('local', STORAGE_KEYS.savedSearches, next);
  return next;
}

export function deleteSavedSearch(id: string): SavedSearch[] {
  const next = loadSavedSearches().filter((s) => s.id !== id);
  writeJson('local', STORAGE_KEYS.savedSearches, next);
  recordDeletionTombstone('deletedSavedSearchIds', id);
  return next;
}

export function loadSearchHistory(): SearchHistoryEntry[] {
  const list = readJson<SearchHistoryEntry[]>('local', STORAGE_KEYS.searchHistory, []);
  return Array.isArray(list) ? list : [];
}

export function recordSearchHistory(entry: {
  query: string;
  country: FilterState['country'];
  resultCount: number;
}): SearchHistoryEntry[] {
  const trimmedQuery = entry.query.trim();
  const existing = loadSearchHistory();
  const filtered = existing.filter(
    (h) => !(h.query.toLowerCase() === trimmedQuery.toLowerCase() && h.country === entry.country)
  );
  const next: SearchHistoryEntry[] = [
    {
      id: `sh-${Date.now().toString(36)}`,
      query: trimmedQuery,
      country: entry.country,
      resultCount: entry.resultCount,
      timestampIso: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, MAX_SEARCH_HISTORY);

  writeJson('local', STORAGE_KEYS.searchHistory, next);
  recordSearchAnalytics(entry.country);
  return next;
}

export function clearSearchHistory(): void {
  writeJson('local', STORAGE_KEYS.searchHistory, []);
}

/* -------------------------------------------------------------------------- */
/* Extended 11-Status Application Tracker + CSV Export                        */
/* -------------------------------------------------------------------------- */

export function loadTrackedApplications(): Record<string, TrackedApplication> {
  migrateLegacyStorageIfNeeded();
  const stored = readJson<Record<string, TrackedApplication>>(
    'local',
    STORAGE_KEYS.trackedApplications,
    {}
  );
  return stored && typeof stored === 'object' ? stored : {};
}

export function saveTrackedApplications(map: Record<string, TrackedApplication>): void {
  writeJson('local', STORAGE_KEYS.trackedApplications, map);
  recomputeTrackerAnalytics(map);
}

export function upsertTrackedApplication(
  application: TrackedApplication
): Record<string, TrackedApplication> {
  const current = loadTrackedApplications();
  const nowIso = new Date().toISOString();
  const next: Record<string, TrackedApplication> = {
    ...current,
    [application.opportunityId]: {
      ...application,
      appliedAtIso:
        application.status === 'applied' && !application.appliedAtIso
          ? nowIso
          : application.appliedAtIso,
      updatedAtIso: nowIso,
    },
  };
  saveTrackedApplications(next);
  return next;
}

export function removeTrackedApplication(opportunityId: string): Record<string, TrackedApplication> {
  const current = loadTrackedApplications();
  const next = { ...current };
  delete next[opportunityId];
  saveTrackedApplications(next);
  recordDeletionTombstone('deletedTrackedIds', opportunityId);
  return next;
}

function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? '';
  // Guard spreadsheet formula injection (=, +, -, @) when opened in Excel/Sheets
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportTrackedApplicationsCsv(
  records: TrackedApplication[] | Record<string, TrackedApplication>,
  profileLookup?: Record<string, CareerProfile>
): string {
  const rows = Array.isArray(records) ? records : Object.values(records);
  const headers = [
    'Opportunity ID',
    'Title',
    'Organization',
    'Category',
    'Country',
    'Source',
    'Status',
    'CV Profile Used',
    'CV File Name',
    'Follow-Up Date',
    'Closing Date',
    'Applied At',
    'Updated At',
    'Direct Listing URL',
    'Notes',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const r of rows) {
    const profileLabel =
      r.profileId && profileLookup?.[r.profileId] ? profileLookup[r.profileId].label : r.profileId ?? '';
    lines.push(
      [
        r.opportunityId,
        r.opportunitySnapshot.title,
        r.opportunitySnapshot.organization,
        r.opportunitySnapshot.category,
        r.opportunitySnapshot.countryName ?? '',
        r.opportunitySnapshot.sourceName,
        r.status,
        profileLabel,
        r.cvFileName ?? '',
        r.followUpDateIso ?? '',
        r.opportunitySnapshot.closingAtIso ?? '',
        r.appliedAtIso ?? '',
        r.updatedAtIso,
        r.opportunitySnapshot.listingUrl,
        r.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}

export const buildTrackerCsv = exportTrackedApplicationsCsv;

/* -------------------------------------------------------------------------- */
/* Daily Hunt Feedback, Daily Runs & User-Submitted Opportunities             */
/* -------------------------------------------------------------------------- */

export function loadDailyHuntFeedback(): Record<string, DailyHuntFeedback> {
  return readJson<Record<string, DailyHuntFeedback>>('local', STORAGE_KEYS.dailyHuntFeedback, {});
}

export function saveDailyHuntFeedback(
  opportunityId: string,
  action: DailyHuntFeedbackAction,
  reason?: string
): Record<string, DailyHuntFeedback> {
  const current = loadDailyHuntFeedback();
  const next: Record<string, DailyHuntFeedback> = {
    ...current,
    [opportunityId]: {
      opportunityId,
      action,
      reason,
      timestampIso: new Date().toISOString(),
    },
  };
  writeJson('local', STORAGE_KEYS.dailyHuntFeedback, next);
  recordFeedbackAnalytics(action);
  return next;
}

export function loadDailyHuntRuns(): Record<string, DailyHuntRun> {
  return readJson<Record<string, DailyHuntRun>>('local', STORAGE_KEYS.dailyHuntRuns, {});
}

export function saveDailyHuntRun(run: DailyHuntRun): void {
  const current = loadDailyHuntRuns();
  const entries = Object.entries({ ...current, [run.localDateKey]: run })
    .sort(([, a], [, b]) => b.completedAtIso.localeCompare(a.completedAtIso))
    .slice(0, MAX_DAILY_HUNT_RUNS);
  writeJson('local', STORAGE_KEYS.dailyHuntRuns, Object.fromEntries(entries));
  recordDailyHuntAnalytics();
}

export function loadUserSubmittedOpportunities(): Opportunity[] {
  const list = readJson<Opportunity[]>('local', STORAGE_KEYS.userSubmittedOpportunities, []);
  return Array.isArray(list) ? list : [];
}

export function saveUserSubmittedOpportunity(opp: Opportunity): Opportunity[] {
  const existing = loadUserSubmittedOpportunities().filter((o) => o.id !== opp.id);
  const next = [opp, ...existing];
  writeJson('local', STORAGE_KEYS.userSubmittedOpportunities, next);
  return next;
}

export function deleteUserSubmittedOpportunity(id: string): Opportunity[] {
  const next = loadUserSubmittedOpportunities().filter((o) => o.id !== id);
  writeJson('local', STORAGE_KEYS.userSubmittedOpportunities, next);
  return next;
}

/* -------------------------------------------------------------------------- */
/* CV Fingerprint Registry (Duplicate Detection)                              */
/* -------------------------------------------------------------------------- */

export function loadCvFingerprints(): string[] {
  const list = readJson<string[]>('local', STORAGE_KEYS.cvFingerprints, []);
  return Array.isArray(list) ? list : [];
}

export function registerCvFingerprint(fingerprint: string): string[] {
  if (!fingerprint) return loadCvFingerprints();
  const existing = loadCvFingerprints();
  if (existing.includes(fingerprint)) return existing;
  const next = [fingerprint, ...existing].slice(0, 50);
  writeJson('local', STORAGE_KEYS.cvFingerprints, next);
  return next;
}

/* -------------------------------------------------------------------------- */
/* BYOK Keys (Session-Only Default + Opt-In Persistent) & AI Control State    */
/* -------------------------------------------------------------------------- */

export function loadAiProviderKeys(): Record<ByokProvider, ByokProviderKey> {
  migrateLegacyStorageIfNeeded();
  const defaults = createDefaultAiControlCenterState().keys;
  const sessionKeys = readJson<Partial<Record<ByokProvider, ByokProviderKey>>>(
    'session',
    STORAGE_KEYS.aiKeysSession,
    {}
  );
  const persistentKeys = readJson<Partial<Record<ByokProvider, ByokProviderKey>>>(
    'local',
    STORAGE_KEYS.aiKeysPersistent,
    {}
  );

  const merged = { ...defaults };
  for (const provider of ['gemini', 'openai', 'openrouter'] as ByokProvider[]) {
    const fromPersistent = persistentKeys[provider];
    const fromSession = sessionKeys[provider];
    if (fromPersistent?.apiKey && fromPersistent.storageMode === 'persistent-local-opt-in') {
      merged[provider] = fromPersistent;
    } else if (fromSession?.apiKey) {
      merged[provider] = { ...fromSession, storageMode: 'session-only' };
    }
  }
  return merged;
}

export function saveAiProviderKeys(keys: Record<ByokProvider, ByokProviderKey>): void {
  const sessionPayload: Partial<Record<ByokProvider, ByokProviderKey>> = {};
  const persistentPayload: Partial<Record<ByokProvider, ByokProviderKey>> = {};

  for (const provider of ['gemini', 'openai', 'openrouter'] as ByokProvider[]) {
    const entry = keys[provider];
    if (!entry || !entry.apiKey.trim()) continue;
    if (entry.storageMode === 'persistent-local-opt-in') {
      persistentPayload[provider] = entry;
    } else {
      sessionPayload[provider] = { ...entry, storageMode: 'session-only' };
    }
  }

  if (Object.keys(sessionPayload).length === 0) {
    removeKey('session', STORAGE_KEYS.aiKeysSession);
  } else {
    writeJson('session', STORAGE_KEYS.aiKeysSession, sessionPayload);
  }
  if (Object.keys(persistentPayload).length === 0) {
    removeKey('local', STORAGE_KEYS.aiKeysPersistent);
  } else {
    writeJson('local', STORAGE_KEYS.aiKeysPersistent, persistentPayload);
  }
}

export function clearAiProviderKey(provider?: ByokProvider): Record<ByokProvider, ByokProviderKey> {
  if (!provider) {
    removeKey('session', STORAGE_KEYS.aiKeysSession);
    removeKey('local', STORAGE_KEYS.aiKeysPersistent);
    return createDefaultAiControlCenterState().keys;
  }
  // Explicitly scrub from BOTH sessionStorage and localStorage
  const sessionMap = readJson<Partial<Record<ByokProvider, ByokProviderKey>>>(
    'session',
    STORAGE_KEYS.aiKeysSession,
    {}
  );
  const localMap = readJson<Partial<Record<ByokProvider, ByokProviderKey>>>(
    'local',
    STORAGE_KEYS.aiKeysPersistent,
    {}
  );
  delete sessionMap[provider];
  delete localMap[provider];
  if (Object.keys(sessionMap).length === 0) {
    removeKey('session', STORAGE_KEYS.aiKeysSession);
  } else {
    writeJson('session', STORAGE_KEYS.aiKeysSession, sessionMap);
  }
  if (Object.keys(localMap).length === 0) {
    removeKey('local', STORAGE_KEYS.aiKeysPersistent);
  } else {
    writeJson('local', STORAGE_KEYS.aiKeysPersistent, localMap);
  }
  return loadAiProviderKeys();
}

export function loadAiControlCenterState(): AiControlCenterState {
  const defaults = createDefaultAiControlCenterState();
  const storedConfig = readJson<{
    assignments?: AiControlCenterState['assignments'];
    budget?: AiControlCenterState['budget'];
  }>('local', STORAGE_KEYS.aiAssignmentsAndBudget, {});
  const usageLog = readJson<AiUsageRecord[]>('local', STORAGE_KEYS.aiUsageLog, []);

  const mergedAssignments: AiControlCenterState['assignments'] = {
    ...defaults.assignments,
    ...(storedConfig.assignments ?? {}),
  };

  const migratedPairs = new Set<string>();
  for (const role of Object.keys(mergedAssignments) as AiAgentRole[]) {
    const entry = mergedAssignments[role];
    const replacement = RETIRED_STORAGE_MODEL_MAP[entry.model];
    if (replacement) {
      migratedPairs.add(`${entry.model} -> ${replacement}`);
      mergedAssignments[role] = { ...entry, model: replacement };
    }
  }

  if (migratedPairs.size > 0) {
    lastAiModelMigrationNotice = `Updated retired AI model setting(s): ${Array.from(migratedPairs).join(', ')}.`;
    writeJson('local', STORAGE_KEYS.aiAssignmentsAndBudget, {
      assignments: mergedAssignments,
      budget: {
        ...defaults.budget,
        ...(storedConfig.budget ?? {}),
      },
    });
  }

  return {
    keys: loadAiProviderKeys(),
    assignments: mergedAssignments,
    budget: {
      ...defaults.budget,
      ...(storedConfig.budget ?? {}),
    },
    usageLog: Array.isArray(usageLog) ? usageLog : [],
  };
}

export function saveAiControlCenterState(state: AiControlCenterState): void {
  saveAiProviderKeys(state.keys);
  writeJson('local', STORAGE_KEYS.aiAssignmentsAndBudget, {
    assignments: state.assignments,
    budget: state.budget,
  });
  writeJson('local', STORAGE_KEYS.aiUsageLog, state.usageLog.slice(0, MAX_AI_USAGE_LOG));
  touchSyncTimestamp('aiControlUpdatedAtIso');
}

export function appendAiUsageRecord(record: AiUsageRecord): AiControlCenterState {
  const state = loadAiControlCenterState();
  const nextLog = [record, ...state.usageLog].slice(0, MAX_AI_USAGE_LOG);
  const nextState: AiControlCenterState = {
    ...state,
    usageLog: nextLog,
  };
  saveAiControlCenterState(nextState);
  return nextState;
}

export function loadAdzunaCredentials(): AdzunaCredentials {
  const persistent = readJson<AdzunaCredentials | null>(
    'local',
    STORAGE_KEYS.adzunaCredsPersistent,
    null
  );
  if (persistent?.appId && persistent.appKey && persistent.storageMode === 'persistent-local-opt-in') {
    return persistent;
  }
  const session = readJson<AdzunaCredentials | null>(
    'session',
    STORAGE_KEYS.adzunaCredsSession,
    null
  );
  return (
    session ?? {
      appId: '',
      appKey: '',
      storageMode: 'session-only',
    }
  );
}

export function saveAdzunaCredentials(creds: AdzunaCredentials): void {
  if (!creds.appId.trim() || !creds.appKey.trim()) {
    removeKey('session', STORAGE_KEYS.adzunaCredsSession);
    removeKey('local', STORAGE_KEYS.adzunaCredsPersistent);
    return;
  }
  if (creds.storageMode === 'persistent-local-opt-in') {
    writeJson('local', STORAGE_KEYS.adzunaCredsPersistent, creds);
    removeKey('session', STORAGE_KEYS.adzunaCredsSession);
  } else {
    writeJson('session', STORAGE_KEYS.adzunaCredsSession, {
      ...creds,
      storageMode: 'session-only',
    });
    removeKey('local', STORAGE_KEYS.adzunaCredsPersistent);
  }
}

/* -------------------------------------------------------------------------- */
/* Aggregate Non-PII Analytics (Zero CV, Zero Contact, Zero API Keys)         */
/* -------------------------------------------------------------------------- */

export function loadAggregateAnalytics(): AggregateAnalyticsState {
  const stored = readJson<Partial<AggregateAnalyticsState>>('local', STORAGE_KEYS.analytics, {});
  const base = createEmptyAnalytics();
  return {
    ...base,
    ...stored,
    trackerStatusCounts: {
      ...base.trackerStatusCounts,
      ...(stored.trackerStatusCounts ?? {}),
    },
    feedbackCounts: {
      ...base.feedbackCounts,
      ...(stored.feedbackCounts ?? {}),
    },
  };
}

function saveAggregateAnalytics(next: AggregateAnalyticsState): void {
  writeJson('local', STORAGE_KEYS.analytics, {
    ...next,
    lastUpdatedIso: new Date().toISOString(),
  });
}

function recordSearchAnalytics(country: CountryCode | 'All' | 'REMOTE_WORLDWIDE'): void {
  const prefs = loadUserPreferences();
  if (!prefs.analyticsAggregateOnly) return;
  const current = loadAggregateAnalytics();
  const key = String(country);
  saveAggregateAnalytics({
    ...current,
    totalSearches: current.totalSearches + 1,
    searchesByCountry: {
      ...current.searchesByCountry,
      [key]: (current.searchesByCountry[key] ?? 0) + 1,
    },
  });
}

function recomputeTrackerAnalytics(map: Record<string, TrackedApplication>): void {
  const current = loadAggregateAnalytics();
  const counts = createEmptyAnalytics().trackerStatusCounts;
  for (const app of Object.values(map)) {
    counts[app.status] = (counts[app.status] ?? 0) + 1;
  }
  saveAggregateAnalytics({
    ...current,
    trackerStatusCounts: counts,
  });
}

function recordFeedbackAnalytics(action: DailyHuntFeedbackAction): void {
  const current = loadAggregateAnalytics();
  saveAggregateAnalytics({
    ...current,
    feedbackCounts: {
      ...current.feedbackCounts,
      [action]: (current.feedbackCounts[action] ?? 0) + 1,
    },
  });
}

function recordDailyHuntAnalytics(): void {
  const current = loadAggregateAnalytics();
  saveAggregateAnalytics({
    ...current,
    totalDailyHuntRuns: current.totalDailyHuntRuns + 1,
  });
}

/* -------------------------------------------------------------------------- */
/* Full JSON Export & Complete Wipe / Delete Controls                         */
/* -------------------------------------------------------------------------- */

/**
 * Exports all user-owned workspace data as formatted JSON.
 * By strict POPIA/GDPR security policy, API keys and Adzuna credentials are NEVER included.
 */
export function exportAllUserDataJson(): string {
  const aiState = loadAiControlCenterState();
  const payload: HuntGridDataExport = {
    exportedAtIso: new Date().toISOString(),
    schemaVersion: STORAGE_SCHEMA_VERSION,
    privacyNote:
      'API keys and third-party credentials are intentionally omitted from exports for security.',
    profiles: loadCareerProfiles(),
    preferences: loadUserPreferences(),
    savedSearches: loadSavedSearches(),
    searchHistory: loadSearchHistory(),
    trackedApplications: loadTrackedApplications(),
    dailyHuntFeedback: loadDailyHuntFeedback(),
    dailyHuntRuns: loadDailyHuntRuns(),
    userSubmittedOpportunities: loadUserSubmittedOpportunities(),
    aiAssignments: aiState.assignments,
    aiBudget: aiState.budget,
    aiUsageLog: aiState.usageLog,
    analytics: loadAggregateAnalytics(),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Permanently wipes ALL HuntGrid data across localStorage and sessionStorage
 * (profiles, CVs, tracker, saved searches, API keys, credentials, analytics).
 */
export function wipeAllUserData(): void {
  for (const key of Object.values(STORAGE_KEYS)) {
    removeKey('local', key);
    removeKey('session', key);
  }
  for (const legacyKey of Object.values(LEGACY_KEYS)) {
    removeKey('local', legacyKey);
    removeKey('session', legacyKey);
  }
}

/**
 * Deletes only Career Profiles, CV fingerprints, and search history while preserving
 * non-PII AI/app preferences.
 */
export function deleteCareerProfilesAndHistoryOnly(): void {
  removeKey('local', STORAGE_KEYS.profiles);
  removeKey('local', STORAGE_KEYS.cvFingerprints);
  removeKey('local', STORAGE_KEYS.cvBuilder);
  removeKey('local', STORAGE_KEYS.searchHistory);
  removeKey('local', STORAGE_KEYS.savedSearches);
  removeKey('local', LEGACY_KEYS.profile);
}

/* -------------------------------------------------------------------------- */
/* CV Builder Per-Profile Local Drafts                                        */
/* -------------------------------------------------------------------------- */

export interface CvBuilderJobDraft {
  title: string;
  employer: string;
  location?: string;
  dates: string;
  current?: boolean;
  duties: string;
}

export interface CvEducationDraft {
  degree: string;
  institution: string;
  location?: string;
  dates: string;
  summary: string;
}

export interface CvExtraSectionDraft {
  id: string;
  kind: 'certificates' | 'courses' | 'internships' | 'volunteering' | 'hobbies' | 'references' | 'custom';
  title: string;
  content: string;
  availableUponRequest?: boolean;
}

export interface CvDesignPreferences {
  templateId: 'classic' | 'modern' | 'graduate' | 'us' | 'uk' | 'au' | 'de';
  accentColor?: string;
  fontFamily?: string;
  fontSizeStep?: 1 | 2 | 3 | 4 | 5;
}

export interface CvMoreDetailsDraft {
  street?: string;
  postalCode?: string;
  nationality?: string;
  dateOfBirth?: string;
  drivingLicense?: string;
}

export interface CvDraft {
  desiredJobTitle?: string;
  photoDataUrl?: string;
  moreDetails?: CvMoreDetailsDraft;
  experience: string;
  education: string;
  educationItems?: CvEducationDraft[];
  summary?: string;
  references?: string;
  jobs?: CvBuilderJobDraft[];
  skillLevels?: Record<string, string>;
  languageLevels?: Record<string, string>;
  extraSections?: CvExtraSectionDraft[];
  design?: CvDesignPreferences;
  completedWizard?: boolean;
}

export function loadCvDraft(profileId: string): CvDraft {
  const map = readJson<Record<string, CvDraft>>('local', STORAGE_KEYS.cvBuilder, {});
  const entry = map[profileId];
  return {
    desiredJobTitle: entry?.desiredJobTitle ?? '',
    photoDataUrl: entry?.photoDataUrl ?? '',
    moreDetails: entry?.moreDetails ?? {},
    experience: entry?.experience ?? '',
    education: entry?.education ?? '',
    educationItems: Array.isArray(entry?.educationItems) ? entry.educationItems : undefined,
    summary: entry?.summary ?? '',
    references: entry?.references ?? '',
    jobs: Array.isArray(entry?.jobs) ? entry.jobs : undefined,
    skillLevels: entry?.skillLevels ?? {},
    languageLevels: entry?.languageLevels ?? {},
    extraSections: Array.isArray(entry?.extraSections) ? entry.extraSections : [],
    design: entry?.design,
    completedWizard: Boolean(entry?.completedWizard),
  };
}

export function saveCvDraft(profileId: string, draft: CvDraft): void {
  const map = readJson<Record<string, CvDraft>>('local', STORAGE_KEYS.cvBuilder, {});
  writeJson('local', STORAGE_KEYS.cvBuilder, { ...map, [profileId]: draft });
}

/* -------------------------------------------------------------------------- */
/* Saved Opportunities & Sync Conflict Metadata                               */
/* -------------------------------------------------------------------------- */

export function loadSavedOpportunities(): Record<string, SavedOpportunityRecord> {
  const stored = readJson<Record<string, SavedOpportunityRecord>>(
    'local',
    STORAGE_KEYS.savedOpportunities,
    {}
  );
  return stored && typeof stored === 'object' ? stored : {};
}

export function saveSavedOpportunities(map: Record<string, SavedOpportunityRecord>): void {
  writeJson('local', STORAGE_KEYS.savedOpportunities, map);
}

export function upsertSavedOpportunity(opportunity: Opportunity): Record<string, SavedOpportunityRecord> {
  const current = loadSavedOpportunities();
  const nowIso = new Date().toISOString();
  const existing = current[opportunity.id];
  const next: Record<string, SavedOpportunityRecord> = {
    ...current,
    [opportunity.id]: {
      opportunityId: opportunity.id,
      opportunity,
      savedAtIso: existing?.savedAtIso ?? nowIso,
      updatedAtIso: nowIso,
    },
  };
  saveSavedOpportunities(next);
  return next;
}

export function removeSavedOpportunity(opportunityId: string): Record<string, SavedOpportunityRecord> {
  const current = loadSavedOpportunities();
  const next = { ...current };
  delete next[opportunityId];
  saveSavedOpportunities(next);
  recordDeletionTombstone('deletedSavedOpportunityIds', opportunityId);
  return next;
}

export function loadSyncMetadata(): SyncMetadata {
  const stored = readJson<Partial<SyncMetadata>>('local', STORAGE_KEYS.syncMeta, {});
  return {
    preferencesUpdatedAtIso: stored.preferencesUpdatedAtIso ?? '1970-01-01T00:00:00.000Z',
    aiControlUpdatedAtIso: stored.aiControlUpdatedAtIso ?? '1970-01-01T00:00:00.000Z',
    lastSyncedAtIso: stored.lastSyncedAtIso ?? null,
    deletedProfileIds: stored.deletedProfileIds ?? {},
    deletedSavedSearchIds: stored.deletedSavedSearchIds ?? {},
    deletedSavedOpportunityIds: stored.deletedSavedOpportunityIds ?? {},
    deletedTrackedIds: stored.deletedTrackedIds ?? {},
  };
}

export function saveSyncMetadata(meta: SyncMetadata): void {
  writeJson('local', STORAGE_KEYS.syncMeta, meta);
}

function touchSyncTimestamp(field: 'preferencesUpdatedAtIso' | 'aiControlUpdatedAtIso'): void {
  const current = loadSyncMetadata();
  saveSyncMetadata({
    ...current,
    [field]: new Date().toISOString(),
  });
}

function recordDeletionTombstone(
  bucket: 'deletedProfileIds' | 'deletedSavedSearchIds' | 'deletedSavedOpportunityIds' | 'deletedTrackedIds',
  id: string
): void {
  const current = loadSyncMetadata();
  saveSyncMetadata({
    ...current,
    [bucket]: {
      ...current[bucket],
      [id]: new Date().toISOString(),
    },
  });
}
