import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAshbyBoard } from '../integrations/jobs/ashbyAdapter';
import { fetchHnWhoIsHiringJobs } from '../integrations/jobs/hnWhoIsHiringAdapter';
import { fetchRemoteOkJobs } from '../integrations/jobs/remoteOkAdapter';
import { fetchSmartRecruitersBoard } from '../integrations/jobs/smartRecruitersAdapter';
import { DISCOVERED_SOURCES } from '../integrations/source-registry/discoveredSources';
import { SOURCE_REGISTRY } from '../integrations/source-registry/registry';
import {
  evaluateSourceHealthAlerts,
  partitionDiscoveredSources,
  runSourceIntelligenceScout,
} from '../swarm/sourceScoutAgent';

describe('Promoted Tier-1 connectors & Source Intelligence Scout', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('HN Who is hiring filters top-level comments (parent_id === story_id) and builds item links', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('tags=story,author_whoishiring')) {
        return new Response(
          JSON.stringify({ hits: [{ objectID: '50716606', title: 'Ask HN: Who is hiring? (Dec 2026)' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('tags=comment,story_50716606')) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                objectID: '50716700',
                parent_id: 50716606,
                story_id: 50716606,
                comment_text: 'Acme Labs | Senior TypeScript Engineer | Remote Worldwide | $120k-$150k',
                created_at: new Date().toISOString(),
              },
              {
                objectID: '50716701',
                parent_id: 50716700, // Candidate reply — MUST be excluded
                story_id: 50716606,
                comment_text: 'Just applied via email!',
                created_at: new Date().toISOString(),
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const res = await fetchHnWhoIsHiringJobs({ limit: 10 });
    expect(res.health.status).toBe('ok');
    expect(res.opportunities).toHaveLength(1);
    expect(res.opportunities[0].organization).toBe('Acme Labs');
    expect(res.opportunities[0].provenance.listingUrl).toBe('https://news.ycombinator.com/item?id=50716700');
  });

  it('Remote OK skips legal metadata element and normalizes USD salary', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          { last_updated: 1734912000, legal: 'Remote OK legal notice' },
          {
            id: 999,
            company: 'Remote Atelier',
            position: 'QA Automation Engineer',
            tags: ['qa', 'typescript'],
            location: 'Worldwide',
            salary_min: 70000,
            salary_max: 95000,
            date: new Date().toISOString(),
            url: 'https://remoteok.com/remote-jobs/999',
            apply_url: 'https://remoteok.com/l/999',
            description: 'Playwright & TypeScript automation.',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await fetchRemoteOkJobs({ limit: 10 });
    expect(res.health.status).toBe('ok');
    expect(res.opportunities).toHaveLength(1);
    expect(res.opportunities[0].title).toBe('QA Automation Engineer');
    expect(res.opportunities[0].compensation.currency).toBe('USD');
    expect(res.opportunities[0].compensation.minAmount).toBe(70000);
    expect(res.opportunities[0].compensation.maxAmount).toBe(95000);
  });

  it('Ashby and SmartRecruiters adapters normalize board listings cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.ashbyhq.com')) {
        return new Response(
          JSON.stringify({
            jobs: [
              {
                id: 'ash-1',
                title: 'Full-Stack Software Engineer',
                location: 'Remote',
                isListed: true,
                isRemote: true,
                publishedAt: new Date().toISOString(),
                jobUrl: 'https://jobs.ashbyhq.com/supabase/ash-1',
                applyUrl: 'https://jobs.ashbyhq.com/supabase/ash-1/application',
                descriptionPlain: 'TypeScript, PostgreSQL, React',
                compensation: { scrapeableCompensationSalarySummary: '$140,000 - $170,000/yr' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.smartrecruiters.com')) {
        return new Response(
          JSON.stringify({
            content: [
              {
                id: 'sr-1',
                name: 'Graduate Software Developer (ZA)',
                releasedDate: new Date().toISOString(),
                company: { identifier: 'StandardBankGroup', name: 'Standard Bank Group' },
                location: { city: 'Johannesburg', region: 'Gauteng', country: 'za', remote: false, hybrid: true },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const ashby = await fetchAshbyBoard('supabase');
    expect(ashby.health.status).toBe('ok');
    expect(ashby.opportunities).toHaveLength(1);
    expect(ashby.opportunities[0].compensation.currency).toBe('USD');

    const sr = await fetchSmartRecruitersBoard('StandardBankGroup');
    expect(sr.health.status).toBe('ok');
    expect(sr.opportunities).toHaveLength(1);
    expect(sr.opportunities[0].countryCode).toBe('ZA');
  });

  it('Source Scout separates newly discovered sources from SOURCE_REGISTRY and flags regressions', () => {
    const { newlyDiscoveredSources } = partitionDiscoveredSources(DISCOVERED_SOURCES, SOURCE_REGISTRY);
    expect(newlyDiscoveredSources.length).toBeGreaterThan(0);
    expect(newlyDiscoveredSources.every((s) => s.newlyDiscovered && !s.isIntegrated)).toBe(true);

    const { alerts, flaggedIds } = evaluateSourceHealthAlerts(
      [
        {
          sourceId: 'remotive',
          sourceName: 'Remotive',
          accessStatus: 'live-api',
          status: 'failed',
          itemCount: 0,
          fetchedAtIso: null,
          latencyMs: 500,
          errorMessage: 'HTTP 503',
          searchUrl: null,
        },
      ],
      [
        {
          sourceId: 'remotive',
          sourceName: 'Remotive',
          accessStatus: 'live-api',
          status: 'ok',
          itemCount: 30,
          fetchedAtIso: new Date().toISOString(),
          latencyMs: 200,
          errorMessage: null,
          searchUrl: null,
        },
      ]
    );
    expect(flaggedIds).toContain('remotive');
    expect(alerts[0]?.severity).toBe('critical');

    const report = runSourceIntelligenceScout({ discoveredCatalog: DISCOVERED_SOURCES });
    expect(report.newlyDiscoveredSources.length).toBe(newlyDiscoveredSources.length);
  });
});
