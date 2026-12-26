import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createHuntGridStore } from './vault.mjs';
import { createAuthService } from './auth.mjs';
import {
  ALLOWLISTED_PROXY_SOURCES,
  PROHIBITED_PROXY_SOURCES,
  fetchAllowlistedSource,
  listPersistedSourceHealth,
} from './proxy.mjs';
import { createDailyHuntScheduler } from './scheduler.mjs';

const DEFAULT_DEV_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function resolveCorsOrigin(req, options) {
  const origin = String(req.headers?.origin ?? '').trim();
  const isProd =
    String(options.nodeEnv ?? process.env.NODE_ENV ?? '').toLowerCase() === 'production';
  const configuredEnv = options.allowedOrigins ?? process.env.HUNTGRID_ALLOWED_ORIGINS ?? '';
  const allowedList = configuredEnv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (isProd) {
    if (!origin || allowedList.length === 0) return null;
    return allowedList.includes(origin) ? origin : null;
  }

  if (allowedList.length > 0) {
    if (!origin) return null;
    return allowedList.includes(origin) ? origin : null;
  }

  if (!origin) return '*';
  if (DEFAULT_DEV_ORIGIN_RE.test(origin)) return origin;
  return null;
}

function buildCorsHeaders(req, options) {
  const allowedOrigin = resolveCorsOrigin(req, options);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return { headers, originRejected: Boolean(req.headers?.origin && !allowedOrigin) };
}

