/**
 * HuntGrid Development & Test Fixtures
 *
 * IMPORTANT (POPIA / GDPR):
 * Contains ONLY clearly-labeled synthetic sample fixtures for development previews
 * and automated tests. Zero real personal details (no real names, emails, phones,
 * IDs, or medical records).
 */

import type {
  CareerProfile,
  CareerProfileKind,
  FilterState,
  Opportunity,
  UserPreferences,
} from '../types';

export interface SampleCareerProfileFixture {
  id: string;
  label: string;
  isDemoFixture: true;
  kind: CareerProfileKind;
  profile: CareerProfile;
}

export function createBlankCareerProfile(
  overrides: Partial<CareerProfile> = {}
): CareerProfile {
  const nowIso = new Date().toISOString();
  const id = overrides.id ?? `profile-${Date.now().toString(36)}`;
  return {
    id,
    label: overrides.label ?? 'My Career Profile',
    kind: overrides.kind ?? 'general',
    fullName: '',
    email: '',
    phone: '',
    countryCode: 'ZA',
    region: '',
    city: '',
    targetCountries: ['ZA', 'REMOTE_WORLDWIDE'],
    targetWorkModes: ['remote-worldwide', 'remote-country', 'hybrid', 'onsite'],
    qualification: '',
    nqfOrFrameworkLevel: '',
    experienceLevel: 'graduate-entry',
    skills: [],
    languages: ['English'],
    targetRoles: [],
    portfolioUrl: '',
    disabilityPreference: {
      enabled: false,
      preferInclusiveEmployers: false,
      accommodationNote: '',
    },
    cvFileName: '',
    cvText: '',
    updatedAtIso: nowIso,
    ...overrides,
  };
}

export const DEFAULT_FILTER_STATE: FilterState = {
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

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  targetCurrency: 'ZAR',
  activeProfileId: 'default-general',
  dailyHunt: {
    enabled: true,
    paused: false,
    briefingCap: 20,
    deepIntelligenceTopN: 5,
    timezone: 'Africa/Johannesburg',
    preferredLocalTime: '07:30',
    scheduleMode: 'foreground-manual',
    targetCountries: ['ZA', 'REMOTE_WORLDWIDE'],
    queryTerms: [],
  },
  notifications: {
    inAppMorningBriefing: true,
    closingSoonReminders: true,
    browserNotificationsOptIn: false,
  },
  analyticsAggregateOnly: true,
};

/**
 * Default blank career profile starter tracks (zero PII, zero pre-filled personal details).
 */
export const STARTER_BLANK_PROFILES: CareerProfile[] = [
  createBlankCareerProfile({
    id: 'default-general',
    label: 'General Career',
    kind: 'general',
    experienceLevel: 'unknown',
    targetRoles: [],
  }),
  createBlankCareerProfile({
    id: 'default-graduate',
    label: 'Graduate / Bursary & Internships',
    kind: 'graduate-bursary',
    experienceLevel: 'graduate-entry',
    targetRoles: ['Graduate Trainee', 'Intern'],
  }),
  createBlankCareerProfile({
    id: 'default-support',
    label: 'Customer Care, Admin & Ops',
    kind: 'support-ops',
    experienceLevel: 'unknown',
    targetRoles: ['Customer Service Representative', 'Administrator'],
  }),
  createBlankCareerProfile({
    id: 'default-it-dev',
    label: 'IT & Digital Roles',
    kind: 'it-dev',
    experienceLevel: 'unknown',
    targetRoles: ['Software Developer', 'IT Support Technician'],
  }),
];

/**
 * Clearly-labeled synthetic dev/test profile fixtures across 4 tracks.
 * For automated tests and optional manual dev inspection ONLY.
 */
