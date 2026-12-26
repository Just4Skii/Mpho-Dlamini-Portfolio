import type {
  CountryCode,
  DiscoveredSourceRecord,
  OpportunityCategory,
  SourceHealthAlert,
  SourceHealthRecord,
  SourcePermissionStatus,
  SourceRegistryEntry,
  SourceScoutReport,
} from '../types';
import { SOURCE_REGISTRY } from '../integrations/source-registry/registry';
import { DISCOVERED_SOURCES } from '../integrations/source-registry/discoveredSources';

export interface SourceScoutOptions {
  discoveredCatalog?: DiscoveredSourceRecord[];
  currentHealth?: SourceHealthRecord[];
  previousHealth?: SourceHealthRecord[];
  now?: Date;
}

const INTEGRATED_ID_SET = new Set<string>(SOURCE_REGISTRY.map((s) => s.id));

/**
 * Evaluates live source health against previous health snapshots to flag
 * integrated connectors that stopped working or degraded.
 */
export function evaluateSourceHealthAlerts(
  currentHealth: SourceHealthRecord[],
  previousHealth: SourceHealthRecord[] = [],
  now: Date = new Date()
): { alerts: SourceHealthAlert[]; flaggedIds: string[] } {
  const prevById = new Map<string, SourceHealthRecord>(
    previousHealth.map((h) => [h.sourceId, h])
  );
  const alerts: SourceHealthAlert[] = [];
  const flaggedSet = new Set<string>();
  const detectedAtIso = now.toISOString();

  for (const health of currentHealth) {
    const prev = prevById.get(health.sourceId);

    if (health.status === 'failed') {
      flaggedSet.add(health.sourceId);
      alerts.push({
        sourceId: health.sourceId,
        sourceName: health.sourceName,
        severity: prev?.status === 'ok' ? 'critical' : 'warning',
        reason:
          prev?.status === 'ok'
            ? `Source stopped working (was OK with ${prev.itemCount} items, now failed: ${health.errorMessage ?? 'unknown error'}).`
            : `Live fetch failed: ${health.errorMessage ?? 'unknown error'}.`,
        detectedAtIso,
      });
    } else if (health.status === 'degraded') {
      flaggedSet.add(health.sourceId);
      alerts.push({
        sourceId: health.sourceId,
        sourceName: health.sourceName,
        severity: 'warning',
        reason: `Source degraded in browser context: ${health.errorMessage ?? 'CORS or partial failure'}.`,
        detectedAtIso,
      });
    } else if (health.status === 'ok' && prev?.status === 'ok' && prev.itemCount > 0 && health.itemCount === 0) {
      flaggedSet.add(health.sourceId);
      alerts.push({
        sourceId: health.sourceId,
        sourceName: health.sourceName,
        severity: 'warning',
        reason: `Source returned 0 listings (previously returned ${prev.itemCount}); schema or feed may have changed.`,
        detectedAtIso,
      });
    }
  }

  return {
    alerts,
    flaggedIds: Array.from(flaggedSet),
  };
}

/**
 * Separates newly discovered candidate sources (`newlyDiscovered: true`, `isIntegrated: false`)
 * from already integrated connectors (`SOURCE_REGISTRY`).
 */
export function partitionDiscoveredSources(
  catalog: DiscoveredSourceRecord[],
  integratedEntries: SourceRegistryEntry[] = SOURCE_REGISTRY
): {
  newlyDiscoveredSources: DiscoveredSourceRecord[];
  recommendedPromotions: DiscoveredSourceRecord[];
} {
  const integratedIds = new Set(integratedEntries.map((e) => e.id));
  const integratedEndpoints = new Set(
    integratedEntries
      .map((e) => e.endpointUrl?.toLowerCase())
      .filter((u): u is string => Boolean(u))
  );

  const newlyDiscoveredSources = catalog
    .filter((rec) => {
      if (rec.isIntegrated) return false;
      if (integratedIds.has(rec.id)) return false;
      if (rec.apiOrFeedUrl && integratedEndpoints.has(rec.apiOrFeedUrl.toLowerCase())) {
        return false;
      }
      return true;
    })
    .map((rec) => ({
      ...rec,
      newlyDiscovered: true,
      isIntegrated: false,
    }));

  const recommendedPromotions = newlyDiscoveredSources.filter(
    (rec) =>
      rec.producingUsableListings &&
      (rec.permissionStatus === 'public-api-verified' ||
        rec.permissionStatus === 'rss-feed-verified') &&
      rec.corsBrowserAccessible
  );

  return { newlyDiscoveredSources, recommendedPromotions };
}

/**
 * Probes a candidate public API or RSS/Atom endpoint honestly using fetch().
 * Never marks a source operational without observing HTTP 200 and non-empty parseable data.
 */
