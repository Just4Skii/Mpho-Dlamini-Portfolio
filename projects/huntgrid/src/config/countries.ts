import type {
  CountryCode,
  CountryConfig,
  RemoteEligibilityOption,
} from '../types';

/**
 * Extensible global country registry.
 * Remote Worldwide is intentionally modelled under REMOTE_ELIGIBILITY_OPTIONS,
 * never as a synthetic country.
 */
export const COUNTRIES: CountryConfig[] = [
  {
    code: 'ZA',
    name: 'South Africa',
    nativeName: 'South Africa',
    flag: '🇿🇦',
    currency: 'ZAR',
    divisionType: 'Province',
    divisions: [
      'Gauteng',
      'Western Cape',
      'KwaZulu-Natal',
      'Eastern Cape',
      'Free State',
      'Limpopo',
      'Mpumalanga',
      'North West',
      'Northern Cape',
    ],
    majorHubs: ['Johannesburg', 'Cape Town', 'Durban', 'Pretoria', 'Gqeberha', 'Stellenbosch'],
    primaryLanguages: ['English', 'isiZulu', 'isiXhosa', 'Afrikaans'],
    timezone: 'Africa/Johannesburg',
    qualificationFramework: {
      code: 'NQF',
      name: 'SAQA National Qualifications Framework',
      entryLevelNotes:
        'Learnerships often start at NQF 4–5; internships & bursaries typically target NQF 6 (National Diploma / Advanced Certificate) through NQF 8 (Honours / Postgraduate Diploma).',
      examples: [
        'NQF 4 — National Senior Certificate (Matric)',
        'NQF 5 — Higher Certificate',
        'NQF 6 — National Diploma / Advanced Certificate',
        'NQF 7 — Bachelor’s Degree / Advanced Diploma (BSc / BCom / BTech)',
        'NQF 8 — Honours Degree / Postgraduate Diploma',
      ],
    },
    workAuthorisation: {
      summary:
        'South African citizens & permanent residents have unrestricted work rights. Non-citizens generally require a Critical Skills Work Visa, General Work Visa, or Study Visa (for eligible bursaries/internships).',
      visaRoutes: [
        'SA Citizen / Permanent Resident',
        'Critical Skills Work Visa',
        'General Work Visa',
        'Intra-Company Transfer Visa',
        'Study Visa (part-time / academic)',
      ],
      remoteCrossBorderNote:
        'SA-based remote contractors working for USD/EUR/GBP employers commonly invoice as independent contractors (SARS provisional tax & exchange-control compliance apply).',
    },
    multilingualTerms: [
      {
        languageCode: 'af',
        languageName: 'Afrikaans',
        englishTerm: 'Bursary',
        localTerms: ['beurs', 'studiebeurs'],
      },
      {
        languageCode: 'af',
        languageName: 'Afrikaans',
        englishTerm: 'Software Developer',
        localTerms: ['sagteware-ontwikkelaar', 'programmeerder'],
      },
    ],
    localComplianceNotes: [
      'POPIA (Protection of Personal Information Act) governs candidate consent & CV handling.',
      'Bursaries and Learnerships often include Broad-Based Black Economic Empowerment (B-BBEE) or Employment Equity (EE) / PWD targets — verify official eligibility criteria on the provider portal.',
    ],
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    nativeName: 'United Kingdom',
    flag: '🇬🇧',
    currency: 'GBP',
    divisionType: 'Country / Region',
    divisions: [
      'London',
      'South East England',
      'North West England',
      'West Midlands',
      'Yorkshire and the Humber',
      'East of England',
      'South West England',
      'Scotland',
      'Wales',
      'Northern Ireland',
    ],
    majorHubs: ['London', 'Manchester', 'Edinburgh', 'Bristol', 'Birmingham', 'Cambridge'],
    primaryLanguages: ['English'],
    timezone: 'Europe/London',
    qualificationFramework: {
      code: 'RQF / SCQF',
      name: 'Regulated Qualifications Framework (England/Wales/NI) & SCQF (Scotland)',
      entryLevelNotes:
        'Degree Apprenticeships & Graduate Schemes typically map to RQF Level 6 (Bachelor’s) or Level 7 (Master’s).',
      examples: [
        'RQF Level 3 — A-Levels / T-Levels',
        'RQF Level 4–5 — HNC / HND / Foundation Degree',
        'RQF Level 6 — Bachelor’s Degree (BSc / BA / BEng)',
        'RQF Level 7 — Master’s Degree (MSc / MEng)',
      ],
    },
    workAuthorisation: {
      summary:
        'Applicants without UK citizenship, settled status, or a Graduate Visa typically require an employer holding a Home Office Sponsor Licence for a Skilled Worker Visa.',
      visaRoutes: [
        'UK Citizen / Settled / Pre-Settled',
        'Skilled Worker Visa (Licensed Sponsor)',
        'Graduate Route Visa',
        'Global Talent Visa',
        'Youth Mobility Scheme',
      ],
      remoteCrossBorderNote:
        'UK-only remote roles usually require UK tax residency and right-to-work checks even when working from home.',
    },
    multilingualTerms: [
      {
        languageCode: 'en-GB',
        languageName: 'UK English',
        englishTerm: 'Internship',
        localTerms: ['industrial placement', 'summer internship', 'graduate scheme'],
      },
    ],
    localComplianceNotes: [
      'UK GDPR applies to candidate personal data.',
      'Check the official UK Register of Licensed Sponsors when visa sponsorship is unconfirmed.',
    ],
  },
  {
    code: 'US',
    name: 'United States',
    nativeName: 'United States',
    flag: '🇺🇸',
    currency: 'USD',
    divisionType: 'State',
    divisions: [
      'California',
      'New York',
      'Texas',
      'Washington',
      'Massachusetts',
      'Illinois',
      'Colorado',
      'Georgia',
      'Florida',
      'Virginia',
      'North Carolina',
      'Remote US',
    ],
    majorHubs: ['San Francisco', 'New York', 'Seattle', 'Austin', 'Boston', 'Chicago'],
    primaryLanguages: ['English'],
    timezone: 'America/New_York',
    qualificationFramework: {
      code: 'US Higher Ed',
      name: 'US Postsecondary Degree & Credit System',
      entryLevelNotes:
        'Entry-level & New Grad pipelines commonly ask for an Associate (2-yr) or Bachelor’s (4-yr) degree or equivalent practical portfolio.',
      examples: [
        'Associate Degree (AS / AA)',
        'Bachelor’s Degree (BS / BA)',
        'Master’s Degree (MS / MBA)',
      ],
    },
    workAuthorisation: {
      summary:
        'W-2 employment requires US work authorisation or employer-sponsored visa (e.g., H-1B, O-1, L-1, TN). Many US remote roles are restricted to US states due to payroll tax.',
      visaRoutes: [
        'US Citizen / Green Card',
        'H-1B Specialty Occupation',
        'F-1 OPT / STEM OPT',
        'O-1 Extraordinary Ability',
        'TN / L-1',
      ],
      remoteCrossBorderNote:
        'Worldwide/international remote roles from US companies typically engage overseas talent as 1099/B2B contractors or via Employer of Record (Deel/Remote/Oyster).',
    },
    multilingualTerms: [
      {
        languageCode: 'en-US',
        languageName: 'US English',
        englishTerm: 'Graduate Programme',
        localTerms: ['new grad', 'early career', 'university grad', 'co-op'],
      },
    ],
    localComplianceNotes: [
      'Several US states (e.g., NY, CA, CO, WA) mandate salary range disclosure on postings.',
    ],
  },
  {
    code: 'CA',
    name: 'Canada',
    nativeName: 'Canada',
    flag: '🇨🇦',
    currency: 'CAD',
    divisionType: 'Province / Territory',
    divisions: [
      'Ontario',
      'British Columbia',
      'Quebec',
      'Alberta',
      'Manitoba',
      'Nova Scotia',
      'Saskatchewan',
    ],
    majorHubs: ['Toronto', 'Vancouver', 'Montreal', 'Ottawa', 'Calgary', 'Waterloo'],
    primaryLanguages: ['English', 'French'],
    timezone: 'America/Toronto',
    qualificationFramework: {
      code: 'Canadian Credentials / NOC TEER',
      name: 'Provincial Postsecondary & NOC 2021 TEER Categories',
      entryLevelNotes:
        'Software & IT roles typically align with NOC TEER 1 (degree) or TEER 2 (college diploma/apprenticeship).',
      examples: [
        'College Diploma / Co-op Certificate',
        'Bachelor’s Degree (BSc / BEng / BCS)',
        'Master’s Degree (MSc / MASc)',
      ],
    },
    workAuthorisation: {
      summary:
        'Foreign nationals generally require a Post-Graduation Work Permit (PGWP), Open Work Permit, or employer-supported LMIA / Global Talent Stream work permit.',
      visaRoutes: [
        'Canadian Citizen / PR',
        'Global Talent Stream (TSS)',
        'LMIA Work Permit',
        'Post-Graduation Work Permit (PGWP)',
        'IEC Working Holiday',
      ],
      remoteCrossBorderNote:
        'Canadian remote listings often specify provincial tax residency (e.g., "Remote - Ontario" or "Remote - Canada").',
    },
    multilingualTerms: [
      {
        languageCode: 'fr',
        languageName: 'French',
        englishTerm: 'Software Developer',
        localTerms: ['développeur logiciel', 'ingénieur logiciel', 'développeur web'],
      },
      {
        languageCode: 'fr',
        languageName: 'French',
        englishTerm: 'Internship',
        localTerms: ['stage', 'stagiaire', 'programme coop'],
      },
      {
        languageCode: 'fr',
        languageName: 'French',
        englishTerm: 'Scholarship',
        localTerms: ['bourse', "bourse d'études"],
      },
    ],
    localComplianceNotes: [
      'Quebec postings frequently require French proficiency alongside English.',
    ],
  },
  {
    code: 'DE',
    name: 'Germany',
    nativeName: 'Deutschland',
    flag: '🇩🇪',
    currency: 'EUR',
    divisionType: 'Bundesland',
    divisions: [
      'Berlin',
      'Bayern',
      'Baden-Württemberg',
      'Nordrhein-Westfalen',
      'Hamburg',
      'Hessen',
      'Sachsen',
      'Niedersachsen',
    ],
    majorHubs: ['Berlin', 'München (Munich)', 'Frankfurt am Main', 'Hamburg', 'Stuttgart', 'Köln'],
    primaryLanguages: ['German', 'English'],
    timezone: 'Europe/Berlin',
    qualificationFramework: {
      code: 'DQR / EQF',
      name: 'Deutscher Qualifikationsrahmen (German Qualifications Framework)',
      entryLevelNotes:
        'Combines dual vocational training (Ausbildung, DQR 4) with university degrees (Bachelor DQR 6, Master DQR 7). Werkstudent roles are specifically for enrolled students.',
      examples: [
        'DQR 4 — Duale Ausbildung (e.g. Fachinformatiker/in)',
        'DQR 6 — Bachelor / Fachwirt',
        'DQR 7 — Master / Diplom',
      ],
    },
    workAuthorisation: {
      summary:
        'Non-EU/EEA nationals can qualify via the EU Blue Card (Blaue Karte EU), Skilled Worker Visa (§18a/§18b AufenthG), or Opportunity Card (Chancenkarte).',
      visaRoutes: [
        'EU / EEA / Swiss Citizen',
        'EU Blue Card (Blaue Karte EU)',
        'Skilled Worker Residence Permit (§18a/b)',
        'Opportunity Card (Chancenkarte)',
        'Student Visa (Werkstudent up to 140 full days/yr)',
      ],
      remoteCrossBorderNote:
        'Most German permanent employment (Festanstellung) requires German residency & social-security registration even for remote roles.',
    },
    multilingualTerms: [
      {
        languageCode: 'de',
        languageName: 'German',
        englishTerm: 'Software Developer',
        localTerms: [
          'softwareentwickler',
          'entwickler',
          'software engineer',
          'frontend-entwickler',
          'backend-entwickler',
          'fullstack-entwickler',
        ],
      },
      {
        languageCode: 'de',
        languageName: 'German',
        englishTerm: 'Student / Working Student',
        localTerms: ['werkstudent', 'studierende', 'duales studium', 'ausbildung'],
      },
      {
        languageCode: 'de',
        languageName: 'German',
        englishTerm: 'Internship / Graduate',
        localTerms: ['praktikum', 'trainee', 'berufseinsteiger', 'absolvent'],
      },
      {
        languageCode: 'de',
        languageName: 'German',
        englishTerm: 'Scholarship / Funding',
        localTerms: ['stipendium', 'förderung', 'daad'],
      },
      {
        languageCode: 'de',
        languageName: 'German',
        englishTerm: 'QA / Support',
        localTerms: ['qualitätssicherung', 'testautomatisierung', 'it-support', 'systemadministrator'],
      },
    ],
    localComplianceNotes: [
      'EU GDPR (DSGVO) strictly regulates candidate data processing.',
      'German titles frequently carry gender-neutral suffixes such as (m/w/d) or (w/m/d).',
    ],
  },
  {
    code: 'AU',
    name: 'Australia',
    nativeName: 'Australia',
    flag: '🇦🇺',
    currency: 'AUD',
    divisionType: 'State / Territory',
    divisions: [
      'New South Wales',
      'Victoria',
      'Queensland',
      'Western Australia',
      'South Australia',
      'Australian Capital Territory',
      'Tasmania',
    ],
    majorHubs: ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Canberra'],
    primaryLanguages: ['English'],
    timezone: 'Australia/Sydney',
    qualificationFramework: {
      code: 'AQF',
      name: 'Australian Qualifications Framework',
      entryLevelNotes:
        'Graduate & cadetship programmes typically target AQF Level 7 (Bachelor) or AQF Level 5–6 (Diploma / Advanced Diploma).',
      examples: [
        'AQF 5–6 — Diploma / Advanced Diploma (TAFE)',
        'AQF 7 — Bachelor Degree',
        'AQF 8 — Bachelor Honours / Graduate Diploma',
        'AQF 9 — Master’s Degree',
      ],
    },
    workAuthorisation: {
      summary:
        'Non-citizens/PRs require employer sponsorship (e.g. Subclass 482 Skills in Demand, Subclass 186) or an eligible post-study / skilled migration visa.',
      visaRoutes: [
        'Australian Citizen / PR / NZ Citizen',
        'Subclass 482 (Skills in Demand)',
        'Subclass 186 (Employer Nomination)',
        'Subclass 485 (Temporary Graduate)',
        'Subclass 189 / 190 Skilled Migration',
      ],
      remoteCrossBorderNote:
        'Australian payroll roles typically require local residency and Superannuation eligibility.',
    },
    multilingualTerms: [
      {
        languageCode: 'en-AU',
        languageName: 'Australian English',
        englishTerm: 'Internship',
        localTerms: ['cadetship', 'vacationer program', 'graduate program'],
      },
    ],
    localComplianceNotes: [
      'Compensation listings may specify "+ Super" (Superannuation) separately from base salary.',
    ],
  },
  {
    code: 'NL',
    name: 'Netherlands',
    nativeName: 'Nederland',
    flag: '🇳🇱',
    currency: 'EUR',
    divisionType: 'Province',
    divisions: [
      'Noord-Holland',
      'Zuid-Holland',
      'Utrecht',
      'Noord-Brabant',
      'Gelderland',
      'Overijssel',
      'Groningen',
    ],
    majorHubs: ['Amsterdam', 'Rotterdam', 'Utrecht', 'Eindhoven', 'Den Haag', 'Delft'],
    primaryLanguages: ['Dutch', 'English'],
    timezone: 'Europe/Amsterdam',
    qualificationFramework: {
      code: 'NLQF / EQF',
      name: 'Nederlands Kwalificatieraamwerk',
      entryLevelNotes:
        'Distinguishes MBO (vocational, NLQF 1–4), HBO (applied sciences Bachelor, NLQF 6), and WO (research university Bachelor/Master, NLQF 6–7).',
      examples: [
        'NLQF 4 — MBO Niveau 4',
        'NLQF 6 — HBO / WO Bachelor',
        'NLQF 7 — HBO / WO Master',
      ],
    },
    workAuthorisation: {
      summary:
        'Non-EU/EEA talent commonly uses the Highly Skilled Migrant (Kennismigrant) scheme via an IND-recognised sponsor, or the Orientation Year (Zoekjaar) permit.',
      visaRoutes: [
        'EU / EEA / Swiss Citizen',
        'Highly Skilled Migrant (Kennismigrant)',
        'EU Blue Card',
        'Orientation Year (Zoekjaar)',
      ],
      remoteCrossBorderNote:
        'Many English-speaking tech hubs (Amsterdam, Eindhoven, Utrecht) sponsor relocation rather than cross-border payroll.',
    },
    multilingualTerms: [
      {
        languageCode: 'nl',
        languageName: 'Dutch',
        englishTerm: 'Software Developer',
        localTerms: ['softwareontwikkelaar', 'ontwikkelaar', 'programmeur'],
      },
      {
        languageCode: 'nl',
        languageName: 'Dutch',
        englishTerm: 'Internship',
        localTerms: ['stage', 'afstudeerstage', 'meeloopstage', 'traineeship'],
      },
    ],
    localComplianceNotes: [
      'Verify employer presence on the IND Public Register of Recognised Sponsors for Kennismigrant sponsorship.',
    ],
  },
];

