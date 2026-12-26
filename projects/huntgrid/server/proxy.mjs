import {
  buildDedupeKey,
  computeDaysAgo,
  detectDisabilityMention,
  detectVisaSponsorshipMention,
  extractHighlightsFromText,
  extractLanguagesFromText,
  extractQualificationsFromText,
  extractSkillsFromSignals,
  inferCategoryFromSignals,
  inferExperienceLevelFromSignals,
  normalizeLocationAndWorkMode,
  safeIsoDate,
  stripHtmlToText,
} from '../src/shared/huntEngine.mjs';

const PROHIBITED_SOURCES = {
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

const SAFE_TOKEN_RE = /^[a-zA-Z0-9_-]{1,64}$/;
export const DEFAULT_SOURCE_CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes
export const DEFAULT_RETRY_DELAY_BASE_MS = 250;

export const ALLOWLISTED_PROXY_SOURCES = [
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
];

export const PROHIBITED_PROXY_SOURCES = Object.keys(PROHIBITED_SOURCES);

function extractTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim();
}

function buildNormalisedItem({
  id,
  title,
  organization,
  listingUrl,
  directApplyUrl = null,
  sourceId,
  sourceName,
  sourceCategory = 'global-remote-api',
  accessStatus = 'live-api',
  category = 'Job',
  countryCode = null,
  countryName = null,
  region = null,
  city = null,
  workMode = 'remote-worldwide',
  remoteEligibility = [],
  postedAtIso = null,
  closingAtIso = null,
  description = '',
  requiredSkills = [],
  qualifications = [],
  languages = [],
}) {
  const fetchedAtIso = new Date().toISOString();
  const cleanTitle = stripHtmlToText(title);
  const cleanOrg = stripHtmlToText(organization);
  const cleanDesc = stripHtmlToText(description).slice(0, 2500);

  return {
    id,
    title: cleanTitle,
    organization: cleanOrg,
    organizationLogoUrl: null,
    category,
    countryCode,
    countryName,
    region,
    city,
    workMode,
    remoteEligibility,
    experienceLevel: inferExperienceLevelFromSignals(cleanTitle, cleanDesc),
    disabilityFriendly: detectDisabilityMention(cleanDesc),
    visaSponsorship: detectVisaSponsorshipMention(cleanDesc),
    compensation: {
      minAmount: null,
      maxAmount: null,
      currency: null,
      interval: null,
      rawText: null,
      isDisclosed: false,
    },
    postedAtIso,
    closingAtIso,
    postedDaysAgo: computeDaysAgo(postedAtIso),
    listingStatus: 'active',
    description: cleanDesc,
    highlights: extractHighlightsFromText(cleanDesc),
    requiredSkills:
      requiredSkills.length > 0
        ? requiredSkills
        : extractSkillsFromSignals(cleanTitle, cleanDesc),
    qualifications:
      qualifications.length > 0
        ? qualifications
        : extractQualificationsFromText(cleanDesc),
    languages:
      languages.length > 0
        ? languages
        : extractLanguagesFromText(`${cleanTitle} ${cleanDesc}`),
    provenance: {
      sourceId,
      sourceName,
      sourceCategory,
      accessStatus,
      listingUrl,
      directApplyUrl: directApplyUrl || listingUrl,
      attributionLabel: `Server Proxy: ${sourceName}`,
      attributionUrl: listingUrl,
      fetchedAtIso,
      postedAtIso,
      closingAtIso,
      rawExternalId: id,
      dedupeKey: buildDedupeKey(cleanOrg, cleanTitle, countryCode),
      mergedFromSources: [],
    },
    trust: {
      tier: accessStatus === 'live-ats-board' ? 'employer-ats' : 'reputable-board',
      score: accessStatus === 'live-ats-board' ? 92 : 80,
      signals: [`Fetched via HuntGrid allowlisted server proxy (${sourceId})`],
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: [],
    isUserSubmitted: false,
  };
}

function parseRssItems(xml, sourceId, sourceName, defaultCategory = 'Job') {
  const blocks = Array.from(xml.matchAll(/<item\b[\s\S]*?<\/item>/gi));
  const items = [];
  for (let i = 0; i < Math.min(30, blocks.length); i++) {
    const block = blocks[i][0];
    const rawTitle = stripHtmlToText(extractTag(block, 'title'));
    const link = stripHtmlToText(extractTag(block, 'link'));
    if (!rawTitle || !link || !link.startsWith('http')) continue;
    const colonIdx = rawTitle.indexOf(':');
    const org =
      colonIdx > 1 && colonIdx < 45 ? rawTitle.slice(0, colonIdx).trim() : sourceName;
    const title =
      colonIdx > 1 && colonIdx < 45 ? rawTitle.slice(colonIdx + 1).trim() : rawTitle;
    const desc = stripHtmlToText(extractTag(block, 'description'));
    const pubIso = safeIsoDate(extractTag(block, 'pubDate'));
    const regionTag = stripHtmlToText(extractTag(block, 'region'));
    const loc = normalizeLocationAndWorkMode({
      rawLocation: regionTag,
      isRemoteFlag: true,
      description: desc,
      title,
    });

    items.push(
      buildNormalisedItem({
        id: `${sourceId}-${i}-${encodeURIComponent(link).slice(-16)}`,
        title,
        organization: org,
        listingUrl: link,
        sourceId,
        sourceName,
        sourceCategory: defaultCategory === 'Scholarship' ? 'funding-portal' : 'global-remote-api',
        accessStatus: 'rss-or-directory',
        category: inferCategoryFromSignals(title, [], null) === 'Job' ? defaultCategory : inferCategoryFromSignals(title, [], null),
        countryCode: loc.countryCode,
        countryName: loc.countryName,
        region: loc.region,
        city: loc.city,
        workMode: loc.workMode,
        remoteEligibility: loc.remoteEligibility,
        postedAtIso: pubIso,
        description: desc,
      })
    );
  }
  return items;
}

function getPreviousSourceHealth(store, sourceId) {
  if (!store?.db) return null;
  return store.db
    .prepare(`SELECT * FROM source_health WHERE source_id = ?`)
    .get(sourceId);
}

export function persistSourceHealth(store, health) {
  if (!store?.db) return;
  store.db
    .prepare(`
      INSERT INTO source_health (
        source_id, source_name, access_status, status, item_count,
        returned_listing_count, usable_listing_count, http_status,
        last_success_at, last_failure_at, failure_reason, next_retry_at,
        latency_ms, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source_id) DO UPDATE SET
        source_name = excluded.source_name,
        access_status = excluded.access_status,
        status = excluded.status,
        item_count = excluded.item_count,
        returned_listing_count = excluded.returned_listing_count,
        usable_listing_count = excluded.usable_listing_count,
        http_status = excluded.http_status,
        last_success_at = excluded.last_success_at,
        last_failure_at = excluded.last_failure_at,
        failure_reason = excluded.failure_reason,
        next_retry_at = excluded.next_retry_at,
        latency_ms = excluded.latency_ms,
        updated_at = excluded.updated_at
    `)
    .run(
      health.sourceId,
      health.sourceName,
      health.accessStatus,
      health.status,
      health.itemCount,
      health.returnedListingCount ?? 0,
      health.usableListingCount ?? 0,
      health.httpStatus ?? null,
      health.lastSuccessAt ?? null,
      health.lastFailureAt ?? null,
      health.failureReason ?? null,
      health.nextRetryAt ?? null,
      health.latencyMs ?? null,
      new Date().toISOString()
    );
}

export function listPersistedSourceHealth(store) {
  if (!store?.db) return [];
  const rows = store.db.prepare(`SELECT * FROM source_health ORDER BY source_id ASC`).all();
  return rows.map((r) => ({
    sourceId: r.source_id,
    sourceName: r.source_name,
    accessStatus: r.access_status,
    status: r.status,
    itemCount: r.item_count,
    fetchedAtIso: r.last_success_at ?? r.updated_at,
    latencyMs: r.latency_ms,
    errorMessage: r.failure_reason,
    lastSuccessAt: r.last_success_at,
    lastFailureAt: r.last_failure_at,
    httpStatus: r.http_status,
    returnedListingCount: r.returned_listing_count,
    usableListingCount: r.usable_listing_count,
    failureReason: r.failure_reason,
    nextRetryAt: r.next_retry_at,
  }));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry({
  url,
  fetchImpl,
  timeoutMs,
  maxRetries = 2,
  retryBaseMs = DEFAULT_RETRY_DELAY_BASE_MS,
}) {
  let lastStatus = null;
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json, application/rss+xml, application/xml, text/xml',
          'User-Agent': 'HuntGrid-Server-Proxy/2.0',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      lastStatus = res.status;

      // Do not retry deterministic 4xx client rejections (except 429 rate-limit)
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return { res, attempts: attempt + 1 };
      }
      lastError = new Error(`Upstream returned HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }

    if (attempt < maxRetries) {
      await delay(retryBaseMs * 2 ** attempt);
    }
  }

  const finalError = lastError instanceof Error ? lastError : new Error('Upstream fetch failed');
  finalError.httpStatus = lastStatus;
  throw finalError;
}

export async function fetchAllowlistedSource({
  sourceId,
  token,
  store = null,
  bypassCache = false,
  cacheTtlMs = DEFAULT_SOURCE_CACHE_TTL_MS,
  maxRetries = 2,
  retryBaseMs = DEFAULT_RETRY_DELAY_BASE_MS,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
}) {
  const cleanId = String(sourceId ?? '').trim().toLowerCase();

  if (!cleanId) {
    return {
      status: 400,
      body: { ok: false, error: 'Missing required sourceId query parameter.' },
    };
  }

  if (PROHIBITED_SOURCES[cleanId]) {
    return {
      status: 403,
      body: {
        ok: false,
        sourceId: cleanId,
        error: 'Policy prohibited/restricted',
        complianceNote: PROHIBITED_SOURCES[cleanId],
      },
    };
  }

  if (!ALLOWLISTED_PROXY_SOURCES.includes(cleanId)) {
    return {
      status: 400,
      body: {
        ok: false,
        sourceId: cleanId,
        error: `Source "${cleanId}" is not in the allowlisted server proxy registry.`,
        allowlistedSources: ALLOWLISTED_PROXY_SOURCES,
      },
    };
  }

  const safeToken = token && SAFE_TOKEN_RE.test(token) ? token : null;
  const cacheKey = `${cleanId}::${safeToken ?? 'default'}`;
  const nowMs = Date.now();
  const prevHealth = getPreviousSourceHealth(store, cleanId);

  // Check persistent SQLite source_cache (15–30 min TTL)
  if (!bypassCache && store?.db) {
    const cachedRow = store.db
      .prepare(`SELECT * FROM source_cache WHERE cache_key = ?`)
      .get(cacheKey);
    if (cachedRow && Date.parse(cachedRow.expires_at) > nowMs) {
      const cachedPayload = JSON.parse(cachedRow.payload_json);
      const cacheAgeSeconds = Math.max(
        0,
        Math.floor((nowMs - Date.parse(cachedRow.cached_at)) / 1000)
      );
      const health = {
        ...cachedPayload.health,
        fromCache: true,
        cacheAgeSeconds,
      };
      return {
        status: 200,
        body: {
          ...cachedPayload,
          fromCache: true,
          cacheAgeSeconds,
          health,
        },
      };
    }
  }

  const startedAt = Date.now();
  let targetUrl = '';
  let sourceName = cleanId;

  if (cleanId === 'himalayas') {
    targetUrl = 'https://himalayas.app/jobs/api?limit=30';
    sourceName = 'Himalayas';
  } else if (cleanId === 'greenhouse-public') {
    const board = safeToken ?? 'gitlab';
    targetUrl = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true`;
    sourceName = `Greenhouse (${board})`;
  } else if (cleanId === 'lever-public') {
    const company = safeToken ?? 'palantir';
    targetUrl = `https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`;
    sourceName = `Lever (${company})`;
  } else if (cleanId === 'working-nomads') {
    targetUrl = 'https://www.workingnomads.com/api/exposed_jobs/';
    sourceName = 'Working Nomads';
  } else if (cleanId === 'we-work-remotely') {
    targetUrl = 'https://weworkremotely.com/remote-jobs.rss';
    sourceName = 'We Work Remotely';
  } else if (cleanId === 'recruitee-bunq') {
    targetUrl = 'https://bunq.recruitee.com/api/offers';
    sourceName = 'bunq (Recruitee)';
  } else if (cleanId === 'opportunities-for-africans') {
    targetUrl = 'https://www.opportunitiesforafricans.com/wp-json/wp/v2/posts?per_page=20';
    sourceName = 'Opportunities For Africans';
  } else if (cleanId === 'werken-voor-nederland') {
    targetUrl = 'https://www.werkenvoornederland.nl/sitemap-vacatures.xml';
    sourceName = 'Werken voor Nederland';
  } else if (cleanId === 'youthvillage-za') {
    targetUrl = 'https://www.youthvillage.co.za/wp-json/wp/v2/posts?per_page=20';
    sourceName = 'Youth Village South Africa';
  } else if (cleanId === 'scholars4dev-global') {
    targetUrl = 'https://www.scholars4dev.com/wp-json/wp/v2/posts?per_page=20';
    sourceName = 'Scholars4Dev';
  } else if (cleanId === 'opportunities-corners') {
    targetUrl = 'https://opportunitiescorners.com/wp-json/wp/v2/posts?per_page=20';
    sourceName = 'Opportunities Corners';
  } else if (cleanId === 'python-org-jobs') {
    targetUrl = 'https://www.python.org/jobs/feed/rss/';
    sourceName = 'Python.org Jobs';
  } else if (cleanId === 'berlin-startup-jobs') {
    targetUrl = 'https://berlinstartupjobs.com/wp-json/wp/v2/posts?per_page=20';
    sourceName = 'Berlin Startup Jobs';
  } else if (cleanId === '4dayweek-api') {
    targetUrl = 'https://4dayweek.io/api/v1';
    sourceName = '4 Day Week';
  }

  try {
    const { res } = await fetchWithRetry({
      url: targetUrl,
      fetchImpl,
      timeoutMs,
      maxRetries,
      retryBaseMs,
    });

    const fetchedAtIso = new Date().toISOString();

    if (!res.ok) {
      const failureReason = `Upstream returned HTTP ${res.status}`;
      const nextRetryAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const failedHealth = {
        sourceId: cleanId,
        sourceName,
        accessStatus: 'live-api',
        status: 'failed',
        itemCount: 0,
        returnedListingCount: 0,
        usableListingCount: 0,
        httpStatus: res.status,
        fetchedAtIso: null,
        lastSuccessAt: prevHealth?.last_success_at ?? null,
        lastFailureAt: fetchedAtIso,
        failureReason,
        nextRetryAt,
        cacheAgeSeconds: null,
        fromCache: false,
        latencyMs: Date.now() - startedAt,
        errorMessage: failureReason,
      };
      persistSourceHealth(store, failedHealth);
      return {
        status: 502,
        body: {
          ok: false,
          sourceId: cleanId,
          sourceName,
          error: failureReason,
          health: failedHealth,
          latencyMs: failedHealth.latencyMs,
        },
      };
    }

    let returnedListingCount = 0;
    let items = [];

    if (cleanId === 'himalayas') {
      const data = await res.json();
      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      returnedListingCount = jobs.length;
      items = jobs
        .filter((j) => j.title && (j.guid || j.applicationLink))
        .slice(0, 30)
        .map((j, idx) => {
          const plainDesc = stripHtmlToText(j.description || j.excerpt);
          const locList = Array.isArray(j.locationRestrictions) ? j.locationRestrictions : [];
          const loc = normalizeLocationAndWorkMode({
            rawLocation: locList.join(', '),
            isRemoteFlag: true,
            description: plainDesc,
            title: j.title,
            locationRestrictions: locList,
          });
          return buildNormalisedItem({
            id: `proxy-himalayas-${idx}-${encodeURIComponent(j.guid ?? j.title ?? idx).slice(-14)}`,
            title: j.title,
            organization: j.companyName ?? 'Employer via Himalayas',
            listingUrl: j.guid || j.applicationLink || 'https://himalayas.app/jobs',
            directApplyUrl: j.applicationLink || j.guid,
            sourceId: 'himalayas',
            sourceName: 'Himalayas',
            category: inferCategoryFromSignals(j.title, j.categories ?? [], j.employmentType ?? null),
            countryCode: loc.countryCode,
            countryName: loc.countryName,
            region: loc.region,
            city: loc.city,
            workMode: loc.workMode,
            remoteEligibility: loc.remoteEligibility,
            postedAtIso: safeIsoDate(j.pubDate),
            closingAtIso: safeIsoDate(j.expiryDate),
            description: plainDesc,
            requiredSkills: Array.isArray(j.categories) ? j.categories.slice(0, 6) : [],
          });
        });
    } else if (cleanId === 'greenhouse-public') {
      const board = safeToken ?? 'gitlab';
      const data = await res.json();
      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      returnedListingCount = jobs.length;
      items = jobs
        .filter((j) => j.title && j.absolute_url)
        .slice(0, 25)
        .map((j) => {
          const plainDesc = stripHtmlToText(j.content);
          const loc = normalizeLocationAndWorkMode({
            rawLocation: j.location?.name,
            description: plainDesc,
            title: j.title,
          });
          return buildNormalisedItem({
            id: `proxy-gh-${board}-${j.id}`,
            title: j.title,
            organization: j.company_name || board,
            listingUrl: j.absolute_url,
            sourceId: 'greenhouse-public',
            sourceName: `Greenhouse (${board})`,
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            category: inferCategoryFromSignals(j.title),
            countryCode: loc.countryCode,
            countryName: loc.countryName,
            region: loc.region,
            city: loc.city,
            workMode: loc.workMode,
            remoteEligibility: loc.remoteEligibility,
            postedAtIso: safeIsoDate(j.first_published || j.updated_at),
            closingAtIso: safeIsoDate(j.application_deadline),
            description: plainDesc,
          });
        });
    } else if (cleanId === 'lever-public') {
      const company = safeToken ?? 'palantir';
      const jobs = await res.json();
      const list = Array.isArray(jobs) ? jobs : [];
      returnedListingCount = list.length;
      items = list
        .filter((j) => j.text && j.hostedUrl)
        .slice(0, 25)
        .map((j) => {
          const plainDesc = stripHtmlToText([j.descriptionPlain, j.additionalPlain].filter(Boolean).join('\n\n'));
          const loc = normalizeLocationAndWorkMode({
            rawLocation: [j.categories?.location, j.country].filter(Boolean).join(', '),
            workplaceTypeHint: j.workplaceType,
            description: plainDesc,
            title: j.text,
          });
          return buildNormalisedItem({
            id: `proxy-lever-${company}-${j.id}`,
            title: j.text,
            organization: company,
            listingUrl: j.hostedUrl,
            directApplyUrl: j.applyUrl || j.hostedUrl,
            sourceId: 'lever-public',
            sourceName: `Lever (${company})`,
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            category: inferCategoryFromSignals(j.text, [j.categories?.team ?? ''], j.categories?.commitment ?? null),
            countryCode: loc.countryCode,
            countryName: loc.countryName,
            region: loc.region,
            city: loc.city,
            workMode: loc.workMode,
            remoteEligibility: loc.remoteEligibility,
            postedAtIso: safeIsoDate(j.createdAt),
            description: plainDesc,
          });
        });
    } else if (cleanId === 'working-nomads') {
      const list = await res.json();
      const jobs = Array.isArray(list) ? list : [];
      returnedListingCount = jobs.length;
      items = jobs
        .filter((j) => j.title && j.url)
        .slice(0, 30)
        .map((j, idx) => {
          const plainDesc = stripHtmlToText(j.description);
          const loc = normalizeLocationAndWorkMode({
            rawLocation: j.location,
            isRemoteFlag: true,
            description: plainDesc,
            title: j.title,
          });
          return buildNormalisedItem({
            id: `proxy-wn-${idx}-${encodeURIComponent(j.url ?? idx).slice(-14)}`,
            title: j.title,
            organization: j.company_name ?? 'Employer',
            listingUrl: j.url,
            sourceId: 'working-nomads',
            sourceName: 'Working Nomads',
            countryCode: loc.countryCode,
            countryName: loc.countryName,
            region: loc.region,
            city: loc.city,
            workMode: loc.workMode,
            remoteEligibility: loc.remoteEligibility,
            postedAtIso: safeIsoDate(j.pub_date),
            description: plainDesc,
            requiredSkills: j.tags ? String(j.tags).split(',').map((s) => s.trim()).filter(Boolean) : [],
          });
        });
    } else if (cleanId === 'we-work-remotely') {
      const xml = await res.text();
      returnedListingCount = (xml.match(/<item\b/gi) ?? []).length;
      items = parseRssItems(xml, 'we-work-remotely', 'We Work Remotely', 'Job');
    } else if (cleanId === 'recruitee-bunq') {
      const data = await res.json();
      const offers = Array.isArray(data?.offers) ? data.offers : [];
      returnedListingCount = offers.length;
      items = offers
        .filter((o) => o.title && o.careers_url)
        .slice(0, 25)
        .map((o) =>
          buildNormalisedItem({
            id: `proxy-recruitee-bunq-${o.id}`,
            title: o.title,
            organization: 'bunq',
            listingUrl: o.careers_url,
            directApplyUrl: o.careers_apply_url || o.careers_url,
            sourceId: 'recruitee-bunq',
            sourceName: 'bunq (Recruitee)',
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            countryCode: 'NL',
            countryName: 'Netherlands',
            city: o.city || 'Amsterdam',
            workMode: o.remote ? 'remote-country' : 'hybrid',
            remoteEligibility: ['Netherlands'],
            postedAtIso: safeIsoDate(o.created_at),
            description: o.description,
          })
        );
    } else if (
      cleanId === 'opportunities-for-africans' ||
      cleanId === 'youthvillage-za' ||
      cleanId === 'scholars4dev-global' ||
      cleanId === 'opportunities-corners' ||
      cleanId === 'berlin-startup-jobs'
    ) {
      const posts = await res.json();
      const list = Array.isArray(posts) ? posts : [];
      returnedListingCount = list.length;
      const metaByWpSource = {
        'opportunities-for-africans': {
          org: 'Opportunities For Africans',
          cat: 'Scholarship',
          sourceCat: 'funding-portal',
          access: 'rss-or-directory',
          countryCode: 'ZA',
          countryName: 'South Africa',
          city: null,
          workMode: 'onsite',
          elig: ['Africa / Global'],
        },
        'youthvillage-za': {
          org: 'Youth Village South Africa',
          cat: 'Bursary',
          sourceCat: 'funding-portal',
          access: 'rss-or-directory',
          countryCode: 'ZA',
          countryName: 'South Africa',
          city: null,
          workMode: 'onsite',
          elig: ['South Africa'],
        },
        'scholars4dev-global': {
          org: 'Scholars4Dev',
          cat: 'Scholarship',
          sourceCat: 'funding-portal',
          access: 'rss-or-directory',
          countryCode: null,
          countryName: null,
          city: null,
          workMode: 'onsite',
          elig: ['International / Developing Countries'],
        },
        'opportunities-corners': {
          org: 'Opportunities Corners',
          cat: 'Scholarship',
          sourceCat: 'funding-portal',
          access: 'rss-or-directory',
          countryCode: null,
          countryName: null,
          city: null,
          workMode: 'onsite',
          elig: ['International'],
        },
        'berlin-startup-jobs': {
          org: 'Berlin Startup Jobs',
          cat: 'Job',
          sourceCat: 'regional-job-api',
          access: 'rss-or-directory',
          countryCode: 'DE',
          countryName: 'Germany',
          city: 'Berlin',
          workMode: 'hybrid',
          elig: ['Berlin, Germany'],
        },
      }[cleanId];

      items = list
        .filter((p) => p.link)
        .slice(0, 20)
        .map((p) =>
          buildNormalisedItem({
            id: `proxy-${cleanId}-${p.id}`,
            title: stripHtmlToText(p.title?.rendered) || sourceName,
            organization: metaByWpSource.org,
            listingUrl: p.link,
            sourceId: cleanId,
            sourceName,
            sourceCategory: metaByWpSource.sourceCat,
            accessStatus: metaByWpSource.access,
            category: metaByWpSource.cat,
            countryCode: metaByWpSource.countryCode,
            countryName: metaByWpSource.countryName,
            city: metaByWpSource.city,
            workMode: metaByWpSource.workMode,
            remoteEligibility: metaByWpSource.elig,
            postedAtIso: safeIsoDate(p.date_gmt || p.date),
            description: p.excerpt?.rendered || p.content?.rendered,
          })
        );
    } else if (cleanId === 'python-org-jobs') {
      const xml = await res.text();
      returnedListingCount = (xml.match(/<item\b/gi) ?? []).length;
      items = parseRssItems(xml, 'python-org-jobs', 'Python.org Jobs', 'Job');
    } else if (cleanId === '4dayweek-api') {
      const data = await res.json();
      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      returnedListingCount = jobs.length;
      items = jobs
        .filter((j) => j.title)
        .slice(0, 25)
        .map((j, idx) => {
          const plainDesc = stripHtmlToText(j.description);
          const loc = normalizeLocationAndWorkMode({
            rawLocation: j.company?.country ?? '',
            isRemoteFlag: /remote/i.test(j.remote_level ?? plainDesc),
            description: plainDesc,
            title: j.title,
          });
          return buildNormalisedItem({
            id: `proxy-4dayweek-${j.id_str ?? idx}`,
            title: j.title,
            organization: j.company?.name ?? '4 Day Week Employer',
            listingUrl: j.url || 'https://4dayweek.io',
            sourceId: '4dayweek-api',
            sourceName: '4 Day Week',
            countryCode: loc.countryCode,
            countryName: loc.countryName,
            workMode: loc.workMode,
            remoteEligibility: loc.remoteEligibility,
            postedAtIso: safeIsoDate(j.published),
            description: plainDesc,
          });
        });
    } else if (cleanId === 'werken-voor-nederland') {
      const xml = await res.text();
      const locs = Array.from(
        xml.matchAll(/<loc>(https:\/\/www\.werkenvoornederland\.nl\/vacatures\/[^<]+)<\/loc>/gi)
      );
      returnedListingCount = locs.length;
      items = locs.slice(0, 20).map((m, idx) => {
        const url = m[1];
        const slug = url.split('/').pop() ?? `vacature-${idx}`;
        const readableTitle = slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        return buildNormalisedItem({
          id: `proxy-wvn-${idx}`,
          title: readableTitle,
          organization: 'Rijksoverheid (Werken voor Nederland)',
          listingUrl: url,
          sourceId: 'werken-voor-nederland',
          sourceName: 'Werken voor Nederland',
          sourceCategory: 'regional-job-api',
          accessStatus: 'rss-or-directory',
          countryCode: 'NL',
          countryName: 'Netherlands',
          workMode: 'hybrid',
          remoteEligibility: ['Netherlands'],
          description: `Official Dutch public sector vacancy sitemap entry: ${url}`,
        });
      });
    }

    const usableListingCount = items.length;
    // CRITICAL RULE: Never mark operational on HTTP 200 alone if 0 usable listings returned!
    const hasUsable = usableListingCount > 0;
    const status = hasUsable ? 'ok' : 'degraded';
    const failureReason = hasUsable
      ? null
      : `HTTP ${res.status} returned ${returnedListingCount} raw record(s) but 0 usable listings.`;

    const health = {
      sourceId: cleanId,
      sourceName,
      accessStatus: items[0]?.provenance?.accessStatus ?? 'live-api',
      status,
      itemCount: usableListingCount,
      returnedListingCount,
      usableListingCount,
      httpStatus: res.status,
      fetchedAtIso: hasUsable ? fetchedAtIso : null,
      lastSuccessAt: hasUsable ? fetchedAtIso : (prevHealth?.last_success_at ?? null),
      lastFailureAt: hasUsable ? (prevHealth?.last_failure_at ?? null) : fetchedAtIso,
      failureReason,
      nextRetryAt: hasUsable ? null : new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      cacheAgeSeconds: 0,
      fromCache: false,
      latencyMs: Date.now() - startedAt,
      errorMessage: failureReason,
    };

    persistSourceHealth(store, health);

    const responseBody = {
      ok: hasUsable,
      sourceId: cleanId,
      sourceName,
      items,
      fromCache: false,
      cacheAgeSeconds: 0,
      health,
      ...(hasUsable ? {} : { error: failureReason }),
    };

    if (hasUsable && store?.db) {
      const expiresAt = new Date(Date.now() + cacheTtlMs).toISOString();
      store.db
        .prepare(`
          INSERT INTO source_cache (
            cache_key, source_id, payload_json, http_status,
            returned_count, usable_count, cached_at, expires_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(cache_key) DO UPDATE SET
            payload_json = excluded.payload_json,
            http_status = excluded.http_status,
            returned_count = excluded.returned_count,
            usable_count = excluded.usable_count,
            cached_at = excluded.cached_at,
            expires_at = excluded.expires_at
        `)
        .run(
          cacheKey,
          cleanId,
          JSON.stringify(responseBody),
          res.status,
          returnedListingCount,
          usableListingCount,
          fetchedAtIso,
          expiresAt
        );
    }

    return {
      status: hasUsable ? 200 : 502,
      body: responseBody,
    };
  } catch (err) {
    const failedAtIso = new Date().toISOString();
    const failureReason = err instanceof Error ? err.message : 'Server proxy fetch failed';
    const failedHealth = {
      sourceId: cleanId,
      sourceName,
      accessStatus: 'live-api',
      status: 'failed',
      itemCount: 0,
      returnedListingCount: 0,
      usableListingCount: 0,
      httpStatus: err?.httpStatus ?? null,
      fetchedAtIso: null,
      lastSuccessAt: prevHealth?.last_success_at ?? null,
      lastFailureAt: failedAtIso,
      failureReason,
      nextRetryAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      cacheAgeSeconds: null,
      fromCache: false,
      latencyMs: Date.now() - startedAt,
      errorMessage: failureReason,
    };
    persistSourceHealth(store, failedHealth);

    return {
      status: 502,
      body: {
        ok: false,
        sourceId: cleanId,
        error: failureReason,
        health: failedHealth,
        latencyMs: failedHealth.latencyMs,
      },
    };
  }
}

/**
 * Staggered concurrent worker pool (max 3 concurrent upstream fetches)
 * to avoid hammering upstream boards or causing burst 429/502s.
 */
export async function runWithConcurrencyLimit(tasks, maxConcurrency = 3) {
  const results = new Array(tasks.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < tasks.length) {
      const idx = nextIndex;
      nextIndex += 1;
      try {
        results[idx] = { status: 'fulfilled', value: await tasks[idx]() };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  }

  const workerCount = Math.min(maxConcurrency, Math.max(1, tasks.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
