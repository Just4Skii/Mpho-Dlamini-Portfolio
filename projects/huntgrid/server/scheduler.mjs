import crypto from 'node:crypto';
import {
  applyFreshnessAudit,
  applyLegitimacyAudit,
  buildApplicationIntelligence,
  buildDedupeKey,
  computeDaysAgo,
  computeExplainableMatch,
  deduplicateOpportunities,
  detectDisabilityMention,
  detectVisaSponsorshipMention,
  expandMultilingualQueryTerms,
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
import {
  ALLOWLISTED_PROXY_SOURCES,
  DEFAULT_RETRY_DELAY_BASE_MS,
  DEFAULT_SOURCE_CACHE_TTL_MS,
  fetchAllowlistedSource,
  fetchWithRetry,
  persistSourceHealth,
  runWithConcurrencyLimit,
} from './proxy.mjs';

export function getLocalDateKey(timezone = 'Africa/Johannesburg', now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function getLocalHourMinute(timezone = 'Africa/Johannesburg', now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);
  } catch {
    return now.toISOString().slice(11, 16);
  }
}

function buildDirectOpportunity({
  id,
  title,
  organization,
  organizationLogoUrl = null,
  category = 'Job',
  loc,
  plainDesc,
  postedAtIso = null,
  closingAtIso = null,
  compensation = null,
  tags = [],
  sourceId,
  sourceName,
  sourceCategory = 'global-remote-api',
  accessStatus = 'live-api',
  listingUrl,
  directApplyUrl = null,
  attributionLabel,
  attributionUrl,
  rawExternalId,
  trustTier = 'reputable-board',
  trustScore = 81,
  trustSignals = [],
}) {
  const fetchedAtIso = new Date().toISOString();
  const cleanTitle = stripHtmlToText(title);
  const cleanOrg = stripHtmlToText(organization);
  const cleanDesc = stripHtmlToText(plainDesc).slice(0, 2200);

  return {
    id,
    title: cleanTitle,
    organization: cleanOrg,
    organizationLogoUrl,
    category,
    countryCode: loc.countryCode,
    countryName: loc.countryName,
    region: loc.region,
    city: loc.city,
    workMode: loc.workMode,
    remoteEligibility: loc.remoteEligibility,
    experienceLevel: inferExperienceLevelFromSignals(cleanTitle, cleanDesc),
    disabilityFriendly: detectDisabilityMention(cleanDesc),
    visaSponsorship: detectVisaSponsorshipMention(cleanDesc),
    compensation: compensation ?? {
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
    requiredSkills: extractSkillsFromSignals(cleanTitle, cleanDesc, tags),
    qualifications: extractQualificationsFromText(cleanDesc),
    languages: extractLanguagesFromText(`${cleanTitle} ${cleanDesc}`),
    provenance: {
      sourceId,
      sourceName,
      sourceCategory,
      accessStatus,
      listingUrl,
      directApplyUrl: directApplyUrl || listingUrl,
      attributionLabel,
      attributionUrl: attributionUrl || listingUrl,
      fetchedAtIso,
      postedAtIso,
      closingAtIso,
      rawExternalId: String(rawExternalId),
      dedupeKey: buildDedupeKey(cleanOrg, cleanTitle, loc.countryCode),
      mergedFromSources: [],
    },
    trust: {
      tier: trustTier,
      score: trustScore,
      signals: trustSignals,
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: [],
    isUserSubmitted: false,
  };
}

async function fetchDirectOpenApi({
  sourceId,
  sourceName,
  url,
  store,
  fetchImpl,
  timeoutMs = 15000,
  maxRetries = 2,
  retryBaseMs = DEFAULT_RETRY_DELAY_BASE_MS,
  cacheTtlMs = DEFAULT_SOURCE_CACHE_TTL_MS,
}) {
  const cacheKey = `direct::${sourceId}::${url}`;
  const nowMs = Date.now();

  if (store?.db) {
    const cachedRow = store.db
      .prepare(`SELECT * FROM source_cache WHERE cache_key = ?`)
      .get(cacheKey);
    if (cachedRow && Date.parse(cachedRow.expires_at) > nowMs) {
      const payload = JSON.parse(cachedRow.payload_json);
      const cacheAgeSeconds = Math.max(
        0,
        Math.floor((nowMs - Date.parse(cachedRow.cached_at)) / 1000)
      );
      return {
        items: payload.items ?? [],
        health: { ...payload.health, fromCache: true, cacheAgeSeconds },
      };
    }
  }

  const startedAt = Date.now();
  try {
    const { res } = await fetchWithRetry({
      url,
      fetchImpl,
      timeoutMs,
      maxRetries,
      retryBaseMs,
    });

    if (!res.ok) {
      throw new Error(`${sourceName} returned HTTP ${res.status}`);
    }

    const payload = await res.json();
    const fetchedAtIso = new Date().toISOString();
    const items = [];
    let returnedCount = 0;

    if (sourceId === 'remotive') {
      const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
      returnedCount = jobs.length;
      for (const j of jobs.slice(0, 25)) {
        if (!j.title || !j.url || !j.company_name) continue;
        const plainDesc = stripHtmlToText(j.description);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.candidate_required_location,
          isRemoteFlag: true,
          description: plainDesc,
          title: j.title,
        });
        items.push(
          buildDirectOpportunity({
            id: `remotive-${j.id}`,
            title: j.title,
            organization: j.company_name,
            organizationLogoUrl: j.company_logo_url || j.company_logo || null,
            category: inferCategoryFromSignals(j.title, j.tags ?? [], j.job_type ?? null),
            loc,
            plainDesc,
            postedAtIso: safeIsoDate(j.publication_date),
            tags: j.tags ?? [],
            sourceId: 'remotive',
            sourceName: 'Remotive',
            listingUrl: j.url,
            attributionLabel: 'Powered by Remotive (24h public feed)',
            rawExternalId: j.id,
            trustScore: 82,
            trustSignals: ['Fetched live from Remotive official public API'],
          })
        );
      }
    } else if (sourceId === 'arbeitnow') {
      const jobs = Array.isArray(payload?.data) ? payload.data : [];
      returnedCount = jobs.length;
      for (const j of jobs.slice(0, 30)) {
        if (!j.title || !j.url || !j.company_name) continue;
        const plainDesc = stripHtmlToText(j.description);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.location,
          isRemoteFlag: j.remote ?? false,
          description: plainDesc,
          title: j.title,
        });
        items.push(
          buildDirectOpportunity({
            id: `arbeitnow-${j.slug}`,
            title: j.title,
            organization: j.company_name,
            category: inferCategoryFromSignals(j.title, j.tags ?? [], (j.job_types ?? []).join(' ')),
            loc,
            plainDesc,
            postedAtIso: safeIsoDate(j.created_at),
            tags: j.tags ?? [],
            sourceId: 'arbeitnow',
            sourceName: 'Arbeitnow',
            sourceCategory: 'regional-job-api',
            listingUrl: j.url,
            attributionLabel: 'Source: Arbeitnow Job Board API',
            attributionUrl: 'https://www.arbeitnow.com/',
            rawExternalId: j.slug,
            trustScore: 80,
            trustSignals: ['Fetched live from Arbeitnow Job Board API'],
          })
        );
      }
    } else if (sourceId === 'jobicy') {
      const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
      returnedCount = jobs.length;
      for (const j of jobs.slice(0, 25)) {
        if (!j.jobTitle || !j.url || !j.companyName) continue;
        const plainDesc = stripHtmlToText(j.jobDescription || j.jobExcerpt);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.jobGeo,
          isRemoteFlag: true,
          description: plainDesc,
          title: j.jobTitle,
        });
        items.push(
          buildDirectOpportunity({
            id: `jobicy-${j.id}`,
            title: j.jobTitle,
            organization: j.companyName,
            organizationLogoUrl: j.companyLogo || null,
            category: inferCategoryFromSignals(j.jobTitle, j.jobIndustry ?? [], (j.jobType ?? []).join(' ')),
            loc,
            plainDesc,
            postedAtIso: safeIsoDate(j.pubDate),
            closingAtIso: safeIsoDate(j.expiryDate),
            compensation: {
              minAmount: typeof j.salaryMin === 'number' && j.salaryMin > 0 ? j.salaryMin : null,
              maxAmount: typeof j.salaryMax === 'number' && j.salaryMax > 0 ? j.salaryMax : null,
              currency: j.salaryCurrency ?? null,
              interval: j.salaryPeriod === 'yearly' ? 'annual' : null,
              rawText: null,
              isDisclosed: Boolean(j.salaryCurrency && (j.salaryMin || j.salaryMax)),
            },
            tags: j.jobIndustry ?? [],
            sourceId: 'jobicy',
            sourceName: 'Jobicy',
            listingUrl: j.url,
            attributionLabel: 'Source: Jobicy Remote Jobs API',
            rawExternalId: j.id,
            trustScore: 81,
            trustSignals: ['Fetched live from Jobicy API'],
          })
        );
      }
    } else if (sourceId === 'remoteok-api') {
      const list = Array.isArray(payload)
        ? payload.filter((j) => Boolean(j.position && j.company && (j.url || j.apply_url)))
        : [];
      returnedCount = list.length;
      for (const [idx, j] of list.slice(0, 25).entries()) {
        const plainDesc = stripHtmlToText(j.description);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.location || 'Worldwide',
          isRemoteFlag: true,
          description: plainDesc,
          title: j.position,
        });
        const listingUrl = j.url || j.apply_url;
        items.push(
          buildDirectOpportunity({
            id: `remoteok-${j.id ?? idx}`,
            title: j.position,
            organization: j.company,
            organizationLogoUrl: j.company_logo || j.logo || null,
            category: inferCategoryFromSignals(j.position, j.tags ?? []),
            loc,
            plainDesc: plainDesc || `${j.position} at ${j.company}`,
            postedAtIso: safeIsoDate(j.date || j.epoch),
            compensation:
              j.salary_min > 0 || j.salary_max > 0
                ? {
                    minAmount: j.salary_min > 0 ? j.salary_min : null,
                    maxAmount: j.salary_max > 0 ? j.salary_max : null,
                    currency: 'USD',
                    interval: 'annual',
                    rawText: null,
                    isDisclosed: true,
                  }
                : null,
            tags: j.tags ?? [],
            sourceId: 'remoteok-api',
            sourceName: 'Remote OK',
            listingUrl,
            directApplyUrl: j.apply_url || listingUrl,
            attributionLabel: 'Source: Remote OK Public API (follow backlink preserved)',
            rawExternalId: j.id ?? idx,
            trustScore: 80,
            trustSignals: ['Fetched live from Remote OK public API'],
          })
        );
      }
    } else if (sourceId === 'hn-who-is-hiring') {
      const stories = Array.isArray(payload?.hits) ? payload.hits : [];
      const hiringStory = stories.find((h) => /who is hiring/i.test(h.title ?? '')) ?? stories[0];
      if (hiringStory?.objectID) {
        const storyId = hiringStory.objectID;
        const { res: cRes } = await fetchWithRetry({
          url: `https://hn.algolia.com/api/v1/search_by_date?tags=comment,story_${encodeURIComponent(
            storyId
          )}&hitsPerPage=40`,
          fetchImpl,
          timeoutMs,
          maxRetries,
          retryBaseMs,
        });
        if (cRes.ok) {
          const cData = await cRes.json();
          const comments = (cData?.hits ?? []).filter(
            (c) => c.objectID && c.comment_text && String(c.parent_id ?? '') === String(storyId)
          );
          returnedCount = comments.length;
          for (const c of comments.slice(0, 20)) {
            const plainDesc = stripHtmlToText(c.comment_text);
            const firstLine = plainDesc.split('\n')[0]?.trim() ?? '';
            const parts = firstLine.split('|').map((p) => p.trim()).filter(Boolean);
            const org = parts.length >= 2 ? parts[0].slice(0, 80) : firstLine.slice(0, 60) || 'HN Hiring Team';
            const title = parts.length >= 2 ? parts[1].slice(0, 110) : firstLine.slice(0, 100) || 'Engineering Role';
            const loc = normalizeLocationAndWorkMode({
              rawLocation: parts.slice(2).join(', '),
              isRemoteFlag: /\bremote\b/i.test(firstLine),
              description: plainDesc,
              title,
            });
            const listingUrl = `https://news.ycombinator.com/item?id=${c.objectID}`;
            items.push(
              buildDirectOpportunity({
                id: `hn-${c.objectID}`,
                title,
                organization: org,
                category: inferCategoryFromSignals(title),
                loc,
                plainDesc,
                postedAtIso: safeIsoDate(c.created_at),
                sourceId: 'hn-who-is-hiring',
                sourceName: 'Hacker News (Who is hiring?)',
                listingUrl,
                attributionLabel: `HN Algolia Hiring Thread (${hiringStory.title ?? storyId})`,
                rawExternalId: c.objectID,
                trustScore: 78,
                trustSignals: ['Top-level hiring comment in HN Who is hiring thread'],
              })
            );
          }
        }
      }
    } else if (sourceId.startsWith('ashby-')) {
      const boardSlug = sourceId.slice('ashby-'.length);
      const companyName = boardSlug.charAt(0).toUpperCase() + boardSlug.slice(1);
      const jobs = Array.isArray(payload?.jobs)
        ? payload.jobs.filter((j) => j.isListed !== false && j.title && (j.jobUrl || j.applyUrl))
        : [];
      returnedCount = jobs.length;
      for (const j of jobs.slice(0, 15)) {
        const plainDesc = j.descriptionPlain?.trim() || stripHtmlToText(j.descriptionHtml);
        const loc = normalizeLocationAndWorkMode({
          rawLocation: j.location,
          isRemoteFlag: j.isRemote ?? false,
          workplaceTypeHint: j.workplaceType,
          description: plainDesc,
          title: j.title,
        });
        const listingUrl = j.jobUrl || j.applyUrl;
        items.push(
          buildDirectOpportunity({
            id: `ashby-${boardSlug}-${j.id}`,
            title: j.title,
            organization: companyName,
            category: inferCategoryFromSignals(j.title, [j.department, j.team].filter(Boolean), j.employmentType ?? null),
            loc,
            plainDesc,
            postedAtIso: safeIsoDate(j.publishedAt),
            tags: [j.department, j.team].filter(Boolean),
            sourceId: 'ashby-public-boards',
            sourceName: `Ashby (${companyName})`,
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            listingUrl,
            directApplyUrl: j.applyUrl || listingUrl,
            attributionLabel: `Direct Employer ATS · Ashby (${boardSlug})`,
            rawExternalId: j.id,
            trustTier: 'employer-ats',
            trustScore: 94,
            trustSignals: ['Fetched live from official Ashby Job Board API'],
          })
        );
      }
    } else if (sourceId.startsWith('smartrecruiters-')) {
      const companyId = sourceId.slice('smartrecruiters-'.length);
      const jobs = Array.isArray(payload?.content) ? payload.content : [];
      returnedCount = jobs.length;
      for (const j of jobs.slice(0, 15)) {
        if (!j.id || !j.name) continue;
        const orgName = j.company?.name?.trim() || companyId;
        const rawCode = j.location?.country ? String(j.location.country).toUpperCase() : null;
        const loc = normalizeLocationAndWorkMode({
          rawLocation:
            j.location?.fullLocation ||
            [j.location?.city, j.location?.region, rawCode].filter(Boolean).join(', '),
          isRemoteFlag: j.location?.remote ?? false,
          workplaceTypeHint: j.location?.hybrid ? 'hybrid' : j.location?.remote ? 'remote' : 'onsite',
          title: j.name,
        });
        const listingUrl = `https://jobs.smartrecruiters.com/${encodeURIComponent(
          j.company?.identifier || companyId
        )}/${encodeURIComponent(j.id)}`;
        const summaryDesc = [
          `${j.name} at ${orgName}`,
          j.location?.fullLocation ? `Location: ${j.location.fullLocation}` : null,
          j.department?.label ? `Department: ${j.department.label}` : null,
          j.typeOfEmployment?.label ? `Employment: ${j.typeOfEmployment.label}` : null,
        ]
          .filter(Boolean)
          .join(' · ');

        items.push(
          buildDirectOpportunity({
            id: `sr-${companyId}-${j.id}`,
            title: j.name,
            organization: orgName,
            category: inferCategoryFromSignals(j.name, [j.department?.label].filter(Boolean), j.typeOfEmployment?.label ?? null),
            loc,
            plainDesc: summaryDesc,
            postedAtIso: safeIsoDate(j.releasedDate),
            tags: [j.department?.label, j.function?.label].filter(Boolean),
            sourceId: 'smartrecruiters-public-boards',
            sourceName: `SmartRecruiters (${orgName})`,
            sourceCategory: 'employer-ats',
            accessStatus: 'live-ats-board',
            listingUrl,
            attributionLabel: `Direct Employer ATS · SmartRecruiters (${orgName})`,
            rawExternalId: j.id,
            trustTier: 'employer-ats',
            trustScore: 94,
            trustSignals: ['Fetched live from official SmartRecruiters Postings API'],
          })
        );
      }
    }

    const usableCount = items.length;
    const hasUsable = usableCount > 0;
    const health = {
      sourceId,
      sourceName,
      accessStatus: items[0]?.provenance?.accessStatus ?? 'live-api',
      status: hasUsable ? 'ok' : 'degraded',
      itemCount: usableCount,
      returnedListingCount: returnedCount,
      usableListingCount: usableCount,
      httpStatus: res.status,
      fetchedAtIso: hasUsable ? fetchedAtIso : null,
      lastSuccessAt: hasUsable ? fetchedAtIso : null,
      lastFailureAt: hasUsable ? null : fetchedAtIso,
      failureReason: hasUsable ? null : `HTTP ${res.status} returned 0 usable listings`,
      nextRetryAt: hasUsable ? null : new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      cacheAgeSeconds: 0,
      fromCache: false,
      latencyMs: Date.now() - startedAt,
      errorMessage: hasUsable ? null : `HTTP ${res.status} returned 0 usable listings`,
    };

    persistSourceHealth(store, health);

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
          sourceId,
          JSON.stringify({ items, health }),
          res.status,
          returnedCount,
          usableCount,
          fetchedAtIso,
          expiresAt
        );
    }

    return { items, health };
  } catch (err) {
    const failedAt = new Date().toISOString();
    const reason = err instanceof Error ? err.message : `${sourceName} fetch failed`;
    const health = {
      sourceId,
      sourceName,
      accessStatus: 'live-api',
      status: 'failed',
      itemCount: 0,
      returnedListingCount: 0,
      usableListingCount: 0,
      httpStatus: err?.httpStatus ?? null,
      fetchedAtIso: null,
      lastSuccessAt: null,
      lastFailureAt: failedAt,
      failureReason: reason,
      nextRetryAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      cacheAgeSeconds: null,
      fromCache: false,
      latencyMs: Date.now() - startedAt,
      errorMessage: reason,
    };
    persistSourceHealth(store, health);
    return { items: [], health };
  }
}