function sendJson(req, res, statusCode, payload, options) {
  const { headers } = buildCorsHeaders(req, options);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...headers,
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > 1024 * 1024) {
      throw new Error('Request body exceeds 1MB limit');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export function createHuntGridServer(options = {}) {
  const store = createHuntGridStore({
    dbPath: options.dbPath,
    masterSecret: options.masterSecret,
    nodeEnv: options.nodeEnv,
  });
  const auth = createAuthService(store, {
    supabaseJwtSecret: options.supabaseJwtSecret,
  });
  const scheduler = createDailyHuntScheduler(store, {
    fetchImpl: options.fetchImpl,
    tickIntervalMs: options.schedulerIntervalMs ?? 60_000,
  });

  // In-memory sliding-window rate limiter to protect auth and public source proxy endpoints
  const rateBuckets = new Map();
  function checkRateLimit(req, bucketName, maxRequests, windowMs) {
    const ip =
      String(req.headers['x-forwarded-for'] ?? '')
        .split(',')[0]
        .trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (rateBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      rateBuckets.set(key, recent);
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }

  if (options.startBackgroundScheduler !== false) {
    scheduler.start();
  }

  const server = http.createServer(async (req, res) => {
    if (!req.url || !req.method) {
      sendJson(req, res, 400, { ok: false, error: 'Malformed HTTP request' }, options);
      return;
    }

    const { headers: corsHeaders, originRejected } = buildCorsHeaders(req, options);

    if (req.method === 'OPTIONS') {
      if (originRejected) {
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders });
        res.end(JSON.stringify({ ok: false, error: 'CORS origin not allowed' }));
        return;
      }
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    if (originRejected) {
      sendJson(req, res, 403, { ok: false, error: 'CORS origin not allowed' }, options);
      return;
    }

    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = url.pathname;

    try {
      /* -------------------------- Public Health --------------------------- */
      if (req.method === 'GET' && pathname === '/api/health') {
        const persistedHealth = listPersistedSourceHealth(store);
        sendJson(
          req,
          res,
          200,
          {
            ok: true,
            service: 'huntgrid-server',
            version: '2.0.0',
            mode: 'local-node-sqlite',
            authRequiredForPrivateRoutes: true,
            scheduler: {
              running: scheduler.isRunning(),
              activeSchedulesCount: scheduler.getActiveSchedulesCount(),
              tickIntervalMs: scheduler.tickIntervalMs,
            },
            vault: {
              encryption: 'aes-256-gcm',
              keyDerivation: 'scrypt',
            },
            proxy: {
              allowlistedSourceCount: ALLOWLISTED_PROXY_SOURCES.length,
              allowlistedSources: ALLOWLISTED_PROXY_SOURCES,
              prohibitedSources: PROHIBITED_PROXY_SOURCES,
            },
            sourceHealthSummary: {
              trackedCount: persistedHealth.length,
              operationalCount: persistedHealth.filter((h) => h.status === 'ok').length,
              degradedOrFailedCount: persistedHealth.filter(
                (h) => h.status === 'degraded' || h.status === 'failed'
              ).length,
            },
          },
          options
        );
        return;
      }

      /* ---------------------- Public Auth Routes -------------------------- */
      if (req.method === 'POST' && pathname === '/api/auth/register') {
        const rl = checkRateLimit(req, 'auth', 20, 15 * 60 * 1000);
        if (!rl.allowed) {
          sendJson(
            req,
            res,
            429,
            { ok: false, error: `Too many requests. Retry in ${rl.retryAfterSec}s.` },
            options
          );
          return;
        }
        const body = await readJsonBody(req);
        try {
          const result = auth.registerUser(body);
          sendJson(req, res, 201, { ok: true, ...result }, options);
        } catch (err) {
          sendJson(
            req,
            res,
            err?.statusCode ?? 400,
            { ok: false, error: err instanceof Error ? err.message : 'Registration failed' },
            options
          );
        }
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const rl = checkRateLimit(req, 'auth', 20, 15 * 60 * 1000);
        if (!rl.allowed) {
          sendJson(
            req,
            res,
            429,
            { ok: false, error: `Too many login attempts. Retry in ${rl.retryAfterSec}s.` },
            options
          );
          return;
        }
        const body = await readJsonBody(req);
        try {
          const result = auth.loginUser(body);
          sendJson(req, res, 200, { ok: true, ...result }, options);
        } catch (err) {
          sendJson(
            req,
            res,
            err?.statusCode ?? 401,
            { ok: false, error: err instanceof Error ? err.message : 'Login failed' },
            options
          );
        }
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        const session = auth.authenticateRequest(req);
        if (session?.token) {
          auth.logoutToken(session.token);
        }
        sendJson(req, res, 200, { ok: true }, options);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const session = auth.authenticateRequest(req);
        if (!session) {
          sendJson(req, res, 401, { ok: false, error: 'Authentication required' }, options);
          return;
        }
        sendJson(
          req,
          res,
          200,
          {
            ok: true,
            user: {
              userId: session.userId,
              email: session.email,
              displayName: session.displayName,
              authProvider: session.authProvider,
            },
          },
          options
        );
        return;
      }

      /* -------------------- Public Allowlisted Proxy ---------------------- */
      if (req.method === 'GET' && pathname === '/api/sources/fetch') {
        const rl = checkRateLimit(req, 'sources-fetch', 120, 60 * 1000);
        if (!rl.allowed) {
          sendJson(
            req,
            res,
            429,
            { ok: false, error: `Source fetch rate limit exceeded. Retry in ${rl.retryAfterSec}s.` },
            options
          );
          return;
        }
        const sourceId = url.searchParams.get('sourceId');
        const token = url.searchParams.get('token');
        const bypassCache = url.searchParams.get('refresh') === 'true';
        const result = await fetchAllowlistedSource({
          sourceId,
          token,
          store,
          bypassCache,
          fetchImpl: options.fetchImpl,
          cacheTtlMs: options.cacheTtlMs,
          retryBaseMs: options.retryBaseMs,
        });
        sendJson(req, res, result.status, result.body, options);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/sources/health') {
        sendJson(
          req,
          res,
          200,
          {
            ok: true,
            sources: listPersistedSourceHealth(store),
          },
          options
        );
        return;
      }

      /* ---------------- Authenticated Private Routes ---------------------- */
      const session = auth.authenticateRequest(req);
      if (!session) {
        sendJson(
          req,
          res,
          401,
          {
            ok: false,
            error: 'Authentication required for vault, sync, Daily Hunt, and account actions.',
          },
          options
        );
        return;
      }

      const userId = session.userId;

      /* ----------------------- Vault Keys Endpoints ----------------------- */
      if (pathname === '/api/vault/keys' || pathname.startsWith('/api/vault/keys/')) {
        if (req.method === 'GET') {
          sendJson(
            req,
            res,
            200,
            {
              ok: true,
              encryption: 'aes-256-gcm',
              keys: store.listKeysMetadata(userId),
            },
            options
          );
          return;
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          try {
            const saved = store.setKey({
              userId,
              provider: body.provider,
              apiKey: body.apiKey,
              consentAccepted: body.consentAccepted,
            });
            sendJson(req, res, 201, { ok: true, key: saved }, options);
          } catch (err) {
            sendJson(
              req,
              res,
              400,
              { ok: false, error: err instanceof Error ? err.message : 'Invalid vault request' },
              options
            );
          }
          return;
        }
        if (req.method === 'DELETE') {
          const pathProvider = pathname.startsWith('/api/vault/keys/')
            ? pathname.slice('/api/vault/keys/'.length)
            : null;
          const provider = pathProvider || url.searchParams.get('provider') || 'all';
          const removedCount = store.deleteKey(userId, provider);
          sendJson(
            req,
            res,
            200,
            { ok: true, removedCount, keys: store.listKeysMetadata(userId) },
            options
          );
          return;
        }
      }

      if (req.method === 'POST' && pathname === '/api/vault/rotate') {
        const body = await readJsonBody(req);
        const rotated = store.rotateKey(userId, body.provider || 'all');
        sendJson(
          req,
          res,
          200,
          { ok: true, rotatedCount: rotated.length, keys: store.listKeysMetadata(userId) },
          options
        );
        return;
      }

      /* ---------------------- Daily Hunt Endpoints ------------------------ */
      if (req.method === 'GET' && pathname === '/api/daily-hunt/status') {
        const profileId = url.searchParams.get('profileId') || 'default';
        const timezone = url.searchParams.get('timezone');
        sendJson(
          req,
          res,
          200,
          { ok: true, ...scheduler.getStatus(userId, profileId, timezone) },
          options
        );
        return;
      }

      if (pathname === '/api/daily-hunt/schedule') {
        if (req.method === 'GET') {
          const profileId = url.searchParams.get('profileId') || 'default';
          sendJson(
            req,
            res,
            200,
            { ok: true, schedule: scheduler.getSchedule(userId, profileId) },
            options
          );
          return;
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const schedule = scheduler.upsertSchedule(userId, body);
          sendJson(req, res, 200, { ok: true, schedule }, options);
          return;
        }
      }

      if (req.method === 'POST' && pathname === '/api/daily-hunt/run') {
        const body = await readJsonBody(req);
        const outcome = await scheduler.runDailyHuntOnce({
          userId,
          profileId: body.profileId || 'default',
          timezone: body.timezone,
          mode: body.mode || 'server-scheduled',
          allowVaultByok: Boolean(body.allowVaultByok),
          sourcesToScan: body.sourcesToScan,
        });
        sendJson(req, res, outcome.status, { ok: outcome.executed, ...outcome }, options);
        return;
      }

      /* ---------------------- User Data Sync Routes ----------------------- */
      if (pathname === '/api/sync/state') {
        if (req.method === 'GET') {
          const syncRecord = store.getUserSyncState(userId);
          sendJson(
            req,
            res,
            200,
            {
              ok: true,
              userId,
              state: syncRecord?.state ?? null,
              updatedAt: syncRecord?.updatedAt ?? null,
            },
            options
          );
          return;
        }
        if (req.method === 'PUT' || req.method === 'POST') {
          const body = await readJsonBody(req);
          const saved = store.upsertUserSyncState(userId, body.state ?? body);
          sendJson(
            req,
            res,
            200,
            { ok: true, userId, state: saved.state, updatedAt: saved.updatedAt },
            options
          );
          return;
        }
      }

      /* -------------------- Backup & Cascading Account Wipe --------------- */
      if (req.method === 'GET' && pathname === '/api/account/backup') {
        const snapshot = store.createBackupSnapshot(userId);
        sendJson(req, res, 200, { ok: true, backup: snapshot }, options);
        return;
      }

      if (req.method === 'DELETE' && pathname === '/api/account') {
        const result = store.deleteUserAccount(userId);
        sendJson(req, res, 200, { ok: true, ...result }, options);
        return;
      }

      sendJson(
        req,
        res,
        404,
        { ok: false, error: `Unknown endpoint: ${req.method} ${pathname}` },
        options
      );
    } catch (err) {
      sendJson(
        req,
        res,
        500,
        { ok: false, error: err instanceof Error ? err.message : 'Internal server error' },
        options
      );
    }
  });

  function close() {
    scheduler.stop();
    store.close();
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, store, auth, scheduler, close };
}

const isMainEntry =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainEntry) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '127.0.0.1';
  const instance = createHuntGridServer();
  instance.server.listen(port, host, () => {
    console.log(
      `[huntgrid-server] listening on http://${host}:${port} (SQLite + AES-256-GCM vault + Auth + 1x/day scheduler)`
    );
  });

  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
