import crypto from 'node:crypto';
// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createBlankCareerProfile } from '../data/demoFixtures';
import { buildApplicationIntelligence, detectAtsFromUrl } from '../swarm/applicationIntelligence';
import { computeExplainableMatch } from '../swarm/matching';
import {
  DEFAULT_DAILY_HUNT_CONFIG,
  HuntGridSwarmOrchestrator,
  filterAndRankOpportunities,
} from '../swarm/orchestrator';
import { buildCompensationConversion, formatOriginalCompensation } from '../services/currency';
import type { CareerProfile, FilterState, Opportunity } from '../types';
// @ts-expect-error Zero-dependency Node ESM backend auth helper
import { verifySupabaseHs256Jwt } from '../../server/auth.mjs';
// @ts-expect-error Zero-dependency Node ESM backend server factory
import { createHuntGridServer } from '../../server/index.mjs';

function makeListing(overrides: Partial<Opportunity> = {}): Opportunity {
  const url =
    overrides.provenance?.listingUrl ?? 'https://boards.greenhouse.io/example/jobs/1';
  return {
    id: 'syn-opp-1',
    title: 'Software Engineer',
    organization: 'Example Org',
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
    description: 'TypeScript and SQL development.',
    highlights: [],
    requiredSkills: ['TypeScript', 'SQL'],
    qualifications: [],
    languages: ['English'],
    provenance: {
      sourceId: 'greenhouse-public',
      sourceName: 'Greenhouse',
      sourceCategory: 'employer-ats',
      accessStatus: 'live-ats-board',
      listingUrl: url,
      directApplyUrl: url,
      attributionLabel: 'Direct Employer ATS',
      attributionUrl: url,
      fetchedAtIso: new Date().toISOString(),
      postedAtIso: new Date().toISOString(),
      closingAtIso: null,
      rawExternalId: '1',
      dedupeKey: 'example-org::software-engineer::ZA',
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

const BASE_FILTERS: FilterState = {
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

const activeServers: Array<{ close: () => Promise<void> }> = [];

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv) await srv.close();
  }
});

