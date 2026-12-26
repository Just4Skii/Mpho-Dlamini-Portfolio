import type { AdapterFetchResult, CompensationData, Opportunity } from '../../types';
import {
  normalizeCompensationInterval,
  normalizeCurrencyCode,
  undisclosedCompensation,
} from '../../services/currency';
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

interface HimalayasJobRaw {
  title: string;
  excerpt?: string;
  companyName: string;
  companyLogo?: string | null;
  employmentType?: string | null;
  minSalary?: number | null;
  maxSalary?: number | null;
  salaryPeriod?: string | null;
  seniority?: string[];
  currency?: string | null;
  locationRestrictions?: string[];
  categories?: string[];
  description?: string;
  pubDate?: number | string;
  expiryDate?: number | string | null;
  applicationLink?: string;
  guid?: string;
}

interface HimalayasResponse {
  jobs?: HimalayasJobRaw[];
}

export async function fetchHimalayasJobs(options?: {
  limit?: number;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = Math.min(50, Math.max(1, options?.limit ?? 30));
  const url = `https://himalayas.app/jobs/api?limit=${limit}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Himalayas API returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as HimalayasResponse;
    const rawJobs = Array.isArray(payload.jobs) ? payload.jobs : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.title && j.companyName && (j.applicationLink || j.guid))
      .map((j, idx): Opportunity => {
        const plainDesc = stripHtmlToText(j.description || j.excerpt);
        const locList = Array.isArray(j.locationRestrictions) ? j.locationRestrictions : [];
        const locStr = locList.join(', ');
        const loc = normalizeLocationAndWorkMode({
          rawLocation: locStr,
          isRemoteFlag: true,
          description: plainDesc,
          title: j.title,
          locationRestrictions: locList,
        });

        const postedAtIso = safeIsoDate(j.pubDate);
        const closingAtIso = safeIsoDate(j.expiryDate);
        const currency = normalizeCurrencyCode(j.currency);
        const interval = normalizeCompensationInterval(j.salaryPeriod);
        const hasSalary =
          currency !== null &&
          ((typeof j.minSalary === 'number' && j.minSalary > 0) ||
            (typeof j.maxSalary === 'number' && j.maxSalary > 0));

        const compensation: CompensationData = hasSalary
          ? {
              minAmount:
                typeof j.minSalary === 'number' && j.minSalary > 0 ? j.minSalary : null,
              maxAmount:
                typeof j.maxSalary === 'number' && j.maxSalary > 0 ? j.maxSalary : null,
              currency,
              interval: interval ?? 'annual',
              rawText: null,
              isDisclosed: true,
            }
          : undisclosedCompensation(null);

        const listingUrl = j.guid || (j.applicationLink as string);
        const applyUrl = j.applicationLink || listingUrl;

        return {
          id: `himalayas-${j.guid ? encodeURIComponent(j.guid).slice(-24) : idx}`,
          title: j.title.trim(),
          organization: j.companyName.trim(),
          organizationLogoUrl:
            j.companyLogo && j.companyLogo.startsWith('http') ? j.companyLogo : null,
          category: inferCategoryFromSignals(
            j.title,
            j.categories ?? [],
            j.employmentType ?? null
          ),
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          region: loc.region,
          city: loc.city,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(
            j.title,
            plainDesc,
            j.seniority?.join(' ') ?? null
          ),
          disabilityFriendly: detectDisabilityMention(plainDesc),
          visaSponsorship: detectVisaSponsorshipMention(plainDesc),
          compensation,
          postedAtIso,
          closingAtIso,
          postedDaysAgo: computeDaysAgo(postedAtIso),
          listingStatus: 'active',
          description: plainDesc,
          highlights: extractHighlightsFromText(plainDesc),
          requiredSkills: extractSkillsFromSignals(j.title, plainDesc, j.categories ?? []),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.title} ${plainDesc}`),
          provenance: {
            sourceId: 'himalayas',
            sourceName: 'Himalayas',
            sourceCategory: 'global-remote-api',
            accessStatus: 'live-api',
            listingUrl,
            directApplyUrl: applyUrl,
            attributionLabel: 'Source: Himalayas Remote Jobs API',
            attributionUrl: listingUrl,
            fetchedAtIso,
            postedAtIso,
            closingAtIso,
            rawExternalId: j.guid || `${j.companyName}-${idx}`,
            dedupeKey: buildDedupeKey(j.companyName, j.title, loc.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'reputable-board',
            score: 82,
            signals: ['Fetched live from Himalayas public API'],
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
      sourceId: 'himalayas',
      opportunities,
      health: {
        sourceId: 'himalayas',
        sourceName: 'Himalayas',
        accessStatus: 'live-api',
        status: 'ok',
        itemCount: opportunities.length,
        fetchedAtIso,
        latencyMs: Date.now() - startedAt,
        errorMessage: null,
      },
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Himalayas request failed';
    const isLikelyCors = rawMsg.toLowerCase().includes('failed to fetch');
    return {
      sourceId: 'himalayas',
      opportunities: [],
      health: {
        sourceId: 'himalayas',
        sourceName: 'Himalayas',
        accessStatus: 'live-api',
        status: isLikelyCors ? 'degraded' : 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: isLikelyCors
          ? 'Himalayas blocked by browser CORS policy on this origin (no fake data substituted).'
          : rawMsg,
      },
    };
  }
}