export const REMOTE_ELIGIBILITY_OPTIONS: RemoteEligibilityOption[] = [
  {
    id: 'all',
    label: 'All Work Modes',
    description: 'Show onsite, hybrid, and all remote eligibility scopes.',
  },
  {
    id: 'remote-worldwide',
    label: 'Remote Worldwide',
    description: 'Location-independent roles open globally or across major regions.',
  },
  {
    id: 'remote-country',
    label: 'Remote (Within Country)',
    description: 'Remote roles restricted to tax/work residency inside a single country.',
  },
  {
    id: 'remote-region',
    label: 'Remote (Regional / Timezone)',
    description: 'Remote roles scoped to a continent or timezone band (e.g., EMEA, Americas).',
  },
  {
    id: 'hybrid',
    label: 'Hybrid',
    description: 'Split between office attendance and remote days.',
  },
  {
    id: 'onsite',
    label: 'On-site',
    description: 'Full in-person attendance at the employer or campus.',
  },
];

const COUNTRY_BY_CODE = new Map<CountryCode, CountryConfig>(
  COUNTRIES.map((c) => [c.code, c])
);

export function getCountryConfig(code: CountryCode | null | undefined): CountryConfig | null {
  if (!code) return null;
  return COUNTRY_BY_CODE.get(code) ?? null;
}