export function createDailyHuntScheduler(store, options = {}) {
  const { db } = store;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const tickIntervalMs = options.tickIntervalMs ?? 60_000;
  let timer = null;

  function resolveUserProfile(userId, profileId) {
    const syncRow = store.getUserSyncState(userId);
    const profiles = syncRow?.state?.profiles;
    if (Array.isArray(profiles)) {
      const matched = profiles.find((p) => p.id === profileId) ?? profiles[0];
      if (matched) return matched;
    }
    return {
      id: profileId,
      label: 'Default Candidate Profile',
      kind: 'general',
      countryCode: 'ZA',
      region: 'Gauteng',
      city: 'Johannesburg',
      targetCountries: ['ZA', 'GB', 'DE', 'REMOTE_WORLDWIDE'],
      targetWorkModes: ['remote-worldwide', 'remote-country', 'hybrid', 'onsite'],
      qualification: '',
      nqfOrFrameworkLevel: '',
      experienceLevel: 'graduate-entry',
      skills: ['TypeScript', 'React', 'JavaScript', 'SQL', 'Python'],
      languages: ['English'],
      targetRoles: ['software developer', 'react', 'graduate', 'bursary'],
      portfolioUrl: '',
      disabilityPreference: { enabled: false, preferInclusiveEmployers: false, accommodationNote: '' },
      cvFileName: '',
      cvText: '',
    };
  }

  function getSchedule(userId, profileId = 'default') {
    const row = db
      .prepare(`SELECT * FROM daily_hunt_schedules WHERE user_id = ? AND profile_id = ?`)
      .get(userId, profileId);
    if (!row) {
      return {
        userId,
        profileId,
        timezone: 'Africa/Johannesburg',
        preferredLocalTime: '07:00',
        enabled: false,
        paused: false,
        targetCountries: ['ZA', 'GB', 'DE', 'REMOTE_WORLDWIDE'],
        queryTerms: ['software developer', 'react', 'graduate', 'bursary'],
        briefingCap: 20,
        deepIntelligenceTopN: 5,
        lastRunDateTz: null,
        updatedAt: null,
      };
    }
    return {
      userId: row.user_id,
      profileId: row.profile_id,
      timezone: row.timezone,
      preferredLocalTime: row.preferred_local_time,
      enabled: row.enabled === 1,
      paused: row.paused === 1,
      targetCountries: JSON.parse(row.target_countries_json),
      queryTerms: JSON.parse(row.query_terms_json),
      briefingCap: row.briefing_cap,
      deepIntelligenceTopN: row.deep_intelligence_top_n,
      lastRunDateTz: row.last_run_date_tz ?? null,
      updatedAt: row.updated_at,
    };
  }

  function upsertSchedule(userId, input = {}) {
    const profileId = String(input.profileId || 'default').trim() || 'default';
    const existing = getSchedule(userId, profileId);
    const timezone = String(input.timezone || existing.timezone || 'Africa/Johannesburg');
    const preferredLocalTime = String(
      input.preferredLocalTime || existing.preferredLocalTime || '07:00'
    );
    const enabled = typeof input.enabled === 'boolean' ? input.enabled : true;
    const paused = typeof input.paused === 'boolean' ? input.paused : false;
    const targetCountries = Array.isArray(input.targetCountries)
      ? input.targetCountries
      : existing.targetCountries;
    const queryTerms = Array.isArray(input.queryTerms) ? input.queryTerms : existing.queryTerms;
    const briefingCap = Math.min(
      50,
      Math.max(1, Number(input.briefingCap ?? existing.briefingCap ?? 20))
    );
    const deepIntelligenceTopN = Math.min(
      20,
      Math.max(0, Number(input.deepIntelligenceTopN ?? existing.deepIntelligenceTopN ?? 5))
    );
    const updatedAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO daily_hunt_schedules (
        user_id, profile_id, timezone, preferred_local_time, enabled, paused,
        target_countries_json, query_terms_json, briefing_cap, deep_intelligence_top_n,
        last_run_date_tz, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, profile_id) DO UPDATE SET
        timezone = excluded.timezone,
        preferred_local_time = excluded.preferred_local_time,
        enabled = excluded.enabled,
        paused = excluded.paused,
        target_countries_json = excluded.target_countries_json,
        query_terms_json = excluded.query_terms_json,
        briefing_cap = excluded.briefing_cap,
        deep_intelligence_top_n = excluded.deep_intelligence_top_n,
        updated_at = excluded.updated_at
    `).run(
      userId,
      profileId,
      timezone,
      preferredLocalTime,
      enabled ? 1 : 0,
      paused ? 1 : 0,
      JSON.stringify(targetCountries),
      JSON.stringify(queryTerms),
      briefingCap,
      deepIntelligenceTopN,
      existing.lastRunDateTz,
      updatedAt
    );

    return getSchedule(userId, profileId);
  }

  function mapRunRow(row) {
    if (!row) return null;
    const parsedSummary = JSON.parse(row.summary_json);
    return {
      runId: row.run_id,
      userId: row.user_id,
      profileId: row.profile_id,
      runDateTz: row.run_date_tz,
      localDateKey: row.run_date_tz,
      timezone: row.timezone,
      mode: row.mode,
      status: row.status,
      totalScannedRaw: row.total_scanned_raw,
      uniqueAfterDedupe: row.unique_after_dedupe,
      filteredExpiredOrRemoved: row.filtered_expired_or_removed,
      curatedBriefingCount: row.curated_briefing_count,
      overflowSearchCount: row.overflow_search_count,
      deepIntelligenceGeneratedCount: row.deep_intelligence_count,
      stages: parsedSummary.stages ?? [],
      sourceHealth: parsedSummary.sourceHealth ?? [],
      curatedItems: parsedSummary.curatedItems ?? [],
      overflowOpportunities: parsedSummary.overflowOpportunities ?? [],
      aiBriefingSummary: parsedSummary.aiBriefingSummary ?? null,
      startedAtIso: row.started_at,
      completedAtIso: row.completed_at,
    };
  }

  function getRunForDate(userId, profileId, runDateTz) {
    const row = db
      .prepare(
        `SELECT * FROM daily_hunt_runs WHERE user_id = ? AND profile_id = ? AND run_date_tz = ?`
      )
      .get(userId, profileId, runDateTz);
    return mapRunRow(row);
  }

  function getLatestRun(userId, profileId = 'default') {
    const row = db
      .prepare(
        `SELECT * FROM daily_hunt_runs WHERE user_id = ? AND profile_id = ? ORDER BY completed_at DESC LIMIT 1`
      )
      .get(userId, profileId);
    return mapRunRow(row);
  }

  function getStatus(userId, profileId = 'default', overrideTimezone = null, now = new Date()) {
    const schedule = getSchedule(userId, profileId);
    const timezone = overrideTimezone || schedule.timezone;
    const localDateKey = getLocalDateKey(timezone, now);
    const todaysRun = getRunForDate(userId, profileId, localDateKey);
    const latestRun = todaysRun ?? getLatestRun(userId, profileId);
    const countRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM daily_hunt_runs WHERE user_id = ? AND profile_id = ?`)
      .get(userId, profileId);

    return {
      userId,
      profileId,
      timezone,
      localDateKey,
      ranToday: Boolean(todaysRun),
      schedulerRunning: Boolean(timer),
      schedule,
      latestRun,
      totalRunsCount: countRow?.cnt ?? 0,
    };
  }

  async function runDailyHuntOnce({
    userId,
    profileId = 'default',
    timezone,
    mode = 'server-scheduled',
    allowVaultByok = false,
    sourcesToScan,
    now = new Date(),
  } = {}) {
    if (!userId) {
      return { status: 401, executed: false, blocked: true, reason: 'Authentication required.' };
    }

    const schedule = getSchedule(userId, profileId);
    const effectiveTz = timezone || schedule.timezone || 'Africa/Johannesburg';
    const runDateTz = getLocalDateKey(effectiveTz, now);

    // 1. Strict database idempotency check per (user_id, profile_id, run_date_tz)
    const existingRun = getRunForDate(userId, profileId, runDateTz);
    if (existingRun) {
      return {
        status: 409,
        executed: false,
        blocked: true,
        reason: `Daily Hunt already ran on ${runDateTz} (${effectiveTz}) for profile "${profileId}".`,
        runDateTz,
        existingRun,
      };
    }

    const startedAt = now.toISOString();
    const stages = [];
    const profile = resolveUserProfile(userId, profileId);
    const targetCountries = schedule.targetCountries ?? ['ZA', 'GB', 'DE', 'REMOTE_WORLDWIDE'];
    const queryTerms = schedule.queryTerms ?? ['software developer'];
    const expandedTerms = Array.from(
      new Set(queryTerms.flatMap((q) => expandMultilingualQueryTerms(q, targetCountries)))
    );

    stages.push({
      stageNumber: 1,
      stageName: 'Source Intelligence Scout & Multilingual Query Plan',
      agentId: 'source-scout',
      status: 'completed',
      durationMs: 2,
      summary: `Target countries: ${targetCountries.join(', ')}; expanded ${expandedTerms.length} multilingual query terms.`,
    });

    // 2. Concurrent Staggered Scan (max 3 concurrent) across ALL operational connectors + allowlisted proxies
    const stage2Start = Date.now();
    const directConfigs = [
      { sourceId: 'remotive', sourceName: 'Remotive', url: 'https://remotive.com/api/remote-jobs?limit=25' },
      { sourceId: 'arbeitnow', sourceName: 'Arbeitnow', url: 'https://www.arbeitnow.com/api/job-board-api?page=1' },
      { sourceId: 'jobicy', sourceName: 'Jobicy', url: 'https://jobicy.com/api/jobs?count=25' },
      { sourceId: 'hn-who-is-hiring', sourceName: 'Hacker News (Who is hiring?)', url: 'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=3' },
      { sourceId: 'remoteok-api', sourceName: 'Remote OK', url: 'https://remoteok.com/api' },
      { sourceId: 'ashby-supabase', sourceName: 'Ashby (Supabase)', url: 'https://api.ashbyhq.com/posting-api/job-board/supabase?includeCompensation=true' },
      { sourceId: 'ashby-linear', sourceName: 'Ashby (Linear)', url: 'https://api.ashbyhq.com/posting-api/job-board/linear?includeCompensation=true' },
      { sourceId: 'smartrecruiters-StandardBankGroup', sourceName: 'SmartRecruiters (Standard Bank)', url: 'https://api.smartrecruiters.com/v1/companies/StandardBankGroup/postings?limit=15' },
      { sourceId: 'smartrecruiters-OUTsurance', sourceName: 'SmartRecruiters (OUTsurance)', url: 'https://api.smartrecruiters.com/v1/companies/OUTsurance/postings?limit=15' },
      { sourceId: 'smartrecruiters-Wise', sourceName: 'SmartRecruiters (Wise)', url: 'https://api.smartrecruiters.com/v1/companies/Wise/postings?limit=15' },
      { sourceId: 'smartrecruiters-BoschGroup', sourceName: 'SmartRecruiters (Bosch)', url: 'https://api.smartrecruiters.com/v1/companies/BoschGroup/postings?limit=15' },
      { sourceId: 'smartrecruiters-Canva', sourceName: 'SmartRecruiters (Canva)', url: 'https://api.smartrecruiters.com/v1/companies/Canva/postings?limit=15' },
    ];

    const scanTasks = directConfigs.map(
      (cfg) => () =>
        fetchDirectOpenApi({
          ...cfg,
          store,
          fetchImpl,
          timeoutMs: 15000,
          maxRetries: 2,
          retryBaseMs: options.retryBaseMs ?? DEFAULT_RETRY_DELAY_BASE_MS,
        })
    );

    const proxySources = Array.isArray(sourcesToScan) ? sourcesToScan : ALLOWLISTED_PROXY_SOURCES;
    for (const sourceId of proxySources) {
      scanTasks.push(async () => {
        const res = await fetchAllowlistedSource({
          sourceId,
          store,
          fetchImpl,
          timeoutMs: 18000,
          maxRetries: 2,
          retryBaseMs: options.retryBaseMs ?? DEFAULT_RETRY_DELAY_BASE_MS,
        });
        return {
          items: res.status === 200 ? (res.body.items ?? []) : [],
          health: res.body?.health ?? {
            sourceId,
            sourceName: sourceId,
            accessStatus: 'live-api',
            status: 'failed',
            itemCount: 0,
            errorMessage: res.body?.error ?? 'Proxy fetch failed',
          },
        };
      });
    }

    const settled = await runWithConcurrencyLimit(scanTasks, 3);
    const rawItems = [];
    const sourceHealth = [];
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled' && outcome.value) {
        rawItems.push(...(outcome.value.items ?? []));
        if (outcome.value.health) sourceHealth.push(outcome.value.health);
      }
    }

    const okCount = sourceHealth.filter((h) => h.status === 'ok').length;
    stages.push({
      stageNumber: 2,
      stageName: 'Staggered Live & Proxied Source Scan (Max 3 Concurrent)',
      agentId: 'source-scanner',
      status: okCount > 0 ? 'completed' : 'degraded',
      durationMs: Date.now() - stage2Start,
      summary: `Scanned ${rawItems.length} raw items across ${sourceHealth.length} sources (${okCount} operational).`,
    });

    // 3. Normalisation verification
    const validRaw = rawItems.filter(
      (o) => Boolean(o.id && o.title && o.organization && o.provenance?.listingUrl)
    );
    stages.push({
      stageNumber: 3,
      stageName: 'Schema Normalisation Verification',
      agentId: 'normalizer',
      status: 'completed',
      durationMs: 1,
      summary: `Verified ${validRaw.length} normalised global opportunity records.`,
    });

    // 4. Cross-Source Deduplication
    const dedupeRes = deduplicateOpportunities(validRaw);
    stages.push({
      stageNumber: 4,
      stageName: 'Cross-Source Deduplication',
      agentId: 'deduplicator',
      status: 'completed',
      durationMs: 2,
      summary: `Merged ${dedupeRes.stats.duplicatesMerged} duplicates; ${dedupeRes.stats.uniqueCount} unique remain.`,
    });

    // 5. Freshness Audit
    const freshnessRes = applyFreshnessAudit(dedupeRes.opportunities, now);
    stages.push({
      stageNumber: 5,
      stageName: 'Freshness & Lifecycle Audit',
      agentId: 'freshness-auditor',
      status: 'completed',
      durationMs: 2,
      summary: `Evaluated freshness & closing windows across ${freshnessRes.opportunities.length} listings.`,
    });

    // 6. Legitimacy & Trust Guard
    const trustedList = applyLegitimacyAudit(freshnessRes.opportunities);
    stages.push({
      stageNumber: 6,
      stageName: 'Legitimacy & Trust Verification',
      agentId: 'legitimacy-guard',
      status: 'completed',
      durationMs: 2,
      summary: `Audited trust signals & scam indicators on ${trustedList.length} listings.`,
    });

    // 7. Active & Geographic Eligibility Gate
    const activeEligible = [];
    let suppressedCount = 0;
    for (const opp of trustedList) {
      const dead =
        opp.listingStatus === 'expired' ||
        opp.listingStatus === 'removed' ||
        opp.listingStatus === 'access-unavailable' ||
        opp.listingStatus === 'stale' ||
        opp.trust?.tier === 'flagged';
      if (dead) {
        suppressedCount += 1;
      } else {
        activeEligible.push(opp);
      }
    }
    stages.push({
      stageNumber: 7,
      stageName: 'Eligibility & Active-Status Gate',
      agentId: 'freshness-auditor',
      status: 'completed',
      durationMs: 1,
      summary: `${activeEligible.length} active candidates kept; ${suppressedCount} expired/stale/flagged suppressed.`,
    });

    // 8. Explainable Multi-Dimension CV Matching
    const scored = activeEligible
      .map((opp) => ({
        opp,
        match: computeExplainableMatch(opp, profile),
      }))
      .sort((a, b) => b.match.overallScore - a.match.overallScore);
    stages.push({
      stageNumber: 8,
      stageName: 'Explainable Multi-Dimension CV Matching',
      agentId: 'cv-matcher',
      status: 'completed',
      durationMs: 3,
      summary: `Scored ${scored.length} candidates against profile "${profile.label}".`,
    });

    // 9. Top-20 Briefing Cap + Search Overflow Preservation
    const cap = Math.max(1, schedule.briefingCap || 20);
    const topSlice = scored.slice(0, cap);
    const overflowOpportunities = scored.slice(cap).map((s) => s.opp);
    stages.push({
      stageNumber: 9,
      stageName: `Daily Hunt Briefing Curation (Cap ${cap})`,
      agentId: 'daily-hunt-curator',
      status: 'completed',
      durationMs: 1,
      summary: `Curated top ${topSlice.length} items; ${overflowOpportunities.length} overflow items preserved for Search.`,
    });

    // 10. Top-5 Deep Application Intelligence + Optional Consented Vault BYOK Summary
    const topN = Math.max(0, Math.min(cap, schedule.deepIntelligenceTopN ?? 5));
    const curatedItems = topSlice.map((entry, idx) => ({
      opportunity: entry.opp,
      match: entry.match,
      intelligence: idx < topN ? buildApplicationIntelligence(entry.opp, profile) : null,
      rank: idx + 1,
    }));

    let aiBriefingSummary = null;
    if (allowVaultByok) {
      const geminiKey = store.decryptKeyInternal(userId, 'gemini');
      if (geminiKey && curatedItems.length > 0) {
        aiBriefingSummary = `Consented vault BYOK available for briefing synthesis across ${curatedItems.length} curated matches.`;
      }
    }

    stages.push({
      stageNumber: 10,
      stageName: `Top-${topN} Deep Application Intelligence`,
      agentId: 'ats-intelligence',
      status: 'completed',
      durationMs: 2,
      summary: `Generated ${curatedItems.filter((c) => c.intelligence !== null).length} deep Application Intelligence dossiers.`,
    });

    const completedAt = new Date().toISOString();
    const runId = `srv-hunt-${runDateTz}-${crypto.randomUUID().slice(0, 8)}`;
    const summaryPayload = {
      stages,
      sourceHealth,
      curatedItems,
      overflowOpportunities,
      aiBriefingSummary,
    };

    try {
      db.prepare(`
        INSERT INTO daily_hunt_runs (
          run_id, user_id, profile_id, run_date_tz, timezone, mode, status,
          total_scanned_raw, unique_after_dedupe, filtered_expired_or_removed,
          curated_briefing_count, overflow_search_count, deep_intelligence_count,
          summary_json, started_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        runId,
        userId,
        profileId,
        runDateTz,
        effectiveTz,
        mode,
        validRaw.length,
        dedupeRes.stats.uniqueCount,
        suppressedCount,
        curatedItems.length,
        overflowOpportunities.length,
        curatedItems.filter((c) => c.intelligence !== null).length,
        JSON.stringify(summaryPayload),
        startedAt,
        completedAt
      );

      db.prepare(`
        UPDATE daily_hunt_schedules
        SET last_run_date_tz = ?, updated_at = ?
        WHERE user_id = ? AND profile_id = ?
      `).run(runDateTz, completedAt, userId, profileId);

      const createdRun = getRunForDate(userId, profileId, runDateTz);
      return {
        status: 201,
        executed: true,
        blocked: false,
        runDateTz,
        run: createdRun,
        proxiedOpportunities: activeEligible,
      };
    } catch (err) {
      const conflictRun = getRunForDate(userId, profileId, runDateTz);
      if (conflictRun) {
        return {
          status: 409,
          executed: false,
          blocked: true,
          reason: `Database idempotency constraint blocked duplicate run for ${runDateTz}.`,
          runDateTz,
          existingRun: conflictRun,
        };
      }
      throw err;
    }
  }

  let isTicking = false;

  async function tick(now = new Date()) {
    if (isTicking) return [];
    isTicking = true;
    try {
      const rows = db
        .prepare(`SELECT * FROM daily_hunt_schedules WHERE enabled = 1 AND paused = 0`)
        .all();

      const results = [];
      for (const row of rows) {
        const dateKey = getLocalDateKey(row.timezone, now);
        if (row.last_run_date_tz === dateKey) continue;
        const localHm = getLocalHourMinute(row.timezone, now);
        if (localHm >= row.preferred_local_time) {
          try {
            const res = await runDailyHuntOnce({
              userId: row.user_id,
              profileId: row.profile_id,
              timezone: row.timezone,
              mode: 'server-scheduled',
              now,
            });
            results.push({ userId: row.user_id, profileId: row.profile_id, ...res });
          } catch (err) {
            results.push({
              userId: row.user_id,
              profileId: row.profile_id,
              executed: false,
              error: err instanceof Error ? err.message : 'Scheduled Daily Hunt failed',
            });
          }
        }
      }
      return results;
    } finally {
      isTicking = false;
    }
  }

  function start() {
    if (timer) return;
    timer = setInterval(() => {
      void tick();
    }, tickIntervalMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function getActiveSchedulesCount() {
    const row = db
      .prepare(`SELECT COUNT(*) AS cnt FROM daily_hunt_schedules WHERE enabled = 1 AND paused = 0`)
      .get();
    return row?.cnt ?? 0;
  }

  return {
    getSchedule,
    upsertSchedule,
    getStatus,
    getRunForDate,
    getLatestRun,
    runDailyHuntOnce,
    tick,
    start,
    stop,
    isRunning: () => Boolean(timer),
    getActiveSchedulesCount,
    tickIntervalMs,
  };
}
