/**
 * HuntGrid Client Auth, Conflict-Safe State Merge & Offline Sync Engine
 *
 * Supports:
 * - Local HuntGrid Node server auth & sync (/api/auth/*, /api/sync/state, /api/account)
 * - Optional Supabase Auth & JWT sync (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY)
 * - Deterministic `updatedAtIso` conflict-safe merge across profiles, multi-CV, saved
 *   opportunities, saved searches, tracker, preferences, Daily Hunt config/runs, and AI budgets
 * - Offline sync queue with retry on reconnect
 * - Strict secret isolation: NEVER transmits plaintext API keys unless user explicitly
 *   calls `syncVaultKeyWithExplicitConsent` with `consentAccepted: true`
 */

import type {
  AiControlCenterState,
  AiUsageRecord,
  CareerProfile,
  DailyHuntFeedback,
  DailyHuntRun,
  Opportunity,
  SavedSearch,
  SearchHistoryEntry,
  TrackedApplication,
  UserPreferences,
} from '../types';
import {
  STORAGE_KEYS,
  createDefaultAiControlCenterState,
  loadAiControlCenterState,
  loadCareerProfiles,
  loadDailyHuntFeedback,
  loadDailyHuntRuns,
  loadSavedOpportunities,
  loadSavedSearches,
  loadSearchHistory,
  loadSyncMetadata,
  loadTrackedApplications,
  loadUserPreferences,
  loadUserSubmittedOpportunities,
  saveAiControlCenterState,
  saveCareerProfiles,
  saveSavedOpportunities,
  saveSyncMetadata,
  saveTrackedApplications,
  saveUserPreferences,
  wipeAllUserData,
  type SavedOpportunityRecord,
  type SyncMetadata,
} from './storage';

export type AuthProviderKind = 'local-server' | 'supabase';

export interface SyncUser {
  id: string;
  email: string;
  displayName?: string;
  provider: AuthProviderKind;
}

export interface AuthSession {
  token: string;
  user: SyncUser;
  provider: AuthProviderKind;
  storageMode: 'session-only' | 'persistent-local-opt-in';
  expiresAtIso: string | null;
}

export interface SyncAiControlSnapshot {
  assignments: AiControlCenterState['assignments'];
  budget: AiControlCenterState['budget'];
  usageLog: AiUsageRecord[];
}

export interface SyncStateSnapshot {
  schemaVersion: number;
  stateUpdatedAtIso: string;
  profiles: CareerProfile[];
  savedOpportunities: Record<string, SavedOpportunityRecord>;
  userSubmittedOpportunities: Opportunity[];
  savedSearches: SavedSearch[];
  searchHistory: SearchHistoryEntry[];
  trackedApplications: Record<string, TrackedApplication>;
  dailyHuntFeedback: Record<string, DailyHuntFeedback>;
  dailyHuntRuns: Record<string, DailyHuntRun>;
  preferences: UserPreferences;
  aiControl: SyncAiControlSnapshot;
  syncMeta: SyncMetadata;
}

export interface OfflineSyncQueueEntry {
  id: string;
  queuedAtIso: string;
  snapshot: SyncStateSnapshot;
  attempts: number;
  lastError?: string;
}

export interface SyncOperationResult {
  ok: boolean;
  status: 'synced' | 'queued-offline' | 'auth-required' | 'unconfigured' | 'error';
  mergedState?: SyncStateSnapshot;
  queuedCount: number;
  syncedAtIso?: string;
  error?: string;
}

export interface AuthActionResult {
  ok: boolean;
  session: AuthSession | null;
  error?: string;
}

export interface SupabaseClientConfig {
  url: string;
  anonKey: string;
}

const FORBIDDEN_SECRET_KEYS = new Set([
  'apikey',
  'keys',
  'appkey',
  'appid',
  'secret',
  'password',
  'accesstoken',
  'refreshtoken',
]);