export function getSupportedCountryCodes(): CountryCode[] {
  return COUNTRIES.map((c) => c.code);
}

const COUNTRY_KEYWORDS: Array<{ code: CountryCode; patterns: string[] }> = [
  {
    code: 'ZA',
    patterns: [
      'south africa',
      'johannesburg',
      'cape town',
      'durban',
      'pretoria',
      'gauteng',
      'western cape',
      'kwazulu-natal',
      'kzn',
      'stellenbosch',
      'gqeberha',
      'port elizabeth',
      'bloemfontein',
      'northern cape',
      'eastern cape',
      'limpopo',
      'mpumalanga',
      'free state',
      'north west',
    ],
  },
  {
    code: 'DE',
    patterns: [
      'germany',
      'deutschland',
      'berlin',
      'munich',
      'münchen',
      'hamburg',
      'frankfurt',
      'stuttgart',
      'cologne',
      'köln',
      'düsseldorf',
      'dusseldorf',
      'bayern',
      'bavaria',
      'baden-württemberg',
      'nordrhein-westfalen',
      'hessen',
      'leipzig',
      'dresden',
    ],
  },
  {
    code: 'NL',
    patterns: [
      'netherlands',
      'nederland',
      'amsterdam',
      'rotterdam',
      'utrecht',
      'eindhoven',
      'the hague',
      'den haag',
      'delft',
      'groningen',
      'noord-holland',
      'zuid-holland',
    ],
  },
  {
    code: 'GB',
    patterns: [
      'united kingdom',
      'great britain',
      'england',
      'scotland',
      'wales',
      'northern ireland',
      'london',
      'manchester',
      'edinburgh',
      'bristol',
      'birmingham',
      'leeds',
      'glasgow',
      'cambridge',
      'oxford',
      ', uk',
      '(uk)',
      'remote uk',
      'remote, uk',
    ],
  },
  {
    code: 'CA',
    patterns: [
      'canada',
      'toronto',
      'vancouver',
      'montreal',
      'montréal',
      'ottawa',
      'calgary',
      'waterloo',
      'ontario',
      'british columbia',
      'quebec',
      'alberta',
      'nova scotia',
    ],
  },
  {
    code: 'AU',
    patterns: [
      'australia',
      'sydney',
      'melbourne',
      'brisbane',
      'perth',
      'adelaide',
      'canberra',
      'new south wales',
      'victoria, au',
      'queensland',
    ],
  },
  {
    code: 'US',
    patterns: [
      'united states',
      'usa',
      'u.s.',
      'san francisco',
      'new york',
      'seattle',
      'austin',
      'boston',
      'chicago',
      'california',
      'texas',
      'washington, dc',
      'massachusetts',
      'remote us',
      'remote, us',
      'us only',
      'united states only',
    ],
  },
];