export async function probeCandidateSourceUrl(params: {
  id: string;
  name: string;
  apiOrFeedUrl: string;
  portalUrl?: string;
  countries: Array<CountryCode | 'WORLDWIDE'>;
  categories: OpportunityCategory[];
  accessMethod: string;
  commercialRestrictions: string;
  discoveredAtIso?: string;
  signal?: AbortSignal;
}): Promise<DiscoveredSourceRecord> {
  const nowIso = new Date().toISOString();
  const discoveredAtIso = params.discoveredAtIso ?? nowIso;
  let domain = '';
  try {
    domain = new URL(params.apiOrFeedUrl).hostname;
  } catch {
    domain = params.apiOrFeedUrl;
  }

  let testedHttpStatus: number | null = null;
  let corsBrowserAccessible = false;
  let producingUsableListings = false;
  let permissionStatus: SourcePermissionStatus = 'research-only';
  let notes = '';

  try {
    const res = await fetch(params.apiOrFeedUrl, {
      method: 'GET',
      headers: { Accept: 'application/json, application/rss+xml, application/xml, text/xml' },
      signal: params.signal,
    });
    testedHttpStatus = res.status;

    if (!res.ok) {
      permissionStatus =
        res.status === 401 || res.status === 403
          ? 'permission-required'
          : 'prohibited-or-restricted';
      notes = `Probe returned HTTP ${res.status}; not marked operational.`;
    } else {
      corsBrowserAccessible = true;
      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      const bodyText = await res.text();
      const trimmed = bodyText.trim();

      if (contentType.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          const hasItems =
            (Array.isArray(parsed) && parsed.length > 0) ||
            (typeof parsed === 'object' &&
              parsed !== null &&
              Object.values(parsed as Record<string, unknown>).some(
                (v) => Array.isArray(v) && v.length > 0
              ));
          producingUsableListings = hasItems;
          permissionStatus = hasItems ? 'public-api-verified' : 'research-only';
          notes = hasItems
            ? `Verified JSON response (HTTP ${res.status}) with non-empty listings array.`
            : `HTTP ${res.status} JSON returned, but no listing array detected.`;
        } catch {
          permissionStatus = 'research-only';
          notes = `HTTP ${res.status} returned invalid JSON.`;
        }
      } else if (
        contentType.includes('xml') ||
        contentType.includes('rss') ||
        trimmed.includes('<rss') ||
        trimmed.includes('<feed')
      ) {
        const hasEntries = /<(item|entry)\b/i.test(trimmed);
        producingUsableListings = hasEntries;
        permissionStatus = hasEntries ? 'rss-feed-verified' : 'research-only';
        notes = hasEntries
          ? `Verified RSS/Atom feed (HTTP ${res.status}) containing item/entry nodes.`
          : `XML feed returned HTTP ${res.status} with 0 entries.`;
      } else {
        permissionStatus = 'research-only';
        notes = `HTTP ${res.status} returned non-API content-type (${contentType || 'unknown'}).`;
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Probe failed';
    const isCors = msg.toLowerCase().includes('failed to fetch');
    permissionStatus = isCors ? 'cors-proxy-required' : 'research-only';
    notes = isCors
      ? 'Browser fetch blocked (likely CORS policy); requires server/proxy verification.'
      : `Probe error: ${msg}`;
  }

  const isIntegrated = INTEGRATED_ID_SET.has(params.id);

  return {
    id: params.id,
    name: params.name,
    domain,
    countries: params.countries,
    categories: params.categories,
    accessMethod: params.accessMethod,
    apiOrFeedUrl: params.apiOrFeedUrl,
    portalUrl: params.portalUrl ?? params.apiOrFeedUrl,
    commercialRestrictions: params.commercialRestrictions,
    permissionStatus,
    testedHttpStatus,
    corsBrowserAccessible,
    discoveredAtIso,
    lastCheckedAtIso: nowIso,
    isIntegrated,
    producingUsableListings,
    newlyDiscovered: !isIntegrated,
    notes,
  };
}

/**
 * Agent 01 — Source Intelligence Scout.
 * Audits existing integrated connectors, separates newly discovered sources,
 * and flags sources that stopped working or degraded.
 */
export function runSourceIntelligenceScout(
  options: SourceScoutOptions = {}
): SourceScoutReport {
  const now = options.now ?? new Date();
  const currentHealth = options.currentHealth ?? [];
  const previousHealth = options.previousHealth ?? [];
  const catalog = options.discoveredCatalog ?? DISCOVERED_SOURCES;

  const { alerts, flaggedIds } = evaluateSourceHealthAlerts(
    currentHealth,
    previousHealth,
    now
  );
  const { newlyDiscoveredSources, recommendedPromotions } =
    partitionDiscoveredSources(catalog, SOURCE_REGISTRY);

  const integratedOperationalCount = currentHealth.filter(
    (h) => h.status === 'ok' && h.itemCount > 0
  ).length;

  return {
    generatedAtIso: now.toISOString(),
    integratedSourcesCount: SOURCE_REGISTRY.length,
    integratedOperationalCount,
    newlyDiscoveredSources,
    integratedRegistryEntries: SOURCE_REGISTRY,
    healthAlerts: alerts,
    flaggedStoppedWorkingIds: flaggedIds,
    recommendedPromotions,
  };
}
