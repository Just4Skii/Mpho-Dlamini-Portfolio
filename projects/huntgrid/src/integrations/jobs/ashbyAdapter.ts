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

interface AshbyJobRaw {
  id: string;
  title: string;
  department?: string;
  team?: string;
  employmentType?: string;
  location?: string;
  publishedAt?: string;
  isListed?: boolean;
  isRemote?: boolean;
  workplaceType?: string;
  jobUrl?: string;
  applyUrl?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  compensation?: {
    compensationTierSummary?: string | null;
    scrapeableCompensationSalarySummary?: string | null;
  } | null;
}

interface AshbyResponse {
  jobs?: AshbyJobRaw[];
}

export const VERIFIED_ASHBY_BOARDS = ['supabase', 'linear', 'posthog', 'primer', 'zapier'];

export async function fetchAshbyBoard(
  boardSlug: string,
  options?: { limit?: number; signal?: AbortSignal }
): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = options?.limit ?? 12;
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(
    boardSlug
  )}?includeCompensation=true`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Ashby (${boardSlug}) returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as AshbyResponse;
    const rawJobs = Array.isArray(payload.jobs)
      ? payload.jobs.filter((j) => j.isListed !== false && j.title && (j.jobUrl || j.applyUrl)).slice(0, limit)
      : [];

    const fetchedAtIso = new Date().toISOString();
    const companyName = boardSlug.charAt(0).toUpperCase() + boardSlug.slice(1);

    const opportunities: Opportunity[] = rawJobs.map((j): Opportunity => {
      const plainDesc =
        j.descriptionPlain?.trim() || stripHtmlToText(j.descriptionHtml);
      const loc = normalizeLocationAndWorkMode({
        rawLocation: j.location,
        isRemoteFlag: j.isRemote ?? false,
        workplaceTypeHint: j.workplaceType,
        description: plainDesc,
      });
      const postedAtIso = safeIsoDate(j.publishedAt);
      const compText =
        j.compensation?.scrapeableCompensationSalarySummary ||
        j.compensation?.compensationTierSummary ||
        null;
      const listingUrl = (j.jobUrl || j.applyUrl) as string;
      const applyUrl = j.applyUrl || listingUrl;
      const tags = [j.department, j.team].filter((v): v is string => Boolean(v));

      return {
        id: `ashby-${boardSlug}-${j.id}`,
        title: j.title.trim(),
        organization: companyName,
        organizationLogoUrl: null,
        category: inferCategoryFromSignals(j.title, tags, j.employmentType ?? null),
        countryCode: loc.countryCode,
        countryName: loc.countryName,
        region: loc.region,
        city: loc.city,
        workMode: loc.workMode,
        remoteEligibility: loc.remoteEligibility,
        experienceLevel: inferExperienceLevelFromSignals(j.title, plainDesc),
        disabilityFriendly: detectDisabilityMention(plainDesc),
        visaSponsorship: detectVisaSponsorshipMention(plainDesc),
        compensation: compText ? parseCompensationText(compText) : undisclosedCompensation(null),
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
          sourceId: 'ashby-public-boards',
          sourceName: `Ashby (${companyName})`,
          sourceCategory: 'employer-ats',
          accessStatus: 'live-ats-board',
          listingUrl,
          directApplyUrl: applyUrl,
          attributionLabel: `Direct Employer ATS · Ashby (${boardSlug})`,
          attributionUrl: listingUrl,
          fetchedAtIso,
          postedAtIso,
          closingAtIso: null,
          rawExternalId: j.id,
          dedupeKey: buildDedupeKey(companyName, j.title, loc.countryCode),
          mergedFromSources: [],
        },
        trust: {
          tier: 'employer-ats',
          score: 94,
          signals: ['Fetched live from official Ashby Job Board API (CORS-open)', 'Confirmed employer ATS vacancy'],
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
      sourceId: 'ashby-public-boards',
      opportunities,
      health: {
        sourceId: 'ashby-public-boards',
        sourceName: `Ashby (${companyName})`,
        accessStatus: 'live-ats-board',
        status: 'ok',
        itemCount: opportunities.length,
        fetchedAtIso,
        latencyMs: Date.now() - startedAt,
        errorMessage: null,
      },
    };
  } catch (err) {
    return {
      sourceId: 'ashby-public-boards',
      opportunities: [],
      health: {
        sourceId: 'ashby-public-boards',
        sourceName: `Ashby (${boardSlug})`,
        accessStatus: 'live-ats-board',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : `Ashby (${boardSlug}) request failed`,
      },
    };
  }
}
