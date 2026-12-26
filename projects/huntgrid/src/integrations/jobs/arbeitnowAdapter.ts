import type { AdapterFetchResult, Opportunity } from '../../types';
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

interface ArbeitnowJobRaw {
  slug: string;
  company_name: string;
  title: string;
  description?: string;
  remote?: boolean;
  url: string;
  tags?: string[];
  job_types?: string[];
  location?: string;
  created_at?: number;
}

interface ArbeitnowResponse {
  data?: ArbeitnowJobRaw[];
}

export async function fetchArbeitnowJobs(options?: {
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 40;
  const url = `https://www.arbeitnow.com/api/job-board-api?page=${page}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Arbeitnow API returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as ArbeitnowResponse;
    const rawJobs = Array.isArray(payload.data) ? payload.data.slice(0, limit) : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.title && j.url && j.company_name)
      .map((j): Opportunity => {
        const plainDesc = stripHtmlToText(j.description);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.location,
          isRemoteFlag: j.remote ?? false,
          description: plainDesc,
        });
        const postedAtIso = safeIsoDate(j.created_at);
        const tags = Array.isArray(j.tags) ? j.tags : [];
        const jobTypes = Array.isArray(j.job_types) ? j.job_types : [];

        return {
          id: `arbeitnow-${j.slug}`,
          title: j.title.trim(),
          organization: j.company_name.trim(),
          organizationLogoUrl: null,
          category: inferCategoryFromSignals(j.title, tags, jobTypes.join(' ')),
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          region: loc.region,
          city: loc.city,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(j.title, plainDesc),
          disabilityFriendly: detectDisabilityMention(plainDesc),
          visaSponsorship:
            detectVisaSponsorshipMention(plainDesc) ??
            (tags.some((t) => t.toLowerCase().includes('visa')) ? true : null),
          compensation: undisclosedCompensation(null),
          postedAtIso,
          closingAtIso: null,
          postedDaysAgo: computeDaysAgo(postedAtIso),
          listingStatus: 'active',
          description: plainDesc,
          highlights: extractHighlightsFromText(plainDesc),
          requiredSkills: extractSkillsFromSignals(j.title, plainDesc, tags),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.title} ${plainDesc}`),
          provenance: {
            sourceId: 'arbeitnow',
            sourceName: 'Arbeitnow',
            sourceCategory: 'regional-job-api',
            accessStatus: 'live-api',
            listingUrl: j.url,
            directApplyUrl: j.url,
            attributionLabel: 'Source: Arbeitnow Job Board API',
            attributionUrl: 'https://www.arbeitnow.com/',
            fetchedAtIso,
            postedAtIso,
            closingAtIso: null,
            rawExternalId: j.slug,
            dedupeKey: buildDedupeKey(j.company_name, j.title, loc.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'reputable-board',
            score: 80,
            signals: ['Fetched live from Arbeitnow Job Board API'],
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
      sourceId: 'arbeitnow',
      opportunities,
      health: {
        sourceId: 'arbeitnow',
        sourceName: 'Arbeitnow',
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
      sourceId: 'arbeitnow',
      opportunities: [],
      health: {
        sourceId: 'arbeitnow',
        sourceName: 'Arbeitnow',
        accessStatus: 'live-api',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : 'Arbeitnow request failed',
      },
    };
  }
}
