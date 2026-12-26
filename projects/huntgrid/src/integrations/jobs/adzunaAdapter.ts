import type {
  AdapterFetchResult,
  CompensationData,
  CountryCode,
  Opportunity,
} from '../../types';
import { getCountryConfig } from '../../config/countries';
import { undisclosedCompensation } from '../../services/currency';
import { buildLegitimateSearchUrl } from '../source-registry/registry';
import {
  buildDedupeKey,
  computeDaysAgo,
  detectDisabilityMention,
  detectVisaSponsorshipMention,
  extractHighlightsFromText,
  extractLanguagesFromText,
  extractQualificationsFromText,
  extractSkillsFromSignals,
  inferCategoryFromSignals,
  inferExperienceLevelFromSignals,
  normalizeLocationAndWorkMode,
  safeIsoDate,
  stripHtmlToText,
} from './normalizeHelpers';

export interface AdzunaCredentials {
  appId: string;
  appKey: string;
}

interface AdzunaJobRaw {
  id: string;
  title: string;
  description?: string;
  created?: string;
  redirect_url: string;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_is_predicted?: string | number;
  contract_type?: string;
  contract_time?: string;
  company?: { display_name?: string };
  location?: { display_name?: string; area?: string[] };
  category?: { label?: string };
}

interface AdzunaResponse {
  results?: AdzunaJobRaw[];
}

const ADZUNA_COUNTRY_PARAM: Record<CountryCode, string> = {
  ZA: 'za',
  GB: 'gb',
  US: 'us',
  CA: 'ca',
  DE: 'de',
  AU: 'au',
  NL: 'nl',
};

export async function fetchAdzunaJobs(options: {
  credentials: AdzunaCredentials | null;
  countryCode: CountryCode;
  query?: string;
  resultsPerPage?: number;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const countryParam = ADZUNA_COUNTRY_PARAM[options.countryCode];
  const countryConfig = getCountryConfig(options.countryCode);

  if (!options.credentials || !options.credentials.appId.trim() || !options.credentials.appKey.trim()) {
    return {
      sourceId: 'adzuna',
      opportunities: [],
      health: {
        sourceId: 'adzuna',
        sourceName: `Adzuna (${options.countryCode})`,
        accessStatus: 'awaiting-credentials',
        status: 'awaiting-credentials',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: 0,
        errorMessage:
          'Awaiting user-supplied Adzuna app_id and app_key in Source Registry settings.',
        searchUrl: buildLegitimateSearchUrl('adzuna', options.query ?? '', options.countryCode),
      },
    };
  }

  const params = new URLSearchParams({
    app_id: options.credentials.appId.trim(),
    app_key: options.credentials.appKey.trim(),
    results_per_page: String(options.resultsPerPage ?? 20),
  });
  if (options.query?.trim()) {
    params.set('what', options.query.trim());
  }

  const url = `https://api.adzuna.com/v1/api/jobs/${countryParam}/search/1?${params.toString()}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options.signal,
    });
    if (!res.ok) {
      throw new Error(`Adzuna API (${options.countryCode}) returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as AdzunaResponse;
    const rawJobs = Array.isArray(payload.results) ? payload.results : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.title && j.redirect_url)
      .map((j): Opportunity => {
        const company = j.company?.display_name?.trim() || 'Employer via Adzuna';
        const plainDesc = stripHtmlToText(j.description);
        const locStr = j.location?.display_name || countryConfig?.name || options.countryCode;
        const loc = normalizeLocationAndWorkMode({
          rawLocation: locStr,
          description: plainDesc,
        });
        const postedAtIso = safeIsoDate(j.created);

        const isPredicted = String(j.salary_is_predicted ?? '0') === '1';
        const hasSalary =
          !isPredicted &&
          countryConfig !== null &&
          ((typeof j.salary_min === 'number' && j.salary_min > 0) ||
            (typeof j.salary_max === 'number' && j.salary_max > 0));

        const compensation: CompensationData = hasSalary && countryConfig
          ? {
              minAmount:
                typeof j.salary_min === 'number' && j.salary_min > 0 ? j.salary_min : null,
              maxAmount:
                typeof j.salary_max === 'number' && j.salary_max > 0 ? j.salary_max : null,
              currency: countryConfig.currency,
              interval: 'annual',
              rawText: null,
              isDisclosed: true,
            }
          : undisclosedCompensation(null);

        const catTag = j.category?.label ? [j.category.label] : [];

        return {
          id: `adzuna-${options.countryCode.toLowerCase()}-${j.id}`,
          title: j.title.trim(),
          organization: company,
          organizationLogoUrl: null,
          category: inferCategoryFromSignals(j.title, catTag, j.contract_time ?? null),
          countryCode: options.countryCode,
          countryName: countryConfig?.name ?? null,
          region: loc.region ?? j.location?.area?.[1] ?? null,
          city: loc.city ?? j.location?.area?.[2] ?? null,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(j.title, plainDesc),
          disabilityFriendly: detectDisabilityMention(plainDesc),
          visaSponsorship: detectVisaSponsorshipMention(plainDesc),
          compensation,
          postedAtIso,
          closingAtIso: null,
          postedDaysAgo: computeDaysAgo(postedAtIso),
          listingStatus: 'active',
          description: plainDesc,
          highlights: extractHighlightsFromText(plainDesc),
          requiredSkills: extractSkillsFromSignals(j.title, plainDesc, catTag),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.title} ${plainDesc}`),
          provenance: {
            sourceId: 'adzuna',
            sourceName: `Adzuna (${options.countryCode})`,
            sourceCategory: 'aggregator-api',
            accessStatus: 'live-api',
            listingUrl: j.redirect_url,
            directApplyUrl: j.redirect_url,
            attributionLabel: 'Powered by Adzuna API',
            attributionUrl: j.redirect_url,
            fetchedAtIso,
            postedAtIso,
            closingAtIso: null,
            rawExternalId: String(j.id),
            dedupeKey: buildDedupeKey(company, j.title, options.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'reputable-board',
            score: 80,
            signals: [`Fetched live from Adzuna ${options.countryCode} API`],
            warnings: [],
            isSuspicious: false,
            requiresManualVerification: false,
            isSocialOrUnverifiedSource: false,
          },
          freshnessNotes: [],
          isUserSubmitted: false,
        };
      });

    return {
      sourceId: 'adzuna',
      opportunities,
      health: {
        sourceId: 'adzuna',
        sourceName: `Adzuna (${options.countryCode})`,
        accessStatus: 'live-api',
        status: 'ok',
        itemCount: opportunities.length,
        fetchedAtIso,
        latencyMs: Date.now() - startedAt,
        errorMessage: null,
      },
    };
  } catch (err) {
    return {
      sourceId: 'adzuna',
      opportunities: [],
      health: {
        sourceId: 'adzuna',
        sourceName: `Adzuna (${options.countryCode})`,
        accessStatus: 'awaiting-credentials',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : 'Adzuna request failed',
      },
    };
  }
}
