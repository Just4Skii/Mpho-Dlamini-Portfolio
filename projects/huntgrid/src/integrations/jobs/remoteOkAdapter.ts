import type { AdapterFetchResult, CompensationData, Opportunity } from '../../types';
import { undisclosedCompensation } from '../../services/currency';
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

interface RemoteOkItemRaw {
  id?: string | number;
  slug?: string;
  epoch?: number;
  date?: string;
  company?: string;
  company_logo?: string;
  logo?: string;
  position?: string;
  tags?: string[];
  description?: string;
  location?: string;
  salary_min?: number;
  salary_max?: number;
  apply_url?: string;
  url?: string;
  legal?: string;
}

export async function fetchRemoteOkJobs(options?: {
  limit?: number;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = Math.min(50, Math.max(1, options?.limit ?? 25));

  try {
    const res = await fetch('https://remoteok.com/api', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Remote OK API returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as RemoteOkItemRaw[];
    // Per Remote OK API spec, array[0] is legal notice metadata; job records follow.
    const rawJobs = Array.isArray(payload)
      ? payload.filter((item) => Boolean(item.position && item.company && (item.url || item.apply_url))).slice(0, limit)
      : [];

    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs.map((j, idx): Opportunity => {
      const plainDesc = stripHtmlToText(j.description);
      const loc = normalizeLocationAndWorkMode({
        rawLocation: j.location || 'Worldwide',
        isRemoteFlag: true,
        description: plainDesc,
      });
      const postedAtIso = safeIsoDate(j.date || j.epoch);

      const hasSalary =
        (typeof j.salary_min === 'number' && j.salary_min > 0) ||
        (typeof j.salary_max === 'number' && j.salary_max > 0);
      const compensation: CompensationData = hasSalary
        ? {
            minAmount: typeof j.salary_min === 'number' && j.salary_min > 0 ? j.salary_min : null,
            maxAmount: typeof j.salary_max === 'number' && j.salary_max > 0 ? j.salary_max : null,
            currency: 'USD',
            interval: 'annual',
            rawText: null,
            isDisclosed: true,
          }
        : undisclosedCompensation(null);

      const listingUrl = j.url || (j.apply_url as string);
      const applyUrl = j.apply_url || listingUrl;
      const logo = j.company_logo || j.logo || null;
      const tags = Array.isArray(j.tags) ? j.tags : [];

      return {
        id: `remoteok-${j.id ?? idx}`,
        title: (j.position as string).trim(),
        organization: (j.company as string).trim(),
        organizationLogoUrl: logo && logo.startsWith('http') ? logo : null,
        category: inferCategoryFromSignals(j.position as string, tags),
        countryCode: loc.countryCode,
        countryName: loc.countryName,
        region: loc.region,
        city: loc.city,
        workMode: loc.workMode,
        remoteEligibility: loc.remoteEligibility,
        experienceLevel: inferExperienceLevelFromSignals(j.position as string, plainDesc),
        disabilityFriendly: detectDisabilityMention(plainDesc),
        visaSponsorship: detectVisaSponsorshipMention(plainDesc),
        compensation,
        postedAtIso,
        closingAtIso: null,
        postedDaysAgo: computeDaysAgo(postedAtIso),
        listingStatus: 'active',
        description: plainDesc || `${j.position} at ${j.company} (via Remote OK)`,
        highlights: extractHighlightsFromText(plainDesc),
        requiredSkills: extractSkillsFromSignals(j.position as string, plainDesc, tags),
        qualifications: extractQualificationsFromText(plainDesc),
        languages: extractLanguagesFromText(`${j.position} ${plainDesc}`),
        provenance: {
          sourceId: 'remoteok-api',
          sourceName: 'Remote OK',
          sourceCategory: 'global-remote-api',
          accessStatus: 'live-api',
          listingUrl,
          directApplyUrl: applyUrl,
          attributionLabel: 'Source: Remote OK Public API (link back required)',
          attributionUrl: listingUrl,
          fetchedAtIso,
          postedAtIso,
          closingAtIso: null,
          rawExternalId: String(j.id ?? idx),
          dedupeKey: buildDedupeKey(j.company as string, j.position as string, loc.countryCode),
          mergedFromSources: [],
        },
        trust: {
          tier: 'reputable-board',
          score: 80,
          signals: ['Fetched live from Remote OK public API', 'Follow backlink to Remote OK preserved'],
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
      sourceId: 'remoteok-api',
      opportunities,
      health: {
        sourceId: 'remoteok-api',
        sourceName: 'Remote OK',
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
      sourceId: 'remoteok-api',
      opportunities: [],
      health: {
        sourceId: 'remoteok-api',
        sourceName: 'Remote OK',
        accessStatus: 'live-api',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : 'Remote OK request failed',
      },
    };
  }
}
