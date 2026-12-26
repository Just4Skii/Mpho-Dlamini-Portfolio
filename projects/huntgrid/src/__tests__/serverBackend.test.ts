// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error Zero-dependency Node ESM backend module
import { createHuntGridServer } from '../../server/index.mjs';

interface StartedTestServer {
  baseUrl: string;
  instance: ReturnType<typeof createHuntGridServer>;
}

const activeServers: StartedTestServer[] = [];

async function startTestServer(
  options: {
    mockFetch?: typeof fetch;
    nodeEnv?: string;
    masterSecret?: string;
    allowedOrigins?: string;
    cacheTtlMs?: number;
    retryBaseMs?: number;
  } = {}
): Promise<StartedTestServer> {
  const instance = createHuntGridServer({
    dbPath: ':memory:',
    masterSecret: options.masterSecret ?? 'huntgrid-qa-test-master-secret-32chars',
    nodeEnv: options.nodeEnv,
    allowedOrigins: options.allowedOrigins,
    cacheTtlMs: options.cacheTtlMs,
    retryBaseMs: options.retryBaseMs ?? 5,
    startBackgroundScheduler: false,
    fetchImpl: options.mockFetch,
  });

  await new Promise<void>((resolve) => {
    instance.server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = instance.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const started = { baseUrl: `http://127.0.0.1:${port}`, instance };
  activeServers.push(started);
  return started;
}

async function registerTestUser(
  baseUrl: string,
  email: string,
  password = 'Password123!'
): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, displayName: email.split('@')[0] }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    token: string;
    user: { userId: string };
  };
  return { token: body.token, userId: body.user.userId };
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv) {
      await srv.instance.close();
    }
  }
});

