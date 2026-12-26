import type { CountryCode, SourceRegistryEntry } from '../../types';

export const SOURCE_REGISTRY: SourceRegistryEntry[] = [
  /* ---------------------- Live Browser-Accessible APIs ---------------------- */
  {
    id: 'remotive',
    name: 'Remotive',
    category: 'global-remote-api',
    accessStatus: 'live-api',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: 'https://remotive.com/api/remote-jobs',
    docsOrTermsUrl: 'https://remotive.com/api-documentation',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: true,
    attributionText: 'Powered by Remotive · Links go directly to original Remotive listings.',
    complianceNote:
      'Public unauthenticated JSON API (24h delayed public feed). Requires Remotive attribution & direct backlink; never gate behind registration.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'arbeitnow',
    name: 'Arbeitnow',
    category: 'regional-job-api',
    accessStatus: 'live-api',
    countriesSupported: ['DE', 'NL', 'GB', 'WORLDWIDE'],
    endpointUrl: 'https://www.arbeitnow.com/api/job-board-api',
    docsOrTermsUrl: 'https://www.arbeitnow.com/blog/job-board-api',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: true,
    attributionText: 'Source: Arbeitnow Job Board API',
    complianceNote:
      'Public unauthenticated JSON API with European/German tech & visa-friendly roles.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'jobicy',
    name: 'Jobicy',
    category: 'global-remote-api',
    accessStatus: 'live-api',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: 'https://jobicy.com/api/jobs?count=30',
    docsOrTermsUrl: 'https://jobicy.com/jobs-rss-feed',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: true,
    attributionText: 'Source: Jobicy · Redirects to original Jobicy listing URL.',
    complianceNote:
      'Public unauthenticated JSON API (unified /api/jobs endpoint). Must credit Jobicy and link apply actions to the original listing URL.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'hn-who-is-hiring',
    name: 'Hacker News (Who is hiring?)',
    category: 'global-remote-api',
    accessStatus: 'live-api',
    countriesSupported: ['WORLDWIDE', 'US', 'GB', 'DE', 'NL', 'CA', 'AU', 'ZA'],
    endpointUrl: 'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=3',
    docsOrTermsUrl: 'https://hn.algolia.com/api',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: true,
    attributionText: 'Source: Hacker News Who is hiring? via Algolia API',
    complianceNote:
      'Public read-only Algolia API with ACAO: *. Filters top-level comments (parent_id === story_id) and links directly to news.ycombinator.com/item?id={id}.',
    supportsDirectSearchUrlBuilder: false,
  },
  {
    id: 'remoteok-api',
    name: 'Remote OK',
    category: 'global-remote-api',
    accessStatus: 'live-api',
    countriesSupported: ['WORLDWIDE', 'US', 'GB', 'CA', 'DE', 'AU', 'NL', 'ZA'],
    endpointUrl: 'https://remoteok.com/api',
    docsOrTermsUrl: 'https://remoteok.com/api',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: true,
    attributionText: 'Source: Remote OK Public API · Follow backlink preserved.',
    complianceNote:
      'Public JSON array with ACAO: *. Item[0] contains legal metadata; requires attribution and follow backlink to Remote OK listing URL.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'ashby-public-boards',
    name: 'Ashby Open Company Boards',
    category: 'employer-ats',
    accessStatus: 'live-ats-board',
    countriesSupported: ['WORLDWIDE', 'US', 'GB', 'CA', 'DE', 'NL', 'AU'],
    endpointUrl: 'https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true',
    docsOrTermsUrl: 'https://developers.ashbyhq.com/docs/public-job-posting-api',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: false,
    attributionText: 'Direct Employer ATS (Ashby Public Job Board API)',
    complianceNote:
      'Verified HTTP 200 + ACAO: * for public company tokens (supabase, linear, posthog, primer, zapier).',
    supportsDirectSearchUrlBuilder: false,
  },
  {
    id: 'smartrecruiters-public-boards',
    name: 'SmartRecruiters Open Company Boards',
    category: 'employer-ats',
    accessStatus: 'live-ats-board',
    countriesSupported: ['ZA', 'GB', 'DE', 'AU', 'US', 'CA', 'NL', 'WORLDWIDE'],
    endpointUrl: 'https://api.smartrecruiters.com/v1/companies/{company}/postings',
    docsOrTermsUrl: 'https://developers.smartrecruiters.com/docs/posting-api',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: false,
    attributionText: 'Direct Employer ATS (SmartRecruiters Public Postings API)',
    complianceNote:
      'Verified HTTP 200 + ACAO: * for StandardBankGroup (ZA), OUTsurance (ZA), Wise (GB), BoschGroup (DE), and Canva (AU).',
    supportsDirectSearchUrlBuilder: false,
  },
  {
    id: 'himalayas',
    name: 'Himalayas',
    category: 'global-remote-api',
    accessStatus: 'live-api',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: 'https://himalayas.app/jobs/api?limit=30',
    docsOrTermsUrl: 'https://himalayas.app/api',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'Source: Himalayas Remote Jobs API',
    complianceNote:
      'Public JSON endpoint (cursor-paginated). Browser requests may require CORS proxy depending on origin; degrades honestly if blocked.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'themuse',
    name: 'The Muse',
    category: 'global-remote-api',
    accessStatus: 'live-api',
    countriesSupported: ['US', 'GB', 'CA', 'DE', 'AU', 'NL', 'WORLDWIDE'],
    endpointUrl: 'https://www.themuse.com/api/public/jobs?page=1',
    docsOrTermsUrl: 'https://www.themuse.com/developers/api/v2',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'Source: The Muse Public Jobs API',
    complianceNote:
      'Observed HTTP 403 (Cloudflare challenge) / 404 on /api/public/jobs during live probe; adapter degrades honestly to `failed` and offers outbound search link.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'greenhouse-public',
    name: 'Greenhouse Open Company Boards',
    category: 'employer-ats',
    accessStatus: 'live-ats-board',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: 'https://boards-api.greenhouse.io/v1/boards/{boardToken}/jobs?content=true',
    docsOrTermsUrl: 'https://developers.greenhouse.io/job-board.html',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: false,
    attributionText: 'Direct Employer ATS (Greenhouse Job Board API)',
    complianceNote:
      'Official public Greenhouse Job Board JSON API for configured company tokens (e.g. gitlab). Degrades honestly if CORS-restricted in browser.',
    supportsDirectSearchUrlBuilder: false,
  },
  {
    id: 'lever-public',
    name: 'Lever Open Company Boards',
    category: 'employer-ats',
    accessStatus: 'live-ats-board',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: 'https://api.lever.co/v0/postings/{company}?mode=json',
    docsOrTermsUrl: 'https://github.com/lever/postings-api',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: false,
    attributionText: 'Direct Employer ATS (Lever Postings API)',
    complianceNote:
      'Official public Lever Postings JSON API for configured companies (e.g. palantir). Degrades honestly if CORS-restricted in browser.',
    supportsDirectSearchUrlBuilder: false,
  },

  /* --------------------- Configurable API-Key Adapters ---------------------- */
  {
    id: 'adzuna',
    name: 'Adzuna Global Search API',
    category: 'aggregator-api',
    accessStatus: 'awaiting-credentials',
    countriesSupported: ['ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: 'https://api.adzuna.com/v1/api/jobs/{country}/search/1',
    docsOrTermsUrl: 'https://developer.adzuna.com/',
    requiresCredentials: true,
    corsBrowserAccessible: true,
    attributionRequired: true,
    attributionText: 'Powered by Adzuna API',
    complianceNote:
      'Supports South Africa (za), UK (gb), US (us), Canada (ca), Germany (de), Australia (au), and Netherlands (nl). Remains inactive (`awaiting-credentials`) until you supply your own Adzuna app_id & app_key.',
    supportsDirectSearchUrlBuilder: true,
  },

  /* ---------------- SA & Global Funding Portals (Directory/RSS) ------------- */
  {
    id: 'zabursaries',
    name: 'ZA Bursaries Directory',
    category: 'funding-portal',
    accessStatus: 'rss-or-directory',
    countriesSupported: ['ZA'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.zabursaries.co.za/',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'External Directory: ZA Bursaries',
    complianceNote:
      'Verified South African bursary directory link-out. No automated scraping; opens official search/category pages or accepts user-imported listing URLs.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'nrf-sa',
    name: 'NRF South Africa (National Research Foundation)',
    category: 'funding-portal',
    accessStatus: 'rss-or-directory',
    countriesSupported: ['ZA'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.nrf.ac.za/funding/',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'Official SA Funding Portal: NRF',
    complianceNote:
      'Official South African research & postgraduate bursary portal. Link-out / user-submitted URL import only.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'sanpc',
    name: 'SANPC / SA National Bursary & Career Portals',
    category: 'funding-portal',
    accessStatus: 'rss-or-directory',
    countriesSupported: ['ZA'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.sanpc.org.za/',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'Official Portal Link-Out: SANPC',
    complianceNote:
      'Official bursary/graduate portal reference. Never scraped silently; provides direct portal navigation & manual URL import.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'daad',
    name: 'DAAD Scholarship Database (Germany)',
    category: 'funding-portal',
    accessStatus: 'rss-or-directory',
    countriesSupported: ['DE'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'Official German Scholarship Database: DAAD',
    complianceNote:
      'Official DAAD scholarship directory link-out with query builder.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'chevening',
    name: 'Chevening Scholarships (UK)',
    category: 'funding-portal',
    accessStatus: 'rss-or-directory',
    countriesSupported: ['GB'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.chevening.org/scholarships/',
    requiresCredentials: false,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'Official UK Government Scholarship: Chevening',
    complianceNote:
      'Official UK FCDO Chevening portal reference. Link-out only.',
    supportsDirectSearchUrlBuilder: true,
  },

  /* ---------------- Honest Restricted / Non-Scraping Platforms -------------- */
  {
    id: 'pnet',
    name: 'PNet (South Africa)',
    category: 'south-africa-board',
    accessStatus: 'partnership-required',
    countriesSupported: ['ZA'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.pnet.co.za/',
    requiresCredentials: true,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'External Search Link: PNet',
    complianceNote:
      'Commercial SA board requiring formal API/feed partnership. HuntGrid never scrapes PNet; provides a legitimate pre-filled search-URL builder.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'careerjunction',
    name: 'CareerJunction (South Africa)',
    category: 'south-africa-board',
    accessStatus: 'partnership-required',
    countriesSupported: ['ZA'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.careerjunction.co.za/',
    requiresCredentials: true,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'External Search Link: CareerJunction',
    complianceNote:
      'Commercial SA board requiring partner agreement. No scraping; legitimate search-URL builder provided.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'careers24',
    name: 'Careers24 (South Africa)',
    category: 'south-africa-board',
    accessStatus: 'partnership-required',
    countriesSupported: ['ZA'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.careers24.com/',
    requiresCredentials: true,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'External Search Link: Careers24',
    complianceNote:
      'Commercial SA board requiring partner agreement. No scraping; legitimate search-URL builder provided.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'linkedin',
    name: 'LinkedIn Jobs',
    category: 'restricted-platform',
    accessStatus: 'prohibited-scraping',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://www.linkedin.com/legal/user-agreement',
    requiresCredentials: true,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'External Search Only: LinkedIn',
    complianceNote:
      'Automated scraping is prohibited under LinkedIn User Agreement & robots policy. Official Jobs API is restricted to vetted partners. Outbound search link only.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'indeed',
    name: 'Indeed',
    category: 'restricted-platform',
    accessStatus: 'developer-terms-restricted',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://developer.indeed.com/docs/indeed-apply/enterprise',
    requiresCredentials: true,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'External Search Only: Indeed',
    complianceNote:
      'Indeed Publisher/Partner APIs are gated by developer terms prohibiting competing job aggregators without approval. Outbound country-aware search link only.',
    supportsDirectSearchUrlBuilder: true,
  },
  {
    id: 'facebook',
    name: 'Facebook / Meta Local Jobs',
    category: 'restricted-platform',
    accessStatus: 'api-permission-restricted',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: null,
    docsOrTermsUrl: 'https://developers.facebook.com/terms/',
    requiresCredentials: true,
    corsBrowserAccessible: false,
    attributionRequired: true,
    attributionText: 'User-Submitted Link Only: Facebook',
    complianceNote:
      'Meta Graph API restricts automated reading of groups/pages without explicit App Review & page permissions; local Jobs tab was deprecated in most markets. Users can manually paste a verified link for trust & preparation review.',
    supportsDirectSearchUrlBuilder: false,
  },
  {
    id: 'user-submitted',
    name: 'User-Submitted Opportunity Link',
    category: 'user-import',
    accessStatus: 'user-submitted',
    countriesSupported: ['WORLDWIDE', 'ZA', 'GB', 'US', 'CA', 'DE', 'AU', 'NL'],
    endpointUrl: null,
    docsOrTermsUrl: '',
    requiresCredentials: false,
    corsBrowserAccessible: true,
    attributionRequired: false,
    attributionText: 'Imported manually by user',
    complianceNote:
      'User-supplied URL/details checked locally for ATS detection, freshness, and scam/trust signals without scraping restricted sites.',
    supportsDirectSearchUrlBuilder: false,
  },
];

export function getSourceRegistryEntry(sourceId: string): SourceRegistryEntry | null {
  return SOURCE_REGISTRY.find((s) => s.id === sourceId) ?? null;
}

const INDEED_DOMAINS: Record<CountryCode, string> = {
  ZA: 'za.indeed.com',
  GB: 'uk.indeed.com',
  US: 'www.indeed.com',
  CA: 'ca.indeed.com',
  DE: 'de.indeed.com',
  AU: 'au.indeed.com',
  NL: 'nl.indeed.com',
};

const ADZUNA_WEB_DOMAINS: Record<CountryCode, string> = {
  ZA: 'www.adzuna.co.za',
  GB: 'www.adzuna.co.uk',
  US: 'www.adzuna.com',
  CA: 'www.adzuna.ca',
  DE: 'www.adzuna.de',
  AU: 'www.adzuna.com.au',
  NL: 'www.adzuna.nl',
};

/**
 * Builds legitimate, user-initiated outbound search URLs for sources that prohibit scraping
 * or require partner credentials — never executes automated scraping.
 */
export function buildLegitimateSearchUrl(
  sourceId: string,
  query: string,
  countryCode: CountryCode | null = 'ZA'
): string | null {
  const q = encodeURIComponent(query.trim() || 'software developer');
  const code: CountryCode = countryCode ?? 'ZA';

  switch (sourceId) {
    case 'remotive':
      return `https://remotive.com/remote-jobs?query=${q}`;
    case 'arbeitnow':
      return `https://www.arbeitnow.com/jobs?search=${q}`;
    case 'jobicy':
      return `https://jobicy.com/?s=${q}`;
    case 'himalayas':
      return `https://himalayas.app/jobs?q=${q}`;
    case 'themuse':
      return `https://www.themuse.com/search/keyword/${q}`;
    case 'adzuna':
      return `https://${ADZUNA_WEB_DOMAINS[code]}/search?q=${q}`;
    case 'pnet':
      return `https://www.pnet.co.za/jobs/${q}.html`;
    case 'careerjunction':
      return `https://www.careerjunction.co.za/jobs/results?keywords=${q}`;
    case 'careers24':
      return `https://www.careers24.com/jobs/kw-${q}/`;
    case 'linkedin':
      return `https://www.linkedin.com/jobs/search/?keywords=${q}`;
    case 'indeed':
      return `https://${INDEED_DOMAINS[code]}/jobs?q=${q}`;
    case 'zabursaries':
      return `https://www.zabursaries.co.za/?s=${q}`;
    case 'nrf-sa':
      return 'https://www.nrf.ac.za/funding/';
    case 'sanpc':
      return 'https://www.sanpc.org.za/';
    case 'daad':
      return `https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/?q=${q}`;
    case 'chevening':
      return 'https://www.chevening.org/scholarships/';
    default:
      return null;
  }
}
