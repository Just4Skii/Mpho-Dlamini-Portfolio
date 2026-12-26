// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createBlankCareerProfile, DEFAULT_FILTER_STATE } from '../data/demoFixtures';
import { runAiCvRewriteTask, runCoverLetterTask } from '../services/byokRouter';
import { formatJobs } from '../services/cvDocx';
import { createDefaultAiControlCenterState } from '../services/storage';
import { decodeHtmlEntities, normalizeLocationAndWorkMode } from '../shared/huntEngine.mjs';
import {
  DEFAULT_DAILY_HUNT_CONFIG,
  filterAndRankOpportunities,
  HuntGridSwarmOrchestrator,
} from '../swarm/orchestrator';
import type { Opportunity } from '../types';

function makeOpp(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: 'qa-reg-1',
    title: 'Sample Role',
    organization: 'Sample Org',
    organizationLogoUrl: null,
    category: 'Job',
    countryCode: 'ZA',
    countryName: 'South Africa',
    region: 'GP',
    city: 'Johannesburg',
    workMode: 'onsite',
    remoteEligibility: ['South Africa'],
    experienceLevel: 'junior-1-2',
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
    listingStatus: 'active',
    description: 'General description.',
    highlights: [],
    requiredSkills: [],
    qualifications: [],
    languages: ['English'],
    provenance: {
      sourceId: 'smartrecruiters-public-boards',
      sourceName: 'SmartRecruiters',
      sourceCategory: 'employer-ats',
      accessStatus: 'live-ats-board',
      listingUrl: 'https://example.com/job/1',
      directApplyUrl: 'https://example.com/job/1',
      attributionLabel: 'SmartRecruiters',
      attributionUrl: 'https://example.com/job/1',
      fetchedAtIso: new Date().toISOString(),
      postedAtIso: new Date().toISOString(),
      closingAtIso: null,
      rawExternalId: '1',
      dedupeKey: 'sample-org::sample-role::ZA',
      mergedFromSources: [],
    },
    trust: {
      tier: 'employer-ats',
      score: 90,
      signals: [],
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

describe('Live QA Stress-Test Regressions (H2, H4, H5, H6, H7, M1)', () => {
  it('H2: produces clean Unicode punctuation with zero mojibake in local AI drafts & HTML decoding', async () => {
    const profile = createBlankCareerProfile({ fullName: 'Alex Sample' });
    const state = createDefaultAiControlCenterState();

    const bullets = await runAiCvRewriteTask({
      mode: 'write-for-me',
      fieldType: 'work',
      currentText: '',
      contextTitle: 'Cashier',
      contextOrganization: 'Sample Store',
      profile,
      state,
    });
    expect(bullets.data).toContain('• ');
    expect(bullets.data).not.toMatch(/â€|Â€/);

    const shorter = await runAiCvRewriteTask({
      mode: 'shorter',
      fieldType: 'work',
      currentText: bullets.data,
      profile,
      state,
    });
    expect(shorter.data.length).toBeLessThan(bullets.data.length);

    const cover = await runCoverLetterTask({
      opportunity: makeOpp({ workMode: 'remote-country', countryName: 'United States' }),
      profile,
      state,
    });
    expect(cover.data).not.toMatch(/â€|remote-country/);
    expect(decodeHtmlEntities('We\u00e2\u20ac\u2122re hiring \u00e2\u20ac\u201d join us!')).toBe(
      'We’re hiring — join us!'
    );
  });

  it('H4: Daily Picks strictly excludes unselected countries (e.g. Germany when only ZA/GB/Worldwide selected)', async () => {
    const orchestrator = new HuntGridSwarmOrchestrator();
    const zaOpp = makeOpp({ id: 'za-1', countryCode: 'ZA', countryName: 'South Africa' });
    const gbOpp = makeOpp({
      id: 'gb-1',
      title: 'Customer Advisor',
      organization: 'UK Co',
      countryCode: 'GB',
      countryName: 'United Kingdom',
      remoteEligibility: ['United Kingdom'],
      provenance: {
        ...makeOpp().provenance,
        listingUrl: 'https://example.com/job/2',
        directApplyUrl: 'https://example.com/job/2',
        dedupeKey: 'uk-co::advisor::GB',
      },
    });
    const deOpp = makeOpp({
      id: 'de-1',
      title: 'Trainingsentwickler (m/w/d)',
      organization: 'Flix',
      countryCode: 'DE',
      countryName: 'Germany',
      remoteEligibility: ['Germany'],
      provenance: {
        ...makeOpp().provenance,
        listingUrl: 'https://example.com/job/3',
        directApplyUrl: 'https://example.com/job/3',
        dedupeKey: 'flix::trainingsentwickler::DE',
      },
    });

    const run = await orchestrator.runDailyHunt({
      profile: createBlankCareerProfile(),
      config: {
        ...DEFAULT_DAILY_HUNT_CONFIG,
        targetCountries: ['ZA', 'GB', 'REMOTE_WORLDWIDE'],
      },
      extraLiveOpportunities: [zaOpp, gbOpp, deOpp],
      forceRefresh: true,
    });

    const ids = run.curatedItems.map((i) => i.opportunity.id);
    expect(ids).toContain('za-1');
    expect(ids).toContain('gb-1');
    expect(ids).not.toContain('de-1');
  });

  it('H5 & H7: SA-only remote-country jobs never leak into DE/GB/US and Gauteng matches Johannesburg/Centurion GP', () => {
    const saOnlyMercor = makeOpp({
      id: 'mercor-za',
      title: 'Bilingual Analyst',
      countryCode: 'ZA',
      countryName: 'South Africa',
      workMode: 'remote-country',
      remoteEligibility: ['South Africa', 'UK', 'US', 'Germany'],
    });
    const jhbBank = makeOpp({
      id: 'sb-jhb',
      title: 'Branch Consultant',
      countryCode: 'ZA',
      countryName: 'South Africa',
      region: 'GP',
      city: 'Johannesburg',
    });
    const centurionIns = makeOpp({
      id: 'out-centurion',
      title: 'Claims Advisor',
      countryCode: 'ZA',
      countryName: 'South Africa',
      region: 'GP',
      city: 'Centurion',
    });
    const profile = createBlankCareerProfile();

    expect(
      filterAndRankOpportunities({
        opportunities: [saOnlyMercor],
        filters: { ...DEFAULT_FILTER_STATE, country: 'GB' },
        profile,
      })
    ).toHaveLength(0);

    expect(
      filterAndRankOpportunities({
        opportunities: [jhbBank, centurionIns],
        filters: { ...DEFAULT_FILTER_STATE, country: 'ZA', region: 'Gauteng' },
        profile,
      }).map((r) => r.opportunity.id)
    ).toEqual(['sb-jhb', 'out-centurion']);
  });

  it('H6: never mislabels on-site or country/timezone-locked roles as remote-worldwide', () => {
    const code4ai = normalizeLocationAndWorkMode({
      rawLocation: 'Worldwide',
      isRemoteFlag: true,
      description: 'This position is open exclusively to candidates residing in Canada, the USA, the UK, and Australia.',
    });
    expect(code4ai.workMode).not.toBe('remote-worldwide');

    const flagTheory = normalizeLocationAndWorkMode({
      rawLocation: 'Worldwide',
      isRemoteFlag: true,
      description: 'Candidates must work within a European timezone (UTC to UTC+3).',
    });
    expect(flagTheory.workMode).not.toBe('remote-worldwide');

    const nestack = normalizeLocationAndWorkMode({
      rawLocation: '',
      isRemoteFlag: true,
      description: 'On-site, 6-month internship. Location: Hyderabad, Telangana, India. In-person interviews are required.',
    });
    expect(nestack.workMode).toBe('onsite');
  });

  it('M1: replaces existing end date with Present when Current role is checked', () => {
    const out = formatJobs([
      {
        title: 'Cashier',
        employer: 'Sample Store',
        dates: 'Jan 2024 – Dec 2025',
        current: true,
        duties: 'Handled POS checkout.',
      },
    ]);
    expect(out).toContain('(Jan 2024 – Present)');
    expect(out).not.toContain('Dec 2025 – Present');
  });
});
