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

interface JobicyJobRaw {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  companyLogo?: string | null;
  jobIndustry?: string[];
  jobType?: string[];
  jobGeo?: string;
  jobLevel?: string;
  jobExcerpt?: string;
  jobDescription?: string;
  pubDate?: string;
  expiryDate?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: string | null;
}

interface JobicyResponse {
  jobs?: JobicyJobRaw[];
}

export async function fetchJobicyJobs(options?: {
  count?: number;
  tag?: string;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const count = Math.min(50, Math.max(1, options?.count ?? 30));
  const params = new URLSearchParams({ count: String(count) });
  if (options?.tag?.trim()) {
    params.set('tag', options.tag.trim());
  }
  const url = `https://jobicy.com/api/jobs?${params.toString()}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`Jobicy API returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as JobicyResponse;
    const rawJobs = Array.isArray(payload.jobs) ? payload.jobs : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.jobTitle && j.url && j.companyName)
      .map((j): Opportunity => {
        const plainDesc = stripHtmlToText(j.jobDescription || j.jobExcerpt);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.jobGeo,
          isRemoteFlag: true,
          description: plainDesc,
        });
        const postedAtIso = safeIsoDate(j.pubDate);
        const closingAtIso = safeIsoDate(j.expiryDate);

        const currency = normalizeCurrencyCode(j.salaryCurrency);
        const interval = normalizeCompensationInterval(j.salaryPeriod);
        const hasSalary =
          currency !== null &&
          ((typeof j.salaryMin === 'number' && j.salaryMin > 0) ||
            (typeof j.salaryMax === 'number' && j.salaryMax > 0));

        // Guard against upstream Jobicy hourly-vs-annual corruption (e.g. $15-$25/hr reported as $353,000/yr)
        const hourlyDescMatch = plainDesc.match(
          /(\$|£|€)\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:to|-|–)\s*(?:\$|£|€)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:per\s+hour|\/\s*hr\b|\bhourly\b)/i
        );
        let compensation: CompensationData;
        if (hourlyDescMatch && (!hasSalary || (j.salaryMax ?? 0) > 150000)) {
          const symCurrency = normalizeCurrencyCode(hourlyDescMatch[1]) ?? currency ?? 'USD';
          const hMin = Number.parseFloat(hourlyDescMatch[2]);
          const hMax = Number.parseFloat(hourlyDescMatch[3]);
          compensation = {
            minAmount: Number.isFinite(hMin) ? hMin : null,
            maxAmount: Number.isFinite(hMax) ? Math.max(hMin, hMax) : null,
            currency: symCurrency,
            interval: 'hourly',
            rawText: hourlyDescMatch[0],
            isDisclosed: true,
          };
        } else {
          compensation = hasSalary
            ? {
                minAmount:
                  typeof j.salaryMin === 'number' && j.salaryMin > 0 ? j.salaryMin : null,
                maxAmount:
                  typeof j.salaryMax === 'number' && j.salaryMax > 0 ? j.salaryMax : null,
                currency,
                interval: interval ?? 'annual',
                rawText: null,
                isDisclosed: true,
              }
            : undisclosedCompensation(null);
        }

        const tags = [...(j.jobIndustry ?? []), ...(j.jobType ?? [])];

        return {
          id: `jobicy-${j.id}`,
          title: j.jobTitle.trim(),
          organization: j.companyName.trim(),
          organizationLogoUrl:
            j.companyLogo && j.companyLogo.startsWith('http') ? j.companyLogo : null,
          category: inferCategoryFromSignals(
            j.jobTitle,
            tags,
            j.jobType?.join(' ') ?? null
          ),
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          region: loc.region,
          city: loc.city,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(
            j.jobTitle,
            plainDesc,
            j.jobLevel ?? null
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
          requiredSkills: extractSkillsFromSignals(j.jobTitle, plainDesc, tags),
          qualifications: extractQualificationsFromText(plainDesc),
          languages: extractLanguagesFromText(`${j.jobTitle} ${plainDesc}`),
          provenance: {
            sourceId: 'jobicy',
            sourceName: 'Jobicy',
            sourceCategory: 'global-remote-api',
            accessStatus: 'live-api',
            listingUrl: j.url,
            directApplyUrl: j.url,
            attributionLabel: 'Source: Jobicy Remote Jobs API',
            attributionUrl: j.url,
            fetchedAtIso,
            postedAtIso,
            closingAtIso,
            rawExternalId: String(j.id),
            dedupeKey: buildDedupeKey(j.companyName, j.jobTitle, loc.countryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'reputable-board',
            score: 81,
            signals: ['Fetched live from Jobicy v2 API', 'Original Jobicy link preserved'],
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
      sourceId: 'jobicy',
      opportunities,
      health: {
        sourceId: 'jobicy',
        sourceName: 'Jobicy',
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
      sourceId: 'jobicy',
      opportunities: [],
      health: {
        sourceId: 'jobicy',
        sourceName: 'Jobicy',
        accessStatus: 'live-api',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : 'Jobicy request failed',
      },
    };
  }
}
