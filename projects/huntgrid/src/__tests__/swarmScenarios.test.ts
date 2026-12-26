import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCountryConfig, expandMultilingualQueryTerms } from '../config/countries';
import { createBlankCareerProfile } from '../data/demoFixtures';
import { fetchAllLiveSources } from '../integrations/jobs';
import {
  extractDeterministicFilters,
  runApplicationIntelligenceSummaryTask,
  runCoverLetterTask,
  runCvMatchExplanationTask,
  runQueryExpansionTask,
  runSearchIntentTask,
} from '../services/byokRouter';
import { createDefaultAiControlCenterState } from '../services/storage';
import { buildApplicationIntelligence, detectAtsFromUrl } from '../swarm/applicationIntelligence';
import { deduplicateOpportunities } from '../swarm/deduplication';
import { applyFreshnessAudit } from '../swarm/freshness';
import { applyLegitimacyAudit, evaluateLegitimacy } from '../swarm/legitimacy';
import { computeExplainableMatch } from '../swarm/matching';
import {
  DEFAULT_DAILY_HUNT_CONFIG,
  HuntGridSwarmOrchestrator,
  filterAndRankOpportunities,
  getLocalDateKey,
} from '../swarm/orchestrator';
import type { CareerProfile, FilterState, Opportunity } from '../types';