describe('HuntGrid Node 24 backend (Auth, Vault, 1x/day Idempotency, Cache, Prod Guards)', () => {
  it('exposes /api/health publicly and guards private routes with 401 when unauthenticated', async () => {
    const { baseUrl } = await startTestServer();
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const body = (await healthRes.json()) as {
      ok: boolean;
      authRequiredForPrivateRoutes: boolean;
      vault: { encryption: string; keyDerivation: string };
      proxy: { allowlistedSources: string[]; prohibitedSources: string[] };
    };
    expect(body.ok).toBe(true);
    expect(body.authRequiredForPrivateRoutes).toBe(true);
    expect(body.vault.encryption).toBe('aes-256-gcm');
    expect(body.vault.keyDerivation).toBe('scrypt');
    expect(body.proxy.allowlistedSources).toContain('working-nomads');
    expect(body.proxy.prohibitedSources).toEqual(
      expect.arrayContaining(['linkedin', 'indeed', 'facebook', 'pnet'])
    );

    // Unauthenticated requests to private routes MUST return 401
    expect((await fetch(`${baseUrl}/api/vault/keys`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/daily-hunt/status`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/sync/state`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/account`, { method: 'DELETE' })).status).toBe(401);
  });

  it('encrypts vault secrets per user_id, isolates users, and wipes cleanly on DELETE /api/account', async () => {
    const { baseUrl, instance } = await startTestServer();
    const alice = await registerTestUser(baseUrl, 'alice@example.invalid');
    const bob = await registerTestUser(baseUrl, 'bob@example.invalid');

    const secret = 'sk-openai-live-secret-99887766';

    // Rejects missing consent
    const rejected = await fetch(`${baseUrl}/api/vault/keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({ provider: 'openai', apiKey: secret, consentAccepted: false }),
    });
    expect(rejected.status).toBe(400);

    // Alice stores key with explicit consent
    const saved = await fetch(`${baseUrl}/api/vault/keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({ provider: 'openai', apiKey: secret, consentAccepted: true }),
    });
    expect(saved.status).toBe(201);

    // Alice sees masked hint only (never plaintext)
    const aliceKeys = await fetch(`${baseUrl}/api/vault/keys`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    const aliceText = await aliceKeys.text();
    expect(aliceText).not.toContain(secret);
    expect(aliceText).toContain('sk-o••••766');

    // Cross-user isolation: Bob sees ZERO keys from Alice
    const bobKeys = await fetch(`${baseUrl}/api/vault/keys`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    const bobJson = (await bobKeys.json()) as { keys: unknown[] };
    expect(bobJson.keys).toHaveLength(0);

    // Bob sync state is isolated from Alice's sync state
    await fetch(`${baseUrl}/api/sync/state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({
        state: {
          profiles: [{ id: 'p-alice', label: 'Alice Profile', skills: ['React'] }],
          apiKey: 'should-be-stripped-by-server',
        },
      }),
    });

    const bobSync = await fetch(`${baseUrl}/api/sync/state`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    const bobSyncJson = (await bobSync.json()) as { state: unknown };
    expect(bobSyncJson.state).toBeNull();

    // SQLite row stores ciphertext, not plaintext
    const rawRow = instance.store.db
      .prepare('SELECT ciphertext, salt, iv FROM vault_keys WHERE user_id = ? AND provider = ?')
      .get(alice.userId, 'openai') as { ciphertext: string; salt: string; iv: string };
    expect(rawRow.ciphertext).toBeTruthy();
    expect(rawRow.ciphertext).not.toContain(secret);
    expect(instance.store.decryptKeyInternal(alice.userId, 'openai')).toBe(secret);

    // Rotate vault key -> fresh salt, IV, and ciphertext while decrypting identically
    const rotRes = await fetch(`${baseUrl}/api/vault/rotate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({ provider: 'openai' }),
    });
    expect(rotRes.status).toBe(200);
    const rotatedRow = instance.store.db
      .prepare('SELECT ciphertext, salt, iv FROM vault_keys WHERE user_id = ? AND provider = ?')
      .get(alice.userId, 'openai') as { ciphertext: string; salt: string; iv: string };
    expect(rotatedRow.salt).not.toBe(rawRow.salt);
    expect(rotatedRow.iv).not.toBe(rawRow.iv);
    expect(rotatedRow.ciphertext).not.toBe(rawRow.ciphertext);
    expect(instance.store.decryptKeyInternal(alice.userId, 'openai')).toBe(secret);

    // Account backup snapshot verifies integrity and excludes plaintext secrets/password hashes
    expect((await fetch(`${baseUrl}/api/account/backup`)).status).toBe(401);
    const backupRes = await fetch(`${baseUrl}/api/account/backup`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    expect(backupRes.status).toBe(200);
    const backupText = await backupRes.text();
    expect(backupText).not.toContain(secret);
    expect(backupText).not.toContain('password_hash');
    const backupJson = JSON.parse(backupText) as {
      ok: boolean;
      backup: { integrityCheck: string; sha256: string };
    };
    expect(backupJson.ok).toBe(true);
    expect(backupJson.backup.integrityCheck).toBe('ok');
    expect(backupJson.backup.sha256).toMatch(/^[a-f0-9]{64}$/);

    // Alice deletes her entire account -> cascading wipe of user, sessions, vault keys, sync state
    const delRes = await fetch(`${baseUrl}/api/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    expect(delRes.status).toBe(200);

    // Alice's token is now rejected with 401
    const afterDel = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    expect(afterDel.status).toBe(401);
  });

  it('executes full backend 10-stage Daily Hunt and enforces 1x/day per-user per-timezone idempotency (409)', async () => {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('workingnomads.com')) {
        return new Response(
          JSON.stringify([
            {
              slug: 'wn-dev-1',
              title: 'Remote TypeScript Engineer',
              company_name: 'Nomad Atelier',
              url: 'https://www.workingnomads.com/jobs/wn-dev-1',
              pub_date: new Date().toISOString(),
              location: 'Worldwide',
              tags: ['typescript', 'react'],
              description: 'Build distributed web tools with TypeScript and React.',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ jobs: [], data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const { baseUrl } = await startTestServer({ mockFetch });
    const user = await registerTestUser(baseUrl, 'hunter@example.invalid');

    // Save profile in sync state so backend Daily Hunt matches against it
    await fetch(`${baseUrl}/api/sync/state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({
        state: {
          preferences: { activeProfileId: 'p-1' },
          profiles: [
            {
              id: 'p-1',
              label: 'TS Track',
              countryCode: 'ZA',
              targetCountries: ['ZA', 'REMOTE_WORLDWIDE'],
              skills: ['TypeScript', 'React'],
              experienceLevel: 'junior-1-2',
              qualification: 'BSc Computer Science',
              nqfOrFrameworkLevel: 'NQF 7',
              targetRoles: ['Software Developer'],
              cvText: 'TypeScript and React developer',
              disabilityPreference: { enabled: false },
            },
          ],
        },
      }),
    });

    const schedRes = await fetch(`${baseUrl}/api/daily-hunt/schedule`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({
        profileId: 'p-1',
        timezone: 'Africa/Johannesburg',
        preferredLocalTime: '07:00',
        enabled: true,
        paused: false,
      }),
    });
    expect(schedRes.status).toBe(200);

    const firstRun = await fetch(`${baseUrl}/api/daily-hunt/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({
        profileId: 'p-1',
        timezone: 'Africa/Johannesburg',
        mode: 'server-scheduled',
        sourcesToScan: ['working-nomads'],
      }),
    });
    expect(firstRun.status).toBe(201);
    const firstJson = (await firstRun.json()) as {
      executed: boolean;
      blocked: boolean;
      run: {
        curatedBriefingCount: number;
        deepIntelligenceGeneratedCount: number;
        stages: unknown[];
        curatedItems: Array<{
          match: { overallScore: number; reasons: string[] };
          intelligence: unknown;
        }>;
      };
    };
    expect(firstJson.executed).toBe(true);
    expect(firstJson.blocked).toBe(false);
    expect(firstJson.run.stages).toHaveLength(10);
    expect(firstJson.run.curatedBriefingCount).toBe(1);
    expect(firstJson.run.deepIntelligenceGeneratedCount).toBe(1);
    expect(firstJson.run.curatedItems[0]?.match.overallScore).toBeGreaterThan(50);

    // Second run on same run_date_tz MUST return 409
    const duplicateRun = await fetch(`${baseUrl}/api/daily-hunt/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({
        profileId: 'p-1',
        timezone: 'Africa/Johannesburg',
        mode: 'server-scheduled',
        sourcesToScan: ['working-nomads'],
      }),
    });
    expect(duplicateRun.status).toBe(409);
  });

  it('persists SQLite source_cache, tracks rich source_health telemetry, and blocks prohibited targets (403)', async () => {
    let upstreamFetchCalls = 0;
    const mockFetch = (async (input: RequestInfo | URL) => {
      upstreamFetchCalls += 1;
      const url = String(input);
      if (url.includes('workingnomads.com')) {
        return new Response(
          JSON.stringify([
            {
              slug: 'wn-qa-1',
              title: 'QA Automation Specialist',
              company_name: 'Remote Guild',
              url: 'https://www.workingnomads.com/jobs/wn-qa-1',
              pub_date: new Date().toISOString(),
              location: 'Worldwide',
              tags: ['qa', 'playwright'],
              description: 'Playwright automation',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('4dayweek.io')) {
        // HTTP 200 with 0 usable listings MUST be marked degraded (502), NOT ok!
        return new Response(JSON.stringify({ jobs: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const { baseUrl } = await startTestServer({ mockFetch, cacheTtlMs: 60_000 });

    // First fetch hits upstream
    const res1 = await fetch(`${baseUrl}/api/sources/fetch?sourceId=working-nomads`);
    expect(res1.status).toBe(200);
    const json1 = (await res1.json()) as { fromCache: boolean; items: unknown[] };
    expect(json1.fromCache).toBe(false);
    expect(json1.items).toHaveLength(1);
    expect(upstreamFetchCalls).toBe(1);

    // Second fetch serves from SQLite source_cache without calling upstream
    const res2 = await fetch(`${baseUrl}/api/sources/fetch?sourceId=working-nomads`);
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as { fromCache: boolean; cacheAgeSeconds: number };
    expect(json2.fromCache).toBe(true);
    expect(json2.cacheAgeSeconds).toBeGreaterThanOrEqual(0);
    expect(upstreamFetchCalls).toBe(1);

    // HTTP 200 with 0 usable listings marks source degraded (502) and records rich telemetry
    const emptyRes = await fetch(`${baseUrl}/api/sources/fetch?sourceId=4dayweek-api`);
    expect(emptyRes.status).toBe(502);

    const healthRes = await fetch(`${baseUrl}/api/sources/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      sources: Array<{
        sourceId: string;
        status: string;
        httpStatus: number;
        usableListingCount: number;
        failureReason: string | null;
      }>;
    };
    const fdHealth = healthJson.sources.find((s) => s.sourceId === '4dayweek-api');
    expect(fdHealth?.status).toBe('degraded');
    expect(fdHealth?.httpStatus).toBe(200);
    expect(fdHealth?.usableListingCount).toBe(0);
    expect(fdHealth?.failureReason).toMatch(/0 usable/i);

    // Prohibited sources rejected with HTTP 403
    for (const prohibited of ['linkedin', 'indeed', 'facebook', 'pnet']) {
      const blockedRes = await fetch(`${baseUrl}/api/sources/fetch?sourceId=${prohibited}`);
      expect(blockedRes.status).toBe(403);
    }
  });

  it('refuses NODE_ENV=production startup without >=32-char vault secret and enforces strict prod CORS', async () => {
    expect(() =>
      createHuntGridServer({
        dbPath: ':memory:',
        nodeEnv: 'production',
        masterSecret: 'short',
        startBackgroundScheduler: false,
      })
    ).toThrow(/HUNTGRID_VAULT_SECRET/i);

    const { baseUrl } = await startTestServer({
      nodeEnv: 'production',
      masterSecret: 'prod-vault-secret-minimum-32-characters-long',
      allowedOrigins: 'https://huntgrid.example.com',
    });

    const disallowedCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(disallowedCors.status).toBe(403);

    const allowedCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://huntgrid.example.com' },
    });
    expect(allowedCors.status).toBe(200);
    expect(allowedCors.headers.get('access-control-allow-origin')).toBe(
      'https://huntgrid.example.com'
    );
  });
});