export const DEV_SAMPLE_CAREER_PROFILES: SampleCareerProfileFixture[] = [
  {
    id: 'fixture-it-dev',
    label: '[Sample Fixture] IT / Software Dev',
    isDemoFixture: true,
    kind: 'it-dev',
    profile: createBlankCareerProfile({
      id: 'fixture-it-dev',
      label: '[Sample Fixture] IT / Software Dev',
      kind: 'it-dev',
      fullName: 'Jordan Example (Sample Fixture)',
      email: 'jordan.example@sample.invalid',
      phone: '+27 00 000 0001',
      countryCode: 'ZA',
      region: 'Western Cape',
      city: 'Cape Town',
      targetCountries: ['ZA', 'DE', 'GB', 'REMOTE_WORLDWIDE'],
      qualification: 'BSc Computer Science',
      nqfOrFrameworkLevel: 'NQF Level 7',
      experienceLevel: 'junior-1-2',
      skills: ['TypeScript', 'React', 'C#', 'ASP.NET Core', 'SQL', 'Docker', 'Git'],
      languages: ['English', 'isiXhosa'],
      targetRoles: ['Full-Stack Developer', 'Software Developer'],
      portfolioUrl: 'https://example.invalid/jordan-dev',
      cvFileName: 'sample-it-dev-cv.txt',
      cvText:
        'Jordan Example — Junior Full-Stack Software Developer (Sample Fixture)\n' +
        'Skills: TypeScript, React, C#, ASP.NET Core, SQL, Docker, Git.\n' +
        'Education: BSc Computer Science (NQF Level 7).',
    }),
  },
  {
    id: 'fixture-support',
    label: '[Sample Fixture] Technical Support & QA',
    isDemoFixture: true,
    kind: 'support-ops',
    profile: createBlankCareerProfile({
      id: 'fixture-support',
      label: '[Sample Fixture] Technical Support & QA',
      kind: 'support-ops',
      fullName: 'Samira Test (Sample Fixture)',
      email: 'samira.test@sample.invalid',
      phone: '+27 00 000 0002',
      countryCode: 'ZA',
      region: 'Gauteng',
      city: 'Johannesburg',
      targetCountries: ['ZA', 'REMOTE_WORLDWIDE'],
      qualification: 'National Diploma in Information Technology',
      nqfOrFrameworkLevel: 'NQF Level 6',
      experienceLevel: 'junior-1-2',
      skills: ['Technical Support', 'QA Testing', 'SQL', 'Troubleshooting', 'Jira', 'Linux'],
      languages: ['English', 'Afrikaans'],
      targetRoles: ['Technical Support Specialist', 'QA / Test Engineer'],
      portfolioUrl: 'https://example.invalid/samira-support',
      cvFileName: 'sample-support-cv.txt',
      cvText:
        'Samira Test — Technical Support & QA Specialist (Sample Fixture)\n' +
        'Skills: Technical Support, Bug Triage, QA Testing, SQL, Linux, Jira.\n' +
        'Education: National Diploma in Information Technology (NQF Level 6).',
    }),
  },
  {
    id: 'fixture-graduate',
    label: '[Sample Fixture] Graduate & Bursary Track',
    isDemoFixture: true,
    kind: 'graduate-bursary',
    profile: createBlankCareerProfile({
      id: 'fixture-graduate',
      label: '[Sample Fixture] Graduate & Bursary Track',
      kind: 'graduate-bursary',
      fullName: 'Thabo Demo (Sample Fixture)',
      email: 'thabo.demo@sample.invalid',
      phone: '+27 00 000 0003',
      countryCode: 'ZA',
      region: 'KwaZulu-Natal',
      city: 'Durban',
      targetCountries: ['ZA', 'REMOTE_WORLDWIDE'],
      qualification: 'Diploma in Software Development',
      nqfOrFrameworkLevel: 'NQF Level 6',
      experienceLevel: 'graduate-entry',
      skills: ['Java', 'Python', 'SQL', 'JavaScript', 'HTML5', 'CSS3', 'Git'],
      languages: ['English', 'isiZulu'],
      targetRoles: ['Graduate / Intern'],
      portfolioUrl: 'https://example.invalid/thabo-grad',
      cvFileName: 'sample-graduate-cv.txt',
      cvText:
        'Thabo Demo — Graduate Software Intern Candidate (Sample Fixture)\n' +
        'Skills: Java, Python, JavaScript, SQL, HTML5, CSS3, Git.\n' +
        'Education: Diploma in Software Development (NQF Level 6).',
    }),
  },
  {
    id: 'fixture-general',
    label: '[Sample Fixture] General Operations & Analyst',
    isDemoFixture: true,
    kind: 'general',
    profile: createBlankCareerProfile({
      id: 'fixture-general',
      label: '[Sample Fixture] General Operations & Analyst',
      kind: 'general',
      fullName: 'Alex Placeholder (Sample Fixture)',
      email: 'alex.placeholder@sample.invalid',
      phone: '+27 00 000 0004',
      countryCode: 'ZA',
      region: 'Gauteng',
      city: 'Pretoria',
      targetCountries: ['ZA', 'GB', 'REMOTE_WORLDWIDE'],
      qualification: 'BCom Information Systems',
      nqfOrFrameworkLevel: 'NQF Level 7',
      experienceLevel: 'graduate-entry',
      skills: ['Microsoft Excel', 'Data Analysis', 'SQL', 'Project Coordination'],
      languages: ['English', 'Sesotho'],
      targetRoles: ['Data Analyst'],
      cvFileName: 'sample-general-cv.txt',
      cvText:
        'Alex Placeholder — Junior Operations & Data Analyst (Sample Fixture)\n' +
        'Skills: Data Analysis, SQL, Microsoft Excel, Project Coordination.\n' +
        'Education: BCom Information Systems (NQF Level 7).',
    }),
  },
];

/**
 * Synthetic Opportunity fixtures strictly for unit/integration tests.
 * Never used as live production listings.
 */
