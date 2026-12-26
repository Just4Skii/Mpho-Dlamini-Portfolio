import type {
  CountryCode,
  Opportunity,
  SourceHealthRecord,
  UserSubmittedOpportunityInput,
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
  safeIsoDate,
  stripHtmlToText,
} from '../jobs/normalizeHelpers';

export interface FundingPortalDirectoryLink {
  sourceId: string;
  name: string;
  countryCode: CountryCode;
  focus: string;
  portalUrl: string;
  searchUrl: string;
  complianceNote: string;
}

export const VERIFIED_FUNDING_PORTALS: FundingPortalDirectoryLink[] = [
  {
    sourceId: 'zabursaries',
    name: 'ZA Bursaries',
    countryCode: 'ZA',
    focus: 'South African undergraduate & postgraduate bursaries across IT, Engineering, Commerce & Science',
    portalUrl: 'https://www.zabursaries.co.za/',
    searchUrl: 'https://www.zabursaries.co.za/',
    complianceNote: 'Verified directory link-out (no automated scraping). Import specific bursary URLs manually.',
  },
  {
    sourceId: 'nrf-sa',
    name: 'National Research Foundation (NRF South Africa)',
    countryCode: 'ZA',
    focus: 'Honours, Master’s, Doctoral & Postgraduate scholarships in South Africa',
    portalUrl: 'https://www.nrf.ac.za/funding/',
    searchUrl: 'https://www.nrf.ac.za/funding/',
    complianceNote: 'Official South African research funding portal. Direct navigation or manual URL import.',
  },
  {
    sourceId: 'sanpc',
    name: 'SANPC & DHET National Bursary Portals',
    countryCode: 'ZA',
    focus: 'Public sector, SOE & sector SETA bursary/learnership calls in South Africa',
    portalUrl: 'https://www.sanpc.org.za/',
    searchUrl: 'https://www.sanpc.org.za/',
    complianceNote: 'Official portal reference; verify closing dates directly on the issuer notice.',
  },
  {
    sourceId: 'daad',
    name: 'DAAD Scholarship Database',
    countryCode: 'DE',
    focus: 'German Academic Exchange Service scholarships for international & postgraduate study in Germany',
    portalUrl: 'https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/',
    searchUrl: 'https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/',
    complianceNote: 'Official German scholarship database link-out with query builder.',
  },
  {
    sourceId: 'chevening',
    name: 'Chevening Scholarships (UK FCDO)',
    countryCode: 'GB',
    focus: 'Fully funded 1-year UK Master’s scholarships for international applicants including South Africa',
    portalUrl: 'https://www.chevening.org/scholarships/',
    searchUrl: 'https://www.chevening.org/scholarships/',
    complianceNote: 'Official UK government scholarship portal link-out.',
  },
];

export function buildFundingPortalHealth(query = ''): SourceHealthRecord[] {
  return VERIFIED_FUNDING_PORTALS.map((p) => ({
    sourceId: p.sourceId,
    sourceName: p.name,
    accessStatus: 'rss-or-directory',
    status: 'restricted-link-only',
    itemCount: 0,
    fetchedAtIso: null,
    latencyMs: 0,
    errorMessage: null,
    searchUrl: buildLegitimateSearchUrl(p.sourceId, query, p.countryCode) ?? p.portalUrl,
  }));
}

/**
 * Parses an RSS 2.0 or Atom XML feed string (e.g., from a CORS-enabled university/funding RSS feed)
 * into normalised Opportunity records without inventing missing dates or values.
 */