function getStorageArea(area: 'local' | 'session'): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return area === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function getSupabaseConfigFromEnv(): SupabaseClientConfig | null {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const url = env?.VITE_SUPABASE_URL?.trim();
    const anonKey = env?.VITE_SUPABASE_ANON_KEY?.trim();
    if (url && anonKey) {
      return { url: url.replace(/\/+$/, ''), anonKey };
    }
  } catch {
    // Ignore when import.meta.env is absent
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Auth Session Persistence (Session-Only Default)                            */
/* -------------------------------------------------------------------------- */

export function loadAuthSession(): AuthSession | null {
  const sessionArea = getStorageArea('session');
  const localArea = getStorageArea('local');
  const raw =
    sessionArea?.getItem(STORAGE_KEYS.syncSession) ||
    localArea?.getItem(STORAGE_KEYS.syncSession);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.token || !parsed?.user?.id) return null;
    if (parsed.expiresAtIso && Date.parse(parsed.expiresAtIso) <= Date.now()) {
      clearAuthSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession): void {
  clearAuthSession();
  const target = session.storageMode === 'persistent-local-opt-in' ? 'local' : 'session';
  const area = getStorageArea(target);
  try {
    area?.setItem(STORAGE_KEYS.syncSession, JSON.stringify(session));
  } catch {
    // Ignore quota failures
  }
}

export function clearAuthSession(): void {
  try {
    getStorageArea('session')?.removeItem(STORAGE_KEYS.syncSession);
    getStorageArea('local')?.removeItem(STORAGE_KEYS.syncSession);
  } catch {
    // Ignore
  }
}

/* -------------------------------------------------------------------------- */
/* Sanitization & Local Snapshot Builder                                      */
/* -------------------------------------------------------------------------- */

function stripForbiddenSecretsDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripForbiddenSecretsDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_SECRET_KEYS.has(k.toLowerCase())) continue;
      out[k] = stripForbiddenSecretsDeep(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Produces a clean sync snapshot guaranteed to contain zero plaintext API keys or credentials.
 */
export function sanitizeSyncSnapshot(snapshot: SyncStateSnapshot): SyncStateSnapshot {
  return stripForbiddenSecretsDeep(snapshot);
}

export function buildLocalSyncSnapshot(): SyncStateSnapshot {
  const aiState = loadAiControlCenterState();
  const syncMeta = loadSyncMetadata();

  return sanitizeSyncSnapshot({
    schemaVersion: 1,
    stateUpdatedAtIso: new Date().toISOString(),
    profiles: loadCareerProfiles(),
    savedOpportunities: loadSavedOpportunities(),
    userSubmittedOpportunities: loadUserSubmittedOpportunities(),
    savedSearches: loadSavedSearches(),
    searchHistory: loadSearchHistory(),
    trackedApplications: loadTrackedApplications(),
    dailyHuntFeedback: loadDailyHuntFeedback(),
    dailyHuntRuns: loadDailyHuntRuns(),
    preferences: loadUserPreferences(),
    aiControl: {
      assignments: aiState.assignments,
      budget: aiState.budget,
      usageLog: aiState.usageLog,
    },
    syncMeta,
  });
}

export function applyMergedSyncSnapshot(merged: SyncStateSnapshot): void {
  const clean = sanitizeSyncSnapshot(merged);
  saveCareerProfiles(clean.profiles);
  saveSavedOpportunities(clean.savedOpportunities);

  const localArea = getStorageArea('local');
  if (localArea) {
    localArea.setItem(
      STORAGE_KEYS.userSubmittedOpportunities,
      JSON.stringify(clean.userSubmittedOpportunities)
    );
    localArea.setItem(STORAGE_KEYS.savedSearches, JSON.stringify(clean.savedSearches));
    localArea.setItem(STORAGE_KEYS.searchHistory, JSON.stringify(clean.searchHistory));
    localArea.setItem(STORAGE_KEYS.dailyHuntFeedback, JSON.stringify(clean.dailyHuntFeedback));
    localArea.setItem(STORAGE_KEYS.dailyHuntRuns, JSON.stringify(clean.dailyHuntRuns));
  }

  saveTrackedApplications(clean.trackedApplications);
  saveUserPreferences(clean.preferences);

  // Preserve locally-held BYOK keys; only merge non-secret AI assignments, budget, and usage log.
  const existingAi = loadAiControlCenterState();
  const mergedAi: AiControlCenterState = {
    keys: existingAi.keys,
    assignments: clean.aiControl.assignments ?? createDefaultAiControlCenterState().assignments,
    budget: clean.aiControl.budget ?? createDefaultAiControlCenterState().budget,
    usageLog: clean.aiControl.usageLog ?? [],
  };
  saveAiControlCenterState(mergedAi);
  saveSyncMetadata({
    ...clean.syncMeta,
    lastSyncedAtIso: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* Conflict-Safe Deterministic `updatedAtIso` Merge                           */
/* -------------------------------------------------------------------------- */

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function mergeTombstoneMaps(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined
): Record<string, string> {
  const merged: Record<string, string> = { ...(a ?? {}) };
  for (const [id, ts] of Object.entries(b ?? {})) {
    if (!merged[id] || parseIsoMs(ts) > parseIsoMs(merged[id])) {
      merged[id] = ts;
    }
  }
  return merged;
}

function mergeRecordByTimestamp<T>(
  localList: T[],
  remoteList: T[],
  getId: (item: T) => string,
  getUpdatedIso: (item: T) => string,
  tombstones: Record<string, string>
): T[] {
  const map = new Map<string, T>();

  const consider = (item: T) => {
    const id = getId(item);
    const deletedAtMs = parseIsoMs(tombstones[id]);
    const itemMs = parseIsoMs(getUpdatedIso(item));
    if (deletedAtMs > itemMs) return;

    const existing = map.get(id);
    if (!existing || itemMs > parseIsoMs(getUpdatedIso(existing))) {
      map.set(id, item);
    }
  };

  for (const item of localList) consider(item);
  for (const item of remoteList) consider(item);
  return Array.from(map.values());
}

function mergeDictionaryByTimestamp<T>(
  localMap: Record<string, T>,
  remoteMap: Record<string, T>,
  getUpdatedIso: (item: T) => string,
  tombstones: Record<string, string> = {}
): Record<string, T> {
  const out: Record<string, T> = {};
  const allKeys = new Set([...Object.keys(localMap), ...Object.keys(remoteMap)]);

  for (const key of allKeys) {
    const deletedAtMs = parseIsoMs(tombstones[key]);
    const localItem = localMap[key];
    const remoteItem = remoteMap[key];
    const localMs = localItem ? parseIsoMs(getUpdatedIso(localItem)) : -1;
    const remoteMs = remoteItem ? parseIsoMs(getUpdatedIso(remoteItem)) : -1;

    const winner = localMs >= remoteMs ? localItem : remoteItem;
    const winnerMs = Math.max(localMs, remoteMs);
    if (winner && winnerMs >= deletedAtMs) {
      out[key] = winner;
    }
  }
  return out;
}

/**
 * Pure, conflict-safe bidirectional merge preferring the newer `updatedAtIso`
 * per entity and honoring deletion tombstones.
 */
export function mergeSyncSnapshots(
  local: SyncStateSnapshot,
  remote: Partial<SyncStateSnapshot> | null | undefined
): SyncStateSnapshot {
  if (!remote || typeof remote !== 'object') {
    return sanitizeSyncSnapshot(local);
  }

  const cleanRemote = stripForbiddenSecretsDeep(remote);
  const remoteMeta = cleanRemote.syncMeta;

  const deletedProfileIds = mergeTombstoneMaps(
    local.syncMeta.deletedProfileIds,
    remoteMeta?.deletedProfileIds
  );
  const deletedSavedSearchIds = mergeTombstoneMaps(
    local.syncMeta.deletedSavedSearchIds,
    remoteMeta?.deletedSavedSearchIds
  );
  const deletedSavedOpportunityIds = mergeTombstoneMaps(
    local.syncMeta.deletedSavedOpportunityIds,
    remoteMeta?.deletedSavedOpportunityIds
  );
  const deletedTrackedIds = mergeTombstoneMaps(
    local.syncMeta.deletedTrackedIds,
    remoteMeta?.deletedTrackedIds
  );

  const mergedProfiles = mergeRecordByTimestamp(
    local.profiles,
    Array.isArray(cleanRemote.profiles) ? cleanRemote.profiles : [],
    (p) => p.id,
    (p) => p.updatedAtIso,
    deletedProfileIds
  );

  const mergedSavedOpps = mergeDictionaryByTimestamp(
    local.savedOpportunities,
    cleanRemote.savedOpportunities ?? {},
    (r) => r.updatedAtIso,
    deletedSavedOpportunityIds
  );

  const mergedUserSubmitted = mergeRecordByTimestamp(
    local.userSubmittedOpportunities,
    Array.isArray(cleanRemote.userSubmittedOpportunities)
      ? cleanRemote.userSubmittedOpportunities
      : [],
    (o) => o.id,
    (o) => o.provenance?.fetchedAtIso ?? o.postedAtIso ?? '',
    deletedSavedOpportunityIds
  );

  const mergedSavedSearches = mergeRecordByTimestamp(
    local.savedSearches,
    Array.isArray(cleanRemote.savedSearches) ? cleanRemote.savedSearches : [],
    (s) => s.id,
    (s) => s.lastRunAtIso ?? s.createdAtIso,
    deletedSavedSearchIds
  );

  const mergedHistory = mergeRecordByTimestamp(
    local.searchHistory,
    Array.isArray(cleanRemote.searchHistory) ? cleanRemote.searchHistory : [],
    (h) => `${h.query.toLowerCase()}|${h.country}`,
    (h) => h.timestampIso,
    {}
  )
    .sort((a, b) => parseIsoMs(b.timestampIso) - parseIsoMs(a.timestampIso))
    .slice(0, 30);

  const mergedTracked = mergeDictionaryByTimestamp(
    local.trackedApplications,
    cleanRemote.trackedApplications ?? {},
    (t) => t.updatedAtIso,
    deletedTrackedIds
  );

  const mergedFeedback = mergeDictionaryByTimestamp(
    local.dailyHuntFeedback,
    cleanRemote.dailyHuntFeedback ?? {},
    (f) => f.timestampIso
  );

  const mergedRunsAll = mergeDictionaryByTimestamp(
    local.dailyHuntRuns,
    cleanRemote.dailyHuntRuns ?? {},
    (r) => r.completedAtIso
  );
  const mergedRuns = Object.fromEntries(
    Object.entries(mergedRunsAll)
      .sort(([, a], [, b]) => parseIsoMs(b.completedAtIso) - parseIsoMs(a.completedAtIso))
      .slice(0, 14)
  );

  const localPrefsMs = parseIsoMs(local.syncMeta.preferencesUpdatedAtIso);
  const remotePrefsMs = parseIsoMs(remoteMeta?.preferencesUpdatedAtIso);
  const mergedPreferences =
    remotePrefsMs > localPrefsMs && cleanRemote.preferences
      ? cleanRemote.preferences
      : local.preferences;

  const localAiMs = parseIsoMs(local.syncMeta.aiControlUpdatedAtIso);
  const remoteAiMs = parseIsoMs(remoteMeta?.aiControlUpdatedAtIso);
  const winningAi =
    remoteAiMs > localAiMs && cleanRemote.aiControl ? cleanRemote.aiControl : local.aiControl;

  const mergedUsageLog = mergeRecordByTimestamp(
    local.aiControl.usageLog,
    cleanRemote.aiControl?.usageLog ?? [],
    (u) => u.id,
    (u) => u.timestampIso,
    {}
  )
    .sort((a, b) => parseIsoMs(b.timestampIso) - parseIsoMs(a.timestampIso))
    .slice(0, 100);

  const nowIso = new Date().toISOString();

  return sanitizeSyncSnapshot({
    schemaVersion: 1,
    stateUpdatedAtIso: nowIso,
    profiles: mergedProfiles,
    savedOpportunities: mergedSavedOpps,
    userSubmittedOpportunities: mergedUserSubmitted,
    savedSearches: mergedSavedSearches,
    searchHistory: mergedHistory,
    trackedApplications: mergedTracked,
    dailyHuntFeedback: mergedFeedback,
    dailyHuntRuns: mergedRuns,
    preferences: mergedPreferences,
    aiControl: {
      assignments: winningAi.assignments,
      budget: winningAi.budget,
      usageLog: mergedUsageLog,
    },
    syncMeta: {
      preferencesUpdatedAtIso:
        remotePrefsMs > localPrefsMs
          ? remoteMeta?.preferencesUpdatedAtIso ?? nowIso
          : local.syncMeta.preferencesUpdatedAtIso,
      aiControlUpdatedAtIso:
        remoteAiMs > localAiMs
          ? remoteMeta?.aiControlUpdatedAtIso ?? nowIso
          : local.syncMeta.aiControlUpdatedAtIso,
      lastSyncedAtIso: nowIso,
      deletedProfileIds,
      deletedSavedSearchIds,
      deletedSavedOpportunityIds,
      deletedTrackedIds,
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Offline Sync Queue                                                         */
/* -------------------------------------------------------------------------- */

export function loadOfflineSyncQueue(): OfflineSyncQueueEntry[] {
  const local = getStorageArea('local');
  if (!local) return [];
  try {
    const raw = local.getItem(STORAGE_KEYS.syncOfflineQueue);
    const parsed = raw ? (JSON.parse(raw) as OfflineSyncQueueEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineSyncQueue(queue: OfflineSyncQueueEntry[]): void {
  const local = getStorageArea('local');
  if (!local) return;
  try {
    local.setItem(STORAGE_KEYS.syncOfflineQueue, JSON.stringify(queue.slice(-10)));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineSync(
  snapshot: SyncStateSnapshot,
  lastError?: string
): OfflineSyncQueueEntry[] {
  const queue = loadOfflineSyncQueue();
  const entry: OfflineSyncQueueEntry = {
    id: `syncq-${Date.now().toString(36)}`,
    queuedAtIso: new Date().toISOString(),
    snapshot: sanitizeSyncSnapshot(snapshot),
    attempts: 1,
    lastError,
  };
  // Keep latest coalesced snapshot to avoid unbounded offline growth
  const next = [...queue.slice(-4), entry];
  saveOfflineSyncQueue(next);
  return next;
}

export function getOfflineQueueCount(): number {
  return loadOfflineSyncQueue().length;
}

/* -------------------------------------------------------------------------- */
/* Auth Actions (Local Server + Optional Supabase Auth)                       */
/* -------------------------------------------------------------------------- */

export async function registerAccount(params: {
  email: string;
  password: string;
  displayName?: string;
  provider?: AuthProviderKind;
  rememberSession?: boolean;
  supabaseConfig?: SupabaseClientConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<AuthActionResult> {
  const doFetch = params.fetchImpl ?? fetch;
  const supa = params.supabaseConfig ?? getSupabaseConfigFromEnv();
  const provider: AuthProviderKind = params.provider ?? (supa ? 'supabase' : 'local-server');
  const storageMode = params.rememberSession ? 'persistent-local-opt-in' : 'session-only';

  try {
    if (provider === 'supabase' && supa) {
      const res = await doFetch(`${supa.url}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supa.anonKey,
        },
        body: JSON.stringify({
          email: params.email.trim(),
          password: params.password,
        }),
      });
      const json = (await res.json()) as {
        access_token?: string;
        expires_in?: number;
        user?: { id?: string; email?: string };
        error_description?: string;
        msg?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          session: null,
          error: json.error_description || json.msg || `Supabase signup HTTP ${res.status}`,
        };
      }
      if (!json.access_token || !json.user?.id) {
        return {
          ok: true,
          session: null,
          error: 'Account created. Check your email to confirm before signing in.',
        };
      }
      const session: AuthSession = {
        token: json.access_token,
        user: {
          id: json.user.id,
          email: json.user.email ?? params.email.trim(),
          provider: 'supabase',
        },
        provider: 'supabase',
        storageMode,
        expiresAtIso: json.expires_in
          ? new Date(Date.now() + json.expires_in * 1000).toISOString()
          : null,
      };
      saveAuthSession(session);
      return { ok: true, session };
    }

    const res = await doFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim(),
        password: params.password,
        displayName: params.displayName?.trim() || undefined,
      }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      token?: string;
      expiresAt?: string;
      user?: { id?: string; userId?: string; email: string; displayName?: string };
      error?: string;
    };
    const resolvedId = json.user?.userId ?? json.user?.id;
    if (!res.ok || !json.ok || !json.token || !json.user || !resolvedId) {
      return {
        ok: false,
        session: null,
        error: json.error || `Registration failed (HTTP ${res.status})`,
      };
    }
    const session: AuthSession = {
      token: json.token,
      user: {
        id: resolvedId,
        email: json.user.email,
        displayName: json.user.displayName,
        provider: 'local-server',
      },
      provider: 'local-server',
      storageMode,
      expiresAtIso: json.expiresAt ?? null,
    };
    saveAuthSession(session);
    return { ok: true, session };
  } catch (err) {
    return {
      ok: false,
      session: null,
      error: err instanceof Error ? err.message : 'Registration network error',
    };
  }
}

export async function loginAccount(params: {
  email: string;
  password: string;
  provider?: AuthProviderKind;
  rememberSession?: boolean;
  supabaseConfig?: SupabaseClientConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<AuthActionResult> {
  const doFetch = params.fetchImpl ?? fetch;
  const supa = params.supabaseConfig ?? getSupabaseConfigFromEnv();
  const provider: AuthProviderKind = params.provider ?? (supa ? 'supabase' : 'local-server');
  const storageMode = params.rememberSession ? 'persistent-local-opt-in' : 'session-only';

  try {
    if (provider === 'supabase' && supa) {
      const res = await doFetch(`${supa.url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supa.anonKey,
        },
        body: JSON.stringify({
          email: params.email.trim(),
          password: params.password,
        }),
      });
      const json = (await res.json()) as {
        access_token?: string;
        expires_in?: number;
        user?: { id?: string; email?: string };
        error_description?: string;
        msg?: string;
      };
      if (!res.ok || !json.access_token || !json.user?.id) {
        return {
          ok: false,
          session: null,
          error: json.error_description || json.msg || `Supabase login HTTP ${res.status}`,
        };
      }
      const session: AuthSession = {
        token: json.access_token,
        user: {
          id: json.user.id,
          email: json.user.email ?? params.email.trim(),
          provider: 'supabase',
        },
        provider: 'supabase',
        storageMode,
        expiresAtIso: json.expires_in
          ? new Date(Date.now() + json.expires_in * 1000).toISOString()
          : null,
      };
      saveAuthSession(session);
      return { ok: true, session };
    }

    const res = await doFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim(),
        password: params.password,
      }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      token?: string;
      expiresAt?: string;
      user?: { id?: string; userId?: string; email: string; displayName?: string };
      error?: string;
    };
    const resolvedId = json.user?.userId ?? json.user?.id;
    if (!res.ok || !json.ok || !json.token || !json.user || !resolvedId) {
      return {
        ok: false,
        session: null,
        error: json.error || `Sign in failed (HTTP ${res.status})`,
      };
    }
    const session: AuthSession = {
      token: json.token,
      user: {
        id: resolvedId,
        email: json.user.email,
        displayName: json.user.displayName,
        provider: 'local-server',
      },
      provider: 'local-server',
      storageMode,
      expiresAtIso: json.expiresAt ?? null,
    };
    saveAuthSession(session);
    return { ok: true, session };
  } catch (err) {
    return {
      ok: false,
      session: null,
      error: err instanceof Error ? err.message : 'Sign-in network error',
    };
  }
}

export async function logoutAccount(options?: {
  supabaseConfig?: SupabaseClientConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const session = loadAuthSession();
  const doFetch = options?.fetchImpl ?? fetch;
  const supa = options?.supabaseConfig ?? getSupabaseConfigFromEnv();

  if (session) {
    try {
      if (session.provider === 'supabase' && supa) {
        await doFetch(`${supa.url}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: supa.anonKey,
            Authorization: `Bearer ${session.token}`,
          },
        });
      } else {
        await doFetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.token}` },
        });
      }
    } catch {
      // Clear local session regardless of network availability
    }
  }
  clearAuthSession();
}

/* -------------------------------------------------------------------------- */
/* State Sync & Offline Queue Flush                                           */
/* -------------------------------------------------------------------------- */

export async function syncNow(options?: {
  session?: AuthSession | null;
  localSnapshot?: SyncStateSnapshot;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<SyncOperationResult> {
  const session = options?.session ?? loadAuthSession();
  const localSnapshot = sanitizeSyncSnapshot(
    options?.localSnapshot ?? buildLocalSyncSnapshot()
  );
  const doFetch = options?.fetchImpl ?? fetch;

  if (!session) {
    return {
      ok: false,
      status: 'auth-required',
      queuedCount: getOfflineQueueCount(),
      error: 'Sign in to enable cross-device sync (local search & CV tools remain free offline).',
    };
  }

  try {
    // 1. Pull remote state
    const getRes = await doFetch('/api/sync/state', {
      method: 'GET',
      headers: { Authorization: `Bearer ${session.token}` },
      signal: options?.signal,
    });

    if (getRes.status === 401) {
      clearAuthSession();
      return {
        ok: false,
        status: 'auth-required',
        queuedCount: getOfflineQueueCount(),
        error: 'Session expired. Please sign in again.',
      };
    }

    let remoteState: Partial<SyncStateSnapshot> | null = null;
    if (getRes.ok) {
      const getJson = (await getRes.json()) as {
        ok?: boolean;
        state?: Partial<SyncStateSnapshot> | null;
      };
      remoteState = getJson.state ?? null;
    } else if (getRes.status !== 404) {
      throw new Error(`Sync fetch HTTP ${getRes.status}`);
    }

    // 2. Merge local + queued snapshots + remote safely
    let merged = mergeSyncSnapshots(localSnapshot, remoteState);
    const queued = loadOfflineSyncQueue();
    for (const qItem of queued) {
      merged = mergeSyncSnapshots(merged, qItem.snapshot);
    }

    // 3. Push sanitized merged snapshot (zero plaintext keys)
    const cleanUpload = sanitizeSyncSnapshot(merged);
    const putRes = await doFetch('/api/sync/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({
        state: cleanUpload,
        updatedAtIso: cleanUpload.stateUpdatedAtIso,
      }),
      signal: options?.signal,
    });

    if (putRes.status === 401) {
      clearAuthSession();
      return {
        ok: false,
        status: 'auth-required',
        queuedCount: getOfflineQueueCount(),
        error: 'Session expired while uploading sync state.',
      };
    }

    if (!putRes.ok) {
      throw new Error(`Sync upload HTTP ${putRes.status}`);
    }

    // 4. Persist merged state locally & clear offline queue
    applyMergedSyncSnapshot(cleanUpload);
    saveOfflineSyncQueue([]);

    return {
      ok: true,
      status: 'synced',
      mergedState: cleanUpload,
      queuedCount: 0,
      syncedAtIso: cleanUpload.stateUpdatedAtIso,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network unavailable';
    const nextQueue = enqueueOfflineSync(localSnapshot, message);
    return {
      ok: false,
      status: 'queued-offline',
      queuedCount: nextQueue.length,
      error: `Offline or server unreachable (${message}). Changes saved locally and queued for retry.`,
    };
  }
}

export async function flushOfflineSyncQueue(options?: {
  session?: AuthSession | null;
  fetchImpl?: typeof fetch;
}): Promise<SyncOperationResult> {
  const queue = loadOfflineSyncQueue();
  if (queue.length === 0) {
    return {
      ok: true,
      status: 'synced',
      queuedCount: 0,
    };
  }
  return syncNow({
    session: options?.session,
    fetchImpl: options?.fetchImpl,
  });
}

/**
 * Registers a browser `online` event listener to retry queued offline syncs automatically.
 * Returns an unsubscribe cleanup function.
 */
export function attachOnlineSyncListener(
  onSyncResult?: (result: SyncOperationResult) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    if (getOfflineQueueCount() > 0 && loadAuthSession()) {
      void flushOfflineSyncQueue().then((res) => onSyncResult?.(res));
    }
  };
  window.addEventListener('online', handler);
  return () => window.removeEventListener('online', handler);
}

/**
 * Explicitly stores an API key in the backend AES-256-GCM vault ONLY when the user
 * has explicitly granted consent (`consentAccepted === true`).
 */
export async function syncVaultKeyWithExplicitConsent(params: {
  provider: string;
  apiKey: string;
  consentAccepted: boolean;
  session?: AuthSession | null;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; error?: string }> {
  if (!params.consentAccepted) {
    return {
      ok: false,
      error: 'Explicit consent is required before sending any API key to the encrypted vault.',
    };
  }
  const session = params.session ?? loadAuthSession();
  if (!session) {
    return {
      ok: false,
      error: 'Sign in first to store encrypted keys in your account vault.',
    };
  }
  const doFetch = params.fetchImpl ?? fetch;
  try {
    const res = await doFetch('/api/vault/keys', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({
        provider: params.provider,
        apiKey: params.apiKey,
        consentAccepted: true,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `Vault HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Vault sync error',
    };
  }
}

/**
 * Deletes the remote account & all server-side user data (when signed in) AND
 * permanently wipes all local browser HuntGrid data.
 */
export async function deleteAccountAndAllData(options?: {
  session?: AuthSession | null;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; remoteDeleted: boolean; error?: string }> {
  const session = options?.session ?? loadAuthSession();
  const doFetch = options?.fetchImpl ?? fetch;
  let remoteDeleted = false;
  let remoteError: string | undefined;

  if (session && session.provider === 'local-server') {
    try {
      const res = await doFetch('/api/account', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (res.ok) {
        remoteDeleted = true;
      } else {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        remoteError = json.error || `Account deletion HTTP ${res.status}`;
      }
    } catch (err) {
      remoteError = err instanceof Error ? err.message : 'Account deletion request failed';
    }
  } else if (session && session.provider === 'supabase') {
    remoteDeleted = false;
    remoteError =
      'Local browser data was erased, but your remote Supabase account still exists. Remote Supabase account deletion requires a server-side admin function or deletion from your Supabase Dashboard.';
  }

  clearAuthSession();
  saveOfflineSyncQueue([]);
  wipeAllUserData();

  return {
    ok: !remoteError,
    remoteDeleted,
    error: remoteError,
  };
}