export interface DetectedLocation {
  countryCode: CountryCode | null;
  countryName: string | null;
  region: string | null;
  city: string | null;
  isWorldwideSignal: boolean;
}

/**
 * Parses free-text location strings from live APIs without fabricating unknown fields.
 */
export function detectLocationFromText(rawLocation: string | null | undefined): DetectedLocation {
  if (!rawLocation || !rawLocation.trim()) {
    return {
      countryCode: null,
      countryName: null,
      region: null,
      city: null,
      isWorldwideSignal: false,
    };
  }

  const normalized = rawLocation.trim();
  const lower = normalized.toLowerCase();

  const worldwideHints = ['worldwide', 'anywhere', 'global', 'remote - global', 'remote (global)'];
  const isWorldwideSignal = worldwideHints.some((hint) => lower.includes(hint));

  let matchedCode: CountryCode | null = null;
  for (const entry of COUNTRY_KEYWORDS) {
    if (entry.patterns.some((p) => lower.includes(p))) {
      matchedCode = entry.code;
      break;
    }
  }

  const config = matchedCode ? getCountryConfig(matchedCode) : null;

  let matchedRegion: string | null = null;
  if (config) {
    for (const div of config.divisions) {
      if (lower.includes(div.toLowerCase())) {
        matchedRegion = div;
        break;
      }
    }
  }

  let matchedCity: string | null = null;
  if (config) {
    for (const hub of config.majorHubs) {
      const bareHub = hub.replace(/\s*\(.*?\)\s*/g, '').toLowerCase();
      if (lower.includes(bareHub)) {
        matchedCity = hub.replace(/\s*\(.*?\)\s*/g, '');
        break;
      }
    }
  }

  return {
    countryCode: matchedCode,
    countryName: config?.name ?? null,
    region: matchedRegion,
    city: matchedCity,
    isWorldwideSignal,
  };
}

