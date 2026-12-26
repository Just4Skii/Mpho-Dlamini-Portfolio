import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchHimalayasJobs } from '../integrations/jobs/himalayasAdapter';
import { normalizeLocationAndWorkMode } from '../integrations/jobs/normalizeHelpers';
import { stripHtmlToText } from '../shared/huntEngine.mjs';
// @ts-expect-error Zero-dependency Node ESM proxy module
import { fetchAllowlistedSource, runWithConcurrencyLimit } from '../../server/proxy.mjs';

describe('Post-Audit Regressions: Himalayas remote eligibility, WWR HTML sanitisation & staggered concurrency', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Himalayas never marks country-restricted remote roles as remote-worldwide', async () => {
    // Unit check on normalizeLocationAndWorkMode
    const ukPhrase = normalizeLocationAndWorkMode({
      rawLocation: 'Remote',
      isRemoteFlag: true,
      description: 'This is a remote role. Must live in the UK and have right to work.',
      title: 'Senior Backend Engineer',
    });
    expect(ukPhrase.countryCode).toBe('GB');
    expect(ukPhrase.workMode).toBe('remote-country');
    expect(ukPhrase.workMode).not.toBe('remote-worldwide');

    // Adapter check on Himalayas payload with locationRestrictions
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          jobs: [
            {
              title: 'Platform Engineer (Remote UK)',
              companyName: 'BritTech Ltd',
              locationRestrictions: ['United Kingdom'],
              description: '<p>Must live in the UK. Remote within United Kingdom only.</p>',
              pubDate: Math.floor(Date.now() / 1000) - 3600,
              applicationLink: 'https://himalayas.app/companies/brittech/jobs/platform',
              guid: 'https://himalayas.app/companies/brittech/jobs/platform',
            },
            {
              title: 'Global Developer Advocate',
              companyName: 'WorldCorp',
              locationRestrictions: [],
              description: '<p>Work from anywhere worldwide async.</p>',
              pubDate: Math.floor(Date.now() / 1000) - 3600,
              applicationLink: 'https://himalayas.app/companies/worldcorp/jobs/devrel',
              guid: 'https://himalayas.app/companies/worldcorp/jobs/devrel',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await fetchHimalayasJobs({ limit: 10 });
    expect(res.health.status).toBe('ok');
    expect(res.opportunities).toHaveLength(2);

    const ukJob = res.opportunities.find((o) => o.title.includes('Remote UK'));
    expect(ukJob?.countryCode).toBe('GB');
    expect(ukJob?.workMode).toBe('remote-country');
    expect(ukJob?.remoteEligibility).toContain('United Kingdom');

    const globalJob = res.opportunities.find((o) => o.title.includes('Global Developer'));
    expect(globalJob?.workMode).toBe('remote-worldwide');
  });

  it('We Work Remotely decodes double-encoded HTML entities before stripping tags so zero markup leaks', async () => {
    const doubleEncoded =
      '&amp;lt;p&amp;gt;&amp;lt;strong&amp;gt;Role:&amp;lt;/strong&amp;gt; Build TypeScript APIs.&amp;lt;br /&amp;gt;Apply via &amp;lt;a href=&amp;quot;https://example.com&amp;quot;&amp;gt;Portal&amp;lt;/a&amp;gt;.&amp;lt;/p&amp;gt;';
    const cleaned = stripHtmlToText(doubleEncoded);
    expect(cleaned).not.toMatch(/<\/?(p|strong|br|a)\b/i);
    expect(cleaned).not.toMatch(/&lt;|&gt;|&amp;/i);
    expect(cleaned).toContain('Role:');
    expect(cleaned).toContain('Build TypeScript APIs.');

    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title>Acme Remote: Senior React Developer</title>
            <link>https://weworkremotely.com/remote-jobs/acme-react-dev</link>
            <region>Anywhere in the World</region>
            <pubDate>${new Date().toUTCString()}</pubDate>
            <description>&lt;p&gt;&lt;strong&gt;About Us:&lt;/strong&gt; Remote engineering team.&lt;br /&gt;Visit &lt;a href="https://acme.example"&gt;our site&lt;/a&gt;.&lt;/p&gt;</description>
          </item>
        </channel>
      </rss>`;

    const mockFetch = (async () =>
      new Response(rssXml, { status: 200, headers: { 'Content-Type': 'application/xml' } })) as unknown as typeof fetch;

    const proxyRes = await fetchAllowlistedSource({
      sourceId: 'we-work-remotely',
      fetchImpl: mockFetch,
    });
    expect(proxyRes.status).toBe(200);
    const item = proxyRes.body.items[0] as { description: string; title: string };
    expect(item.title).toBe('Senior React Developer');
    expect(item.description).not.toMatch(/<p>|<strong>|<br|<a\b|&lt;|&gt;/i);
    expect(item.description).toContain('About Us: Remote engineering team.');
  });

  it('staggers concurrent upstream fetches to at most maxConcurrency (3)', async () => {
    let inFlight = 0;
    let peakInFlight = 0;
    const tasks = Array.from({ length: 8 }, (_, idx) => async () => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;
      return idx;
    });

    const results = await runWithConcurrencyLimit(tasks, 3);
    expect(results).toHaveLength(8);
    expect(peakInFlight).toBeLessThanOrEqual(3);
  });
});
