import type {
  AdapterFetchResult,
  CountryCode,
  Opportunity,
  SourceHealthRecord,
} from '../../types';
import { fetchRemotiveJobs } from './remotiveAdapter';
import { fetchArbeitnowJobs } from './arbeitnowAdapter';
import { fetchJobicyJobs } from './jobicyAdapter';
import { fetchHimalayasJobs } from './himalayasAdapter';
import { fetchTheMuseJobs } from './theMuseAdapter';
import { fetchHnWhoIsHiringJobs } from './hnWhoIsHiringAdapter';
import { fetchRemoteOkJobs } from './remoteOkAdapter';
import { fetchAshbyBoard, VERIFIED_ASHBY_BOARDS } from './ashbyAdapter';
import {
  fetchSmartRecruitersBoard,
  VERIFIED_SMARTRECRUITERS_COMPANIES,
} from './smartRecruitersAdapter';
import {
  DEFAULT_GREENHOUSE_BOARDS,
  DEFAULT_LEVER_BOARDS,
  fetchGreenhouseBoard,
  fetchLeverBoard,
} from './atsBoardsAdapter';
import { fetchAdzunaJobs, type AdzunaCredentials } from './adzunaAdapter';
import { buildFundingPortalHealth } from '../funding/fundingSources';
import { buildLegitimateSearchUrl, SOURCE_REGISTRY } from '../source-registry/registry';

