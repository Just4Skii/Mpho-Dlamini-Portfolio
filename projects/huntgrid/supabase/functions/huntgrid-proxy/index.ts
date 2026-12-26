// HuntGrid Allowlisted CORS Proxy — Supabase Edge Function (Deno runtime)
// Deploy with: supabase functions deploy huntgrid-proxy --no-verify-jwt
//
// Why `--no-verify-jwt`? Public opportunity discovery works with or without logging in.
// Strict allowlisting + SSRF token checks + HTTP 403 prohibited-source blocking protect upstream hosts.

const PROHIBITED_SOURCES: Record<string, string> = {
  linkedin:
    'Policy prohibited/restricted: LinkedIn User Agreement & robots policy prohibit automated scraping.',
  indeed:
    'Policy prohibited/restricted: Indeed developer terms restrict unapproved aggregator scraping.',
  facebook:
    'Policy prohibited/restricted: Meta Graph API restricts unapproved automated access to groups/jobs.',
  pnet:
    'Policy prohibited/restricted: PNet requires commercial partner feed authorisation.',
  careerjunction:
    'Policy prohibited/restricted: CareerJunction requires commercial partner feed authorisation.',
  careers24:
    'Policy prohibited/restricted: Careers24 requires commercial partner feed authorisation.',
};

const ALLOWLISTED_SOURCES = new Set([
  'himalayas',
  'greenhouse-public',
  'lever-public',
  'working-nomads',
  'we-work-remotely',
  'recruitee-bunq',
  'opportunities-for-africans',
  'werken-voor-nederland',
  'youthvillage-za',
  'scholars4dev-global',
  'opportunities-corners',
  'python-org-jobs',
  'berlin-startup-jobs',
  '4dayweek-api',
]);

const SAFE_TOKEN_RE = /^[a-zA-Z0-9_-]{1,64}$/;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://graffgrid.co.za',
  'https://just4skii.github.io',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
];

function getCorsHeaders(origin: string | null): Record<string, string> {
  const envOrigins = Deno.env.get('HUNTGRID_ALLOWED_ORIGINS')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = envOrigins && envOrigins.length > 0 ? envOrigins : DEFAULT_ALLOWED_ORIGINS;
  const allowOrigin = origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function decodeEntities(raw: string): string {
  return raw
    .replace(/\u00e2\u20ac\u2122/g, '’')
    .replace(/\u00e2\u20ac\u02dc/g, '‘')
    .replace(/\u00e2\u20ac\u0153/g, '“')
    .replace(/\u00e2\u20ac\u009d/g, '”')
    .replace(/\u00e2\u20ac\u201d/g, '—')
    .replace(/\u00e2\u20ac\u201c/g, '–')
    .replace(/\u00e2\u20ac\u00a2/g, '•')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
}

function stripHtml(raw: unknown): string {
  if (!raw) return '';
  let text = String(raw);
  // Two-pass decode+strip prevents double-encoded RSS tags (<p>, <strong>, <br />) leaking into UI
  for (let pass = 0; pass < 2; pass++) {
    text = decodeEntities(text)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' ');
  }
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function extractTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim();
}

