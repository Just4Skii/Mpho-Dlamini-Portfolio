/**
 * HuntGrid Single-Source-of-Truth Shared Engine (Pure ESM JS)
 *
 * Consumed by BOTH browser modules (`src/integrations/*`, `src/swarm/*`)
 * and the Node 24 backend (`server/*`) so HTML sanitisation, remote eligibility,
 * location detection, deduplication, freshness, legitimacy, CV matching, and
 * ATS Application Intelligence never drift between client and server.
 */

const HTML_ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '–',
  '&mdash;': '—',
  '&hellip;': '…',
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&rdquo;': '”',
  '&ldquo;': '“',
  '&bull;': '•',
};

const MOJIBAKE_FIXES = [
  [/\u00e2\u20ac\u2122/g, '’'],
  [/\u00e2\u20ac\u02dc/g, '‘'],
  [/\u00e2\u20ac\u0153/g, '“'],
  [/\u00e2\u20ac\u009d/g, '”'],
  [/\u00e2\u20ac\u201d/g, '—'],
  [/\u00e2\u20ac\u201c/g, '–'],
  [/\u00e2\u20ac\u00a2/g, '•'],
  [/\u00e2\u20ac\u00a6/g, '…'],
  [/\u00c2\u00a0/g, ' '],
];

export function decodeHtmlEntities(input) {
  if (!input) return '';
  let current = String(input);
  for (const [rx, replacement] of MOJIBAKE_FIXES) {
    current = current.replace(rx, replacement);
  }
  for (let pass = 0; pass < 3; pass += 1) {
    const next = current
      .replace(
        /&(?:amp|lt|gt|quot|#39|#x27|apos|nbsp|ndash|mdash|hellip|rsquo|lsquo|rdquo|ldquo|bull);/gi,
        (match) => HTML_ENTITIES[match.toLowerCase()] ?? match
      )
      .replace(/&#(\d+);/g, (_m, dec) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
      })
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
      });
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Multi-pass HTML entity decoder + tag stripper.
 * Decodes HTML entities BEFORE stripping tags, and strips again after decoding
 * so double-encoded markup (`&lt;p&gt;`, `&amp;lt;strong&amp;gt;`) never leaks into text.
 */
export function stripHtmlToText(html) {
  if (!html) return '';
  let text = decodeHtmlEntities(String(html));

  for (let pass = 0; pass < 2; pass += 1) {
    text = text
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<\/(p|div|li|h1|h2|h3|h4|h5|h6|tr|section|article)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ');
    text = decodeHtmlEntities(text);
  }

  // Final sweep in case decoding revealed residual tags
  text = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();

  return text;
}

export function extractHighlightsFromText(plainText, maxItems = 5) {
  if (!plainText) return [];
  const lines = String(plainText)
    .split('\n')
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter((l) => l.length >= 20 && l.length <= 180);

  const unique = [];
  for (const line of lines) {
    if (!unique.includes(line)) unique.push(line);
    if (unique.length >= maxItems) break;
  }
  return unique;
}

export const SUPPORTED_COUNTRIES_META = {
  ZA: {
    code: 'ZA',
    name: 'South Africa',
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
  },
  GB: {
    code: 'GB',
    name: 'United Kingdom',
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
  },
  US: {
    code: 'US',
    name: 'United States',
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
  },
  CA: {
    code: 'CA',
    name: 'Canada',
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
  },
  DE: {
    code: 'DE',
    name: 'Germany',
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
    majorHubs: ['Berlin', 'München', 'Munich', 'Frankfurt', 'Hamburg', 'Stuttgart', 'Köln'],
  },
  AU: {
    code: 'AU',
    name: 'Australia',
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
  },
  NL: {
    code: 'NL',
    name: 'Netherlands',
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
  },
};

