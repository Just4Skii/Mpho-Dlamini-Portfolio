import type {
  CareerProfile,
  DailyHuntBriefingItem,
  DailyHuntConfig,
  DailyHuntFeedback,
  DailyHuntRun,
  DailyHuntStageLog,
  DiscoveredSourceRecord,
  FilterState,
  Opportunity,
  SourceHealthRecord,
  SwarmAgentId,
} from '../types';
import { expandMultilingualQueryTerms, getCountryConfig } from '../config/countries';
import { buildCompensationConversion } from '../services/currency';
import { fetchAllLiveSources, type AdzunaCredentials } from '../integrations/jobs';
import { deduplicateOpportunities } from './deduplication';
import { applyFreshnessAudit } from './freshness';
import { applyLegitimacyAudit } from './legitimacy';
import { computeExplainableMatch } from './matching';
import { buildApplicationIntelligence } from './applicationIntelligence';
import { runSourceIntelligenceScout } from './sourceScoutAgent';

export const DEFAULT_DAILY_HUNT_CONFIG: DailyHuntConfig = {
  enabled: true,
  paused: false,
  briefingCap: 20,
  deepIntelligenceTopN: 5,
  timezone: 'Africa/Johannesburg',
  preferredLocalTime: '07:00',
  scheduleMode: 'foreground-manual',
  targetCountries: ['ZA', 'GB', 'DE', 'REMOTE_WORLDWIDE'],
  queryTerms: ['software developer', 'react', 'graduate', 'bursary'],
};

/**
 * Computes YYYY-MM-DD in the user's configured IANA timezone
 * to enforce strict once-per-day per-timezone idempotency.
 */
