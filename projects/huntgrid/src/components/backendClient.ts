import { loadAuthSession } from '../services/syncClient';
import type {
  DailyHuntConfig,
  DailyHuntRun,
  Opportunity,
  SourceHealthRecord,
} from '../types';

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const session = loadAuthSession();
  if (session?.token) {
    return {
      ...extra,
      Authorization: `Bearer ${session.token}`,
    };
  }
  return extra;
}

export interface BackendHealthPayload {
  ok: boolean;
  service: string;
  version: string;
  mode: string;
  scheduler: {
    running: boolean;
    activeSchedulesCount: number;
    tickIntervalMs: number;
  };
  vault: {
    encryption: string;
    keyDerivation: string;
    keyCount: number;
    configuredProviders: string[];
  };
  proxy: {
    allowlistedSourceCount: number;
    allowlistedSources: string[];
    prohibitedSources: string[];
  };
}

export interface BackendVaultKeySummary {
  provider: string;
  configured: boolean;
  keyHint: string;
  consentAccepted: boolean;
  updatedAt: string;
}

export interface BackendDailyHuntStatus {
  ok: boolean;
  profileId: string;
  timezone: string;
  localDateKey: string;
  ranToday: boolean;
  schedulerRunning: boolean;
  schedule: Record<string, unknown> | null;
  latestRun: DailyHuntRun | null;
  totalRunsCount: number;
}

export const SERVER_PROXIED_SOURCE_IDS = [
  'working-nomads',
  'we-work-remotely',
  'opportunities-for-africans',
  'himalayas',
  'greenhouse-public',
  'lever-public',
  'recruitee-bunq',
  'werken-voor-nederland',
  'youthvillage-za',
  'scholars4dev-global',
  'opportunities-corners',
  'python-org-jobs',
  'berlin-startup-jobs',
  '4dayweek-api',
] as const;

export async function probeBackendHealth(
  signal?: AbortSignal
): Promise<BackendHealthPayload | null> {
  // Never fire /api/health 404 requests on static hosts (GitHub Pages / custom static domains)
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isLocalHost =
      host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    if (!isLocalHost) {
      return null;
    }
  }
  try {
    const res = await fetch('/api/health', { method: 'GET', signal });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<BackendHealthPayload>;
    if (data && data.ok === true && data.service === 'huntgrid-server') {
      return data as BackendHealthPayload;
    }
    return null;
  } catch {
    return null;
  }
}

function getSupabaseEdgeProxyUrl(): { baseUrl: string; anonKey: string } | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
  if (!url) return null;
  return {
    baseUrl: `${url}/functions/v1/huntgrid-proxy`,
    anonKey,
  };
}

export function isSupabaseEdgeProxyConfigured(): boolean {
  return getSupabaseEdgeProxyUrl() !== null;
}

export async function fetchServerProxiedSources(
  sourceIds: readonly string[] = SERVER_PROXIED_SOURCE_IDS,
  signal?: AbortSignal
): Promise<{
  opportunities: Opportunity[];
  health: SourceHealthRecord[];
}> {
  const edge = getSupabaseEdgeProxyUrl();
  const settled = await Promise.allSettled(
    sourceIds.map(async (sourceId) => {
      const targetUrl = edge
        ? `${edge.baseUrl}?sourceId=${encodeURIComponent(sourceId)}`
        : `/api/sources/fetch?sourceId=${encodeURIComponent(sourceId)}`;
      const headers: Record<string, string> = {};
      if (edge?.anonKey) {
        headers.apikey = edge.anonKey;
        headers.Authorization = `Bearer ${edge.anonKey}`;
      }
      const res = await fetch(targetUrl, { method: 'GET', headers, signal });
      const data = (await res.json()) as {
        ok?: boolean;
        items?: Opportunity[];
        health?: SourceHealthRecord;
        error?: string;
      };
      return { ok: res.ok && data.ok, data, sourceId };
    })
  );

  const opportunities: Opportunity[] = [];
  const health: SourceHealthRecord[] = [];

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      const { ok, data } = outcome.value;
      if (ok && Array.isArray(data.items)) {
        opportunities.push(...data.items);
      }
      if (data.health) {
        health.push(data.health);
      }
    }
  }

  return { opportunities, health };
}