const EXPLICIT_COUNTRY_OR_REGION_PATTERNS = [
  {
    code: 'ZA',
    regexes: [
      /\bsouth africa\b/i,
      /\b(gauteng|western cape|kwazulu-natal|kzn|northern cape|eastern cape|limpopo|mpumalanga|free state)\b/i,
      /\b(za only|based in za|live in za|south african residents?|\(za\)|,\s*za\b)/i,
    ],
  },
  {
    code: 'US',
    regexes: [
      /\b(united states|u\.s\.a?\.|usa)\b/i,
      /\b(california|texas|washington,\s*dc|massachusetts|colorado|new york state|illinois|florida|virginia|north carolina|georgia,\s*us)\b/i,
      /,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/,
      /\b(in the us|us only|u\.s\. only|remote us|remote,\s*us|must live in the us|based in the us|us residents?|\(us\)|,\s*us\b)/i,
    ],
  },
  {
    code: 'CA',
    regexes: [
      /\bcanada\b/i,
      /\b(ontario|british columbia|quebec|alberta|manitoba|nova scotia|saskatchewan)\b/i,
      /,\s*(?:ON|BC|QC|AB|MB|NS|SK|NB|NL|PE)\b/,
      /\b(in canada|canada only|remote canada|canadian residents?|\(ca\)|,\s*ca\b)/i,
    ],
  },
  {
    code: 'GB',
    regexes: [
      /\bunited kingdom\b/i,
      /\bgreat britain\b/i,
      /\b(england|scotland|wales|northern ireland)\b/i,
      /\b(in the uk|uk only|remote uk|remote,\s*uk|based in the? uk|live in the? uk|uk residents?|uk-based|\(uk\)|,\s*uk\b|,\s*gb\b)/i,
    ],
  },
  {
    code: 'DE',
    regexes: [
      /\b(germany|deutschland)\b/i,
      /\b(bayern|bavaria|baden-württemberg|nordrhein-westfalen|hessen|sachsen|niedersachsen)\b/i,
      /\b(in germany|germany only|remote germany|based in de|\(de\)|,\s*de\b)/i,
    ],
  },
  {
    code: 'NL',
    regexes: [
      /\b(netherlands|nederland|the netherlands)\b/i,
      /\b(noord-holland|zuid-holland|noord-brabant|gelderland|overijssel)\b/i,
      /\b(\(nl\)|,\s*nl\b)/i,
    ],
  },
  {
    code: 'AU',
    regexes: [
      /\baustralia\b/i,
      /\b(new south wales|queensland|tasmania|victoria,\s*au|western australia|south australia)\b/i,
      /,\s*(?:NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/,
      /\b(in australia|australia only|remote australia|australian residents?|\(au\)|,\s*au\b)/i,
    ],
  },
];

const CITY_FALLBACK_PATTERNS = [
  {
    code: 'ZA',
    regex: /\b(johannesburg|cape town|durban|pretoria|stellenbosch|gqeberha|port elizabeth|bloemfontein)\b/i,
  },
  {
    code: 'GB',
    regex: /\b(london|manchester|edinburgh|bristol|birmingham|leeds|glasgow|cambridge|oxford)\b/i,
  },
  {
    code: 'DE',
    regex: /\b(berlin|munich|münchen|hamburg|frankfurt|stuttgart|cologne|köln|düsseldorf|dusseldorf|leipzig|dresden)\b/i,
  },
  {
    code: 'NL',
    regex: /\b(amsterdam|rotterdam|utrecht|eindhoven|the hague|den haag|delft|groningen)\b/i,
  },
  {
    code: 'CA',
    regex: /\b(toronto|vancouver|montreal|montréal|ottawa|calgary|waterloo)\b/i,
  },
  {
    code: 'AU',
    regex: /\b(sydney|melbourne|brisbane|perth|adelaide|canberra)\b/i,
  },
  {
    code: 'US',
    regex: /\b(san francisco|new york|seattle|austin|boston|chicago)\b/i,
  },
];

const REGIONAL_REMOTE_REGEXES = [
  /\bemea\b/i,
  /\beurope(?:an)?\b/i,
  /\beu only\b/i,
  /\bapac\b/i,
  /\blatam\b/i,
  /\bamericas\b/i,
  /\bnorth america\b/i,
  /\bnamer\b/i,
  /\bafrica\b/i,
  /\bcet\b/i,
  /\butc[+-]?\d/i,
  /\bgmt[+-]?\d/i,
];

const RESTRICTION_SENTENCE_REGEX =
  /\b(must (?:live|reside|be located|be based)|only open to|open exclusively to|candidates? (?:must|located|based|residing) in|residing in|residents? of|work authori[sz]ation in|eligible to work in|restricted to|located within|location\s*:)\s+([^.;\n]{2,100})/gi;

export function detectLocationFromText(rawLocation) {
  if (!rawLocation || !String(rawLocation).trim()) {
    return {
      countryCode: null,
      countryName: null,
      region: null,
      city: null,
      isWorldwideSignal: false,
      detectedCountries: [],
    };
  }

  const normalized = String(rawLocation).trim();
  const lower = normalized.toLowerCase();
  const isWorldwideSignal =
    /\b(worldwide|work from anywhere|anywhere in the world|global remote|remote - global|remote \(global\))\b/i.test(
      lower
    ) || lower === 'anywhere' || lower === 'global';

  // Pass 1: Explicit countries, states, and provinces take priority over ambiguous city names
  // (e.g. "London, Ontario" -> CA, "Cambridge, MA" -> US).
  const detectedCountries = [];
  for (const entry of EXPLICIT_COUNTRY_OR_REGION_PATTERNS) {
    if (entry.regexes.some((rx) => rx.test(normalized))) {
      detectedCountries.push(entry.code);
    }
  }
  // Pass 2: Fall back to unambiguous city hubs only when no explicit country/state/province matched.
  if (detectedCountries.length === 0) {
    for (const entry of CITY_FALLBACK_PATTERNS) {
      if (entry.regex.test(normalized)) {
        detectedCountries.push(entry.code);
      }
    }
  }

  const matchedCode = detectedCountries[0] ?? null;
  const meta = matchedCode ? SUPPORTED_COUNTRIES_META[matchedCode] : null;

  let matchedRegion = null;
  if (meta) {
    for (const div of meta.divisions) {
      if (lower.includes(div.toLowerCase())) {
        matchedRegion = div;
        break;
      }
    }
  }

  let matchedCity = null;
  if (meta) {
    for (const hub of meta.majorHubs) {
      if (lower.includes(hub.toLowerCase())) {
        matchedCity = hub;
        break;
      }
    }
  }

  return {
    countryCode: matchedCode,
    countryName: meta?.name ?? null,
    region: matchedRegion,
    city: matchedCity,
    isWorldwideSignal,
    detectedCountries,
  };
}

/**
 * Normalises location, workMode, and remoteEligibility.
 * Strictly guards against tagging country/region-restricted remote jobs as `remote-worldwide`
 * (e.g., Himalayas listings with empty locationRestrictions or "Must live in the UK" in text).
 */
export function normalizeLocationAndWorkMode(params) {
  const raw = (params?.rawLocation ?? '').trim();
  const hint = (params?.workplaceTypeHint ?? '').trim().toLowerCase();
  const descHead = (params?.description ?? '').slice(0, 1200);
  const title = (params?.title ?? '').trim();

  const restrictionSnippets = [];
  if (raw) restrictionSnippets.push(raw);
  for (const m of `${title}\n${descHead}`.matchAll(RESTRICTION_SENTENCE_REGEX)) {
    restrictionSnippets.push(m[0]);
  }

  const explicitRestrictionsRaw = Array.isArray(params?.locationRestrictions)
    ? params.locationRestrictions.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const combinedRaw = [raw, ...explicitRestrictionsRaw].filter(Boolean).join(', ');

  const detectedPrimary = detectLocationFromText(combinedRaw);
  const detectedFromRestrictions = detectLocationFromText(restrictionSnippets.join(' | '));

  const mergedCountries = Array.from(
    new Set([
      ...detectedPrimary.detectedCountries,
      ...detectedFromRestrictions.detectedCountries,
    ])
  );

  const primaryCountryCode = mergedCountries[0] ?? null;
  const primaryMeta = primaryCountryCode ? SUPPORTED_COUNTRIES_META[primaryCountryCode] : null;

  const remoteEligibility = [];
  const addEligibility = (val) => {
    const clean = String(val).trim();
    if (clean.length >= 2 && clean.toLowerCase() !== 'remote' && !remoteEligibility.includes(clean)) {
      remoteEligibility.push(clean);
    }
  };

  if (combinedRaw) {
    for (const part of combinedRaw.split(/[,;/|]+/)) {
      addEligibility(part);
    }
  }
  if (primaryMeta && remoteEligibility.length === 0) {
    addEligibility(primaryMeta.name);
  }

  const combinedAll = `${combinedRaw} ${hint} ${restrictionSnippets.join(' ')}`.toLowerCase();
  const hasRegionalCue =
    REGIONAL_REMOTE_REGEXES.some((rx) => rx.test(combinedAll)) ||
    /\b(?:european\s+time\s*zone|utc\s+to\s+utc|cet\s+time\s*zone|us\s+time\s*zones?)\b/i.test(
      descHead
    );
  const hasExplicitOnsiteCue =
    /\b(?:on[- ]?site\b[^.\n]{0,40}\b(?:role|position|internship|job|only|required)|in[- ]person\s+interviews?\s+(?:are\s+)?required|not\s+remote|no\s+remote)\b/i.test(
      `${title}\n${descHead}`
    );
  const hasCountryRestrictionCue =
    mergedCountries.length > 0 ||
    /\b(must live in|must reside in|only open to|open exclusively to|candidates residing in|residents of|us only|uk only|eu only)\b/i.test(
      `${title} ${combinedRaw} ${descHead}`
    );

  const hasRemoteSignal =
    !hasExplicitOnsiteCue &&
    (params?.isRemoteFlag === true ||
      hint.includes('remote') ||
      /\bremote\b|\banywhere\b|\bworldwide\b/i.test(combinedRaw));

  const hasHybridSignal =
    !hasExplicitOnsiteCue && (hint.includes('hybrid') || /\bhybrid\b/i.test(combinedRaw));

  let workMode = 'onsite';
  if (hasHybridSignal) {
    workMode = 'hybrid';
  } else if (hasRemoteSignal) {
    if (mergedCountries.length === 1 && !detectedPrimary.isWorldwideSignal) {
      workMode = 'remote-country';
    } else if (mergedCountries.length > 1 || hasRegionalCue) {
      workMode = 'remote-region';
    } else if (
      (detectedPrimary.isWorldwideSignal ||
        /\b(worldwide|work from anywhere|anywhere in the world)\b/i.test(descHead)) &&
      !hasCountryRestrictionCue
    ) {
      workMode = 'remote-worldwide';
      if (remoteEligibility.length === 0) remoteEligibility.push('Worldwide');
    } else if (hasCountryRestrictionCue) {
      // Country restriction text detected without clear Worldwide eligibility
      workMode = mergedCountries.length === 1 ? 'remote-country' : 'remote-region';
    } else if (!combinedRaw && params?.isRemoteFlag === true) {
      // No locationRestrictions given and no explicit worldwide statement -> do not claim worldwide blindly
      workMode = 'remote-region';
      if (remoteEligibility.length === 0) remoteEligibility.push('Remote (Check region eligibility)');
    } else {
      workMode = 'remote-region';
    }
  }

  return {
    countryCode: workMode === 'remote-worldwide' ? null : primaryCountryCode,
    countryName: workMode === 'remote-worldwide' ? null : (primaryMeta?.name ?? detectedPrimary.countryName),
    region: detectedPrimary.region ?? detectedFromRestrictions.region,
    city: detectedPrimary.city ?? detectedFromRestrictions.city,
    workMode,
    remoteEligibility,
  };
}

export function inferCategoryFromSignals(title, tags = [], employmentType = null) {
  const combined = `${title} ${(tags ?? []).join(' ')} ${employmentType ?? ''}`.toLowerCase();
  if (/\bbursar(y|ies)\b|\bbeurs\b/.test(combined)) return 'Bursary';
  if (/\bscholarship\b|\bstipendium\b|\bfellowship\b/.test(combined)) return 'Scholarship';
  if (/\blearnership\b|\bapprenticeship\b|\bausbildung\b/.test(combined)) return 'Learnership';
  if (/\bintern(ship)?\b|\bpraktikum\b|\bwerkstudent\b|\bstage\b|\bvacationer\b/.test(combined)) {
    return 'Internship';
  }
  if (/\bgraduate\b|\bgrad program(me)?\b|\bnew grad\b|\btrainee\b/.test(combined)) {
    return 'Graduate Programme';
  }
  if (/\bfreelance\b|\bcontractor\b|\bcontract\b|\bpart[- ]?time gig\b/.test(combined)) {
    return 'Freelance';
  }
  return 'Job';
}

export function inferExperienceLevelFromSignals(title, description, explicitLevel = null) {
  const combined = `${title} ${explicitLevel ?? ''} ${String(description ?? '').slice(0, 600)}`.toLowerCase();
  if (/\bstudent\b|\bwerkstudent\b|\bbursary\b|\bnqf\s*[567]\b|\bundergraduate\b/.test(combined)) {
    return 'student-nqf-6-7';
  }
  if (/\bgraduate\b|\bentry[- ]level\b|\bintern(ship)?\b|\bpraktikum\b|\bberufseinsteiger\b|\btrainee\b/.test(combined)) {
    return 'graduate-entry';
  }
  if (/\bjunior\b|\b1[-–]2\s*years?\b|\bassociate\b/.test(combined)) {
    return 'junior-1-2';
  }
  if (/\bsenior\b|\bstaff\b|\bprincipal\b|\blead\b|\bhead of\b|\bdirector\b|\bmanager\b/.test(combined)) {
    return 'senior-lead';
  }
  if (/\bmid[- ]?level\b|\bintermediate\b|\b3\+?\s*years?\b|\b2[-–]5\s*years?\b/.test(combined)) {
    return 'mid-3-plus';
  }
  return 'unknown';
}

const KNOWN_SKILL_KEYWORDS = [
  'TypeScript',
  'JavaScript',
  'React Native',
  'React',
  'Next.js',
  'Node.js',
  'C#',
  'C++',
  '.NET',
  'ASP.NET',
  'Python',
  'Django',
  'Java',
  'Golang',
  'Go',
  'Rust',
  'SQL',
  'NoSQL',
  'PostgreSQL',
  'AWS',
  'Azure',
  'GCP',
  'Docker',
  'Kubernetes',
  'QA',
  'Playwright',
  'Cypress',
  'Selenium',
  'CI/CD',
  'Git',
  'REST API',
  'GraphQL',
  'HTML',
  'CSS',
  'Tailwind CSS',
  'Linux',
  'IT Support',
  'Active Directory',
  'Helpdesk',
  'AI',
  'Machine Learning',
  'Data Analysis',
  'Excel',
  'Power BI',
  'Figma',
  'DevOps',
];

const GO_TECH_CONTEXT_RE =
  /\bgolang\b|\bgo\s+(?:developer|engineer|programmer|programming|lang|backend|microservices?|services?|apis?|code)\b|\b(?:using|in|with|experience\s+in|proficient\s+in)\s+go(?:\s*[,;/)]|\s+and\s+(?:python|rust|java|typescript|sql|docker|kubernetes))|\b(?:python|rust|java|typescript|c\+\+|c#|node\.?js)\s*[,/&]\s*go\b/i;

const REACT_ENGLISH_VERB_RE =
  /\breact\s+(?:quickly|calmly|well|promptly|positively|effectively|appropriately|decisively|to|under|with|in)\b/i;

const REACT_TECH_CONTEXT_RE =
  /\breact\.?js\b|\breact\s+(?:native|developer|engineer|hooks?|components?|redux|router|frontend|ecosystem|1[6-9])\b|\b(?:typescript|javascript|next\.?js|frontend|front-end|redux|tailwind|node\.?js|html|css|skills?)\b[\s\S]{0,80}\breact\b|\breact\b[\s\S]{0,80}\b(?:typescript|javascript|next\.?js|frontend|front-end|redux|tailwind|node\.?js|html|css)\b/i;

export function extractSkillsFromSignals(title, description, tags = []) {
  const skills = new Set();
  for (const tag of tags ?? []) {
    const clean = String(tag).trim();
    if (clean.length >= 2 && clean.length <= 40) skills.add(clean);
  }
  const text = `${title} ${description ?? ''}`;
  for (const kw of KNOWN_SKILL_KEYWORDS) {
    if (kw === 'Go') {
      if (GO_TECH_CONTEXT_RE.test(text)) skills.add('Go');
    } else if (kw === 'React') {
      if (
        !REACT_ENGLISH_VERB_RE.test(text) &&
        (/\breact\.?js\b/i.test(text) || REACT_TECH_CONTEXT_RE.test(text))
      ) {
        skills.add('React');
      }
    } else if (textContainsWholeSkill(text, kw)) {
      skills.add(kw);
    }
    if (skills.size >= 14) break;
  }
  return Array.from(skills);
}

export function extractQualificationsFromText(text) {
  if (!text) return [];
  const found = [];
  const patterns = [
    { regex: /\bNQF\s*[4-8]\b/i, label: 'SAQA NQF qualification referenced' },
    { regex: /\b(BSc|B\.Sc|Bachelor(?:'s)?|BCom|BTech|BEng)\b/i, label: "Bachelor's / Undergraduate Degree" },
    { regex: /\b(National Diploma|Advanced Diploma|Diploma)\b/i, label: 'Diploma / Advanced Diploma' },
    { regex: /\b(MSc|Master(?:'s)?|Honours|PhD)\b/i, label: 'Postgraduate / Honours / Master’s' },
    { regex: /\b(Matric|Grade 12|NSC|A-Levels)\b/i, label: 'Matric / Secondary Certificate' },
    { regex: /\b(Ausbildung|Fachinformatiker)\b/i, label: 'German Dual Vocational Training (Ausbildung)' },
  ];
  for (const p of patterns) {
    if (p.regex.test(text)) found.push(p.label);
  }
  return found;
}

export function extractLanguagesFromText(text) {
  if (!text) return [];
  const langs = [];
  const checks = [
    { regex: /\benglish\b|\benglisch\b/i, label: 'English' },
    { regex: /\bgerman\b|\bdeutsch\b/i, label: 'German' },
    { regex: /\bdutch\b|\bnederlands\b/i, label: 'Dutch' },
    { regex: /\bfrench\b|\bfrançais\b/i, label: 'French' },
    { regex: /\bafrikaans\b/i, label: 'Afrikaans' },
    { regex: /\bisizulu\b|\bzulu\b/i, label: 'isiZulu' },
  ];
  for (const c of checks) {
    if (c.regex.test(text)) langs.push(c.label);
  }
  return langs;
}

export function detectDisabilityMention(text) {
  if (!text) return null;
  if (
    /\b(disability[- ]?friendly|people with disabilities|persons with disabilities|pwd\b|reasonable accommodation|disability inclusion|employment equity.*disabilit|schwerbehindert)/i.test(
      text
    )
  ) {
    return true;
  }
  return null;
}

export function detectVisaSponsorshipMention(text) {
  if (!text) return null;
  if (
    /\b(do not provide visa|no visa sponsorship|unable to sponsor|without visa sponsorship|must have existing right to work|no sponsorship available|cannot sponsor)\b/i.test(
      text
    )
  ) {
    return false;
  }
  if (
    /\b(visa sponsorship|sponsor(s|ing)? visa|relocation package|relocation support|blue card|eu blue card|kennismigrant|skilled worker sponsorship)\b/i.test(
      text
    )
  ) {
    return true;
  }
  return null;
}

export function computeDaysAgo(postedAtIso, now = new Date()) {
  if (!postedAtIso) return null;
  const ms = Date.parse(postedAtIso);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor((now.getTime() - ms) / 86400000));
}

export function safeIsoDate(input) {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'number') {
    const ms = input < 1e12 ? input * 1000 : input;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function buildDedupeKey(organization, title, countryCode) {
  const norm = (s) =>
    String(s ?? '')
      .toLowerCase()
      .replace(/\(m\/w\/d\)|\(w\/m\/d\)|\(f\/m\/d\)/gi, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return `${norm(organization)}::${norm(title)}::${countryCode ?? 'GLOBAL'}`;
}

/* -------------------------------------------------------------------------- */
/* Multilingual Query Expansion                                               */
/* -------------------------------------------------------------------------- */

const MULTILINGUAL_SYNONYMS = [
  { countries: ['ZA'], terms: ['bursary', 'beurs', 'studiebeurs'] },
  { countries: ['ZA'], terms: ['software developer', 'sagteware-ontwikkelaar', 'programmeerder'] },
  { countries: ['GB'], terms: ['internship', 'industrial placement', 'summer internship', 'graduate scheme'] },
  { countries: ['US'], terms: ['graduate programme', 'new grad', 'early career', 'university grad', 'co-op'] },
  { countries: ['CA'], terms: ['software developer', 'développeur logiciel', 'ingénieur logiciel', 'développeur web'] },
  { countries: ['CA'], terms: ['internship', 'stage', 'stagiaire', 'programme coop'] },
  { countries: ['CA'], terms: ['scholarship', 'bourse', "bourse d'études"] },
  {
    countries: ['DE'],
    terms: [
      'software developer',
      'softwareentwickler',
      'entwickler',
      'software engineer',
      'frontend-entwickler',
      'backend-entwickler',
      'fullstack-entwickler',
    ],
  },
  { countries: ['DE'], terms: ['student', 'working student', 'werkstudent', 'studierende', 'duales studium', 'ausbildung'] },
  { countries: ['DE'], terms: ['internship', 'graduate', 'praktikum', 'trainee', 'berufseinsteiger', 'absolvent'] },
  { countries: ['DE'], terms: ['scholarship', 'funding', 'stipendium', 'förderung', 'daad'] },
  { countries: ['DE'], terms: ['qa', 'support', 'qualitätssicherung', 'testautomatisierung', 'it-support', 'systemadministrator'] },
  { countries: ['AU'], terms: ['internship', 'cadetship', 'vacationer program', 'graduate program'] },
  { countries: ['NL'], terms: ['software developer', 'softwareontwikkelaar', 'ontwikkelaar', 'programmeur'] },
  { countries: ['NL'], terms: ['internship', 'stage', 'afstudeerstage', 'meeloopstage', 'traineeship'] },
];

export function expandMultilingualQueryTerms(query, targetCountries = []) {
  const clean = String(query ?? '').trim().toLowerCase();
  if (!clean) return [];

  const expanded = new Set([clean]);
  for (const token of clean.split(/[\s,;/]+/).filter((t) => t.length >= 2)) {
    expanded.add(token);
  }

  const filterCountries = targetCountries.length > 0 && !targetCountries.includes('REMOTE_WORLDWIDE');
  for (const group of MULTILINGUAL_SYNONYMS) {
    if (filterCountries && !group.countries.some((c) => targetCountries.includes(c))) {
      continue;
    }
    const matches = group.terms.some((term) => {
      if (clean.includes(term)) return true;
      return term.split(/\s+/).some((w) => w.length >= 4 && clean.includes(w));
    });
    if (matches) {
      for (const term of group.terms) expanded.add(term);
    }
  }

  return Array.from(expanded);
}

/* -------------------------------------------------------------------------- */
/* Deduplication, Freshness, Legitimacy, Matching, ATS Intelligence           */
/* -------------------------------------------------------------------------- */

const TRUST_TIER_RANK = {
  'verified-official': 6,
  'employer-ats': 5,
  'reputable-board': 4,
  'community-unverified': 2,
  caution: 1,
  flagged: 0,
};

function scoreOpportunityRichness(opp) {
  let score = (TRUST_TIER_RANK[opp.trust?.tier] ?? 1) * 20;
  if (opp.compensation?.isDisclosed) score += 15;
  if (opp.closingAtIso) score += 8;
  if (opp.postedAtIso) score += 5;
  if (opp.countryCode) score += 5;
  if ((opp.description?.length ?? 0) > 300) score += 6;
  if ((opp.requiredSkills?.length ?? 0) > 0) score += 4;
  return score;
}

function normalizeUrlKey(url) {
  try {
    const parsed = new URL(String(url).trim());
    return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return String(url ?? '').trim().toLowerCase();
  }
}

export function deduplicateOpportunities(opportunities) {
  if (!opportunities || opportunities.length === 0) {
    return {
      opportunities: [],
      stats: { inputCount: 0, uniqueCount: 0, duplicatesMerged: 0, duplicateGroups: [] },
    };
  }

  const byKey = new Map();
  const urlToKey = new Map();

  for (const opp of opportunities) {
    const urlKey = normalizeUrlKey(opp.provenance?.listingUrl);
    const dedupeKey = opp.provenance?.dedupeKey || buildDedupeKey(opp.organization, opp.title, opp.countryCode);
    const existingGroupKey = urlToKey.get(urlKey) ?? (byKey.has(dedupeKey) ? dedupeKey : null);
    const groupKey = existingGroupKey ?? dedupeKey;
    urlToKey.set(urlKey, groupKey);

    const bucket = byKey.get(groupKey);
    if (bucket) bucket.push(opp);
    else byKey.set(groupKey, [opp]);
  }

  const deduplicated = [];
  const duplicateGroups = [];
  let duplicatesMerged = 0;

  for (const group of byKey.values()) {
    if (group.length === 1) {
      deduplicated.push(group[0]);
      continue;
    }
    const sorted = [...group].sort((a, b) => scoreOpportunityRichness(b) - scoreOpportunityRichness(a));
    const canonical = {
      ...sorted[0],
      provenance: {
        ...sorted[0].provenance,
        mergedFromSources: [...(sorted[0].provenance?.mergedFromSources ?? [])],
      },
    };
    const mergedIds = [];
    for (const dup of sorted.slice(1)) {
      duplicatesMerged += 1;
      mergedIds.push(dup.id);
      const alreadyRecorded = canonical.provenance.mergedFromSources.some(
        (m) => m.listingUrl === dup.provenance.listingUrl
      );
      if (!alreadyRecorded && dup.provenance.listingUrl !== canonical.provenance.listingUrl) {
        canonical.provenance.mergedFromSources.push({
          sourceId: dup.provenance.sourceId,
          sourceName: dup.provenance.sourceName,
          listingUrl: dup.provenance.listingUrl,
        });
      }
      if (!canonical.closingAtIso && dup.closingAtIso) canonical.closingAtIso = dup.closingAtIso;
      if (!canonical.compensation.isDisclosed && dup.compensation.isDisclosed) {
        canonical.compensation = dup.compensation;
      }
      if (canonical.disabilityFriendly === null && dup.disabilityFriendly !== null) {
        canonical.disabilityFriendly = dup.disabilityFriendly;
      }
      if (canonical.visaSponsorship === null && dup.visaSponsorship !== null) {
        canonical.visaSponsorship = dup.visaSponsorship;
      }
    }
    deduplicated.push(canonical);
    duplicateGroups.push({
      canonicalId: canonical.id,
      mergedIds,
      reason: `Matched normalized title/organization or canonical URL (${canonical.provenance.dedupeKey})`,
    });
  }

  return {
    opportunities: deduplicated,
    stats: {
      inputCount: opportunities.length,
      uniqueCount: deduplicated.length,
      duplicatesMerged,
      duplicateGroups,
    },
  };
}

export const DEFAULT_FRESHNESS_THRESHOLDS = {
  newWindowDays: 3,
  closingSoonWindowDays: 5,
  staleWindowDays: 35,
};

export function evaluateOpportunityFreshness(
  opp,
  now = new Date(),
  thresholds = DEFAULT_FRESHNESS_THRESHOLDS
) {
  const notes = [];
  if (opp.listingStatus === 'removed' || opp.listingStatus === 'access-unavailable') {
    notes.push(
      opp.listingStatus === 'removed'
        ? 'Listing marked as removed at source.'
        : 'Source endpoint or listing URL is currently unavailable.'
    );
    return {
      opportunityId: opp.id,
      status: opp.listingStatus,
      daysSincePosted: opp.postedDaysAgo ?? null,
      daysUntilClosing: null,
      notes,
      shouldSuppressFromDailyHunt: true,
    };
  }

  let daysSincePosted = opp.postedDaysAgo ?? null;
  if (opp.postedAtIso) {
    const postedMs = Date.parse(opp.postedAtIso);
    if (Number.isFinite(postedMs)) {
      daysSincePosted = Math.max(0, Math.floor((now.getTime() - postedMs) / 86400000));
    }
  }

  let daysUntilClosing = null;
  if (opp.closingAtIso) {
    const closingMs = Date.parse(opp.closingAtIso);
    if (Number.isFinite(closingMs)) {
      daysUntilClosing = Math.ceil((closingMs - now.getTime()) / 86400000);
    }
  }

  let status = 'active';
  let shouldSuppressFromDailyHunt = false;

  if (daysUntilClosing !== null && daysUntilClosing < 0) {
    status = 'expired';
    shouldSuppressFromDailyHunt = true;
    notes.push(`Closing date passed ${Math.abs(daysUntilClosing)} day(s) ago.`);
  } else if (daysUntilClosing !== null && daysUntilClosing <= thresholds.closingSoonWindowDays) {
    status = 'closing-soon';
    notes.push(daysUntilClosing === 0 ? 'Closes today — prioritise immediately.' : `Closes in ${daysUntilClosing} day(s).`);
  } else if (daysSincePosted !== null && daysSincePosted > thresholds.staleWindowDays && daysUntilClosing === null) {
    status = 'stale';
    shouldSuppressFromDailyHunt = true;
    notes.push(`Posted ${daysSincePosted} days ago with no confirmed closing date; verify vacancy is still open.`);
  } else if (opp.isUserSubmitted && opp.trust?.isSocialOrUnverifiedSource) {
    status = 'unverified';
    notes.push('User-submitted social/community link; opening status not confirmed by official ATS.');
  } else if (daysSincePosted !== null && daysSincePosted <= thresholds.newWindowDays) {
    status = 'new';
    notes.push(daysSincePosted === 0 ? 'Posted today.' : `Posted ${daysSincePosted} day(s) ago.`);
  } else {
    status = 'active';
    notes.push(
      daysSincePosted !== null
        ? `Posted ${daysSincePosted} day(s) ago.`
        : 'Posting date not supplied by source; verify recency on listing page.'
    );
  }

  return {
    opportunityId: opp.id,
    status,
    daysSincePosted,
    daysUntilClosing,
    notes,
    shouldSuppressFromDailyHunt,
  };
}

export function applyFreshnessAudit(
  opportunities,
  now = new Date(),
  thresholds = DEFAULT_FRESHNESS_THRESHOLDS
) {
  const assessments = [];
  const updated = opportunities.map((opp) => {
    const assessment = evaluateOpportunityFreshness(opp, now, thresholds);
    assessments.push(assessment);
    return {
      ...opp,
      postedDaysAgo: assessment.daysSincePosted,
      listingStatus: assessment.status,
      freshnessNotes: assessment.notes,
    };
  });
  return { opportunities: updated, assessments };
}

const SCAM_SIGNAL_PATTERNS = [
  {
    regex: /\b(registration fee|processing fee|pay a fee|application fee|pay for training|deposit required|upfront payment)\b/i,
    warning: 'Requests upfront payment or application/training fee — high scam risk.',
    penalty: 45,
  },
  {
    regex: /\b(bank account details|banking pin|id copy via whatsapp|send id on whatsapp|telegram only)\b/i,
    warning: 'Requests sensitive ID/bank info over informal chat — high phishing risk.',
    penalty: 40,
  },
  {
    regex: /\b(whatsapp\s*\+?\d|dm on whatsapp|contact via telegram|inbox me)\b/i,
    warning: 'Informal messaging-app application channel instead of an official portal.',
    penalty: 22,
  },
  {
    regex: /@(gmail\.com|yahoo\.com|hotmail\.com|outlook\.com)\b/i,
    warning: 'Uses a free webmail address rather than a verified corporate/institutional domain.',
    penalty: 18,
  },
  {
    regex: /\b(guaranteed job|earn \$\d+,?000 weekly from home|no experience needed.*\$\d{4,})\b/i,
    warning: 'Unrealistic guaranteed-income phrasing typical of recruitment scams.',
    penalty: 35,
  },
];

const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'rb.gy', 'shorturl.at'];
const SOCIAL_HOSTS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  'tiktok.com',
  'wa.me',
  't.me',
  'twitter.com',
  'x.com',
];
const KNOWN_ATS_HOSTS = [
  'greenhouse.io',
  'lever.co',
  'myworkdayjobs.com',
  'workday.com',
  'ashbyhq.com',
  'smartrecruiters.com',
  'icims.com',
  'taleo.net',
  'workable.com',
  'mcidirecthire.com',
  'bamboohr.com',
];

export function evaluateLegitimacy(opp) {
  const signals = new Set(opp.trust?.signals ?? []);
  const warnings = new Set(opp.trust?.warnings ?? []);

  let score = opp.trust?.score ?? 75;
  let isSocialOrUnverifiedSource = Boolean(opp.trust?.isSocialOrUnverifiedSource);
  let requiresManualVerification = Boolean(opp.trust?.requiresManualVerification);

  const url = opp.provenance?.directApplyUrl || opp.provenance?.listingUrl || '';
  let hostname = '';
  try {
    const parsed = new URL(url);
    hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:') {
      warnings.add('Destination URL does not use HTTPS.');
      score -= 15;
    }
  } catch {
    warnings.add('Listing URL is malformed or missing.');
    score -= 25;
    requiresManualVerification = true;
  }

  if (URL_SHORTENERS.some((s) => hostname === s || hostname.endsWith(`.${s}`))) {
    warnings.add('Uses a URL shortener — destination domain is hidden until clicked.');
    score -= 20;
    requiresManualVerification = true;
  }

  if (SOCIAL_HOSTS.some((s) => hostname === s || hostname.endsWith(`.${s}`))) {
    isSocialOrUnverifiedSource = true;
    requiresManualVerification = true;
    warnings.add(
      'Originates from a social platform without official ATS verification. Confirm on the employer’s official careers site before submitting personal documents.'
    );
    score = Math.min(score, 55);
  }

  if (KNOWN_ATS_HOSTS.some((ats) => hostname.includes(ats))) {
    signals.add(`Hosted on recognised ATS domain (${hostname})`);
    score = Math.max(score, 88);
  }

  const combinedText = `${opp.title}\n${opp.description}`;
  for (const rule of SCAM_SIGNAL_PATTERNS) {
    if (rule.regex.test(combinedText)) {
      warnings.add(rule.warning);
      score -= rule.penalty;
      requiresManualVerification = true;
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const isSuspicious = score < 50 || warnings.size >= 2;

  let tier = opp.trust?.tier ?? 'reputable-board';
  if (score < 40) tier = 'flagged';
  else if (isSocialOrUnverifiedSource) tier = 'community-unverified';
  else if (score < 65 || warnings.size > 0) tier = 'caution';

  return {
    tier,
    score,
    signals: Array.from(signals),
    warnings: Array.from(warnings),
    isSuspicious,
    requiresManualVerification,
    isSocialOrUnverifiedSource,
  };
}

export function applyLegitimacyAudit(opportunities) {
  return opportunities.map((opp) => ({
    ...opp,
    trust: evaluateLegitimacy(opp),
  }));
}

const SKILL_ALIAS_MAP = {
  js: 'javascript',
  'javascript': 'javascript',
  'ecmascript': 'javascript',
  ts: 'typescript',
  'typescript': 'typescript',
  golang: 'go',
  go: 'go',
  'go lang': 'go',
  postgres: 'postgresql',
  postgresql: 'postgresql',
  k8s: 'kubernetes',
  kubernetes: 'kubernetes',
  node: 'node.js',
  nodejs: 'node.js',
  'node.js': 'node.js',
  nextjs: 'next.js',
  'next.js': 'next.js',
  vuejs: 'vue.js',
  'vue.js': 'vue.js',
  reactjs: 'react',
  'react.js': 'react',
  react: 'react',
  'react native': 'react native',
  'c sharp': 'c#',
  'csharp': 'c#',
  'c#': 'c#',
  cpp: 'c++',
  'c++': 'c++',
  dotnet: '.net',
  '.net': '.net',
  'asp.net core': 'asp.net',
  'asp.net': 'asp.net',
  'ms excel': 'excel',
  'microsoft excel': 'excel',
  excel: 'excel',
  'amazon web services': 'aws',
  aws: 'aws',
  'microsoft azure': 'azure',
  azure: 'azure',
  'google cloud': 'gcp',
  gcp: 'gcp',
  'rest api': 'rest apis',
  'rest apis': 'rest apis',
  'restful apis': 'rest apis',
  'tailwind': 'tailwind css',
  'tailwind css': 'tailwind css',
};

function canonicalizeSkillName(raw) {
  const clean = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return SKILL_ALIAS_MAP[clean] ?? clean;
}

function getAliasesForCanonicalSkill(canonical) {
  const aliases = new Set([canonical]);
  for (const [alias, target] of Object.entries(SKILL_ALIAS_MAP)) {
    if (target === canonical) aliases.add(alias);
  }
  return Array.from(aliases);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textContainsWholeSkill(text, skillName) {
  if (!text || !skillName) return false;
  const canonical = canonicalizeSkillName(skillName);
  const candidates = getAliasesForCanonicalSkill(canonical);

  for (const cand of candidates) {
    if (!cand) continue;
    if (cand === 'go') {
      if (GO_TECH_CONTEXT_RE.test(text)) return true;
      continue;
    }
    if (cand === 'react') {
      if (
        !REACT_ENGLISH_VERB_RE.test(text) &&
        /(?<![a-z0-9+#.])react(?:\.?js)?(?![a-z0-9+#.]|\s+native\b)/i.test(text)
      ) {
        return true;
      }
      continue;
    }
    const pattern = new RegExp(
      `(?<![a-z0-9+#.])${escapeRegExp(cand).replace(/\\ /g, '\\s+')}(?![a-z0-9+#.])`,
      'i'
    );
    if (pattern.test(text)) return true;
  }
  return false;
}

export function computeExplainableMatch(opp, profile) {
  const neutralUnknownFields = [];
  const reasons = [];
  const dimensions = [];

  const profileSkillCanonicals = new Set(
    (profile.skills ?? []).map((s) => canonicalizeSkillName(s)).filter(Boolean)
  );
  const cvTextRaw = `${profile.cvText ?? ''} ${profile.qualification ?? ''} ${(profile.targetRoles ?? []).join(' ')}`;
  const oppTextRaw = `${opp.title} ${opp.description} ${(opp.requiredSkills ?? []).join(' ')}`;

  const matchedSkills = [];
  const missingOrUnlistedSkills = [];

  if ((opp.requiredSkills?.length ?? 0) > 0) {
    for (const req of opp.requiredSkills) {
      const reqCanonical = canonicalizeSkillName(req);
      const isMatch =
        profileSkillCanonicals.has(reqCanonical) ||
        textContainsWholeSkill(cvTextRaw, req);
      if (isMatch) matchedSkills.push(req);
      else missingOrUnlistedSkills.push(req);
    }
  } else {
    for (const skill of profile.skills ?? []) {
      if (textContainsWholeSkill(oppTextRaw, skill)) matchedSkills.push(skill);
    }
  }

  let skillScore = 62;
  let skillStatus = 'neutral-unknown';
  let skillExplanation = 'No structured skill tags listed; check description details.';

  if ((opp.requiredSkills?.length ?? 0) > 0) {
    const ratio = matchedSkills.length / opp.requiredSkills.length;
    skillScore = Math.round(35 + ratio * 65);
    skillStatus = ratio >= 0.5 ? 'strong' : ratio > 0 ? 'partial' : 'mismatch';
    skillExplanation =
      matchedSkills.length > 0
        ? `Matches ${matchedSkills.length}/${opp.requiredSkills.length} listed skills (${matchedSkills.slice(0, 4).join(', ')}).`
        : 'None of your listed profile skills matched the extracted requirement tags.';
    if (matchedSkills.length > 0) reasons.push(`Skills match: ${matchedSkills.slice(0, 4).join(', ')}`);
  } else if (matchedSkills.length > 0) {
    skillScore = Math.min(95, 65 + matchedSkills.length * 8);
    skillStatus = 'strong';
    skillExplanation = `Profile skills found in listing text: ${matchedSkills.slice(0, 4).join(', ')}.`;
    reasons.push(`CV keywords found: ${matchedSkills.slice(0, 4).join(', ')}`);
  } else {
    neutralUnknownFields.push('requiredSkills');
  }

  dimensions.push({
    name: 'skills',
    label: 'Skills & Role Alignment',
    score: skillScore,
    weight: 0.4,
    status: skillStatus,
    explanation: skillExplanation,
  });

  let qualScore = 68;
  let qualStatus = 'neutral-unknown';
  let qualExplanation = 'No explicit qualification threshold stated (treated neutrally).';
  if ((opp.qualifications?.length ?? 0) > 0) {
    const profileQual = `${profile.qualification ?? ''} ${profile.nqfOrFrameworkLevel ?? ''} ${profile.cvText ?? ''}`.toLowerCase();
    const matchedQual = opp.qualifications.some((q) => {
      const qLower = q.toLowerCase();
      return (
        (qLower.includes('bachelor') && /\b(bsc|bachelor|bcom|beng|nqf\s*7)\b/.test(profileQual)) ||
        (qLower.includes('diploma') && /\b(diploma|nqf\s*6)\b/.test(profileQual)) ||
        (qLower.includes('nqf') && /\bnqf\b/.test(profileQual)) ||
        (qLower.includes('matric') && /\b(matric|grade 12|nsc|nqf\s*[4-8]|diploma|bsc)\b/.test(profileQual)) ||
        (qLower.includes('postgraduate') && /\b(honours|msc|master|phd|nqf\s*[89])\b/.test(profileQual))
      );
    });
    if (matchedQual) {
      qualScore = 92;
      qualStatus = 'strong';
      qualExplanation = `Qualification profile (${profile.nqfOrFrameworkLevel || profile.qualification}) aligns with listing criteria.`;
      reasons.push('Qualification level aligns');
    } else {
      qualScore = 58;
      qualStatus = 'partial';
      qualExplanation = `Listing cites: ${opp.qualifications.join('; ')} — confirm equivalence on your target country framework.`;
    }
  } else {
    neutralUnknownFields.push('qualifications');
  }

  dimensions.push({
    name: 'qualification',
    label: 'Qualification Framework',
    score: qualScore,
    weight: 0.15,
    status: qualStatus,
    explanation: qualExplanation,
  });

  let locScore = 60;
  let locStatus = 'partial';
  let locExplanation = 'Location compatibility depends on local residency/relocation.';
  const sameCountry = opp.countryCode !== null && opp.countryCode === profile.countryCode;
  const inTargetCountries = opp.countryCode !== null && (profile.targetCountries ?? []).includes(opp.countryCode);
  const eligLower = (opp.remoteEligibility ?? []).join(' ').toLowerCase();
  const profileCountryEligible =
    (eligLower.includes('south africa') && profile.countryCode === 'ZA') ||
    (eligLower.includes('emea') && profile.countryCode === 'ZA');

  if (opp.workMode === 'remote-worldwide') {
    locScore = 96;
    locStatus = 'strong';
    locExplanation = 'Remote Worldwide eligibility matches location-independent preference.';
    reasons.push('Remote Worldwide eligible');
  } else if (
    (opp.workMode === 'remote-country' || opp.workMode === 'remote-region') &&
    (sameCountry || profileCountryEligible)
  ) {
    locScore = 90;
    locStatus = 'strong';
    locExplanation = `Remote scope (${(opp.remoteEligibility ?? []).join(', ') || opp.countryName || 'Regional'}) covers your base location.`;
    reasons.push(`Remote eligible (${opp.countryName ?? 'Regional'})`);
  } else if (sameCountry) {
    const cityMatch =
      opp.city &&
      profile.city &&
      opp.city.toLowerCase().includes(profile.city.split(',')[0].trim().toLowerCase());
    locScore = cityMatch ? 95 : 82;
    locStatus = 'strong';
    locExplanation = cityMatch
      ? `Located in your city (${opp.city}).`
      : `Located in your home country (${opp.countryName}).`;
    reasons.push(cityMatch ? `Local match (${opp.city})` : `Domestic (${opp.countryName})`);
  } else if (inTargetCountries) {
    locScore = 76;
    locStatus = 'partial';
    locExplanation = `In your target country (${opp.countryName}); verify relocation or local tax residency requirements.`;
  } else if (opp.countryCode === null && opp.workMode === 'remote-region') {
    locScore = 66;
    locStatus = 'neutral-unknown';
    locExplanation = 'Regional remote restrictions listed; confirm timezone/tax eligibility.';
    neutralUnknownFields.push('countryCode');
  } else {
    locScore = 44;
    locStatus = 'mismatch';
    locExplanation = `Based in ${opp.countryName ?? 'another region'} (${opp.workMode}); outside your primary location unless relocating.`;
  }

  dimensions.push({
    name: 'location-remote',
    label: 'Location & Remote Scope',
    score: locScore,
    weight: 0.2,
    status: locStatus,
    explanation: locExplanation,
  });

  let authScore = 70;
  let authStatus = 'neutral-unknown';
  let authExplanation = 'Visa/work-authorisation policy not specified (not penalised).';
  if (sameCountry || opp.workMode === 'remote-worldwide') {
    authScore = 94;
    authStatus = 'strong';
    authExplanation = sameCountry
      ? `Domestic opportunity in ${opp.countryName}.`
      : 'Remote Worldwide role typically engages international contractors or EOR.';
  } else if (opp.visaSponsorship === true) {
    authScore = 92;
    authStatus = 'strong';
    authExplanation = 'Listing explicitly states visa sponsorship or relocation support.';
    reasons.push('Visa sponsorship stated');
  } else if (opp.visaSponsorship === false) {
    authScore = 35;
    authStatus = 'mismatch';
    authExplanation = 'Listing explicitly states no visa sponsorship is offered.';
  } else {
    neutralUnknownFields.push('visaSponsorship');
  }

  dimensions.push({
    name: 'work-auth',
    label: 'Work Authorisation / Visa',
    score: authScore,
    weight: 0.1,
    status: authStatus,
    explanation: authExplanation,
  });

  let expScore = 70;
  let expStatus = 'neutral-unknown';
  let expExplanation = 'Experience band not explicitly specified (treated neutrally).';
  const EXP_ORDER = ['student-nqf-6-7', 'graduate-entry', 'junior-1-2', 'mid-3-plus', 'senior-lead'];
  if (opp.experienceLevel !== 'unknown' && profile.experienceLevel !== 'unknown') {
    const oppIdx = EXP_ORDER.indexOf(opp.experienceLevel);
    const profIdx = EXP_ORDER.indexOf(profile.experienceLevel);
    const diff = Math.abs(oppIdx - profIdx);
    if (diff === 0) {
      expScore = 95;
      expStatus = 'strong';
      expExplanation = 'Experience tier matches your profile.';
      reasons.push('Experience tier aligns');
    } else if (diff === 1) {
      expScore = 78;
      expStatus = 'partial';
      expExplanation = 'Adjacent experience tier — worth considering with strong project evidence.';
    } else {
      expScore = 45;
      expStatus = 'mismatch';
      expExplanation = `Role targets ${opp.experienceLevel}, whereas active profile is ${profile.experienceLevel}.`;
    }
  } else {
    neutralUnknownFields.push('experienceLevel');
  }

  dimensions.push({
    name: 'experience',
    label: 'Experience Tier',
    score: expScore,
    weight: 0.1,
    status: expStatus,
    explanation: expExplanation,
  });

  let incScore = 70;
  let incStatus = 'neutral-unknown';
  let incExplanation = 'Disability accommodation not explicitly stated in listing (neutral).';
  if (profile.disabilityPreference?.enabled && opp.disabilityFriendly === true) {
    incScore = 100;
    incStatus = 'strong';
    incExplanation =
      'Explicitly mentions disability inclusion or reasonable accommodation (matched to your private preference).';
    reasons.push('Disability-inclusive / accommodation stated');
  } else if (opp.disabilityFriendly === null) {
    neutralUnknownFields.push('disabilityFriendly');
  }

  dimensions.push({
    name: 'inclusivity',
    label: 'Inclusion & Accommodation',
    score: incScore,
    weight: 0.05,
    status: incStatus,
    explanation: incExplanation,
  });

  if (!opp.compensation?.isDisclosed) neutralUnknownFields.push('compensation');
  if (!opp.closingAtIso) neutralUnknownFields.push('closingDate');

  const weightedTotal = dimensions.reduce((sum, d) => sum + d.score * d.weight, 0);
  const overallScore = Math.max(10, Math.min(99, Math.round(weightedTotal)));

  return {
    opportunityId: opp.id,
    overallScore,
    matchedSkills,
    missingOrUnlistedSkills,
    dimensions,
    reasons,
    neutralUnknownFields,
    profileIdUsed: profile.id,
  };
}

const ATS_RULES = [
  {
    vendor: 'Workday',
    hostPatterns: ['myworkdayjobs.com', 'workday.com'],
    typicalStepsHint: [
      'Reported Workday pattern: usually requires creating a company-specific Workday account.',
      'Reported Workday pattern: resume auto-parse often splits education/work dates — review parsed fields manually before submitting.',
    ],
  },
  {
    vendor: 'Greenhouse',
    hostPatterns: ['boards.greenhouse.io', 'job-boards.greenhouse.io', 'grnh.se'],
    typicalStepsHint: [
      'Reported Greenhouse pattern: single-page form with resume upload, optional portfolio/GitHub URLs, and employer-specific screening questions.',
    ],
  },
  {
    vendor: 'Lever',
    hostPatterns: ['jobs.lever.co', 'api.lever.co'],
    typicalStepsHint: [
      'Reported Lever pattern: lightweight single-page form supporting PDF CV upload plus LinkedIn/GitHub/portfolio links.',
    ],
  },
  {
    vendor: 'Ashby',
    hostPatterns: ['jobs.ashbyhq.com', 'ashbyhq.com'],
    typicalStepsHint: [
      'Reported Ashby pattern: concise application form often paired with custom role-specific technical questions.',
    ],
  },
  {
    vendor: 'Taleo',
    hostPatterns: ['taleo.net'],
    typicalStepsHint: [
      'Reported Taleo pattern: multi-step enterprise portal with mandatory profile fields and screening questionnaires.',
    ],
  },
  {
    vendor: 'SmartRecruiters',
    hostPatterns: ['jobs.smartrecruiters.com', 'smartrecruiters.com'],
    typicalStepsHint: [
      'Reported SmartRecruiters pattern: CV upload plus step-by-step experience verification.',
    ],
  },
  {
    vendor: 'iCIMS',
    hostPatterns: ['icims.com'],
    typicalStepsHint: [
      'Reported iCIMS pattern: candidate portal registration with step-by-step questionnaire.',
    ],
  },
  {
    vendor: 'Workable',
    hostPatterns: ['apply.workable.com', 'workable.com'],
    typicalStepsHint: [
      'Reported Workable pattern: clean single-page form with CV parse and knock-out eligibility questions.',
    ],
  },
  {
    vendor: 'MCIDirectHire',
    hostPatterns: ['mcidirecthire.com'],
    typicalStepsHint: [
      'Reported MCIDirectHire pattern: widely used by South African corporates/banks with structured form + certified document uploads.',
    ],
  },
  {
    vendor: 'Pulse',
    hostPatterns: ['pulsenet', 'pulsejobs', 'pulse.'],
    typicalStepsHint: [
      'Reported Pulse pattern: structured portal registration and attachment checklist.',
    ],
  },
  {
    vendor: 'BambooHR',
    hostPatterns: ['bamboohr.com'],
    typicalStepsHint: [
      'Reported BambooHR pattern: brief direct form with CV and short cover note.',
    ],
  },
];

const AGGREGATOR_REDIRECT_HOSTS = [
  'remotive.com',
  'arbeitnow.com',
  'jobicy.com',
  'himalayas.app',
  'themuse.com',
  'adzuna.',
  'remoteok.com',
  'workingnomads.com',
  'weworkremotely.com',
];

export function detectAtsFromUrl(url) {
  if (!url || !String(url).trim()) {
    return {
      vendor: 'Unknown',
      evidenceLevel: 'unknown',
      confidenceNote: 'No application URL available to inspect.',
      matchedHost: null,
      typicalStepsHint: [],
    };
  }

  let hostname = '';
  try {
    hostname = new URL(String(url).trim()).hostname.toLowerCase();
  } catch {
    return {
      vendor: 'Unknown',
      evidenceLevel: 'unknown',
      confidenceNote: 'Application URL could not be parsed.',
      matchedHost: null,
      typicalStepsHint: [],
    };
  }

  for (const rule of ATS_RULES) {
    if (rule.hostPatterns.some((p) => hostname.includes(p))) {
      return {
        vendor: rule.vendor,
        evidenceLevel: 'confirmed-vacancy',
        confidenceNote: `URL host "${hostname}" directly matches ${rule.vendor} ATS.`,
        matchedHost: hostname,
        typicalStepsHint: rule.typicalStepsHint,
      };
    }
  }

  if (AGGREGATOR_REDIRECT_HOSTS.some((h) => hostname.includes(h))) {
    return {
      vendor: 'JobBoardRedirect',
      evidenceLevel: 'confirmed-vacancy',
      confidenceNote: `URL points to ${hostname} (job board listing page that may redirect to the employer’s ATS upon clicking Apply).`,
      matchedHost: hostname,
      typicalStepsHint: [
        'Reported board flow: clicking Apply on the source board typically opens the employer’s external ATS or email target.',
      ],
    };
  }

  return {
    vendor: 'DirectEmployerPortal',
    evidenceLevel: 'confirmed-employer',
    confidenceNote: `Hosted on "${hostname}" (custom employer or funding portal domain; specific ATS backend not identified from URL alone).`,
    matchedHost: hostname,
    typicalStepsHint: [],
  };
}

export function buildApplicationIntelligence(opp, profile, options = {}) {
  const targetUrl = opp.provenance?.directApplyUrl || opp.provenance?.listingUrl;
  const ats = detectAtsFromUrl(targetUrl);
  const countryMeta = opp.countryCode ? SUPPORTED_COUNTRIES_META[opp.countryCode] ?? null : null;

  const confirmedFacts = [
    {
      label: 'Source & Listing Link',
      detail: `Observed via ${opp.provenance?.sourceName} (${opp.provenance?.accessStatus}).`,
      evidenceLevel: 'confirmed-vacancy',
      sourceUrl: opp.provenance?.listingUrl ?? null,
    },
    {
      label: 'Application Portal Target',
      detail: ats.confidenceNote,
      evidenceLevel: ats.evidenceLevel,
      sourceUrl: targetUrl ?? null,
    },
  ];

  if (opp.closingAtIso) {
    confirmedFacts.push({
      label: 'Closing Deadline',
      detail: `Explicitly stated closing date: ${opp.closingAtIso.slice(0, 10)}.`,
      evidenceLevel: 'confirmed-vacancy',
      sourceUrl: opp.provenance?.listingUrl ?? null,
    });
  }

  if (opp.compensation?.isDisclosed) {
    confirmedFacts.push({
      label: 'Compensation Stated',
      detail: `Source explicitly lists ${opp.compensation.currency ?? ''} ${opp.compensation.minAmount ?? ''}–${opp.compensation.maxAmount ?? ''} (${opp.compensation.interval ?? 'unspecified interval'}).`,
      evidenceLevel: 'confirmed-vacancy',
      sourceUrl: opp.provenance?.listingUrl ?? null,
    });
  }

  if (opp.visaSponsorship !== null && opp.visaSponsorship !== undefined) {
    confirmedFacts.push({
      label: 'Work Authorisation / Visa Note',
      detail: opp.visaSponsorship
        ? 'Listing text explicitly mentions visa sponsorship or relocation support.'
        : 'Listing text explicitly states visa sponsorship is NOT provided.',
      evidenceLevel: 'confirmed-vacancy',
      sourceUrl: opp.provenance?.listingUrl ?? null,
    });
  }

  const reportedPatterns = ats.typicalStepsHint.map((hint) => ({
    label: `Typical ${ats.vendor} Workflow (Reported Pattern)`,
    detail: hint,
    evidenceLevel: 'reported-inferred',
    sourceUrl: null,
  }));

  if (countryMeta) {
    reportedPatterns.push({
      label: `${countryMeta.name} Context`,
      detail: `Regional compliance & local qualification equivalence applies in ${countryMeta.name}; confirm exact portal requirements.`,
      evidenceLevel: 'confirmed-employer',
      sourceUrl: null,
    });
  }

  if (options?.extraAiNotes) {
    for (const note of options.extraAiNotes) {
      reportedPatterns.push({
        label: 'BYOK AI Analysis (Inferred)',
        detail: note,
        evidenceLevel: 'reported-inferred',
        sourceUrl: null,
      });
    }
  }

  const unknowns = [
    'Exact interview stages, technical test format, and hiring timeline (not disclosed by the API/listing; HuntGrid never invents stages).',
  ];
  if (!opp.closingAtIso) {
    unknowns.push('Closing date was not supplied by the source — verify before spending hours tailoring.');
  }
  if (!opp.compensation?.isDisclosed) {
    unknowns.push('Salary/stipend amount was not disclosed by the source.');
  }
  if (opp.visaSponsorship === null || opp.visaSponsorship === undefined) {
    unknowns.push('Visa sponsorship eligibility is undisclosed.');
  }
  if (opp.disabilityFriendly === null || opp.disabilityFriendly === undefined) {
    unknowns.push('Disability accommodation policy is not explicitly stated in this posting.');
  }

  const isFunding =
    opp.category === 'Bursary' ||
    opp.category === 'Scholarship' ||
    opp.category === 'Learnership';

  const documentChecklist = [
    {
      id: 'cv-tailored',
      label: isFunding
        ? 'Updated Academic & Skills CV'
        : `Tailored CV (${profile?.cvFileName || profile?.label || 'Active CV'})`,
      required: true,
      evidenceLevel: 'confirmed-vacancy',
      note: 'Review extracted skills and keep metrics verifiable.',
    },
    {
      id: 'cover-note',
      label: isFunding
        ? 'Motivation Letter / Statement of Purpose (Human-Reviewed)'
        : 'Short Tailored Cover Note (Human-Reviewed)',
      required: false,
      evidenceLevel: 'reported-inferred',
      note: 'Draft with BYOK AI or locally, then edit and approve before copying to the portal.',
    },
  ];

  if (isFunding) {
    documentChecklist.push(
      {
        id: 'academic-transcript',
        label: 'Latest Academic Transcript / Matric Results',
        required: true,
        evidenceLevel: 'reported-inferred',
        note: 'Standard requirement for bursaries & scholarships; confirm certified-copy rules on the official portal.',
      },
      {
        id: 'identity-proof',
        label: 'ID / Passport & University Acceptance or Registration Proof',
        required: true,
        evidenceLevel: 'reported-inferred',
        note: 'Only upload identity documents directly on verified official/HTTPS institutional portals.',
      }
    );
  } else if (profile?.portfolioUrl) {
    documentChecklist.push({
      id: 'portfolio-link',
      label: `Portfolio / GitHub Link (${profile.portfolioUrl})`,
      required: false,
      evidenceLevel: 'reported-inferred',
      note: 'Verify live links work cleanly before pasting into ATS fields.',
    });
  }

  const complianceAndSafetyNotes = [
    'Human-in-the-loop rule: HuntGrid prepares your checklist and draft cover note locally, and NEVER auto-submits applications.',
    `Apply directly via the verified link: ${targetUrl}`,
  ];
  if (opp.trust?.isSocialOrUnverifiedSource) {
    complianceAndSafetyNotes.push(
      'Caution: This opportunity originated from an unverified or social link. Verify the employer domain independently before sharing ID numbers or sensitive data.'
    );
  }
  if (opp.trust?.warnings?.length) {
    complianceAndSafetyNotes.push(...opp.trust.warnings);
  }

  return {
    opportunityId: opp.id,
    generatedAtIso: new Date().toISOString(),
    ats,
    confirmedFacts,
    reportedPatterns,
    unknowns,
    documentChecklist,
    complianceAndSafetyNotes,
    usedAiSynthesis: Boolean(options?.usedAiSynthesis),
  };
}