function makeOpp(overrides: Partial<Opportunity> = {}): Opportunity {
  const baseUrl = overrides.provenance?.listingUrl ?? 'https://boards.greenhouse.io/example/jobs/101';
  return {
    id: 'opp-base',
    title: 'Graduate Software Developer',
    organization: 'Example Tech',
    organizationLogoUrl: null,
    category: 'Job',
    countryCode: 'ZA',
    countryName: 'South Africa',
    region: 'Western Cape',
    city: 'Cape Town',
    workMode: 'hybrid',
    remoteEligibility: ['South Africa'],
    experienceLevel: 'graduate-entry',
    disabilityFriendly: null,
    visaSponsorship: null,
    compensation: {
      minAmount: null,
      maxAmount: null,
      currency: null,
      interval: null,
      rawText: null,
      isDisclosed: false,
    },
    postedAtIso: new Date().toISOString(),
    closingAtIso: null,
    postedDaysAgo: 1,
    listingStatus: 'new',
    description: 'Build TypeScript, React, C#, and SQL applications in a mentored engineering team.',
    highlights: [],
    requiredSkills: ['TypeScript', 'React', 'C#', 'SQL'],
    qualifications: ['BSc Computer Science', 'Advanced Diploma in IT'],
    languages: ['English'],
    provenance: {
      sourceId: 'greenhouse-public',
      sourceName: 'Greenhouse',
      sourceCategory: 'employer-ats',
      accessStatus: 'live-ats-board',
      listingUrl: baseUrl,
      directApplyUrl: baseUrl,
      attributionLabel: 'Direct Employer ATS',
      attributionUrl: baseUrl,
      fetchedAtIso: new Date().toISOString(),
      postedAtIso: new Date().toISOString(),
      closingAtIso: null,
      rawExternalId: '101',
      dedupeKey: 'example-tech::graduate-software-developer::ZA',
      mergedFromSources: [],
    },
    trust: {
      tier: 'employer-ats',
      score: 90,
      signals: ['Direct Greenhouse board'],
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: [],
    isUserSubmitted: false,
    ...overrides,
  };
}

const DEFAULT_FILTERS: FilterState = {
  query: '',
  country: 'All',
  region: 'All',
  category: 'All',
  workMode: 'All',
  experienceLevel: 'All',
  disabilityFriendlyOnly: false,
  visaSponsorshipOnly: false,
  hideExpiredAndUnavailable: true,
  minAnnualCompensationTarget: 0,
  targetCurrency: 'ZAR',
  sourceId: 'All',
  sortBy: 'match',
};

function makeDevProfile(overrides: Partial<CareerProfile> = {}): CareerProfile {
  return createBlankCareerProfile({
    id: 'qa-profile',
    label: 'QA Test Profile',
    countryCode: 'ZA',
    region: 'Western Cape',
    city: 'Cape Town',
    targetCountries: ['ZA', 'DE', 'GB', 'REMOTE_WORLDWIDE'],
    qualification: 'Advanced Diploma in IT',
    nqfOrFrameworkLevel: 'NQF Level 7',
    experienceLevel: 'graduate-entry',
    skills: ['TypeScript', 'React', 'C#', 'SQL'],
    languages: ['English'],
    targetRoles: ['Graduate Software Developer', 'Full-Stack Developer'],
    cvText: 'Advanced Diploma in IT (NQF Level 7). Skills: TypeScript, React, C#, SQL.',
    ...overrides,
  });
}

describe('HuntGrid Part O 10-scenario swarm & integration suite', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Scenario 1: Graduate entry-level search works with 0 AI keys and treats missing salary/closing neutrally', () => {
    const profile = makeDevProfile();
    const gradOpp = makeOpp({
      id: 'za-grad-1',
      title: '2027 ICT Graduate Programme & Bursary Track',
      category: 'Graduate Programme',
      experienceLevel: 'graduate-entry',
      compensation: {
        minAmount: null,
        maxAmount: null,
        currency: null,
        interval: null,
        rawText: null,
        isDisclosed: false,
      },
      closingAtIso: null,
    });

    const match = computeExplainableMatch(gradOpp, profile);
    expect(match.overallScore).toBeGreaterThanOrEqual(80);
    expect(match.neutralUnknownFields).toEqual(
      expect.arrayContaining(['compensation', 'closingDate'])
    );

    const ranked = filterAndRankOpportunities({
      opportunities: [gradOpp],
      filters: { ...DEFAULT_FILTERS, country: 'ZA', query: 'graduate' },
      profile,
    });
    expect(ranked).toHaveLength(1);
    expect(ranked[0].opportunity.id).toBe('za-grad-1');
  });

  it('Scenario 2: USD remote role from South Africa keeps original USD interval and filters cleanly', () => {
    const profile = makeDevProfile({ countryCode: 'ZA' });
    const usdRemote = makeOpp({
      id: 'usd-remote-1',
      title: 'Remote Junior React Contractor',
      countryCode: null,
      countryName: null,
      region: null,
      city: null,
      workMode: 'remote-worldwide',
      remoteEligibility: ['Worldwide', 'South Africa', 'EMEA'],
      compensation: {
        minAmount: 12,
        maxAmount: 18,
        currency: 'USD',
        interval: 'hourly',
        rawText: '$12 - $18/hr',
        isDisclosed: true,
      },
    });

    const rankedWorldwide = filterAndRankOpportunities({
      opportunities: [usdRemote],
      filters: { ...DEFAULT_FILTERS, country: 'REMOTE_WORLDWIDE', targetCurrency: 'ZAR' },
      profile,
    });
    expect(rankedWorldwide).toHaveLength(1);
    expect(rankedWorldwide[0].opportunity.compensation.currency).toBe('USD');
    expect(rankedWorldwide[0].opportunity.compensation.interval).toBe('hourly');

    const rankedFromZa = filterAndRankOpportunities({
      opportunities: [usdRemote],
      filters: { ...DEFAULT_FILTERS, country: 'ZA', minAnnualCompensationTarget: 300000, targetCurrency: 'ZAR' },
      profile,
    });
    expect(rankedFromZa).toHaveLength(1);
  });

  it('Scenario 3: Germany relocation & German query variations (Softwareentwickler / Werkstudent)', () => {
    const deConfig = getCountryConfig('DE');
    expect(deConfig).not.toBeNull();
    expect(deConfig?.divisionType).toBe('Bundesland');
    expect(deConfig?.divisions).toContain('Berlin');
    expect(deConfig?.workAuthorisation.visaRoutes.join(' ')).toMatch(/Blue Card|Chancenkarte/i);

    const expanded = expandMultilingualQueryTerms('Software Developer', ['DE']);
    expect(expanded).toContain('softwareentwickler');

    const extracted = extractDeterministicFilters('Junior Softwareentwickler in Berlin with visa sponsorship');
    expect(extracted.country).toBe('DE');
    expect(extracted.visaSponsorshipOnly).toBe(true);

    const germanOpp = makeOpp({
      id: 'de-arbeitnow-1',
      title: 'Werkstudent / Junior Softwareentwickler (m/w/d)',
      countryCode: 'DE',
      countryName: 'Germany',
      region: 'Berlin',
      city: 'Berlin',
      visaSponsorship: true,
      workMode: 'hybrid',
      remoteEligibility: ['Germany'],
      requiredSkills: ['TypeScript', 'React'],
    });

    const results = filterAndRankOpportunities({
      opportunities: [germanOpp],
      filters: { ...DEFAULT_FILTERS, country: 'DE', query: 'Software Developer', visaSponsorshipOnly: true },
      profile: makeDevProfile(),
    });
    expect(results).toHaveLength(1);
  });

  it('Scenario 4: Social / community posts are labeled unverified with scam/caution warnings', () => {
    const socialPost = makeOpp({
      id: 'social-fb-1',
      title: 'Urgent Admin Job — DM on WhatsApp +27000000000, registration fee required',
      description: 'Guaranteed job! Send registration fee and contact via WhatsApp or hr@gmail.com.',
      isUserSubmitted: true,
      provenance: {
        sourceId: 'user-submitted',
        sourceName: 'User Imported',
        sourceCategory: 'user-import',
        accessStatus: 'user-submitted',
        listingUrl: 'https://bit.ly/3fakejob',
        directApplyUrl: 'https://facebook.com/groups/example/posts/123',
        attributionLabel: 'User Submitted',
        attributionUrl: 'https://facebook.com/groups/example/posts/123',
        fetchedAtIso: new Date().toISOString(),
        postedAtIso: null,
        closingAtIso: null,
        rawExternalId: 'fb-123',
        dedupeKey: 'social-123',
        mergedFromSources: [],
      },
      trust: {
        tier: 'community-unverified',
        score: 55,
        signals: [],
        warnings: [],
        isSuspicious: false,
        requiresManualVerification: true,
        isSocialOrUnverifiedSource: true,
      },
    });

    const evaluated = evaluateLegitimacy(socialPost);
    expect(evaluated.isSocialOrUnverifiedSource).toBe(true);
    expect(evaluated.requiresManualVerification).toBe(true);
    expect(evaluated.isSuspicious).toBe(true);
    expect(evaluated.tier).toBe('flagged');
    expect(evaluated.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it('Scenario 5: Daily Hunt enforces once-per-day per-timezone idempotency, top-20 cap, and top-5 intelligence', async () => {
    const orchestrator = new HuntGridSwarmOrchestrator();
    const profile = makeDevProfile();
    const now = new Date('2026-12-23T08:00:00Z');
    const expectedKey = getLocalDateKey('Africa/Johannesburg', now);

    const manyOpps: Opportunity[] = Array.from({ length: 27 }, (_, idx) =>
      makeOpp({
        id: `live-opp-${idx + 1}`,
        title: `Software Developer #${idx + 1}`,
        provenance: {
          ...makeOpp().provenance,
          listingUrl: `https://boards.greenhouse.io/company${idx + 1}/jobs/${1000 + idx}`,
          directApplyUrl: `https://boards.greenhouse.io/company${idx + 1}/jobs/${1000 + idx}`,
          dedupeKey: `company-${idx + 1}::software-developer-${idx + 1}::ZA`,
        },
      })
    );

    const firstRun = await orchestrator.runDailyHunt({
      profile,
      config: { ...DEFAULT_DAILY_HUNT_CONFIG, briefingCap: 20, deepIntelligenceTopN: 5 },
      extraLiveOpportunities: manyOpps,
      now,
    });

    expect(firstRun.localDateKey).toBe(expectedKey);
    expect(firstRun.wasCachedForToday).toBe(false);
    expect(firstRun.mode).toBe('foreground-manual');
    expect(firstRun.stages).toHaveLength(10);
    expect(firstRun.curatedBriefingCount).toBe(20);
    expect(firstRun.overflowSearchCount).toBe(7);
    expect(firstRun.deepIntelligenceGeneratedCount).toBe(5);
    expect(firstRun.curatedItems[0]?.intelligence).not.toBeNull();
    expect(firstRun.curatedItems[5]?.intelligence).toBeNull();

    // Same calendar day should return cached briefing without re-running
    const secondRunSameDay = await orchestrator.runDailyHunt({
      profile,
      config: { ...DEFAULT_DAILY_HUNT_CONFIG, briefingCap: 20, deepIntelligenceTopN: 5 },
      existingRunForToday: firstRun,
      now: new Date('2026-12-23T15:00:00Z'),
    });
    expect(secondRunSameDay.wasCachedForToday).toBe(true);
    expect(secondRunSameDay.runId).toBe(firstRun.runId);
  });

  it('Scenario 6: ATS detection & Application Intelligence strictly separate Confirmed, Reported, and Unknown evidence', () => {
    expect(detectAtsFromUrl('https://company.wd3.myworkdayjobs.com/en-US/Careers/job/1').vendor).toBe('Workday');
    expect(detectAtsFromUrl('https://boards.greenhouse.io/gitlab/jobs/123').vendor).toBe('Greenhouse');
    expect(detectAtsFromUrl('https://jobs.lever.co/palantir/abc').vendor).toBe('Lever');
    expect(detectAtsFromUrl('https://jobs.ashbyhq.com/linear/xyz').vendor).toBe('Ashby');
    expect(detectAtsFromUrl('https://acme.taleo.net/careersection/jobdetail.ftl').vendor).toBe('Taleo');
    expect(detectAtsFromUrl('https://jobs.smartrecruiters.com/Bosch/123').vendor).toBe('SmartRecruiters');
    expect(detectAtsFromUrl('https://careers.icims.com/jobs/123').vendor).toBe('iCIMS');
    expect(detectAtsFromUrl('https://apply.workable.com/acme/j/123').vendor).toBe('Workable');
    expect(detectAtsFromUrl('https://www.mcidirecthire.com/bank/job/1').vendor).toBe('MCIDirectHire');

    const opp = makeOpp({
      closingAtIso: null,
      visaSponsorship: null,
      provenance: {
        ...makeOpp().provenance,
        listingUrl: 'https://company.wd3.myworkdayjobs.com/Careers/job/Dev-1',
        directApplyUrl: 'https://company.wd3.myworkdayjobs.com/Careers/job/Dev-1',
      },
    });
    const intel = buildApplicationIntelligence(opp, makeDevProfile());
    expect(intel.ats.vendor).toBe('Workday');
    expect(intel.confirmedFacts.every((f) => f.evidenceLevel === 'confirmed-vacancy' || f.evidenceLevel === 'confirmed-employer')).toBe(true);
    expect(intel.reportedPatterns.some((r) => r.evidenceLevel === 'reported-inferred')).toBe(true);
    expect(intel.unknowns.some((u) => /never invents stages/i.test(u))).toBe(true);
    expect(intel.unknowns.some((u) => /closing date/i.test(u))).toBe(true);
    expect(intel.complianceAndSafetyNotes.some((n) => /NEVER auto-submits/i.test(n))).toBe(true);
  });

  it('Scenario 7: Multi-provider BYOK routing, budget cap enforcement, and no silent model switching on failure', async () => {
    const state = createDefaultAiControlCenterState();
    state.keys.openai.apiKey = 'sk-openai-mock-key-1234';
    state.keys.openrouter.apiKey = 'sk-or-mock-key-5678';
    state.assignments['search-intent'] = {
      role: 'search-intent',
      provider: 'openai',
      model: 'gpt-4o-mini',
      enabled: true,
    };
    state.assignments['cover-letter'] = {
      role: 'cover-letter',
      provider: 'openrouter',
      model: 'anthropic/claude-3.5-sonnet',
      enabled: true,
    };
    state.budget.maxCallsPerSession = 2;

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.openai.com')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    country: 'DE',
                    category: 'Job',
                    workMode: 'hybrid',
                    visaSponsorshipOnly: true,
                    query: 'react',
                    summary: 'Filtered Germany React visa roles.',
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('openrouter.ai')) {
        return new Response('Upstream error', { status: 500 });
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    // Call 1: OpenAI succeeds
    const searchRes = await runSearchIntentTask({
      prompt: 'React developer jobs in Germany with visa sponsorship',
      state,
    });
    expect(searchRes.mode).toBe('live-byok');
    expect(searchRes.providerUsed).toBe('openai');
    expect(searchRes.data.appliedFilters.country).toBe('DE');
    expect(searchRes.updatedState.budget.callsUsedThisSession).toBe(1);

    // Call 2: OpenRouter fails -> falls back to local-deterministic with explicit notice (does NOT silently switch to OpenAI!)
    const opp = makeOpp();
    const profile = makeDevProfile();
    const coverFailRes = await runCoverLetterTask({
      opportunity: opp,
      profile,
      state: searchRes.updatedState,
    });
    expect(coverFailRes.mode).toBe('local-deterministic');
    expect(coverFailRes.status).toBe('fallback');
    expect(coverFailRes.notification).toMatch(/Did not switch paid models automatically/i);

    // Call 3: Hit call budget cap (maxCallsPerSession = 1 after forcing callsUsed = 2)
    const exhaustedState = {
      ...coverFailRes.updatedState,
      budget: { ...coverFailRes.updatedState.budget, callsUsedThisSession: 2 },
    };
    const blockedRes = await runSearchIntentTask({
      prompt: 'ZA bursary',
      state: exhaustedState,
    });
    expect(blockedRes.status).toBe('budget-blocked');
    expect(blockedRes.mode).toBe('local-deterministic');
    expect(blockedRes.notification).toMatch(/budget reached/i);
    // Ensure fetch was NOT called when budget-blocked
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('Scenario 8: Missing AI credentials still executes all 5 AI tasks gracefully in local deterministic mode', async () => {
    const emptyState = createDefaultAiControlCenterState();
    const opp = makeOpp();
    const profile = makeDevProfile();
    const match = computeExplainableMatch(opp, profile);
    const report = buildApplicationIntelligence(opp, profile);

    const r1 = await runSearchIntentTask({ prompt: 'Remote ZA bursaries', state: emptyState });
    const r2 = await runQueryExpansionTask({
      baseQuery: 'Software Developer',
      targetCountries: ['DE'],
      profile,
      state: emptyState,
    });
    const r3 = await runCvMatchExplanationTask({ opportunity: opp, profile, match, state: emptyState });
    const r4 = await runApplicationIntelligenceSummaryTask({ opportunity: opp, report, state: emptyState });
    const r5 = await runCoverLetterTask({ opportunity: opp, profile, match, state: emptyState });

    for (const res of [r1, r2, r3, r4, r5]) {
      expect(res.status).toBe('missing-key');
      expect(res.mode).toBe('local-deterministic');
    }
    expect(r1.data.appliedFilters.country).toBe('ZA');
    expect(r2.data).toContain('softwareentwickler');
    expect(r5.data).toContain(opp.organization);
  });

  it('Scenario 9: Source outage isolation returns healthy API results and zero fabricated mock listings', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('remotive.com')) {
        return new Response('Rate limited', { status: 429 });
      }
      if (url.includes('arbeitnow.com')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                slug: 'berlin-react-dev-1',
                company_name: 'Berlin Engineering GmbH',
                title: 'Junior React TypeScript Developer',
                description: '<p>Build web apps in Berlin with visa sponsorship.</p>',
                remote: false,
                url: 'https://www.arbeitnow.com/jobs/companies/berlin-eng/berlin-react-dev-1',
                tags: ['React', 'TypeScript'],
                job_types: ['Full-time'],
                location: 'Berlin, Germany',
                created_at: Math.floor(Date.now() / 1000) - 86400,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error('Simulated CORS / network outage');
    });

    const result = await fetchAllLiveSources({
      query: 'react',
      targetCountries: ['DE', 'ZA'],
      includeAtsBoards: false,
      includeUnreliableCorsApis: false,
      timeoutMs: 3000,
    });

    expect(result.opportunities).toHaveLength(1);
    expect(result.opportunities[0].provenance.sourceId).toBe('arbeitnow');
    expect(result.opportunities[0].countryCode).toBe('DE');

    const remotiveHealth = result.sourceHealth.find((h) => h.sourceId === 'remotive');
    expect(remotiveHealth?.status).toBe('failed');
    expect(remotiveHealth?.itemCount).toBe(0);

    const adzunaHealth = result.sourceHealth.find((h) => h.sourceId === 'adzuna');
    expect(adzunaHealth?.status).toBe('awaiting-credentials');

    const linkedinHealth = result.sourceHealth.find((h) => h.sourceId === 'linkedin');
    expect(linkedinHealth?.status).toBe('restricted-link-only');
    expect(linkedinHealth?.itemCount).toBe(0);
  });

  it('Scenario 10: Cross-source duplicate collapsing and expired/stale opportunity exclusion', async () => {
    const dup1 = makeOpp({
      id: 'dup-remotive',
      provenance: {
        ...makeOpp().provenance,
        sourceId: 'remotive',
        sourceName: 'Remotive',
        listingUrl: 'https://remotive.com/remote-jobs/dev-1',
        dedupeKey: 'acme-corp::typescript-dev::ZA',
      },
      trust: {
        tier: 'reputable-board',
        score: 80,
        signals: [],
        warnings: [],
        isSuspicious: false,
        requiresManualVerification: false,
        isSocialOrUnverifiedSource: false,
      },
    });
    const dup2 = makeOpp({
      id: 'dup-greenhouse',
      closingAtIso: '2027-03-01T00:00:00Z',
      provenance: {
        ...makeOpp().provenance,
        sourceId: 'greenhouse-public',
        sourceName: 'Greenhouse',
        listingUrl: 'https://boards.greenhouse.io/acme/jobs/999',
        dedupeKey: 'acme-corp::typescript-dev::ZA',
      },
      trust: {
        tier: 'employer-ats',
        score: 92,
        signals: ['Direct ATS'],
        warnings: [],
        isSuspicious: false,
        requiresManualVerification: false,
        isSocialOrUnverifiedSource: false,
      },
    });

    const deduped = deduplicateOpportunities([dup1, dup2]);
    expect(deduped.stats.inputCount).toBe(2);
    expect(deduped.stats.uniqueCount).toBe(1);
    expect(deduped.stats.duplicatesMerged).toBe(1);
    expect(deduped.opportunities[0].id).toBe('dup-greenhouse');
    expect(deduped.opportunities[0].provenance.mergedFromSources).toHaveLength(1);
    expect(deduped.opportunities[0].provenance.mergedFromSources[0].sourceId).toBe('remotive');

    const now = new Date('2026-12-23T12:00:00Z');
    const expiredOpp = makeOpp({
      id: 'expired-1',
      closingAtIso: '2026-12-01T00:00:00Z',
      provenance: { ...makeOpp().provenance, dedupeKey: 'expired-1', listingUrl: 'https://boards.greenhouse.io/a/jobs/1' },
    });
    const staleOpp = makeOpp({
      id: 'stale-1',
      postedAtIso: '2026-10-01T00:00:00Z',
      closingAtIso: null,
      provenance: { ...makeOpp().provenance, dedupeKey: 'stale-1', listingUrl: 'https://boards.greenhouse.io/a/jobs/2' },
    });
    const activeOpp = makeOpp({
      id: 'active-1',
      postedAtIso: '2026-12-22T00:00:00Z',
      closingAtIso: '2027-01-15T00:00:00Z',
      provenance: { ...makeOpp().provenance, dedupeKey: 'active-1', listingUrl: 'https://boards.greenhouse.io/a/jobs/3' },
    });

    const audited = applyFreshnessAudit([expiredOpp, staleOpp, activeOpp], now);
    expect(audited.opportunities.find((o) => o.id === 'expired-1')?.listingStatus).toBe('expired');
    expect(audited.opportunities.find((o) => o.id === 'stale-1')?.listingStatus).toBe('stale');
    expect(audited.opportunities.find((o) => o.id === 'active-1')?.listingStatus).toBe('new');

    const orchestrator = new HuntGridSwarmOrchestrator();
    const run = await orchestrator.runDailyHunt({
      profile: makeDevProfile(),
      config: DEFAULT_DAILY_HUNT_CONFIG,
      extraLiveOpportunities: [expiredOpp, staleOpp, activeOpp],
      now,
    });
    expect(run.filteredExpiredOrRemoved).toBe(2);
    expect(run.curatedBriefingCount).toBe(1);
    expect(run.curatedItems[0].opportunity.id).toBe('active-1');

    // Also verify applyLegitimacyAudit preserves clean trust
    const auditedTrust = applyLegitimacyAudit([activeOpp]);
    expect(auditedTrust[0].trust.isSuspicious).toBe(false);
  });
});