/**
 * Expands English search queries into relevant local-language terms for target countries
 * (e.g., German: Softwareentwickler, Werkstudent, Praktikum, Stipendium).
 */
export function expandMultilingualQueryTerms(
  query: string,
  targetCountries: Array<CountryCode | 'REMOTE_WORLDWIDE'> = getSupportedCountryCodes()
): string[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];

  const expanded = new Set<string>([clean]);
  const tokens = clean.split(/[\s,;/]+/).filter((t) => t.length >= 2);
  for (const token of tokens) {
    expanded.add(token);
  }

  for (const country of COUNTRIES) {
    if (
      targetCountries.length > 0 &&
      !targetCountries.includes(country.code) &&
      !targetCountries.includes('REMOTE_WORLDWIDE')
    ) {
      continue;
    }

    for (const entry of country.multilingualTerms) {
      const englishLower = entry.englishTerm.toLowerCase();
      const matchesEnglish =
        clean.includes(englishLower) ||
        englishLower.split(/\s+/).some((w) => w.length >= 4 && clean.includes(w));
      const matchesLocal = entry.localTerms.some((lt) => clean.includes(lt.toLowerCase()));

      if (matchesEnglish || matchesLocal) {
        expanded.add(englishLower);
        for (const lt of entry.localTerms) {
          expanded.add(lt.toLowerCase());
        }
      }
    }
  }

  return Array.from(expanded);
}