export function parseFundingRssXml(
  xmlText: string,
  sourceMeta: { sourceId: string; sourceName: string; countryCode: CountryCode | null }
): Opportunity[] {
  if (!xmlText || !xmlText.trim()) return [];
  const fetchedAtIso = new Date().toISOString();
  const itemMatches = Array.from(xmlText.matchAll(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi));
  const countryCfg = getCountryConfig(sourceMeta.countryCode);
  const opportunities: Opportunity[] = [];

  const extractTag = (block: string, tag: string): string => {
    const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    if (!m) return '';
    return m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim();
  };

  itemMatches.forEach((match, idx) => {
    const block = match[0];
    const title = stripHtmlToText(extractTag(block, 'title'));
    let link = extractTag(block, 'link');
    if (!link) {
      const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["']/i);
      link = hrefMatch?.[1] ?? '';
    }
    if (!title || !link || !link.startsWith('http')) return;

    const rawDesc = extractTag(block, 'description') || extractTag(block, 'summary') || extractTag(block, 'content');
    const plainDesc = stripHtmlToText(rawDesc);
    const pubDate = safeIsoDate(extractTag(block, 'pubDate') || extractTag(block, 'updated') || extractTag(block, 'published'));

    opportunities.push({
      id: `${sourceMeta.sourceId}-rss-${idx}-${encodeURIComponent(link).slice(-16)}`,
      title,
      organization: sourceMeta.sourceName,
      organizationLogoUrl: null,
      category: inferCategoryFromSignals(title, ['bursary', 'scholarship']),
      countryCode: sourceMeta.countryCode,
      countryName: countryCfg?.name ?? null,
      region: null,
      city: null,
      workMode: 'onsite',
      remoteEligibility: countryCfg ? [countryCfg.name] : [],
      experienceLevel: 'student-nqf-6-7',
      disabilityFriendly: detectDisabilityMention(plainDesc),
      visaSponsorship: detectVisaSponsorshipMention(plainDesc),
      compensation: undisclosedCompensation(null),
      postedAtIso: pubDate,
      closingAtIso: null,
      postedDaysAgo: computeDaysAgo(pubDate),
      listingStatus: 'active',
      description: plainDesc || title,
      highlights: extractHighlightsFromText(plainDesc),
      requiredSkills: extractSkillsFromSignals(title, plainDesc),
      qualifications: extractQualificationsFromText(plainDesc),
      languages: extractLanguagesFromText(`${title} ${plainDesc}`),
      provenance: {
        sourceId: sourceMeta.sourceId,
        sourceName: sourceMeta.sourceName,
        sourceCategory: 'funding-portal',
        accessStatus: 'rss-or-directory',
        listingUrl: link,
        directApplyUrl: link,
        attributionLabel: `Feed: ${sourceMeta.sourceName}`,
        attributionUrl: link,
        fetchedAtIso,
        postedAtIso: pubDate,
        closingAtIso: null,
        rawExternalId: link,
        dedupeKey: buildDedupeKey(sourceMeta.sourceName, title, sourceMeta.countryCode),
        mergedFromSources: [],
      },
      trust: {
        tier: 'verified-official',
        score: 88,
        signals: ['Parsed from official funding RSS/Atom feed'],
        warnings: [],
        isSuspicious: false,
        requiresManualVerification: false,
        isSocialOrUnverifiedSource: false,
      },
      freshnessNotes: [],
      isUserSubmitted: false,
    });
  });

  return opportunities;
}

export function createUserSubmittedOpportunity(
  input: UserSubmittedOpportunityInput
): Opportunity {
  const fetchedAtIso = new Date().toISOString();
  const countryCfg = getCountryConfig(input.countryCode);
  const plainDesc = stripHtmlToText(input.description);
  const lowerUrl = input.listingUrl.toLowerCase();
  const isSocialUrl =
    lowerUrl.includes('facebook.com') ||
    lowerUrl.includes('fb.com') ||
    lowerUrl.includes('whatsapp') ||
    lowerUrl.includes('t.me/') ||
    lowerUrl.includes('instagram.com');

  return {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.trim(),
    organization: input.organization.trim(),
    organizationLogoUrl: null,
    category: input.category,
    countryCode: input.countryCode,
    countryName: countryCfg?.name ?? null,
    region: input.region?.trim() || null,
    city: input.city?.trim() || null,
    workMode: input.workMode,
    remoteEligibility: countryCfg ? [countryCfg.name] : [],
    experienceLevel: 'unknown',
    disabilityFriendly: detectDisabilityMention(plainDesc),
    visaSponsorship: detectVisaSponsorshipMention(plainDesc),
    compensation: undisclosedCompensation(null),
    postedAtIso: fetchedAtIso,
    closingAtIso: safeIsoDate(input.closingAtIso),
    postedDaysAgo: 0,
    listingStatus: isSocialUrl ? 'unverified' : 'active',
    description: plainDesc || input.sourceNote.trim(),
    highlights: extractHighlightsFromText(plainDesc),
    requiredSkills: extractSkillsFromSignals(input.title, plainDesc),
    qualifications: extractQualificationsFromText(plainDesc),
    languages: extractLanguagesFromText(`${input.title} ${plainDesc}`),
    provenance: {
      sourceId: 'user-submitted',
      sourceName: isSocialUrl ? 'User-Submitted Social Link' : 'User-Submitted Link',
      sourceCategory: 'user-import',
      accessStatus: 'user-submitted',
      listingUrl: input.listingUrl.trim(),
      directApplyUrl: input.listingUrl.trim(),
      attributionLabel: input.sourceNote.trim() || 'Manually imported by user',
      attributionUrl: input.listingUrl.trim(),
      fetchedAtIso,
      postedAtIso: fetchedAtIso,
      closingAtIso: safeIsoDate(input.closingAtIso),
      rawExternalId: input.listingUrl.trim(),
      dedupeKey: buildDedupeKey(input.organization, input.title, input.countryCode),
      mergedFromSources: [],
    },
    trust: {
      tier: isSocialUrl ? 'community-unverified' : 'caution',
      score: isSocialUrl ? 48 : 65,
      signals: ['Manually imported by candidate for tracking & intelligence review'],
      warnings: isSocialUrl
        ? [
            'Social post / unverified channel: verify employer domain & official careers page before sharing ID numbers or documents.',
          ]
        : ['User-submitted link: confirm vacancy is still open on the destination portal.'],
      isSuspicious: false,
      requiresManualVerification: true,
      isSocialOrUnverifiedSource: isSocialUrl,
    },
    freshnessNotes: ['Manually imported by user; closing date and active status unverified unless provided.'],
    isUserSubmitted: true,
  };
}