export async function fetchBackendSourcesHealth(
  signal?: AbortSignal
): Promise<SourceHealthRecord[]> {
  try {
    const res = await fetch('/api/sources/health', { method: 'GET', signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      ok?: boolean;
      sources?: SourceHealthRecord[];
      health?: SourceHealthRecord[];
    };
    const list = data.sources ?? data.health;
    return data.ok && Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function fetchBackendVaultKeys(
  signal?: AbortSignal
): Promise<BackendVaultKeySummary[]> {
  if (!loadAuthSession()?.token) return [];
  try {
    const res = await fetch('/api/vault/keys', {
      method: 'GET',
      headers: authHeaders(),
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; keys?: BackendVaultKeySummary[] };
    return data.ok && Array.isArray(data.keys) ? data.keys : [];
  } catch {
    return [];
  }
}

export async function saveBackendVaultKey(params: {
  provider: string;
  apiKey: string;
  consentAccepted: boolean;
}): Promise<{ ok: boolean; keys: BackendVaultKeySummary[]; error?: string }> {
  try {
    const res = await fetch('/api/vault/keys', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      keys?: BackendVaultKeySummary[];
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      keys: Array.isArray(data.keys) ? data.keys : [],
      error: data.error,
    };
  } catch (err) {
    return {
      ok: false,
      keys: [],
      error: err instanceof Error ? err.message : 'Vault request failed',
    };
  }
}

export async function deleteBackendVaultKey(
  provider: string
): Promise<{ ok: boolean; keys: BackendVaultKeySummary[] }> {
  try {
    const res = await fetch(
      `/api/vault/keys/${encodeURIComponent(provider)}`,
      { method: 'DELETE', headers: authHeaders() }
    );
    const data = (await res.json()) as { ok?: boolean; keys?: BackendVaultKeySummary[] };
    return {
      ok: Boolean(res.ok && data.ok),
      keys: Array.isArray(data.keys) ? data.keys : [],
    };
  } catch {
    return { ok: false, keys: [] };
  }
}

export async function fetchBackendDailyHuntStatus(
  profileId: string,
  timezone: string,
  signal?: AbortSignal
): Promise<BackendDailyHuntStatus | null> {
  if (!loadAuthSession()?.token) return null;
  try {
    const res = await fetch(
      `/api/daily-hunt/status?profileId=${encodeURIComponent(profileId)}&timezone=${encodeURIComponent(timezone)}`,
      { method: 'GET', headers: authHeaders(), signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as BackendDailyHuntStatus;
    return data.ok ? data : null;
  } catch {
    return null;
  }
}

export async function syncBackendDailyHuntSchedule(
  profileId: string,
  config: DailyHuntConfig
): Promise<boolean> {
  try {
    const res = await fetch('/api/daily-hunt/schedule', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        profileId,
        timezone: config.timezone,
        preferredLocalTime: config.preferredLocalTime,
        enabled: config.enabled,
        paused: config.paused,
        targetCountries: config.targetCountries,
        queryTerms: config.queryTerms,
        briefingCap: config.briefingCap,
        deepIntelligenceTopN: config.deepIntelligenceTopN,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function triggerBackendDailyHuntRun(
  profileId: string,
  timezone: string
): Promise<{
  executed: boolean;
  blocked: boolean;
  reason?: string;
  run?: DailyHuntRun | null;
  proxiedOpportunities?: Opportunity[];
}> {
  try {
    const res = await fetch('/api/daily-hunt/run', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ profileId, timezone, mode: 'server-scheduled' }),
    });
    const data = (await res.json()) as {
      executed?: boolean;
      blocked?: boolean;
      reason?: string;
      run?: DailyHuntRun;
      existingRun?: DailyHuntRun;
      proxiedOpportunities?: Opportunity[];
    };
    return {
      executed: Boolean(data.executed),
      blocked: res.status === 409 || Boolean(data.blocked),
      reason: data.reason,
      run: data.run ?? data.existingRun ?? null,
      proxiedOpportunities: Array.isArray(data.proxiedOpportunities)
        ? data.proxiedOpportunities
        : [],
    };
  } catch (err) {
    return {
      executed: false,
      blocked: false,
      reason: err instanceof Error ? err.message : 'Server Daily Hunt failed',
    };
  }
}
