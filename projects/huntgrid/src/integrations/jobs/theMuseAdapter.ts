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

interface TheMuseJobRaw {
  id: number;
  name: string;
  contents?: string;
  publication_date?: string;
  locations?: Array<{ name: string }>;
  categories?: Array<{ name: string }>;
  levels?: Array<{ name: string }>;
  company?: { name: string };
  refs?: { landing_page?: string };
}

interface TheMuseResponse {
  results?: TheMuseJobRaw[];
}

export async function fetchTheMuseJobs(options?: {
  page?: number;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const page = options?.page ?? 1;
  const url = `https://www.themuse.com/api/public/jobs?page=${page}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(
        `The Muse public endpoint returned HTTP ${res.status} (endpoint unavailable or gated; outbound search link available)`
      );
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      throw new Error('The Muse returned non-JSON response (likely Cloudflare or deprecation page)');
    }

    const payload = (await res.json()) as TheMuseResponse;
    const rawJobs = Array.isArray(payload.results) ? payload.results : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.name && j.company?.name && j.refs?.landing_page)
      .map((j): Opportunity => {
        const plainDesc = stripHtmlToText(j.contents);
        const locStr = (j.locations ?? []).map((l) => l.name).join(', ');
        const loc = normalizeLocationAndWorkMode({
          rawLocation: locStr,
          description: plainDesc,
        });
        const postedAtIso = safeIsoDate(j.publication_date);
        const catNames = (j.categories ?? []).map((c) => c.name);
        const levelNames = (j.levels ?? []).map((l) => l.name).join(' ');
        const listingUrl = j.refs!.landing_page!;

        return {
          id: `themuse-${j.id}`,
          title: j.name.trim(),
          organization: j.company!.name.trim(),
          organizationLogoUrl: null,
          category: inferCategoryFromSignals(j.name, catNames),
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          region: loc.region,
          city: loc.city,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(j.name, plainDesc, levelNames),
          disabilityFriendly: detectDisabilityMention(plainDesc),
          visaSponsorship: detectVisaSponsorshipMention(plainDesc),
          compensation: undisclosedCompensation(null),
          postedAtIso,
          closingAtIso: null,
          postedDaysAgo: computeDaysAgo(postedAtIso),
          listingStatus: 'active',
          description: plainDesc,
          highlights: extractHighlightsFromText(plainDesc),
          requiredSkills: extractSkillsFromSignals(j.name, plainDesc, catNames),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.name} ${plainDesc}`),
          provenance: {
            sourceId: 'themuse',
            sourceName: 'The Muse',
            sourceCategory: 'global-remote-api',
            accessStatus: 'live-api',
            listingUrl,
            directApplyUrl: listingUrl,
            attributionLabel: 'Source: The Muse Public API',
            attributionUrl: listingUrl,
            fetchedAtIso,
            postedAtIso,
            closingAtIso: null,
            rawExternalId: String(j.id),
            dedupeKey: buildDedupeKey(j.company!.name, j.name, loc.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'reputable-board',
            score: 80,
            signals: ['Fetched live from The Muse API'],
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
      sourceId: 'themuse',
      opportunities,
      health: {
        sourceId: 'themuse',
        sourceName: 'The Muse',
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
      sourceId: 'themuse',
      opportunities: [],
      health: {
        sourceId: 'themuse',
        sourceName: 'The Muse',
        accessStatus: 'live-api',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : 'The Muse request failed',
      },
    };
  }
}
