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

interface GreenhouseJobRaw {
  id: number;
  title: string;
  absolute_url: string;
  company_name?: string;
  location?: { name?: string };
  updated_at?: string;
  first_published?: string;
  application_deadline?: string | null;
  content?: string;
}

interface GreenhouseResponse {
  jobs?: GreenhouseJobRaw[];
}

interface LeverPostingRaw {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  workplaceType?: string;
  country?: string;
  createdAt?: number;
  categories?: {
    location?: string;
    team?: string;
    commitment?: string;
  };
  descriptionPlain?: string;
  additionalPlain?: string;
}

export const DEFAULT_GREENHOUSE_BOARDS = ['gitlab', 'canonical'];
export const DEFAULT_LEVER_BOARDS = ['palantir'];

export async function fetchGreenhouseBoard(
  boardToken: string,
  options?: { limit?: number; signal?: AbortSignal }
): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = options?.limit ?? 20;
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Greenhouse (${boardToken}) returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as GreenhouseResponse;
    const rawJobs = Array.isArray(payload.jobs) ? payload.jobs.slice(0, limit) : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.title && j.absolute_url)
      .map((j): Opportunity => {
        const company = j.company_name?.trim() || boardToken;
        const plainDesc = stripHtmlToText(j.content) || `Direct ATS posting on Greenhouse for ${company}.`;
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.location?.name,
          description: plainDesc,
        });
        const postedAtIso = safeIsoDate(j.first_published || j.updated_at);
        const closingAtIso = safeIsoDate(j.application_deadline);

        return {
          id: `gh-${boardToken}-${j.id}`,
          title: j.title.trim(),
          organization: company,
          organizationLogoUrl: null,
          category: inferCategoryFromSignals(j.title),
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          region: loc.region,
          city: loc.city,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(j.title, plainDesc),
          disabilityFriendly: detectDisabilityMention(plainDesc),
          visaSponsorship: detectVisaSponsorshipMention(plainDesc),
          compensation: undisclosedCompensation(null),
          postedAtIso,
          closingAtIso,
          postedDaysAgo: computeDaysAgo(postedAtIso),
          listingStatus: 'active',
          description: plainDesc,
          highlights: extractHighlightsFromText(plainDesc),
          requiredSkills: extractSkillsFromSignals(j.title, plainDesc),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.title} ${plainDesc}`),
          provenance: {
            sourceId: 'greenhouse-public',
            sourceName: `Greenhouse (${company})`,
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            listingUrl: j.absolute_url,
            directApplyUrl: j.absolute_url,
            attributionLabel: `Official Employer ATS · Greenhouse (${boardToken})`,
            attributionUrl: j.absolute_url,
            fetchedAtIso,
            postedAtIso,
            closingAtIso,
            rawExternalId: String(j.id),
            dedupeKey: buildDedupeKey(company, j.title, loc.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'employer-ats',
            score: 94,
            signals: ['Direct official Greenhouse ATS board', 'Confirmed active employer vacancy'],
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
      sourceId: 'greenhouse-public',
      opportunities,
      health: {
        sourceId: 'greenhouse-public',
        sourceName: `Greenhouse (${boardToken})`,
        accessStatus: 'live-ats-board',
        status: 'ok',
        itemCount: opportunities.length,
        fetchedAtIso,
        latencyMs: Date.now() - startedAt,
        errorMessage: null,
      },
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Greenhouse request failed';
    const isCors = rawMsg.toLowerCase().includes('failed to fetch');
    return {
      sourceId: 'greenhouse-public',
      opportunities: [],
      health: {
        sourceId: 'greenhouse-public',
        sourceName: `Greenhouse (${boardToken})`,
        accessStatus: 'live-ats-board',
        status: isCors ? 'degraded' : 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: isCors
          ? `Greenhouse (${boardToken}) blocked by browser CORS policy on this origin.`
          : rawMsg,
      },
    };
  }
}

export async function fetchLeverBoard(
  companySlug: string,
  options?: { limit?: number; signal?: AbortSignal }
): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = options?.limit ?? 20;
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(companySlug)}?mode=json`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Lever (${companySlug}) returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as LeverPostingRaw[];
    const rawJobs = Array.isArray(payload) ? payload.slice(0, limit) : [];
    const fetchedAtIso = new Date().toISOString();
    const companyName = companySlug.charAt(0).toUpperCase() + companySlug.slice(1);

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.text && j.hostedUrl)
      .map((j): Opportunity => {
        const plainDesc = [j.descriptionPlain, j.additionalPlain].filter(Boolean).join('\n\n').trim();
        const rawLoc = [j.categories?.location, j.country].filter(Boolean).join(', ');
        const loc = normalizeLocationAndWorkMode({
          rawLocation: rawLoc,
          workplaceTypeHint: j.workplaceType,
          description: plainDesc,
        });
        const postedAtIso = safeIsoDate(j.createdAt);

        return {
          id: `lever-${companySlug}-${j.id}`,
          title: j.text.trim(),
          organization: companyName,
          organizationLogoUrl: null,
          category: inferCategoryFromSignals(
            j.text,
            [j.categories?.team ?? ''],
            j.categories?.commitment ?? null
          ),
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          region: loc.region,
          city: loc.city,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(j.text, plainDesc),
          disabilityFriendly: detectDisabilityMention(plainDesc),
          visaSponsorship: detectVisaSponsorshipMention(plainDesc),
          compensation: undisclosedCompensation(null),
          postedAtIso,
          closingAtIso: null,
          postedDaysAgo: computeDaysAgo(postedAtIso),
          listingStatus: 'active',
          description: plainDesc,
          highlights: extractHighlightsFromText(plainDesc),
          requiredSkills: extractSkillsFromSignals(
            j.text,
            plainDesc,
            j.categories?.team ? [j.categories.team] : []
          ),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.text} ${plainDesc}`),
          provenance: {
            sourceId: 'lever-public',
            sourceName: `Lever (${companyName})`,
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            listingUrl: j.hostedUrl,
            directApplyUrl: j.applyUrl || j.hostedUrl,
            attributionLabel: `Official Employer ATS · Lever (${companySlug})`,
            attributionUrl: j.hostedUrl,
            fetchedAtIso,
            postedAtIso,
            closingAtIso: null,
            rawExternalId: j.id,
            dedupeKey: buildDedupeKey(companyName, j.text, loc.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'employer-ats',
            score: 94,
            signals: ['Direct official Lever ATS postings API', 'Confirmed active employer vacancy'],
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
      sourceId: 'lever-public',
      opportunities,
      health: {
        sourceId: 'lever-public',
        sourceName: `Lever (${companyName})`,
        accessStatus: 'live-ats-board',
        status: 'ok',
        itemCount: opportunities.length,
        fetchedAtIso,
        latencyMs: Date.now() - startedAt,
        errorMessage: null,
      },
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Lever request failed';
    const isCors = rawMsg.toLowerCase().includes('failed to fetch');
    return {
      sourceId: 'lever-public',
      opportunities: [],
      health: {
        sourceId: 'lever-public',
        sourceName: `Lever (${companySlug})`,
        accessStatus: 'live-ats-board',
        status: isCors ? 'degraded' : 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: isCors
          ? `Lever (${companySlug}) blocked by browser CORS policy on this origin.`
          : rawMsg,
      },
    };
  }
}
