// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  computeExplainableMatch,
  detectLocationFromText,
  extractSkillsFromSignals,
  normalizeLocationAndWorkMode,
} from '../shared/huntEngine.mjs';
import { filterAndRankOpportunities } from '../swarm/orchestrator';
import { extractStructuredCvFields, extractPdfLinesFromItems } from '../services/cvParser';
import {
  DEFAULT_EXCHANGE_RATES,
  formatCompensationWithConversion,
  refreshLiveExchangeRates,
} from '../services/currency';
import {
  DEFAULT_FILTER_STATE,
  createBlankCareerProfile,
} from '../data/demoFixtures';
import { createDefaultAiControlCenterState } from '../services/storage';
import { OpportunityDossierBody } from '../components/OpportunityDossierBody';
import type { Opportunity } from '../types';

function makeOpp(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: 'opp-bug-test',
    title: 'Software Engineer',
    organization: 'TestCo',
    organizationLogoUrl: null,
    category: 'Job',
    countryCode: 'ZA',
    countryName: 'South Africa',
    region: 'Gauteng',
    city: 'Johannesburg',
    workMode: 'onsite',
    remoteEligibility: ['South Africa'],
    experienceLevel: 'junior-1-2',
    disabilityFriendly: null,
    visaSponsorship: null,
    compensation: {
      minAmount: 1000,
      maxAmount: 2000,
      currency: 'USD',
      interval: 'monthly',
      rawText: '$1,000 - $2,000/mo',
      isDisclosed: true,
    },
    postedAtIso: new Date().toISOString(),
    closingAtIso: null,
    postedDaysAgo: 1,
    listingStatus: 'active',
    description: 'General role description.',
    highlights: [],
    requiredSkills: [],
    qualifications: [],
    languages: ['English'],
    provenance: {
      sourceId: 'remotive',
      sourceName: 'Remotive',
      sourceCategory: 'global-remote-api',
      accessStatus: 'live-api',
      listingUrl: 'https://example.com/jobs/1',
      directApplyUrl: 'https://example.com/jobs/1',
      attributionLabel: 'Remotive',
      attributionUrl: 'https://example.com/jobs/1',
      fetchedAtIso: new Date().toISOString(),
      postedAtIso: new Date().toISOString(),
      closingAtIso: null,
      rawExternalId: '1',
      dedupeKey: 'testco::software-engineer::ZA',
      mergedFromSources: [],
    },
    trust: {
      tier: 'reputable-board',
      score: 85,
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

describe('1. Whole-skill matching with explicit aliases (computeExplainableMatch)', () => {
  it('does not confuse Java with JavaScript, Django with Go, SQL with NoSQL, or React with React Native', () => {
    const profile = createBlankCareerProfile({
      skills: ['Java', 'Django', 'NoSQL', 'React Native'],
      cvText: 'Experienced in Java, Django, NoSQL, and React Native.',
    });
    const opp = makeOpp({
      requiredSkills: ['JavaScript', 'Go', 'SQL', 'React'],
      description: 'Looking for JavaScript, Go, SQL, and React.',
    });

    const match = computeExplainableMatch(opp, profile);
    expect(match.matchedSkills).toEqual([]);
    expect(match.missingOrUnlistedSkills).toEqual(['JavaScript', 'Go', 'SQL', 'React']);
  });

  it('matches explicit aliases and special-character skills (JS=JavaScript, C++, C#, .NET)', () => {
    const profile = createBlankCareerProfile({
      skills: ['JS', 'C++', 'C#', '.NET'],
      cvText: 'Built services in JS, C++, C#, and .NET.',
    });
    const opp = makeOpp({
      requiredSkills: ['JavaScript', 'C++', 'C#', '.NET'],
      description: 'Requires JavaScript, C++, C#, and .NET.',
    });

    const match = computeExplainableMatch(opp, profile);
    expect(match.matchedSkills).toEqual(['JavaScript', 'C++', 'C#', '.NET']);
  });

  it('uses whole-skill matching on listing text when requiredSkills is empty', () => {
    const profile = createBlankCareerProfile({
      skills: ['Java', 'Go', 'SQL'],
    });
    const opp = makeOpp({
      requiredSkills: [],
      title: 'Frontend JavaScript & NoSQL Engineer',
      description: 'Help us go to market using JavaScript and NoSQL databases.',
    });

    const match = computeExplainableMatch(opp, profile);
    expect(match.matchedSkills).toEqual([]);
  });
});

describe('2. Skill extraction technical context (extractSkillsFromSignals)', () => {
  it('does not tag "go to market" or "react quickly" as Go or React', () => {
    const skills = extractSkillsFromSignals(
      'Operations Coordinator',
      'Lead our go to market launch and react quickly to customer escalations.'
    );
    expect(skills).not.toContain('Go');
    expect(skills).not.toContain('React');
  });

  it('still extracts Golang and Go developer cleanly', () => {
    const s1 = extractSkillsFromSignals('Backend Engineer', 'We build microservices in Golang.');
    const s2 = extractSkillsFromSignals('Go Developer', 'Experience as a Go developer building APIs.');
    expect(s1.some((s: string) => s === 'Go' || s === 'Golang')).toBe(true);
    expect(s2.some((s: string) => s === 'Go' || s === 'Golang')).toBe(true);
  });
});

describe('3. Location priority over ambiguous city names', () => {
  it('classes London, Ontario as CA and Cambridge, MA as US, while plain London and Cambridge stay GB', () => {
    expect(detectLocationFromText('London, Ontario').countryCode).toBe('CA');
    expect(detectLocationFromText('Cambridge, MA').countryCode).toBe('US');
    expect(detectLocationFromText('London').countryCode).toBe('GB');
    expect(detectLocationFromText('Cambridge').countryCode).toBe('GB');

    const ontarioNorm = normalizeLocationAndWorkMode({
      rawLocation: 'London, Ontario',
      isRemoteFlag: false,
    });
    expect(ontarioNorm.countryCode).toBe('CA');

    const cambridgeMaNorm = normalizeLocationAndWorkMode({
      rawLocation: 'Cambridge, MA',
      isRemoteFlag: false,
    });
    expect(cambridgeMaNorm.countryCode).toBe('US');
  });
});

describe('4. Search word-start and all-words matching (filterAndRankOpportunities)', () => {
  it('does not match mid-word substrings like "ata" in "Data Analyst"', () => {
    const opp = makeOpp({ title: 'Data Analyst', description: 'Analyse sales data.' });
    const profile = createBlankCareerProfile();
    const res = filterAndRankOpportunities({
      opportunities: [opp],
      filters: { ...DEFAULT_FILTER_STATE, query: 'ata' },
      profile,
    });
    expect(res).toHaveLength(0);
  });

  it('requires every word the user typed in any order at word starts, with synonyms as alternatives', () => {
    const seniorDev = makeOpp({
      id: 'senior',
      title: 'Senior Developer',
      description: 'Build backend services.',
    });
    const juniorDev = makeOpp({
      id: 'junior',
      title: 'Junior Software Developer',
      description: 'Entry role for a developer.',
    });
    const germanDev = makeOpp({
      id: 'de-dev',
      countryCode: 'DE',
      countryName: 'Germany',
      title: 'Softwareentwickler (m/w/d)',
      description: 'Backend Entwicklung in Berlin.',
    });
    const profile = createBlankCareerProfile();

    const juniorMatches = filterAndRankOpportunities({
      opportunities: [seniorDev, juniorDev],
      filters: { ...DEFAULT_FILTER_STATE, query: 'developer junior' },
      profile,
    });
    expect(juniorMatches.map((r) => r.opportunity.id)).toEqual(['junior']);

    const germanMatches = filterAndRankOpportunities({
      opportunities: [germanDev],
      filters: { ...DEFAULT_FILTER_STATE, country: 'DE', query: 'Software Developer' },
      profile,
    });
    expect(germanMatches.map((r) => r.opportunity.id)).toEqual(['de-dev']);
  });

  it('matches everyday plurals, hyphenated terms, and punctuation while keeping word-start matching strict', () => {
    const bursary = makeOpp({
      id: 'za-bursary',
      category: 'Bursary',
      title: '2026 Undergraduate Bursary Programme',
      description: 'University funding for South African students.',
    });
    const nurse = makeOpp({
      id: 'za-nurse',
      category: 'Job',
      title: 'Registered Nurse',
      workMode: 'remote-country',
      description: 'Telehealth nurse supporting clinics.',
    });
    const fullStack = makeOpp({
      id: 'fs-role',
      title: 'Full Stack Developer',
      description: 'Build web apps.',
    });
    const profile = createBlankCareerProfile();

    expect(
      filterAndRankOpportunities({
        opportunities: [bursary, nurse],
        filters: { ...DEFAULT_FILTER_STATE, query: 'bursaries' },
        profile,
      }).map((r) => r.opportunity.id)
    ).toEqual(['za-bursary']);

    expect(
      filterAndRankOpportunities({
        opportunities: [bursary, nurse],
        filters: { ...DEFAULT_FILTER_STATE, query: 'remote nurses' },
        profile,
      }).map((r) => r.opportunity.id)
    ).toEqual(['za-nurse']);

    expect(
      filterAndRankOpportunities({
        opportunities: [fullStack],
        filters: { ...DEFAULT_FILTER_STATE, query: 'full-stack,' },
        profile,
      }).map((r) => r.opportunity.id)
    ).toEqual(['fs-role']);
  });

  it('matches country aliases (UK, USA, Europe, South Africa) without conflating plain Worldwide', () => {
    const ukRemote = makeOpp({
      id: 'uk-remote',
      countryCode: null,
      countryName: null,
      workMode: 'remote-country',
      remoteEligibility: ['UK'],
    });
    const usaRemote = makeOpp({
      id: 'usa-remote',
      countryCode: null,
      countryName: null,
      workMode: 'remote-country',
      remoteEligibility: ['USA'],
    });
    const worldwide = makeOpp({
      id: 'global-remote',
      countryCode: null,
      countryName: null,
      workMode: 'remote-worldwide',
      remoteEligibility: ['Worldwide'],
    });
    const profile = createBlankCareerProfile();

    expect(
      filterAndRankOpportunities({
        opportunities: [ukRemote, usaRemote, worldwide],
        filters: { ...DEFAULT_FILTER_STATE, country: 'GB' },
        profile,
      }).map((r) => r.opportunity.id)
    ).toEqual(['uk-remote']);

    expect(
      filterAndRankOpportunities({
        opportunities: [ukRemote, usaRemote, worldwide],
        filters: { ...DEFAULT_FILTER_STATE, country: 'US' },
        profile,
      }).map((r) => r.opportunity.id)
    ).toEqual(['usa-remote']);
  });
});

describe('5. Exchange rates live refresh, caching, and offline fallback', () => {
  it('fetches live Frankfurter ECB rates, caches them, and falls back offline with rate date', async () => {
    window.localStorage.clear();
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          base: 'ZAR',
          date: '2026-12-26',
          rates: {
            USD: 0.055,
            GBP: 0.043,
            EUR: 0.051,
            CAD: 0.077,
            AUD: 0.085,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const live = await refreshLiveExchangeRates(mockFetch as unknown as typeof fetch);
    expect(live.rateTimestampIso).toContain('2026-12-26');
    expect(live.zarPerUnit.USD).toBeCloseTo(1 / 0.055, 2);

    const formatted = formatCompensationWithConversion(
      {
        minAmount: 1000,
        maxAmount: 1000,
        currency: 'USD',
        interval: 'monthly',
        rawText: '$1,000/mo',
        isDisclosed: true,
      },
      'ZAR',
      live
    );
    expect(formatted.disclaimer).toContain('2026-12-26');

    // Offline fallback returns DEFAULT_EXCHANGE_RATES cleanly
    window.localStorage.clear();
    const failingFetch = vi.fn().mockRejectedValue(new Error('offline'));
    const fallback = await refreshLiveExchangeRates(failingFetch as unknown as typeof fetch);
    expect(fallback.rateTimestampIso).toBe(DEFAULT_EXCHANGE_RATES.rateTimestampIso);
  });
});

describe('6. Match score hidden in OpportunityDossierBody when no CV is configured', () => {
  it('hides percentage score and prompts user to add a CV in Preparation tab', () => {
    const opp = makeOpp({ title: 'Junior Administrator' });
    const blankProfile = createBlankCareerProfile({ label: 'General Career' });

    render(
      createElement(OpportunityDossierBody, {
        opportunity: opp,
        profile: blankProfile,
        targetCurrency: 'ZAR',
        aiState: createDefaultAiControlCenterState(),
        onUpdateAiState: () => {},
        onUpsertTracked: () => {},
      })
    );

    fireEvent.click(screen.getByRole('tab', { name: /3\. Your Preparation/i }));
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/\d+%\s*(?:cv\s+)?match/i);
    expect(text).toMatch(/upload a cv|add your cv|add a cv/i);
  });
});

describe('7. CV parsing accuracy (negations, everyday words, specific skills, summary, two-column PDF)', () => {
  it('skips negated skills like "No experience with Python or AWS"', () => {
    const extracted = extractStructuredCvFields(
      'Developer CV\nSkills: TypeScript, Django.\nNote: No experience with Python or AWS yet.'
    );
    expect(extracted.skills).toContain('TypeScript');
    expect(extracted.skills).toContain('Django');
    expect(extracted.skills).not.toContain('Python');
    expect(extracted.skills).not.toContain('AWS');
  });

  it('does not turn everyday nurse phrases into Go or React, and keeps specific clinical & trade skills', () => {
    const nurse = extractStructuredCvFields(
      'Registered Nurse\nI go to work early every shift and react quickly during emergencies.\nSkills: Wound care, infection control, patient care.'
    );
    expect(nurse.skills).not.toContain('Go');
    expect(nurse.skills).not.toContain('React');
    expect(nurse.skills).toContain('Wound Care');
    expect(nurse.skills).toContain('Infection Control');

    const electrician = extractStructuredCvFields(
      'Qualified Electrician\nSpecialising in Solar PV installations and electrical maintenance.'
    );
    expect(electrician.skills).toContain('Solar PV');
  });

  it('does not read a school leaver summary sentence as a qualification', () => {
    const leaver = extractStructuredCvFields(
      'Summary\nI am a motivated school leaver with Matric who is eager to learn and grow in retail or administration.\n\nEducation\nNational Senior Certificate (Matric) — 2025'
    );
    expect(leaver.qualifications.some((q) => /motivated school leaver/i.test(q))).toBe(false);
    expect(leaver.qualifications.some((q) => /National Senior Certificate/i.test(q))).toBe(true);
  });

  it('keeps two-column PDF text separate so column-2 email does not merge into column-1 degree', () => {
    const lines = extractPdfLinesFromItems([
      // Left column (x ~ 40)
      { str: 'Education', transform: [1, 0, 0, 1, 40, 700], hasEOL: true },
      { str: 'BSc Computer Science', transform: [1, 0, 0, 1, 40, 680], hasEOL: true },
      // Right column (x ~ 340) on same Y coordinates
      { str: 'Contact', transform: [1, 0, 0, 1, 340, 700], hasEOL: true },
      { str: 'alex@example.com', transform: [1, 0, 0, 1, 340, 680], hasEOL: true },
    ]);
    expect(lines.some((l) => l.includes('BSc Computer Science') && l.includes('alex@example.com'))).toBe(false);
    expect(lines).toContain('BSc Computer Science');
    expect(lines).toContain('alex@example.com');
  });
});