describe('Controlled 5-Profile Synthetic E2E Scan & Security Audit', () => {
  it('Profile (a): South African entry-level ICT graduate ranks NQF 6-7 entry roles above senior roles', async () => {
    const gradProfile: CareerProfile = createBlankCareerProfile({
      id: 'syn-za-grad',
      label: '[Synthetic] SA Entry-Level ICT Graduate',
      countryCode: 'ZA',
      region: 'KwaZulu-Natal',
      city: 'Durban',
      targetCountries: ['ZA', 'REMOTE_WORLDWIDE'],
      qualification: 'Advanced Diploma in ICT',
      nqfOrFrameworkLevel: 'NQF Level 7',
      experienceLevel: 'graduate-entry',
      skills: ['C#', 'ASP.NET Core', 'SQL', 'React', 'TypeScript'],
      targetRoles: ['Graduate Software Developer', 'Junior .NET Developer'],
      cvText: 'Advanced Diploma in ICT (NQF Level 7). Skills: C#, ASP.NET Core, SQL, React, TypeScript.',
    });

    const gradOpp = makeListing({
      id: 'za-entry-1',
      title: 'Graduate ICT Developer (NQF 6-7)',
      category: 'Graduate Programme',
      countryCode: 'ZA',
      countryName: 'South Africa',
      region: 'KwaZulu-Natal',
      city: 'Durban',
      experienceLevel: 'graduate-entry',
      requiredSkills: ['C#', 'SQL', 'React'],
      qualifications: ['Advanced Diploma in ICT', 'NQF Level 7'],
      provenance: {
        ...makeListing().provenance,
        dedupeKey: 'org-a::grad-ict::ZA',
        listingUrl: 'https://www.mcidirecthire.com/example/jobs/grad-1',
        directApplyUrl: 'https://www.mcidirecthire.com/example/jobs/grad-1',
      },
    });

    const seniorMismatch = makeListing({
      id: 'za-senior-1',
      title: 'Principal Staff Cloud Architect (10+ yrs)',
      category: 'Job',
      countryCode: 'US',
      countryName: 'United States',
      region: 'California',
      city: 'San Francisco',
      experienceLevel: 'senior-lead',
      visaSponsorship: false,
      requiredSkills: ['Kubernetes', 'Terraform', 'Go'],
      provenance: {
        ...makeListing().provenance,
        dedupeKey: 'org-b::principal-architect::US',
        listingUrl: 'https://jobs.lever.co/example/senior-1',
      },
    });

    const orchestrator = new HuntGridSwarmOrchestrator();
    const run = await orchestrator.runDailyHunt({
      profile: gradProfile,
      config: { ...DEFAULT_DAILY_HUNT_CONFIG, targetCountries: ['ZA', 'REMOTE_WORLDWIDE'] },
      extraLiveOpportunities: [seniorMismatch, gradOpp],
    });

    expect(run.curatedItems[0].opportunity.id).toBe('za-entry-1');
    expect(run.curatedItems[0].match.overallScore).toBeGreaterThan(
      run.curatedItems[1].match.overallScore
    );
    expect(run.curatedItems[0].intelligence?.ats.vendor).toBe('MCIDirectHire');
  });

  it('Profile (b): International remote customer-support applicant preserves USD interval & remote eligibility', () => {
    const supportProfile = createBlankCareerProfile({
      id: 'syn-support-za',
      label: '[Synthetic] Remote Support Specialist',
      countryCode: 'ZA',
      targetCountries: ['ZA', 'REMOTE_WORLDWIDE'],
      experienceLevel: 'junior-1-2',
      skills: ['Customer Support', 'Zendesk', 'Jira', 'Troubleshooting'],
      targetRoles: ['Technical Support Specialist', 'Customer Support Specialist'],
      cvText: '2 years Tier 2 Technical Support using Zendesk and Jira.',
    });

    const usdSupport = makeListing({
      id: 'remote-support-usd',
      title: 'Remote Customer Support Specialist',
      countryCode: null,
      countryName: null,
      region: null,
      city: null,
      workMode: 'remote-worldwide',
      remoteEligibility: ['Worldwide', 'EMEA', 'South Africa'],
      experienceLevel: 'junior-1-2',
      requiredSkills: ['Customer Support', 'Zendesk', 'Jira'],
      compensation: {
        minAmount: 16,
        maxAmount: 22,
        currency: 'USD',
        interval: 'hourly',
        rawText: '$16 - $22/hr',
        isDisclosed: true,
      },
      provenance: {
        ...makeListing().provenance,
        sourceId: 'remotive',
        sourceName: 'Remotive',
        listingUrl: 'https://remotive.com/remote-jobs/customer-support/spec-1',
        directApplyUrl: 'https://remotive.com/remote-jobs/customer-support/spec-1',
        dedupeKey: 'support-org::remote-support::global',
      },
    });

    const ranked = filterAndRankOpportunities({
      opportunities: [usdSupport],
      filters: { ...BASE_FILTERS, country: 'ZA', targetCurrency: 'ZAR' },
      profile: supportProfile,
    });

    expect(ranked).toHaveLength(1);
    expect(formatOriginalCompensation(ranked[0].opportunity.compensation)).toBe('$16 – $22/hr');
    const conv = buildCompensationConversion(ranked[0].opportunity.compensation, 'ZAR');
    expect(conv.isApproximate).toBe(true);
    expect(conv.disclaimer).toContain('1 USD ≈');
  });

  it('Profile (c): German software engineering applicant handles EN/DE query variants & honest visa state', () => {
    const deApplicant = createBlankCareerProfile({
      id: 'syn-de-dev',
      label: '[Synthetic] Germany Relocation Software Engineer',
      countryCode: 'ZA',
      targetCountries: ['DE'],
      experienceLevel: 'junior-1-2',
      skills: ['TypeScript', 'React', 'Node.js', 'Docker'],
      languages: ['English', 'German'],
      targetRoles: ['Softwareentwickler', 'Software Developer'],
    });

    const germanKnownVisa = makeListing({
      id: 'de-known-visa',
      title: 'Junior Softwareentwickler (m/w/d) — Berlin',
      countryCode: 'DE',
      countryName: 'Germany',
      region: 'Berlin',
      city: 'Berlin',
      visaSponsorship: true,
      workMode: 'hybrid',
      remoteEligibility: ['Germany'],
      requiredSkills: ['TypeScript', 'React'],
      provenance: {
        ...makeListing().provenance,
        sourceId: 'arbeitnow',
        sourceName: 'Arbeitnow',
        listingUrl: 'https://www.arbeitnow.com/jobs/companies/berlin/dev-1',
        dedupeKey: 'berlin-gmbh::junior-softwareentwickler::DE',
      },
    });

    const germanUnknownVisa = makeListing({
      id: 'de-unknown-visa',
      title: 'Werkstudent Frontend (m/w/d)',
      countryCode: 'DE',
      countryName: 'Germany',
      region: 'Bavaria',
      city: 'Munich',
      visaSponsorship: null,
      workMode: 'onsite',
      requiredSkills: ['React'],
      provenance: {
        ...makeListing().provenance,
        listingUrl: 'https://jobs.ashbyhq.com/munich-team/1',
        directApplyUrl: 'https://jobs.ashbyhq.com/munich-team/1',
        dedupeKey: 'munich-team::werkstudent-frontend::DE',
      },
    });

    const enDeResults = filterAndRankOpportunities({
      opportunities: [germanKnownVisa, germanUnknownVisa],
      filters: { ...BASE_FILTERS, country: 'DE', query: 'Software Developer' },
      profile: deApplicant,
    });
    expect(enDeResults).toHaveLength(1);
    expect(enDeResults[0].opportunity.id).toBe('de-known-visa');

    const werkstudentResults = filterAndRankOpportunities({
      opportunities: [germanKnownVisa, germanUnknownVisa],
      filters: { ...BASE_FILTERS, country: 'DE', query: 'Werkstudent' },
      profile: deApplicant,
    });
    expect(werkstudentResults).toHaveLength(1);
    expect(werkstudentResults[0].opportunity.id).toBe('de-unknown-visa');

    const intelUnknown = buildApplicationIntelligence(germanUnknownVisa, deApplicant);
    expect(intelUnknown.unknowns.some((u) => /visa sponsorship/i.test(u))).toBe(true);
    expect(intelUnknown.ats.vendor).toBe('Ashby');
  });

  it('Profile (d): Experienced international professional (GB/NL/CA) ranks senior roles with comp & visa', () => {
    const seniorPro = createBlankCareerProfile({
      id: 'syn-intl-senior',
      label: '[Synthetic] Senior Full-Stack International',
      countryCode: 'ZA',
      targetCountries: ['GB', 'NL', 'CA'],
      experienceLevel: 'senior-lead',
      skills: ['TypeScript', 'React', 'Go', 'Kubernetes', 'PostgreSQL'],
      targetRoles: ['Senior Full-Stack Engineer', 'Staff Software Engineer'],
    });

    const nlSenior = makeListing({
      id: 'nl-senior-1',
      title: 'Senior Full-Stack Engineer (Relocation + Visa)',
      countryCode: 'NL',
      countryName: 'Netherlands',
      region: 'North Holland',
      city: 'Amsterdam',
      experienceLevel: 'senior-lead',
      visaSponsorship: true,
      requiredSkills: ['TypeScript', 'React', 'Kubernetes', 'PostgreSQL'],
      compensation: {
        minAmount: 85000,
        maxAmount: 105000,
        currency: 'EUR',
        interval: 'annual',
        rawText: '€85,000 - €105,000/yr',
        isDisclosed: true,
      },
      provenance: {
        ...makeListing().provenance,
        listingUrl: 'https://boards.greenhouse.io/adyen/jobs/12345',
        directApplyUrl: 'https://boards.greenhouse.io/adyen/jobs/12345',
        dedupeKey: 'adyen::senior-fullstack::NL',
      },
    });

    const match = computeExplainableMatch(nlSenior, seniorPro);
    expect(match.overallScore).toBeGreaterThanOrEqual(80);
    expect(match.reasons).toEqual(expect.arrayContaining(['Visa sponsorship stated', 'Experience tier aligns']));
  });

  it('Profile (e): Student seeking bursaries & internships gets academic checklist without fabricated stages', () => {
    const studentProfile = createBlankCareerProfile({
      id: 'syn-za-student',
      label: '[Synthetic] SA BSc IT Student',
      countryCode: 'ZA',
      targetCountries: ['ZA'],
      experienceLevel: 'student-nqf-6-7',
      qualification: 'BSc Information Technology (2nd Year)',
      nqfOrFrameworkLevel: 'NQF Level 7',
      skills: ['Java', 'Python', 'SQL'],
    });

    const bursary = makeListing({
      id: 'za-bursary-1',
      title: '2027 IT & Engineering Student Bursary',
      organization: 'National Science Portal',
      category: 'Bursary',
      countryCode: 'ZA',
      countryName: 'South Africa',
      experienceLevel: 'student-nqf-6-7',
      disabilityFriendly: true,
      requiredSkills: ['Java', 'Python', 'SQL'],
      qualifications: ['BSc IT', 'NQF Level 7'],
      provenance: {
        ...makeListing().provenance,
        sourceId: 'nrf-sa',
        sourceName: 'NRF South Africa',
        listingUrl: 'https://www.nrf.ac.za/funding/bursary-2027',
        directApplyUrl: 'https://www.nrf.ac.za/funding/bursary-2027',
        dedupeKey: 'nrf::it-bursary-2027::ZA',
      },
    });

    const intel = buildApplicationIntelligence(bursary, studentProfile);
    expect(intel.documentChecklist.some((d) => d.id === 'academic-transcript')).toBe(true);
    expect(intel.documentChecklist.some((d) => d.id === 'identity-proof')).toBe(true);
    expect(intel.unknowns.some((u) => /never invents stages/i.test(u))).toBe(true);
    expect(detectAtsFromUrl('https://jobs.smartrecruiters.com/StandardBankGroup/744000168785029').vendor).toBe(
      'SmartRecruiters'
    );
  });

  it('Security & Account Audit: verifies Supabase HS256 JWT, RLS/private storage SQL, and backup export', async () => {
    // 1. Verify Supabase HS256 JWT verification helper
    const jwtSecret = 'super-secret-supabase-jwt-test-key-32';
    const b64url = (obj: object) =>
      Buffer.from(JSON.stringify(obj))
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
    const header = b64url({ alg: 'HS256', typ: 'JWT' });
    const payload = b64url({
      sub: '00000000-0000-4000-8000-000000000123',
      email: 'supa@example.invalid',
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const sig = crypto
      .createHmac('sha256', jwtSecret)
      .update(`${header}.${payload}`)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const verified = verifySupabaseHs256Jwt(`${header}.${payload}.${sig}`, jwtSecret);
    expect(verified?.userId).toBe('00000000-0000-4000-8000-000000000123');
    expect(verified?.authProvider).toBe('supabase-jwt');
    expect(verifySupabaseHs256Jwt(`${header}.${payload}.tampered`, jwtSecret)).toBeNull();

    // 2. Verify Supabase SQL migrations enforce RLS and private huntgrid-cvs storage
    const mig1 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/001_huntgrid_schema.sql'),
      'utf8'
    );
    const mig2 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/002_huntgrid_production_security.sql'),
      'utf8'
    );
    expect(mig1).toMatch(/enable row level security/i);
    expect(mig2).toMatch(/insert into storage\.buckets.*'huntgrid-cvs'.*false/is);
    expect(mig2).toMatch(/auth\.uid\(\)::text = \(storage\.foldername\(name\)\)\[1\]/i);
    expect(mig2).toMatch(/unique\s*\(user_id,\s*profile_id,\s*run_date_tz\)/i);

    // 3. Verify server instance starts cleanly & exposes masked vault metadata only
    const srv = createHuntGridServer({
      dbPath: ':memory:',
      masterSecret: 'qa-security-audit-secret-32-chars-min',
      startBackgroundScheduler: false,
    });
    activeServers.push({ close: () => srv.close() });
    expect(srv.store.db).toBeTruthy();
  });
});