export const DEV_SAMPLE_OPPORTUNITIES: Opportunity[] = [
  {
    id: 'fixture-opp-za-grad',
    title: '[Sample Fixture] Graduate Software Developer Intern',
    organization: 'Example Civic Tech Pty Ltd',
    organizationLogoUrl: null,
    category: 'Internship',
    countryCode: 'ZA',
    countryName: 'South Africa',
    region: 'Western Cape',
    city: 'Cape Town',
    workMode: 'hybrid',
    remoteEligibility: ['South Africa'],
    experienceLevel: 'graduate-entry',
    disabilityFriendly: true,
    visaSponsorship: false,
    compensation: {
      minAmount: 15000,
      maxAmount: 20000,
      currency: 'ZAR',
      interval: 'monthly',
      rawText: 'R15,000 - R20,000 / month',
      isDisclosed: true,
    },
    postedAtIso: '2026-12-20T09:00:00.000Z',
    closingAtIso: '2027-02-28T23:59:59.000Z',
    postedDaysAgo: 3,
    listingStatus: 'new',
    description:
      'Synthetic test fixture for a South African graduate developer internship with TypeScript, React, SQL, and Git.',
    highlights: ['Sample fixture only', 'TypeScript, React, SQL'],
    requiredSkills: ['TypeScript', 'React', 'SQL', 'Git'],
    qualifications: ['ICT Diploma or BSc Computer Science'],
    languages: ['English'],
    provenance: {
      sourceId: 'dev-fixture',
      sourceName: 'Dev Test Fixture',
      sourceCategory: 'employer-ats',
      accessStatus: 'live-ats-board',
      listingUrl: 'https://boards.greenhouse.io/example/jobs/1001',
      directApplyUrl: 'https://boards.greenhouse.io/example/jobs/1001#app',
      attributionLabel: 'Synthetic Dev Fixture',
      attributionUrl: 'https://example.invalid',
      fetchedAtIso: '2026-12-23T08:00:00.000Z',
      postedAtIso: '2026-12-20T09:00:00.000Z',
      closingAtIso: '2027-02-28T23:59:59.000Z',
      rawExternalId: '1001',
      dedupeKey: 'example-civic-tech|graduate-software-developer-intern',
      mergedFromSources: [],
    },
    trust: {
      tier: 'employer-ats',
      score: 90,
      signals: ['Direct ATS domain in fixture'],
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: ['Fixture posted 3 days ago'],
    isUserSubmitted: false,
  },
  {
    id: 'fixture-opp-de-reloc',
    title: '[Sample Fixture] Junior Softwareentwickler (.NET / Cloud)',
    organization: 'Beispiel Software GmbH',
    organizationLogoUrl: null,
    category: 'Job',
    countryCode: 'DE',
    countryName: 'Germany',
    region: 'Berlin',
    city: 'Berlin',
    workMode: 'hybrid',
    remoteEligibility: ['Germany'],
    experienceLevel: 'junior-1-2',
    disabilityFriendly: null,
    visaSponsorship: true,
    compensation: {
      minAmount: 48000,
      maxAmount: 58000,
      currency: 'EUR',
      interval: 'annual',
      rawText: '€48,000 - €58,000 / year',
      isDisclosed: true,
    },
    postedAtIso: '2026-12-18T10:00:00.000Z',
    closingAtIso: '2027-03-15T23:59:59.000Z',
    postedDaysAgo: 5,
    listingStatus: 'active',
    description:
      'Synthetic test fixture for a Germany relocation-eligible backend role using C#, ASP.NET Core, Docker, and SQL.',
    highlights: ['Sample fixture only', 'Visa sponsorship noted in fixture'],
    requiredSkills: ['C#', 'ASP.NET Core', 'Docker', 'SQL'],
    qualifications: ['Computer Science Degree or Equivalent'],
    languages: ['English', 'German'],
    provenance: {
      sourceId: 'dev-fixture',
      sourceName: 'Dev Test Fixture',
      sourceCategory: 'regional-job-api',
      accessStatus: 'live-api',
      listingUrl: 'https://www.arbeitnow.com/jobs/beispiel-software-2002',
      directApplyUrl: null,
      attributionLabel: 'Synthetic Dev Fixture',
      attributionUrl: 'https://example.invalid',
      fetchedAtIso: '2026-12-23T08:00:00.000Z',
      postedAtIso: '2026-12-18T10:00:00.000Z',
      closingAtIso: '2027-03-15T23:59:59.000Z',
      rawExternalId: '2002',
      dedupeKey: 'beispiel-software|junior-softwareentwickler',
      mergedFromSources: [],
    },
    trust: {
      tier: 'reputable-board',
      score: 82,
      signals: ['Verified fixture domain'],
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: ['Fixture posted 5 days ago'],
    isUserSubmitted: false,
  },
];
