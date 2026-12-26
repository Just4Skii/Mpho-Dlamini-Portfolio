import type { AdapterFetchResult, CountryCode, Opportunity } from '../../types';
import { getCountryConfig } from '../../config/countries';
import { undisclosedCompensation } from '../../services/currency';
import {
  buildDedupeKey,
  computeDaysAgo,
  extractSkillsFromSignals,
  inferCategoryFromSignals,
  inferExperienceLevelFromSignals,
  normalizeLocationAndWorkMode,
  safeIsoDate,
} from './normalizeHelpers';

interface SmartRecruitersPostingRaw {
  id: string;
  name: string;
  releasedDate?: string;
  company?: { identifier?: string; name?: string };
  location?: {
    city?: string;
    region?: string;
    country?: string;
    remote?: boolean;
    hybrid?: boolean;
    fullLocation?: string;
  };
  department?: { label?: string };
  function?: { label?: string };
  typeOfEmployment?: { label?: string };
  experienceLevel?: { label?: string };
  language?: { label?: string };
  ref?: string;
}

interface SmartRecruitersResponse {
  content?: SmartRecruitersPostingRaw[];
}

export const VERIFIED_SMARTRECRUITERS_COMPANIES = [
  'StandardBankGroup',
  'OUTsurance',
  'Accor',
  'Sodexo',
  'Eurofins',
  'Securitas',
  'AveryDennison',
  'BoschGroup',
  'Wise',
  'Canva',
];

const SUPPORTED_COUNTRY_CODES = new Set<CountryCode>(['ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL']);

function mapSmartRecruitersCountry(rawCode: string | undefined): CountryCode | null {
  if (!rawCode) return null;
  const upper = rawCode.trim().toUpperCase();
  if (upper === 'UK') return 'GB';
  return SUPPORTED_COUNTRY_CODES.has(upper as CountryCode) ? (upper as CountryCode) : null;
}

export async function fetchSmartRecruitersBoard(
  companyIdentifier: string,
  options?: { limit?: number; signal?: AbortSignal }
): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = Math.min(30, Math.max(1, options?.limit ?? 15));
  const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(
    companyIdentifier
  )}/postings?limit=${limit}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });
    if (!res.ok) {
      throw new Error(`SmartRecruiters (${companyIdentifier}) returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as SmartRecruitersResponse;
    const rawJobs = Array.isArray(payload.content) ? payload.content : [];
    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = rawJobs
      .filter((j) => j.id && j.name)
      .map((j): Opportunity => {
        const companyId = j.company?.identifier || companyIdentifier;
        const companyName = j.company?.name?.trim() || companyIdentifier;
        const rawCountryCode = mapSmartRecruitersCountry(j.location?.country);
        const countryConfig = getCountryConfig(rawCountryCode);

        const loc = normalizeLocationAndWorkMode({
          rawLocation:
            j.location?.fullLocation ||
            [j.location?.city, j.location?.region, countryConfig?.name ?? j.location?.country]
              .filter(Boolean)
              .join(', '),
          isRemoteFlag: j.location?.remote ?? false,
          workplaceTypeHint: j.location?.hybrid ? 'hybrid' : j.location?.remote ? 'remote' : 'onsite',
        });

        const finalCountryCode = rawCountryCode ?? loc.countryCode;
        const finalCountryName =
          countryConfig?.name ?? loc.countryName ?? (j.location?.country ? j.location.country.toUpperCase() : null);

        const listingUrl = `https://jobs.smartrecruiters.com/${encodeURIComponent(
          companyId
        )}/${encodeURIComponent(j.id)}`;
        const postedAtIso = safeIsoDate(j.releasedDate);
        const tags = [j.department?.label, j.function?.label].filter(
          (v): v is string => Boolean(v)
        );
        const summaryDesc = [
          `${j.name} at ${companyName}`,
          j.location?.fullLocation ? `Location: ${j.location.fullLocation}` : null,
          j.department?.label ? `Department: ${j.department.label}` : null,
          j.typeOfEmployment?.label ? `Employment: ${j.typeOfEmployment.label}` : null,
          j.experienceLevel?.label ? `Experience: ${j.experienceLevel.label}` : null,
        ]
          .filter(Boolean)
          .join(' · ');

        return {
          id: `sr-${companyIdentifier}-${j.id}`,
          title: j.name.trim(),
          organization: companyName,
          organizationLogoUrl: null,
          category: inferCategoryFromSignals(
            j.name,
            tags,
            j.typeOfEmployment?.label ?? null
          ),
          countryCode: finalCountryCode,
          countryName: finalCountryName,
          region: j.location?.region ?? loc.region,
          city: j.location?.city ?? loc.city,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          experienceLevel: inferExperienceLevelFromSignals(
            j.name,
            summaryDesc,
            j.experienceLevel?.label ?? null
          ),
          disabilityFriendly: null,
          visaSponsorship: null,
          compensation: undisclosedCompensation(null),
          postedAtIso,
          closingAtIso: null,
          postedDaysAgo: computeDaysAgo(postedAtIso),
          listingStatus: 'active',
          description: summaryDesc,
          highlights: [],
          requiredSkills: extractSkillsFromSignals(j.name, summaryDesc, tags),
          qualifications: [],
          languages: j.language?.label ? [j.language.label] : [],
          provenance: {
            sourceId: 'smartrecruiters-public-boards',
            sourceName: `SmartRecruiters (${companyName})`,
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            listingUrl,
            directApplyUrl: listingUrl,
            attributionLabel: `Direct Employer ATS · SmartRecruiters (${companyName})`,
            attributionUrl: listingUrl,
            fetchedAtIso,
            postedAtIso,
            closingAtIso: null,
            rawExternalId: j.id,
            dedupeKey: buildDedupeKey(companyName, j.name, finalCountryCode),
            mergedFromSources: [],
          },
          trust: {
            tier: 'employer-ats',
            score: 94,
            signals: ['Fetched live from official SmartRecruiters Postings API (CORS-open)', 'Confirmed employer ATS vacancy'],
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
      sourceId: 'smartrecruiters-public-boards',
      opportunities,
      health: {
        sourceId: 'smartrecruiters-public-boards',
        sourceName: `SmartRecruiters (${companyIdentifier})`,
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
      sourceId: 'smartrecruiters-public-boards',
      opportunities: [],
      health: {
        sourceId: 'smartrecruiters-public-boards',
        sourceName: `SmartRecruiters (${companyIdentifier})`,
        accessStatus: 'live-ats-board',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage:
          err instanceof Error
            ? err.message
            : `SmartRecruiters (${companyIdentifier}) request failed`,
      },
    };
  }
}
