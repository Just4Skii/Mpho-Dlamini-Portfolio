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

interface HnStoryHit {
  objectID: string;
  title?: string;
  created_at?: string;
}

interface HnCommentHit {
  objectID: string;
  parent_id?: number;
  story_id?: number;
  author?: string;
  comment_text?: string;
  created_at?: string;
}

interface HnSearchResponse<T> {
  hits?: T[];
}

function parseHnHeaderLine(plainText: string): {
  organization: string;
  title: string;
  locationRaw: string;
  isRemote: boolean;
} {
  const firstLine = plainText.split('\n')[0]?.trim() ?? '';
  const parts = firstLine
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const organization = parts[0].slice(0, 80);
    const title = parts[1].slice(0, 110);
    const rest = parts.slice(2).join(', ');
    const isRemote = /\bremote\b/i.test(firstLine);
    return {
      organization,
      title,
      locationRaw: rest,
      isRemote,
    };
  }

  return {
    organization: firstLine.slice(0, 60) || 'HN Hiring Team',
    title: firstLine.slice(0, 100) || 'Engineering / Technical Role (HN Who is hiring?)',
    locationRaw: '',
    isRemote: /\bremote\b/i.test(plainText.slice(0, 300)),
  };
}

export async function fetchHnWhoIsHiringJobs(options?: {
  limit?: number;
  signal?: AbortSignal;
}): Promise<AdapterFetchResult> {
  const startedAt = Date.now();
  const limit = Math.min(40, Math.max(1, options?.limit ?? 25));

  try {
    const storyRes = await fetch(
      'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=3',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: options?.signal,
      }
    );
    if (!storyRes.ok) {
      throw new Error(`HN Algolia story lookup returned HTTP ${storyRes.status}`);
    }

    const storyData = (await storyRes.json()) as HnSearchResponse<HnStoryHit>;
    const hiringStory =
      (storyData.hits ?? []).find((h) => /who is hiring/i.test(h.title ?? '')) ??
      storyData.hits?.[0];

    if (!hiringStory?.objectID) {
      throw new Error('No recent Hacker News "Who is hiring?" thread found');
    }

    const storyId = hiringStory.objectID;
    const commentsRes = await fetch(
      `https://hn.algolia.com/api/v1/search_by_date?tags=comment,story_${encodeURIComponent(
        storyId
      )}&hitsPerPage=${limit * 2}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: options?.signal,
      }
    );
    if (!commentsRes.ok) {
      throw new Error(`HN Algolia comment lookup returned HTTP ${commentsRes.status}`);
    }

    const commentsData = (await commentsRes.json()) as HnSearchResponse<HnCommentHit>;
    const topLevelComments = (commentsData.hits ?? [])
      .filter(
        (c) =>
          c.objectID &&
          c.comment_text &&
          String(c.parent_id ?? '') === String(storyId)
      )
      .slice(0, limit);

    const fetchedAtIso = new Date().toISOString();

    const opportunities: Opportunity[] = topLevelComments.map((c): Opportunity => {
      const plainDesc = stripHtmlToText(c.comment_text);
      const parsed = parseHnHeaderLine(plainDesc);
      const loc = normalizeLocationAndWorkMode({
        rawLocation: parsed.locationRaw,
        isRemoteFlag: parsed.isRemote,
        description: plainDesc,
      });
      const postedAtIso = safeIsoDate(c.created_at);
      const listingUrl = `https://news.ycombinator.com/item?id=${c.objectID}`;
      const salaryLine = plainDesc.match(/([$€£]\s?\d[\d,.]*k?(?:\s*[-–]\s*[$€£]?\d[\d,.]*k?)?(?:\s*\/\s*(?:yr|year|mo|month|hr|hour))?)/i);

      return {
        id: `hn-${c.objectID}`,
        title: parsed.title,
        organization: parsed.organization,
        organizationLogoUrl: null,
        category: inferCategoryFromSignals(parsed.title, [], null),
        countryCode: loc.countryCode,
        countryName: loc.countryName,
        region: loc.region,
        city: loc.city,
        workMode: loc.workMode,
        remoteEligibility: loc.remoteEligibility,
        experienceLevel: inferExperienceLevelFromSignals(parsed.title, plainDesc),
        disabilityFriendly: detectDisabilityMention(plainDesc),
        visaSponsorship: detectVisaSponsorshipMention(plainDesc),
        compensation: salaryLine?.[1]
          ? parseCompensationText(salaryLine[1])
          : undisclosedCompensation(null),
        postedAtIso,
        closingAtIso: null,
        postedDaysAgo: computeDaysAgo(postedAtIso),
        listingStatus: 'active',
        description: plainDesc,
        highlights: extractHighlightsFromText(plainDesc),
        requiredSkills: extractSkillsFromSignals(parsed.title, plainDesc),
        qualifications: extractQualificationsFromText(plainDesc),
        languages: extractLanguagesFromText(`${parsed.title} ${plainDesc}`),
        provenance: {
          sourceId: 'hn-who-is-hiring',
          sourceName: 'Hacker News (Who is hiring?)',
          sourceCategory: 'global-remote-api',
          accessStatus: 'live-api',
          listingUrl,
          directApplyUrl: listingUrl,
          attributionLabel: `HN Algolia Hiring Thread (${hiringStory.title ?? storyId})`,
          attributionUrl: listingUrl,
          fetchedAtIso,
          postedAtIso,
          closingAtIso: null,
          rawExternalId: c.objectID,
          dedupeKey: buildDedupeKey(parsed.organization, parsed.title, loc.countryCode),
          mergedFromSources: [],
        },
        trust: {
          tier: 'reputable-board',
          score: 78,
          signals: ['Top-level hiring manager comment in Hacker News monthly hiring thread'],
          warnings: [
            'Verify direct company domain / careers page linked inside the HN post.',
          ],
          isSuspicious: false,
          requiresManualVerification: false,
          isSocialOrUnverifiedSource: false,
        },
        freshnessNotes: [],
        isUserSubmitted: false,
      };
    });

    return {
      sourceId: 'hn-who-is-hiring',
      opportunities,
      health: {
        sourceId: 'hn-who-is-hiring',
        sourceName: 'Hacker News (Who is hiring?)',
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
      sourceId: 'hn-who-is-hiring',
      opportunities: [],
      health: {
        sourceId: 'hn-who-is-hiring',
        sourceName: 'Hacker News (Who is hiring?)',
        accessStatus: 'live-api',
        status: 'failed',
        itemCount: 0,
        fetchedAtIso: null,
        latencyMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : 'HN Algolia request failed',
      },
    };
  }
}
