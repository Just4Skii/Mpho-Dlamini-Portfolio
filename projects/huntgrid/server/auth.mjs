import crypto from 'node:crypto';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function hashPassword(password, saltHex) {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function base64UrlEncode(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signLocalToken(payloadObj, secret) {
  const payloadB64 = base64UrlEncode(JSON.stringify(payloadObj));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest();
  return `hg_local_${payloadB64}.${base64UrlEncode(sig)}`;
}

function verifyLocalSignedToken(token, secret) {
  if (!token.startsWith('hg_local_')) return null;
  const body = token.slice('hg_local_'.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(payloadB64).digest()
  );
  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    if (!parsed?.userId || !parsed?.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function verifySupabaseHs256Jwt(jwt, jwtSecret) {
  if (!jwt || !jwtSecret) return null;
  const parts = String(jwt).split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    if (header?.alg !== 'HS256') return null;

    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', jwtSecret).update(`${headerB64}.${payloadB64}`).digest()
    );
    const sigBuf = Buffer.from(sigB64);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    if (!payload?.sub) return null;
    if (typeof payload.exp === 'number' && Date.now() >= payload.exp * 1000) {
      return null;
    }
    return {
      userId: String(payload.sub),
      email: typeof payload.email === 'string' ? payload.email : '',
      displayName:
        typeof payload.user_metadata?.full_name === 'string'
          ? payload.user_metadata.full_name
          : typeof payload.email === 'string'
          ? payload.email.split('@')[0]
          : 'Supabase User',
      authProvider: 'supabase-jwt',
    };
  } catch {
    return null;
  }
}

export function createAuthService(store, options = {}) {
  const { db, masterSecret } = store;
  const supabaseJwtSecret =
    options.supabaseJwtSecret ?? process.env.SUPABASE_JWT_SECRET ?? null;

  function registerUser({ email, password, displayName }) {
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const cleanPassword = String(password ?? '');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('A valid email address is required.');
    }
    if (cleanPassword.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }

    const existing = db.prepare(`SELECT user_id FROM users WHERE email = ?`).get(cleanEmail);
    if (existing) {
      const err = new Error('An account with this email already exists.');
      err.statusCode = 409;
      throw err;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const saltHex = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(cleanPassword, saltHex);
    const name = String(displayName ?? '').trim() || cleanEmail.split('@')[0];
    const createdAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (user_id, email, password_hash, password_salt, display_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, cleanEmail, passwordHash, saltHex, name, createdAt);

    const session = createSession({ userId, email: cleanEmail });
    return {
      user: { userId, email: cleanEmail, displayName: name, createdAt },
      ...session,
    };
  }

  function createSession({ userId, email }) {
    const now = Date.now();
    const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
    const token = signLocalToken(
      { userId, email, jti: crypto.randomUUID(), exp: now + SESSION_TTL_MS },
      masterSecret
    );
    db.prepare(`
      INSERT INTO sessions (token_hash, user_id, email, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(hashToken(token), userId, email, expiresAt, new Date(now).toISOString());

    return { token, expiresAt };
  }

  function loginUser({ email, password }) {
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const cleanPassword = String(password ?? '');
    const row = db
      .prepare(
        `SELECT user_id, email, password_hash, password_salt, display_name, created_at FROM users WHERE email = ?`
      )
      .get(cleanEmail);

    if (!row) {
      const err = new Error('Invalid email or password.');
      err.statusCode = 401;
      throw err;
    }

    const attempted = Buffer.from(hashPassword(cleanPassword, row.password_salt), 'hex');
    const expected = Buffer.from(row.password_hash, 'hex');
    if (attempted.length !== expected.length || !crypto.timingSafeEqual(attempted, expected)) {
      const err = new Error('Invalid email or password.');
      err.statusCode = 401;
      throw err;
    }

    const session = createSession({ userId: row.user_id, email: row.email });
    return {
      user: {
        userId: row.user_id,
        email: row.email,
        displayName: row.display_name,
        createdAt: row.created_at,
      },
      ...session,
    };
  }

  function logoutToken(token) {
    if (!token) return 0;
    const info = db
      .prepare(`DELETE FROM sessions WHERE token_hash = ?`)
      .run(hashToken(token));
    return info.changes;
  }

  function authenticateRequest(req) {
    const authHeader = String(req.headers?.authorization ?? '').trim();
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return null;
    }
    const token = authHeader.slice(7).trim();
    if (!token) return null;

    // 1. Local HMAC-signed session token backed by SQLite sessions table
    if (token.startsWith('hg_local_')) {
      const parsed = verifyLocalSignedToken(token, masterSecret);
      if (!parsed) return null;
      const sessionRow = db
        .prepare(
          `SELECT s.user_id, s.email, s.expires_at, u.display_name
           FROM sessions s
           JOIN users u ON u.user_id = s.user_id
           WHERE s.token_hash = ?`
        )
        .get(hashToken(token));
      if (!sessionRow) return null;
      if (Date.parse(sessionRow.expires_at) <= Date.now()) {
        db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(token));
        return null;
      }
      return {
        userId: sessionRow.user_id,
        email: sessionRow.email,
        displayName: sessionRow.display_name,
        authProvider: 'local-session',
        token,
      };
    }

    // 2. Supabase JWT verification (when SUPABASE_JWT_SECRET configured)
    if (supabaseJwtSecret) {
      const verified = verifySupabaseHs256Jwt(token, supabaseJwtSecret);
      if (verified) {
        return { ...verified, token };
      }
    }

    return null;
  }

  return {
    registerUser,
    loginUser,
    logoutToken,
    authenticateRequest,
  };
}