export interface LiveFetchOptions {
  query?: string;
  targetCountries?: CountryCode[];
  adzunaCredentials?: AdzunaCredentials | null;
  greenhouseBoards?: string[];
  leverBoards?: string[];
  ashbyBoards?: string[];
  smartRecruitersCompanies?: string[];
  includeAtsBoards?: boolean;
  includeUnreliableCorsApis?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface LiveFeedAggregationResult {
  opportunities: Opportunity[];
  sourceHealth: SourceHealthRecord[];
  fetchedAtIso: string;
  succeededCount: number;
  failedOrDegradedCount: number;
}

async function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Concurrently fetches all live public adapters with strict failure isolation.
 * Never fabricates fallback/mock opportunities when an API fails or is awaiting credentials.
 */
export async function fetchAllLiveSources(
  options: LiveFetchOptions = {}
): Promise<LiveFeedAggregationResult> {
  const timeoutMs = options.timeoutMs ?? 9000;
  const query = options.query?.trim() || '';
  const targetCountries: CountryCode[] =
    options.targetCountries && options.targetCountries.length > 0
      ? options.targetCountries
      : ['ZA', 'GB', 'DE'];

  const tasks: Array<Promise<AdapterFetchResult>> = [
    withTimeout(
      (signal) => fetchRemotiveJobs({ query, limit: 30, signal }),
      timeoutMs,
      options.signal
    ),
    withTimeout(
      (signal) => fetchArbeitnowJobs({ page: 1, limit: 35, signal }),
      timeoutMs,
      options.signal
    ),
    withTimeout(
      (signal) => fetchJobicyJobs({ count: 30, signal }),
      timeoutMs,
      options.signal
    ),
    withTimeout(
      (signal) => fetchHnWhoIsHiringJobs({ limit: 20, signal }),
      timeoutMs,
      options.signal
    ),
    withTimeout(
      (signal) => fetchRemoteOkJobs({ limit: 25, signal }),
      timeoutMs,
      options.signal
    ),
    ...(options.ashbyBoards ?? VERIFIED_ASHBY_BOARDS.slice(0, 2)).map((board) =>
      withTimeout(
        (signal) => fetchAshbyBoard(board, { limit: 12, signal }),
        timeoutMs,
        options.signal
      )
    ),
    ...(options.smartRecruitersCompanies ?? VERIFIED_SMARTRECRUITERS_COMPANIES).map((company) =>
      withTimeout(
        (signal) => fetchSmartRecruitersBoard(company, { limit: 10, signal }),
        timeoutMs,
        options.signal
      )
    ),
  ];

  if (options.includeUnreliableCorsApis === true) {
    tasks.push(
      withTimeout(
        (signal) => fetchHimalayasJobs({ limit: 30, signal }),
        timeoutMs,
        options.signal
      ),
      withTimeout(
        (signal) => fetchTheMuseJobs({ page: 1, signal }),
        timeoutMs,
        options.signal
      )
    );
  }

  if (options.includeAtsBoards === true) {
    const ghBoards = options.greenhouseBoards ?? DEFAULT_GREENHOUSE_BOARDS;
    const lvBoards = options.leverBoards ?? DEFAULT_LEVER_BOARDS;
    for (const token of ghBoards) {
      tasks.push(
        withTimeout(
          (signal) => fetchGreenhouseBoard(token, { limit: 15, signal }),
          timeoutMs,
          options.signal
        )
      );
    }
    for (const slug of lvBoards) {
      tasks.push(
        withTimeout(
          (signal) => fetchLeverBoard(slug, { limit: 15, signal }),
          timeoutMs,
          options.signal
        )
      );
    }
  }

  // Adzuna: fetches live if credentials supplied, else returns honest `awaiting-credentials`
  if (
    options.adzunaCredentials &&
    options.adzunaCredentials.appId.trim() &&
    options.adzunaCredentials.appKey.trim()
  ) {
    for (const code of targetCountries.slice(0, 3)) {
      tasks.push(
        withTimeout(
          (signal) =>
            fetchAdzunaJobs({
              credentials: options.adzunaCredentials!,
              countryCode: code,
              query,
              resultsPerPage: 20,
              signal,
            }),
          timeoutMs,
          options.signal
        )
      );
    }
  } else {
    tasks.push(
      fetchAdzunaJobs({
        credentials: null,
        countryCode: targetCountries[0] ?? 'ZA',
        query,
      })
    );
  }

  const settled = await Promise.allSettled(tasks);
  const opportunities: Opportunity[] = [];
  const sourceHealth: SourceHealthRecord[] = [];

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      opportunities.push(...outcome.value.opportunities);
      sourceHealth.push(outcome.value.health);
    }
  }

  // Report honest degraded/CORS-skipped status for non-CORS endpoints when not explicitly probed
  if (options.includeUnreliableCorsApis !== true) {
    sourceHealth.push(
      {
        sourceId: 'himalayas',
        sourceName: 'Himalayas',
        accessStatus: 'live-api',
        status: 'degraded',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: 0,
        errorMessage:
          'Skipped direct browser fetch (Himalayas omits Access-Control-Allow-Origin headers; use outbound search or server proxy).',
        searchUrl: buildLegitimateSearchUrl('himalayas', query, targetCountries[0] ?? 'ZA'),
      },
      {
        sourceId: 'themuse',
        sourceName: 'The Muse',
        accessStatus: 'live-api',
        status: 'degraded',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: 0,
        errorMessage:
          'Skipped direct browser fetch (The Muse /api/public/jobs returned 403/404 during live probe; outbound search link available).',
        searchUrl: buildLegitimateSearchUrl('themuse', query, targetCountries[0] ?? 'ZA'),
      }
    );
  }

  if (options.includeAtsBoards !== true) {
    sourceHealth.push(
      {
        sourceId: 'greenhouse-public',
        sourceName: 'Greenhouse Open Company Boards',
        accessStatus: 'live-ats-board',
        status: 'degraded',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: 0,
        errorMessage:
          'Skipped direct browser fetch (Greenhouse boards-api omits CORS headers on browser origins; server/proxy mode supported).',
      },
      {
        sourceId: 'lever-public',
        sourceName: 'Lever Open Company Boards',
        accessStatus: 'live-ats-board',
        status: 'degraded',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: 0,
        errorMessage:
          'Skipped direct browser fetch (Lever postings API omits CORS headers on browser origins; server/proxy mode supported).',
      }
    );
  }

  // Append honest non-scraping & funding portal directory statuses (never scraped!)
  const restrictedIds = ['pnet', 'careerjunction', 'careers24', 'linkedin', 'indeed', 'facebook'];
  for (const id of restrictedIds) {
    const entry = SOURCE_REGISTRY.find((s) => s.id === id);
    if (entry) {
      sourceHealth.push({
        sourceId: entry.id,
        sourceName: entry.name,
        accessStatus: entry.accessStatus,
        status: 'restricted-link-only',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: 0,
        errorMessage: null,
        searchUrl: buildLegitimateSearchUrl(entry.id, query, targetCountries[0] ?? 'ZA'),
      });
    }
  }

  sourceHealth.push(...buildFundingPortalHealth(query));

  const succeededCount = sourceHealth.filter((h) => h.status === 'ok').length;
  const failedOrDegradedCount = sourceHealth.filter(
    (h) => h.status === 'failed' || h.status === 'degraded'
  ).length;

  return {
    opportunities,
    sourceHealth,
    fetchedAtIso: new Date().toISOString(),
    succeededCount,
    failedOrDegradedCount,
  };
}

export {
  fetchRemotiveJobs,
  fetchArbeitnowJobs,
  fetchJobicyJobs,
  fetchHimalayasJobs,
  fetchTheMuseJobs,
  fetchHnWhoIsHiringJobs,
  fetchRemoteOkJobs,
  fetchAshbyBoard,
  fetchSmartRecruitersBoard,
  fetchGreenhouseBoard,
  fetchLeverBoard,
  fetchAdzunaJobs,
};
export type { AdzunaCredentials };