function safeIso(val: unknown): string | null {
  if (!val) return null;
  const d = typeof val === 'number' ? new Date(val > 1e12 ? val : val * 1000) : new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function normalizeRemoteLocation(rawLocation: string, restrictions: string[] = []): {
  countryCode: string | null;
  countryName: string | null;
  workMode: 'remote-worldwide' | 'remote-country' | 'remote-region' | 'hybrid' | 'onsite';
  remoteEligibility: string[];
} {
  const combined = `${rawLocation} ${restrictions.join(' ')}`.trim();
  const lower = combined.toLowerCase();
  if (restrictions.length === 1 || /\b(united states|usa|u\.s\.|south africa|united kingdom|uk|canada|germany|australia|netherlands)\b/.test(lower)) {
    const map: Array<[RegExp, string, string]> = [
      [/\b(south africa|za)\b/i, 'ZA', 'South Africa'],
      [/\b(united kingdom|uk|england|scotland|london|gb)\b/i, 'GB', 'United Kingdom'],
      [/\b(united states|usa|u\.s\.|us)\b/i, 'US', 'United States'],
      [/\b(canada|ca|toronto|vancouver)\b/i, 'CA', 'Canada'],
      [/\b(germany|deutschland|berlin|munich|de)\b/i, 'DE', 'Germany'],
      [/\b(australia|sydney|melbourne|au)\b/i, 'AU', 'Australia'],
      [/\b(netherlands|amsterdam|rotterdam|nl)\b/i, 'NL', 'Netherlands'],
    ];
    for (const [re, code, name] of map) {
      if (re.test(combined)) {
        return {
          countryCode: code,
          countryName: name,
          workMode: 'remote-country',
          remoteEligibility: restrictions.length > 0 ? restrictions : [name],
        };
      }
    }
  }
  if (restrictions.length > 1 || /\b(emea|europe|eu|apac|latam|americas|africa)\b/i.test(lower)) {
    return {
      countryCode: null,
      countryName: null,
      workMode: 'remote-region',
      remoteEligibility: restrictions.length > 0 ? restrictions : [rawLocation || 'Regional'],
    };
  }
  if (!combined || /\b(worldwide|anywhere|global)\b/i.test(lower)) {
    return {
      countryCode: null,
      countryName: null,
      workMode: 'remote-worldwide',
      remoteEligibility: ['Worldwide'],
    };
  }
  return {
    countryCode: null,
    countryName: null,
    workMode: 'remote-region',
    remoteEligibility: [rawLocation],
  };
}

function buildItem(fields: {
  id: string;
  title: string;
  organization: string;
  listingUrl: string;
  directApplyUrl?: string | null;
  sourceId: string;
  sourceName: string;
  sourceCategory?: string;
  accessStatus?: string;
  category?: string;
  countryCode?: string | null;
  countryName?: string | null;
  city?: string | null;
  workMode?: 'remote-worldwide' | 'remote-country' | 'remote-region' | 'hybrid' | 'onsite';
  remoteEligibility?: string[];
  postedAtIso?: string | null;
  closingAtIso?: string | null;
  description?: string;
  requiredSkills?: string[];
}) {
  const cleanTitle = stripHtml(fields.title);
  const cleanOrg = stripHtml(fields.organization) || fields.sourceName;
  const cleanDesc = stripHtml(fields.description).slice(0, 2500);
  const fetchedAtIso = new Date().toISOString();
  const postedDaysAgo = fields.postedAtIso
    ? Math.max(0, Math.round((Date.now() - new Date(fields.postedAtIso).getTime()) / 86400000))
    : null;

  return {
    id: fields.id,
    title: cleanTitle,
    organization: cleanOrg,
    organizationLogoUrl: null,
    category: fields.category ?? 'Job',
    countryCode: fields.countryCode ?? null,
    countryName: fields.countryName ?? null,
    region: null,
    city: fields.city ?? null,
    workMode: fields.workMode ?? 'remote-worldwide',
    remoteEligibility: fields.remoteEligibility ?? [],
    experienceLevel: /\b(intern|graduate|trainee|junior|entry)\b/i.test(cleanTitle)
      ? 'graduate-entry'
      : /\b(senior|lead|principal|staff)\b/i.test(cleanTitle)
      ? 'senior-lead'
      : 'unknown',
    disabilityFriendly: /\b(disability|persons with disabilities|inclusive employer|pwd|reasonable accommodation)\b/i.test(cleanDesc),
    visaSponsorship: /\b(visa sponsor|sponsorship available|relocation package)\b/i.test(cleanDesc),
    compensation: {
      minAmount: null,
      maxAmount: null,
      currency: null,
      interval: null,
      rawText: null,
      isDisclosed: false,
    },
    postedAtIso: fields.postedAtIso ?? null,
    closingAtIso: fields.closingAtIso ?? null,
    postedDaysAgo,
    listingStatus: 'active',
    description: cleanDesc,
    highlights: [],
    requiredSkills: fields.requiredSkills ?? [],
    qualifications: [],
    languages: [],
    provenance: {
      sourceId: fields.sourceId,
      sourceName: fields.sourceName,
      sourceCategory: fields.sourceCategory ?? 'global-remote-api',
      accessStatus: fields.accessStatus ?? 'live-api',
      listingUrl: fields.listingUrl,
      directApplyUrl: fields.directApplyUrl || fields.listingUrl,
      attributionLabel: `Edge Proxy: ${fields.sourceName}`,
      attributionUrl: fields.listingUrl,
      fetchedAtIso,
      postedAtIso: fields.postedAtIso ?? null,
      closingAtIso: fields.closingAtIso ?? null,
      rawExternalId: fields.id,
      dedupeKey: `${cleanOrg.toLowerCase()}::${cleanTitle.toLowerCase()}::${fields.countryCode ?? 'GLOBAL'}`,
      mergedFromSources: [],
    },
    trust: {
      tier: fields.accessStatus === 'live-ats-board' ? 'employer-ats' : 'reputable-board',
      score: fields.accessStatus === 'live-ats-board' ? 92 : 80,
      signals: [`Fetched via HuntGrid Supabase Edge proxy (${fields.sourceId})`],
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: [],
    isUserSubmitted: false,
  };
}

function parseRss(xml: string, sourceId: string, sourceName: string) {
  const blocks = Array.from(xml.matchAll(/<item\b[\s\S]*?<\/item>/gi));
  return blocks
    .slice(0, 30)
    .map((match, i) => {
      const block = match[0];
      const rawTitle = stripHtml(extractTag(block, 'title'));
      const link = stripHtml(extractTag(block, 'link'));
      if (!rawTitle || !link || !link.startsWith('http')) return null;
      const colonIdx = rawTitle.indexOf(':');
      const org = colonIdx > 1 && colonIdx < 45 ? rawTitle.slice(0, colonIdx).trim() : sourceName;
      const title = colonIdx > 1 && colonIdx < 45 ? rawTitle.slice(colonIdx + 1).trim() : rawTitle;
      const desc = stripHtml(extractTag(block, 'description'));
      const regionTag = stripHtml(extractTag(block, 'region'));
      const loc = normalizeRemoteLocation(regionTag);
      return buildItem({
        id: `edge-${sourceId}-${i}`,
        title,
        organization: org,
        listingUrl: link,
        sourceId,
        sourceName,
        accessStatus: 'rss-or-directory',
        countryCode: loc.countryCode,
        countryName: loc.countryName,
        workMode: loc.workMode,
        remoteEligibility: loc.remoteEligibility,
        postedAtIso: safeIso(extractTag(block, 'pubDate')),
        description: desc,
      });
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req.headers.get('Origin'));

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
      status: 405,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  const sourceId = (url.searchParams.get('sourceId') ?? '').trim().toLowerCase();
  const rawToken = (url.searchParams.get('token') ?? '').trim();
  const safeToken = SAFE_TOKEN_RE.test(rawToken) ? rawToken : null;

  if (sourceId in PROHIBITED_SOURCES) {
    return new Response(
      JSON.stringify({ ok: false, sourceId, error: PROHIBITED_SOURCES[sourceId] }),
      { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } }
    );
  }
  if (!ALLOWLISTED_SOURCES.has(sourceId)) {
    return new Response(
      JSON.stringify({ ok: false, sourceId, error: `Source '${sourceId}' is not allowlisted.` }),
      { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } }
    );
  }

  const targetBySource: Record<string, { url: string; name: string }> = {
    himalayas: { url: 'https://himalayas.app/jobs/api?limit=30', name: 'Himalayas' },
    'greenhouse-public': {
      url: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(safeToken ?? 'gitlab')}/jobs?content=true`,
      name: `Greenhouse (${safeToken ?? 'gitlab'})`,
    },
    'lever-public': {
      url: `https://api.lever.co/v0/postings/${encodeURIComponent(safeToken ?? 'palantir')}?mode=json`,
      name: `Lever (${safeToken ?? 'palantir'})`,
    },
    'working-nomads': { url: 'https://www.workingnomads.com/api/exposed_jobs/', name: 'Working Nomads' },
    'we-work-remotely': { url: 'https://weworkremotely.com/remote-jobs.rss', name: 'We Work Remotely' },
    'recruitee-bunq': { url: 'https://bunq.recruitee.com/api/offers', name: 'bunq (Recruitee)' },
    'opportunities-for-africans': {
      url: 'https://www.opportunitiesforafricans.com/wp-json/wp/v2/posts?per_page=20',
      name: 'Opportunities For Africans',
    },
    'werken-voor-nederland': {
      url: 'https://www.werkenvoornederland.nl/sitemap-vacatures.xml',
      name: 'Werken voor Nederland',
    },
    'youthvillage-za': {
      url: 'https://www.youthvillage.co.za/wp-json/wp/v2/posts?per_page=20',
      name: 'Youth Village South Africa',
    },
    'scholars4dev-global': {
      url: 'https://www.scholars4dev.com/wp-json/wp/v2/posts?per_page=20',
      name: 'Scholars4Dev',
    },
    'opportunities-corners': {
      url: 'https://opportunitiescorners.com/wp-json/wp/v2/posts?per_page=20',
      name: 'Opportunities Corners',
    },
    'python-org-jobs': { url: 'https://www.python.org/jobs/feed/rss/', name: 'Python.org Jobs' },
    'berlin-startup-jobs': {
      url: 'https://berlinstartupjobs.com/wp-json/wp/v2/posts?per_page=20',
      name: 'Berlin Startup Jobs',
    },
    '4dayweek-api': { url: 'https://4dayweek.io/api/v1', name: '4 Day Week' },
  };

  const target = targetBySource[sourceId];
  const startedAt = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const res = await fetch(target.url, {
      signal: controller.signal,
      headers: { Accept: 'application/json, application/xml, text/xml, */*' },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return new Response(
        JSON.stringify({
          ok: false,
          sourceId,
          sourceName: target.name,
          error: `Upstream returned HTTP ${res.status}`,
          health: {
            sourceId,
            sourceName: target.name,
            status: 'failed',
            httpStatus: res.status,
            itemCount: 0,
            latencyMs: Date.now() - startedAt,
          },
        }),
        { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }

    let items: ReturnType<typeof buildItem>[] = [];
    if (sourceId === 'we-work-remotely' || sourceId === 'python-org-jobs') {
      items = parseRss(await res.text(), sourceId, target.name);
    } else if (sourceId === 'werken-voor-nederland') {
      const xml = await res.text();
      const locs = Array.from(xml.matchAll(/<loc>(https:\/\/www\.werkenvoornederland\.nl\/vacatures\/[^<]+)<\/loc>/gi));
      items = locs.slice(0, 20).map((m, idx) => {
        const listingUrl = m[1];
        const slug = listingUrl.split('/').pop() ?? `vacature-${idx}`;
        return buildItem({
          id: `edge-wvn-${idx}`,
          title: slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          organization: 'Rijksoverheid (Werken voor Nederland)',
          listingUrl,
          sourceId,
          sourceName: target.name,
          sourceCategory: 'regional-job-api',
          accessStatus: 'rss-or-directory',
          countryCode: 'NL',
          countryName: 'Netherlands',
          workMode: 'hybrid',
          remoteEligibility: ['Netherlands'],
          description: `Official Dutch public sector vacancy: ${listingUrl}`,
        });
      });
    } else if (sourceId === 'himalayas') {
      const data = await res.json();
      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      items = jobs.slice(0, 30).map((j: Record<string, unknown>, idx: number) => {
        const restrictions = Array.isArray(j.locationRestrictions) ? j.locationRestrictions.map(String) : [];
        const loc = normalizeRemoteLocation(restrictions.join(', '), restrictions);
        return buildItem({
          id: `edge-himalayas-${idx}`,
          title: String(j.title ?? ''),
          organization: String(j.companyName ?? 'Employer via Himalayas'),
          listingUrl: String(j.guid || j.applicationLink || 'https://himalayas.app/jobs'),
          directApplyUrl: j.applicationLink ? String(j.applicationLink) : null,
          sourceId,
          sourceName: target.name,
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          postedAtIso: safeIso(j.pubDate),
          closingAtIso: safeIso(j.expiryDate),
          description: stripHtml(j.description || j.excerpt),
          requiredSkills: Array.isArray(j.categories) ? j.categories.slice(0, 6).map(String) : [],
        });
      });
    } else if (sourceId === 'greenhouse-public') {
      const data = await res.json();
      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      items = jobs.slice(0, 25).map((j: Record<string, unknown>) => {
        const locObj = (j.location as Record<string, unknown> | undefined)?.name;
        const loc = normalizeRemoteLocation(String(locObj ?? ''));
        return buildItem({
          id: `edge-gh-${j.id}`,
          title: String(j.title ?? ''),
          organization: String(j.company_name || safeToken || 'gitlab'),
          listingUrl: String(j.absolute_url ?? ''),
          sourceId,
          sourceName: target.name,
          sourceCategory: 'employer-ats',
          accessStatus: 'live-ats-board',
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          postedAtIso: safeIso(j.first_published || j.updated_at),
          description: stripHtml(j.content),
        });
      });
    } else if (sourceId === 'lever-public') {
      const list = await res.json();
      const jobs = Array.isArray(list) ? list : [];
      items = jobs.slice(0, 25).map((j: Record<string, unknown>) => {
        const cats = (j.categories as Record<string, unknown> | undefined) ?? {};
        const loc = normalizeRemoteLocation(String(cats.location ?? j.country ?? ''));
        return buildItem({
          id: `edge-lever-${j.id}`,
          title: String(j.text ?? ''),
          organization: safeToken ?? 'palantir',
          listingUrl: String(j.hostedUrl ?? ''),
          directApplyUrl: j.applyUrl ? String(j.applyUrl) : null,
          sourceId,
          sourceName: target.name,
          sourceCategory: 'employer-ats',
          accessStatus: 'live-ats-board',
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          postedAtIso: safeIso(j.createdAt),
          description: stripHtml([j.descriptionPlain, j.additionalPlain].filter(Boolean).join('\n\n')),
        });
      });
    } else if (sourceId === 'working-nomads') {
      const list = await res.json();
      items = (Array.isArray(list) ? list : []).slice(0, 30).map((j: Record<string, unknown>, idx: number) => {
        const loc = normalizeRemoteLocation(String(j.location ?? ''));
        return buildItem({
          id: `edge-wn-${idx}`,
          title: String(j.title ?? ''),
          organization: String(j.company_name ?? 'Employer'),
          listingUrl: String(j.url ?? ''),
          sourceId,
          sourceName: target.name,
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          postedAtIso: safeIso(j.pub_date),
          description: stripHtml(j.description),
        });
      });
    } else if (sourceId === 'recruitee-bunq') {
      const data = await res.json();
      const offers = Array.isArray(data?.offers) ? data.offers : [];
      items = offers.slice(0, 25).map((o: Record<string, unknown>) =>
        buildItem({
          id: `edge-recruitee-${o.id}`,
          title: String(o.title ?? ''),
          organization: 'bunq',
          listingUrl: String(o.careers_url ?? ''),
          directApplyUrl: o.careers_apply_url ? String(o.careers_apply_url) : null,
          sourceId,
          sourceName: target.name,
          sourceCategory: 'employer-ats',
          accessStatus: 'live-ats-board',
          countryCode: 'NL',
          countryName: 'Netherlands',
          city: String(o.city || 'Amsterdam'),
          workMode: o.remote ? 'remote-country' : 'hybrid',
          remoteEligibility: ['Netherlands'],
          postedAtIso: safeIso(o.created_at),
          description: stripHtml(o.description),
        })
      );
    } else if (sourceId === '4dayweek-api') {
      const data = await res.json();
      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      items = jobs.slice(0, 25).map((j: Record<string, unknown>, idx: number) => {
        const company = (j.company as Record<string, unknown> | undefined) ?? {};
        const loc = normalizeRemoteLocation(String(company.country ?? ''));
        return buildItem({
          id: `edge-4dw-${String(j.id_str ?? idx)}`,
          title: String(j.title ?? ''),
          organization: String(company.name ?? '4 Day Week Employer'),
          listingUrl: String(j.url || 'https://4dayweek.io'),
          sourceId,
          sourceName: target.name,
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          workMode: loc.workMode,
          remoteEligibility: loc.remoteEligibility,
          postedAtIso: safeIso(j.published),
          description: stripHtml(j.description),
        });
      });
    } else {
      // WordPress REST feeds (Opportunities for Africans, YouthVillage, Scholars4Dev, Opportunities Corners, Berlin Startup Jobs)
      const list = await res.json();
      const oppSignalRe =
        /\b(bursar(?:y|ies)|scholarship|fellowship|grant|funding|intern(?:ship)?|learnership|apprenticeship|graduate\s+program(?:me)?|trainee|vacanc(?:y|ies)|hiring|jobs?|careers?|recruitment|apply\s+now)\b/i;

      items = (Array.isArray(list) ? list : [])
        .slice(0, 25)
        .map((p: Record<string, unknown>) => {
          const titleObj = (p.title as Record<string, unknown> | undefined)?.rendered;
          const excerptObj = (p.excerpt as Record<string, unknown> | undefined)?.rendered;
          const cleanTitle = stripHtml(titleObj) || target.name;
          const cleanExcerpt = stripHtml(excerptObj);
          const combinedText = `${cleanTitle} ${cleanExcerpt}`;

          // Filter out lifestyle / entertainment news articles (e.g. YouthVillage celebrity/pageant posts)
          if (sourceId === 'youthvillage-za' && !oppSignalRe.test(combinedText)) {
            return null;
          }

          let inferredCategory = 'Job';
          if (/\bbursar(?:y|ies)\b/i.test(cleanTitle)) inferredCategory = 'Bursary';
          else if (/\bscholarship|fellowship\b/i.test(cleanTitle)) inferredCategory = 'Scholarship';
          else if (/\blearnership|apprenticeship\b/i.test(cleanTitle)) inferredCategory = 'Learnership';
          else if (/\bintern(?:ship)?\b/i.test(cleanTitle)) inferredCategory = 'Internship';
          else if (/\bgraduate\s+(?:program(?:me)?|trainee)\b/i.test(cleanTitle)) inferredCategory = 'Graduate Programme';
          else if (sourceId === 'scholars4dev-global' || sourceId === 'opportunities-corners') inferredCategory = 'Scholarship';
          else if (sourceId === 'youthvillage-za') inferredCategory = 'Bursary';

          // Do not mislabel Nigerian/Kenyan/International opportunities as South Africa
          let countryCode: string | null = null;
          let countryName: string | null = null;
          if (sourceId === 'berlin-startup-jobs') {
            countryCode = 'DE';
            countryName = 'Germany';
          } else if (sourceId === 'youthvillage-za') {
            countryCode = 'ZA';
            countryName = 'South Africa';
          } else if (/\bsouth\s+africa(?:n)?\b/i.test(combinedText)) {
            countryCode = 'ZA';
            countryName = 'South Africa';
          } else if (/\bunited\s+kingdom|\buk\b/i.test(combinedText)) {
            countryCode = 'GB';
            countryName = 'United Kingdom';
          } else if (/\bgermany|deutschland\b/i.test(combinedText)) {
            countryCode = 'DE';
            countryName = 'Germany';
          } else if (/\bcanada\b/i.test(combinedText)) {
            countryCode = 'CA';
            countryName = 'Canada';
          } else if (/\baustralia\b/i.test(combinedText)) {
            countryCode = 'AU';
            countryName = 'Australia';
          } else if (/\bnetherlands\b/i.test(combinedText)) {
            countryCode = 'NL';
            countryName = 'Netherlands';
          } else if (/\bunited\s+states|\busa\b/i.test(combinedText)) {
            countryCode = 'US';
            countryName = 'United States';
          }

          return buildItem({
            id: `edge-${sourceId}-${p.id}`,
            title: cleanTitle,
            organization: target.name,
            listingUrl: String(p.link ?? ''),
            sourceId,
            sourceName: target.name,
            sourceCategory:
              inferredCategory === 'Bursary' || inferredCategory === 'Scholarship'
                ? 'funding-portal'
                : 'regional-job-api',
            accessStatus: 'rss-or-directory',
            category: inferredCategory,
            countryCode,
            countryName,
            workMode: sourceId === 'berlin-startup-jobs' ? 'hybrid' : 'onsite',
            remoteEligibility: countryName ? [countryName] : ['International'],
            postedAtIso: safeIso(p.date_gmt || p.date),
            description: cleanExcerpt,
          });
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    }

    const usable = items.filter((i) => i.title && i.provenance.listingUrl.startsWith('http'));
    const hasUsable = usable.length > 0;
    const health = {
      sourceId,
      sourceName: target.name,
      accessStatus: usable[0]?.provenance.accessStatus ?? 'live-api',
      status: hasUsable ? 'ok' : 'degraded',
      itemCount: usable.length,
      httpStatus: res.status,
      latencyMs: Date.now() - startedAt,
      fetchedAtIso: hasUsable ? new Date().toISOString() : null,
      errorMessage: hasUsable ? null : 'HTTP 200 returned 0 usable listings.',
    };

    return new Response(
      JSON.stringify({ ok: hasUsable, sourceId, sourceName: target.name, items: usable, health }),
      {
        status: hasUsable ? 200 : 502,
        headers: {
          ...cors,
          'Content-Type': 'application/json',
          'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=300',
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        sourceId,
        sourceName: target.name,
        error: err instanceof Error ? err.message : 'Edge proxy fetch failed',
      }),
      { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } }
    );
  }
});
