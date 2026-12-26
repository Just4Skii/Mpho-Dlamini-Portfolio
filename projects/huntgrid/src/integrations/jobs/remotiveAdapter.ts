import type { AdapterFetchResult, Opportunity } from '../../types';
import { parseCompensationText, undisclosedCompensation } from '../../services/currency';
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

interface RemotiveJobRaw {
  id: number;
  url: string;
  title: string;
  company_name: string;
  company_logo?: string | null;
  company_logo_url?: string | null;
  category?: string;
  tags?: string[];
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

interface RemotiveResponse {
  jobs?: RemotiveJobRaw[];
}

export async function fetchRemotiveJobs(options?: {
  query?: string;
  limit?: number;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = options?.limit ?? 30;
  const params = new URLSearchParams({ limit: String(limit) });
  if (options?.query?.trim()) {
    params.set('search', options.query.trim());
  }
  const url = `https://remotive.com/api/remote-jobs?${params.toString()}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Remotive API returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as RemotiveResponse;
    const rawJobs = Array.isArray(payload.jobs) ? payload.jobs : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.title && j.url && j.company_name)
      .map((j): Opportunity => {
        const plainDesc = stripHtmlToText(j.description);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.candidate_required_location,
          isRemoteFlag: true,
          description: plainDesc,
        });
        const postedAtIso = safeIsoDate(j.publication_date);
        const compensation = j.salary?.trim()
          ? parseCompensationText(j.salary)
          : undisclosedCompensation(null);
        const logo = j.company_logo_url || j.company_logo || null;

        return {
          id: `remotive-${j.id}`,
          title: j.title.trim(),
          organization: j.company_name.trim(),
          organizationLogoUrl: logo && logo.startsWith('http') ? logo : null,
          category: inferCategoryFromSignals(j.title, j.tags ?? [], j.job_type ?? null),
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          region: loc.region,
          city: loc.city,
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
          requiredSkills: extractSkillsFromSignals(j.title, plainDesc, j.tags ?? []),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.title} ${plainDesc}`),
          provenance: {
            sourceId: 'remotive',
            sourceName: 'Remotive',
            sourceCategory: 'global-remote-api',
            accessStatus: 'live-api',
            listingUrl: j.url,
            directApplyUrl: j.url,
            attributionLabel: 'Powered by Remotive (24h public feed)',
            attributionUrl: j.url,
            fetchedAtIso,
            postedAtIso,
            closingAtIso: null,
            rawExternalId: String(j.id),
            dedupeKey: buildDedupeKey(j.company_name, j.title, loc.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'reputable-board',
            score: 82,
            signals: ['Fetched live from Remotive official public API', 'Direct Remotive listing link preserved'],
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
      sourceId: 'remotive',
      opportunities,
      health: {
        sourceId: 'remotive',
        sourceName: 'Remotive',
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
      sourceId: 'remotive',
      opportunities: [],
      health: {
        sourceId: 'remotive',
        sourceName: 'Remotive',
        accessStatus: 'live-api',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : 'Remotive request failed',
      },
    };
  }
}