export function getLocalDateKey(timezone: string, now: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

async function runStage<T>(
  stageNumber: number,
  stageName: string,
  agentId: SwarmAgentId,
  fn: () => Promise<T> | T,
  retries = 1
): Promise<{ result: T; log: DailyHuntStageLog }> {
  const started = Date.now();
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await fn();
      return {
        result,
        log: {
          stageNumber,
          stageName,
          agentId,
          status: 'completed',
          durationMs: Date.now() - started,
          summary: `${stageName} succeeded${attempt > 0 ? ` after retry #${attempt}` : ''}.`,
        },
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `Stage ${stageNumber} (${stageName}) failed: ${
      lastError instanceof Error ? lastError.message : 'Unknown error'
    }`
  );
}

export interface OrchestratorRunInput {
  profile: CareerProfile;
  config: DailyHuntConfig;
  existingRunForToday?: DailyHuntRun | null;
  forceRefresh?: boolean;
  userSubmittedOpportunities?: Opportunity[];
  feedbackHistory?: DailyHuntFeedback[];
  adzunaCredentials?: AdzunaCredentials | null;
  extraLiveOpportunities?: Opportunity[];
  discoveredSourcesCatalog?: DiscoveredSourceRecord[];
  previousSourceHealth?: SourceHealthRecord[];
  now?: Date;
  signal?: AbortSignal;
}

/**
 * Central HuntGrid Swarm Orchestrator executing the 10-stage Daily Hunt pipeline
 * with concurrent specialist execution, per-stage isolation, once-per-day timezone idempotency,
 * default top-20 briefing cap (keeping overflow in Search), and automatic top-5 deep ATS intelligence.
 */
export class HuntGridSwarmOrchestrator {
  async runDailyHunt(input: OrchestratorRunInput): Promise<DailyHuntRun> {
    const now = input.now ?? new Date();
    const localDateKey = getLocalDateKey(input.config.timezone, now);

    // Once-per-day per-timezone idempotency check
    if (
      !input.forceRefresh &&
      input.existingRunForToday &&
      input.existingRunForToday.localDateKey === localDateKey
    ) {
      return {
        ...input.existingRunForToday,
        wasCachedForToday: true,
      };
    }

    const startedAtIso = now.toISOString();
    const stages: DailyHuntStageLog[] = [];
    const errors: string[] = [];

    // Stage 1: Agent 01 Source Intelligence Scout & Multilingual Query Plan
    const stage1 = await runStage(
      1,
      'Source Intelligence Scout & Query Plan',
      'source-scout',
      () => {
        const countryCodes = input.config.targetCountries.filter(
          (c): c is Exclude<typeof c, 'REMOTE_WORLDWIDE'> => c !== 'REMOTE_WORLDWIDE'
        );
        const baseQueries =
          input.config.queryTerms.length > 0
            ? input.config.queryTerms
            : input.profile.targetRoles.slice(0, 3);
        const expanded = baseQueries.flatMap((q) =>
          expandMultilingualQueryTerms(q, input.config.targetCountries)
        );
        const preScanScoutReport = runSourceIntelligenceScout({
          discoveredCatalog: input.discoveredSourcesCatalog,
          previousHealth: input.previousSourceHealth,
          now,
        });
        return {
          countryCodes,
          primaryQuery: baseQueries[0] ?? '',
          expandedTerms: Array.from(new Set(expanded)),
          preScanScoutReport,
        };
      }
    );
    stages.push({
      ...stage1.log,
      summary: `Agent 01 audited ${stage1.result.preScanScoutReport.integratedSourcesCount} registered sources & ${stage1.result.preScanScoutReport.newlyDiscoveredSources.length} discovered leads; expanded ${stage1.result.expandedTerms.length} query terms.`,
    });

    // Stage 2: Concurrent Live Source Scanning (isolated per-adapter failures)
    let scannedOpportunities: Opportunity[] = [];
    let sourceHealth: SourceHealthRecord[] = [];
    const stage2Started = Date.now();
    try {
      if (input.extraLiveOpportunities) {
        scannedOpportunities = [...input.extraLiveOpportunities];
      } else {
        const liveResult = await fetchAllLiveSources({
          query: stage1.result.primaryQuery,
          targetCountries: stage1.result.countryCodes,
          adzunaCredentials: input.adzunaCredentials ?? null,
          signal: input.signal,
        });
        scannedOpportunities = liveResult.opportunities;
        sourceHealth = liveResult.sourceHealth;
      }

      if (input.userSubmittedOpportunities?.length) {
        scannedOpportunities.push(...input.userSubmittedOpportunities);
      }

      const okSources = sourceHealth.filter((s) => s.status === 'ok').length;
      const degradedSources = sourceHealth.filter(
        (s) => s.status === 'failed' || s.status === 'degraded'
      ).length;

      stages.push({
        stageNumber: 2,
        stageName: 'Concurrent Live Source Scan',
        agentId: 'source-scanner',
        status: degradedSources > 0 && okSources === 0 ? 'degraded' : 'completed',
        durationMs: Date.now() - stage2Started,
        summary: `Scanned ${scannedOpportunities.length} raw opportunities (${okSources} live APIs OK, ${degradedSources} degraded/blocked).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Source scan failed';
      errors.push(msg);
      stages.push({
        stageNumber: 2,
        stageName: 'Concurrent Live Source Scan',
        agentId: 'source-scanner',
        status: 'failed',
        durationMs: Date.now() - stage2Started,
        summary: msg,
      });
    }

    const totalScannedRaw = scannedOpportunities.length;

    // Stage 3: Schema Normalisation & Geographic Filtering Prep
    const stage3 = await runStage(3, 'Schema Normalisation Verification', 'normalizer', () => {
      return scannedOpportunities.filter(
        (o) => Boolean(o.id && o.title && o.organization && o.provenance.listingUrl)
      );
    });
    stages.push(stage3.log);

    // Stage 4: Cross-Source Deduplication
    const stage4 = await runStage(4, 'Cross-Source Deduplication', 'deduplicator', () =>
      deduplicateOpportunities(stage3.result)
    );
    stages.push({
      ...stage4.log,
      summary: `Merged ${stage4.result.stats.duplicatesMerged} duplicate(s); ${stage4.result.stats.uniqueCount} unique listings remain.`,
    });

    // Stage 5: Freshness & Expiry Lifecycle Audit
    const stage5 = await runStage(5, 'Freshness & Lifecycle Audit', 'freshness-auditor', () =>
      applyFreshnessAudit(stage4.result.opportunities, now)
    );
    stages.push(stage5.log);

    // Stage 6: Legitimacy & Trust Guard
    const stage6 = await runStage(6, 'Legitimacy & Trust Verification', 'legitimacy-guard', () =>
      applyLegitimacyAudit(stage5.result.opportunities)
    );
    stages.push(stage6.log);

    // Stage 7: Suppress Expired / Removed / User-Dismissed from Daily Briefing
    const dismissedIds = new Set(
      (input.feedbackHistory ?? [])
        .filter((f) => f.action === 'not-relevant' || f.action === 'expired' || f.action === 'suspicious')
        .map((f) => f.opportunityId)
    );

    const stage7 = await runStage(7, 'Eligibility & Active-Status Gate', 'freshness-auditor', () => {
      const valid: Opportunity[] = [];
      let suppressed = 0;

      for (const opp of stage6.result) {
        const isDead =
          opp.listingStatus === 'expired' ||
          opp.listingStatus === 'removed' ||
          opp.listingStatus === 'access-unavailable' ||
          opp.listingStatus === 'stale';
        if (isDead || opp.trust.tier === 'flagged' || dismissedIds.has(opp.id)) {
          suppressed += 1;
        } else {
          valid.push(opp);
        }
      }
      return { valid, suppressed };
    });
    stages.push({
      ...stage7.log,
      summary: `${stage7.result.valid.length} active candidate(s); filtered out ${stage7.result.suppressed} expired/stale/flagged/dismissed.`,
    });

    // Stage 8: Concurrent Explainable CV Matching
    const stage8 = await runStage(8, 'Explainable Multi-Dimension CV Matching', 'cv-matcher', async () => {
      const scored = await Promise.all(
        stage7.result.valid.map(async (opp) => ({
          opp,
          match: computeExplainableMatch(opp, input.profile),
        }))
      );
      return scored.sort((a, b) => b.match.overallScore - a.match.overallScore);
    });
    stages.push(stage8.log);

    // Stage 9: Top-20 Curated Briefing Cap + Search Overflow Preservation
    const cap = Math.max(1, input.config.briefingCap || 20);
    const stage9 = await runStage(9, 'Daily Hunt Briefing Curation (Cap 20)', 'daily-hunt-curator', () => {
      const topSlice = stage8.result.slice(0, cap);
      const overflowSlice = stage8.result.slice(cap).map((item) => item.opp);
      return { topSlice, overflowSlice };
    });
    stages.push({
      ...stage9.log,
      summary: `Curated top ${stage9.result.topSlice.length} item(s) for Morning Briefing; ${stage9.result.overflowSlice.length} overflow item(s) preserved in Search.`,
    });

    // Stage 10: Automatic Top-5 Deep Application Intelligence (Concurrent)
    const topN = Math.max(0, Math.min(cap, input.config.deepIntelligenceTopN ?? 5));
    const stage10 = await runStage(
      10,
      `Top-${topN} Deep Application Intelligence`,
      'ats-intelligence',
      async () => {
        const items: DailyHuntBriefingItem[] = await Promise.all(
          stage9.result.topSlice.map(async (entry, index) => {
            const intelligence =
              index < topN
                ? buildApplicationIntelligence(entry.opp, input.profile)
                : null;
            return {
              opportunity: entry.opp,
              match: entry.match,
              intelligence,
              rank: index + 1,
            };
          })
        );
        return items;
      }
    );
    stages.push(stage10.log);

    const scheduleMode =
      input.config.scheduleMode === 'server-scheduled-unavailable'
        ? 'server-scheduled-unavailable'
        : input.config.scheduleMode;

    const sourceScoutReport = runSourceIntelligenceScout({
      discoveredCatalog: input.discoveredSourcesCatalog,
      currentHealth: sourceHealth,
      previousHealth: input.previousSourceHealth,
      now,
    });

    return {
      runId: `hunt-${localDateKey}-${Date.now()}`,
      localDateKey,
      timezone: input.config.timezone,
      startedAtIso,
      completedAtIso: new Date().toISOString(),
      mode: scheduleMode,
      wasCachedForToday: false,
      totalScannedRaw,
      uniqueAfterDedupe: stage4.result.stats.uniqueCount,
      filteredExpiredOrRemoved: stage7.result.suppressed,
      curatedBriefingCount: stage10.result.length,
      overflowSearchCount: stage9.result.overflowSlice.length,
      deepIntelligenceGeneratedCount: stage10.result.filter((i) => i.intelligence !== null).length,
      stages,
      sourceHealth,
      sourceScoutReport,
      curatedItems: stage10.result,
      overflowOpportunities: stage9.result.overflowSlice,
      errors,
    };
  }
}

/**
 * Deterministic search & filter pipeline — works completely offline/without AI keys.
 */
const SEARCH_STOP_WORDS = new Set([
  'in', 'for', 'the', 'a', 'an', 'of', 'and', 'or', 'to', 'at', 'on', 'with',
  'by', 'from', 'near', 'job', 'jobs', 'work', 'role', 'roles', 'position', 'positions',
]);

function extractMeaningfulQueryTokens(rawQuery: string): string[] {
  return rawQuery
    .toLowerCase()
    .split(/[^a-z0-9#+.]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !SEARCH_STOP_WORDS.has(t));
}

export function filterAndRankOpportunities(params: {
  opportunities: Opportunity[];
  filters: FilterState;
  profile: CareerProfile;
}): Array<{ opportunity: Opportunity; matchScore: number }> {
  const { opportunities, filters, profile } = params;
  const queryTerms = filters.query.trim()
    ? expandMultilingualQueryTerms(
        filters.query,
        filters.country === 'All' ? undefined : [filters.country]
      )
    : [];
  const meaningfulTokens = filters.query.trim()
    ? extractMeaningfulQueryTokens(filters.query)
    : [];

  const filtered = opportunities.filter((opp) => {
    if (
      filters.hideExpiredAndUnavailable &&
      (opp.listingStatus === 'expired' ||
        opp.listingStatus === 'removed' ||
        opp.listingStatus === 'access-unavailable')
    ) {
      return false;
    }

    if (filters.country === 'REMOTE_WORLDWIDE') {
      if (opp.workMode !== 'remote-worldwide') return false;
    } else if (filters.country !== 'All') {
      const targetCfg = getCountryConfig(filters.country);
      const targetNameLower = targetCfg?.name.toLowerCase() ?? filters.country.toLowerCase();
      const matchesCountry = opp.countryCode === filters.country;
      const matchesRemoteEligibility = opp.remoteEligibility.some((r) => {
        const rl = r.toLowerCase();
        return rl.includes(targetNameLower) || rl === filters.country.toLowerCase();
      });
      if (!matchesCountry && !matchesRemoteEligibility) return false;
    }

    if (filters.region !== 'All' && filters.region.trim() !== '') {
      const targetRegion = filters.region.toLowerCase();
      const regionMatch =
        (opp.region?.toLowerCase().includes(targetRegion) ?? false) ||
        (opp.city?.toLowerCase().includes(targetRegion) ?? false);
      if (!regionMatch) return false;
    }

    if (filters.category !== 'All' && opp.category !== filters.category) {
      return false;
    }

    if (filters.workMode !== 'All' && opp.workMode !== filters.workMode) {
      return false;
    }

    if (
      filters.experienceLevel !== 'All' &&
      opp.experienceLevel !== filters.experienceLevel
    ) {
      return false;
    }

    if (filters.disabilityFriendlyOnly && opp.disabilityFriendly !== true) {
      return false;
    }

    if (filters.visaSponsorshipOnly && opp.visaSponsorship !== true) {
      return false;
    }

    if (filters.sourceId !== 'All' && opp.provenance.sourceId !== filters.sourceId) {
      return false;
    }

    if (filters.minAnnualCompensationTarget > 0) {
      const conv = buildCompensationConversion(opp.compensation, filters.targetCurrency);
      const maxVal = conv.annualisedTargetMax ?? conv.annualisedTargetMin;
      if (maxVal === null || maxVal < filters.minAnnualCompensationTarget) {
        return false;
      }
    }

    if (queryTerms.length > 0 || meaningfulTokens.length > 0) {
      const workModeText = opp.workMode.startsWith('remote')
        ? `remote work from home ${opp.workMode}`
        : opp.workMode;
      const haystack = `${opp.title} ${opp.organization} ${opp.category} ${opp.description} ${opp.requiredSkills.join(' ')} ${opp.countryName ?? ''} ${opp.region ?? ''} ${opp.city ?? ''} ${workModeText}`.toLowerCase();
      const matchesExpanded = queryTerms.some((term) => haystack.includes(term));
      const matchesAllTokens =
        meaningfulTokens.length > 0 &&
        meaningfulTokens.every((token) => haystack.includes(token));
      if (!matchesExpanded && !matchesAllTokens) return false;
    }

    return true;
  });

  const scored = filtered.map((opportunity) => ({
    opportunity,
    matchScore: computeExplainableMatch(opportunity, profile).overallScore,
  }));

  return scored.sort((a, b) => {
    switch (filters.sortBy) {
      case 'newest': {
        const aDays = a.opportunity.postedDaysAgo ?? Number.MAX_SAFE_INTEGER;
        const bDays = b.opportunity.postedDaysAgo ?? Number.MAX_SAFE_INTEGER;
        return aDays - bDays;
      }
      case 'closing': {
        const aMs = a.opportunity.closingAtIso
          ? Date.parse(a.opportunity.closingAtIso)
          : Number.MAX_SAFE_INTEGER;
        const bMs = b.opportunity.closingAtIso
          ? Date.parse(b.opportunity.closingAtIso)
          : Number.MAX_SAFE_INTEGER;
        return aMs - bMs;
      }
      case 'compensation': {
        const aConv = buildCompensationConversion(
          a.opportunity.compensation,
          filters.targetCurrency
        );
        const bConv = buildCompensationConversion(
          b.opportunity.compensation,
          filters.targetCurrency
        );
        const aVal = aConv.annualisedTargetMax ?? aConv.annualisedTargetMin ?? -1;
        const bVal = bConv.annualisedTargetMax ?? bConv.annualisedTargetMin ?? -1;
        return bVal - aVal;
      }
      case 'match':
      default:
        return b.matchScore - a.matchScore;
    }
  });
}
