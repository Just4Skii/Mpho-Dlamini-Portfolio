import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const ALLOWED_VAULT_PROVIDERS = [
  'gemini',
  'openai',
  'openrouter',
  'adzuna_app_id',
  'adzuna_app_key',
];

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'server', '.data');
const DEFAULT_DB_PATH = path.join(DEFAULT_DATA_DIR, 'huntgrid.db');
const DEFAULT_MASTER_KEY_FILE = path.join(DEFAULT_DATA_DIR, '.vault_master.key');

function ensureParentDir(filePath) {
  if (filePath === ':memory:') return;
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function resolveMasterSecret(providedSecret, dbPath, nodeEnv = process.env.NODE_ENV) {
  const isProd = String(nodeEnv ?? '').toLowerCase() === 'production';

  if (providedSecret && String(providedSecret).trim().length >= 32) {
    return String(providedSecret).trim();
  }
  const envSecret = process.env.HUNTGRID_VAULT_SECRET;
  if (envSecret && envSecret.trim().length >= 32) {
    return envSecret.trim();
  }

  if (isProd) {
    throw new Error(
      'FATAL: Refusing startup in NODE_ENV=production without HUNTGRID_VAULT_SECRET (>= 32 characters).'
    );
  }

  if (providedSecret && String(providedSecret).trim().length >= 16) {
    return String(providedSecret).trim();
  }
  if (envSecret && envSecret.trim().length >= 16) {
    return envSecret.trim();
  }

  if (dbPath === ':memory:') {
    return crypto.randomBytes(32).toString('hex');
  }

  const keyFile = path.join(path.dirname(dbPath), '.vault_master.key');
  ensureParentDir(keyFile);
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(keyFile, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

function maskKeyHint(secret) {
  const clean = String(secret).trim();
  if (clean.length <= 6) {
    return '••••';
  }
  return `${clean.slice(0, 4)}••••${clean.slice(-3)}`;
}

function encryptSecret(plaintext, masterSecret) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const derivedKey = crypto.scryptSync(masterSecret, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    salt: salt.toString('base64'),
  };
}

function decryptSecret(record, masterSecret) {
  const salt = Buffer.from(record.salt, 'base64');
  const iv = Buffer.from(record.iv, 'base64');
  const authTag = Buffer.from(record.authTag, 'base64');
  const ciphertext = Buffer.from(record.ciphertext, 'base64');
  const derivedKey = crypto.scryptSync(masterSecret, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

function hasColumn(db, tableName, columnName) {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return rows.some((r) => r.name === columnName);
}

export function createHuntGridStore(options = {}) {
  const dbPath = options.dbPath ?? DEFAULT_DB_PATH;
  const masterSecret = resolveMasterSecret(options.masterSecret, dbPath, options.nodeEnv);
  ensureParentDir(dbPath);
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      display_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sync_state (
      user_id TEXT PRIMARY KEY,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS source_cache (
      cache_key TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      http_status INTEGER NOT NULL,
      returned_count INTEGER NOT NULL,
      usable_count INTEGER NOT NULL,
      cached_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS source_health (
      source_id TEXT PRIMARY KEY,
      source_name TEXT NOT NULL,
      access_status TEXT NOT NULL,
      status TEXT NOT NULL,
      item_count INTEGER NOT NULL,
      returned_listing_count INTEGER NOT NULL,
      usable_listing_count INTEGER NOT NULL,
      http_status INTEGER,
      last_success_at TEXT,
      last_failure_at TEXT,
      failure_reason TEXT,
      next_retry_at TEXT,
      latency_ms INTEGER,
      updated_at TEXT NOT NULL
    );
  `);

  // Migrate legacy single-user tables cleanly if pre-existing DB on disk lacks user_id
  const hasVaultKeys = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='vault_keys'`)
    .get();
  if (!hasVaultKeys || !hasColumn(db, 'vault_keys', 'user_id')) {
    db.exec(`DROP TABLE IF EXISTS vault_keys;`);
    db.exec(`
      CREATE TABLE vault_keys (
        user_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        iv TEXT NOT NULL,
        auth_tag TEXT NOT NULL,
        salt TEXT NOT NULL,
        key_hint TEXT NOT NULL,
        consent_accepted INTEGER NOT NULL CHECK (consent_accepted = 1),
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, provider)
      );
    `);
  }

  const hasSchedules = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='daily_hunt_schedules'`)
    .get();
  if (!hasSchedules || !hasColumn(db, 'daily_hunt_schedules', 'user_id')) {
    db.exec(`DROP TABLE IF EXISTS daily_hunt_schedules;`);
    db.exec(`
      CREATE TABLE daily_hunt_schedules (
        user_id TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        timezone TEXT NOT NULL,
        preferred_local_time TEXT NOT NULL,
        enabled INTEGER NOT NULL,
        paused INTEGER NOT NULL,
        target_countries_json TEXT NOT NULL,
        query_terms_json TEXT NOT NULL,
        briefing_cap INTEGER NOT NULL,
        deep_intelligence_top_n INTEGER NOT NULL,
        last_run_date_tz TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, profile_id)
      );
    `);
  }

  const hasRuns = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='daily_hunt_runs'`)
    .get();
  if (!hasRuns || !hasColumn(db, 'daily_hunt_runs', 'user_id')) {
    db.exec(`DROP TABLE IF EXISTS daily_hunt_runs;`);
    db.exec(`
      CREATE TABLE daily_hunt_runs (
        run_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        run_date_tz TEXT NOT NULL,
        timezone TEXT NOT NULL,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        total_scanned_raw INTEGER NOT NULL,
        unique_after_dedupe INTEGER NOT NULL,
        filtered_expired_or_removed INTEGER NOT NULL,
        curated_briefing_count INTEGER NOT NULL,
        overflow_search_count INTEGER NOT NULL,
        deep_intelligence_count INTEGER NOT NULL,
        summary_json TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        UNIQUE(user_id, profile_id, run_date_tz)
      );
    `);
  }

  function setKey({ userId, provider, apiKey, consentAccepted }) {
    if (!userId) {
      throw new Error('Authenticated userId is required.');
    }
    if (!ALLOWED_VAULT_PROVIDERS.includes(provider)) {
      throw new Error(`Unsupported vault provider: ${String(provider)}`);
    }
    if (consentAccepted !== true) {
      throw new Error(
        'Explicit user consent (consentAccepted: true) is required before storing encrypted keys.'
      );
    }
    const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    if (cleanKey.length < 4) {
      throw new Error('API key / credential value is empty or too short.');
    }

    const encrypted = encryptSecret(cleanKey, masterSecret);
    const keyHint = maskKeyHint(cleanKey);
    const updatedAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO vault_keys (user_id, provider, ciphertext, iv, auth_tag, salt, key_hint, consent_accepted, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(user_id, provider) DO UPDATE SET
        ciphertext = excluded.ciphertext,
        iv = excluded.iv,
        auth_tag = excluded.auth_tag,
        salt = excluded.salt,
        key_hint = excluded.key_hint,
        consent_accepted = 1,
        updated_at = excluded.updated_at
    `).run(
      userId,
      provider,
      encrypted.ciphertext,
      encrypted.iv,
      encrypted.authTag,
      encrypted.salt,
      keyHint,
      updatedAt
    );

    return {
      provider,
      configured: true,
      keyHint,
      consentAccepted: true,
      updatedAt,
    };
  }

  function listKeysMetadata(userId) {
    if (!userId) return [];
    const rows = db
      .prepare(
        `SELECT provider, key_hint, consent_accepted, updated_at FROM vault_keys WHERE user_id = ? ORDER BY provider ASC`
      )
      .all(userId);

    return rows.map((row) => ({
      provider: row.provider,
      configured: true,
      keyHint: row.key_hint,
      consentAccepted: row.consent_accepted === 1,
      updatedAt: row.updated_at,
    }));
  }

  function decryptKeyInternal(userId, provider) {
    if (!userId) return null;
    const row = db
      .prepare(
        `SELECT ciphertext, iv, auth_tag, salt FROM vault_keys WHERE user_id = ? AND provider = ?`
      )
      .get(userId, provider);
    if (!row) return null;
    return decryptSecret(
      {
        ciphertext: row.ciphertext,
        iv: row.iv,
        authTag: row.auth_tag,
        salt: row.salt,
      },
      masterSecret
    );
  }

  function deleteKey(userId, provider) {
    if (!userId) return 0;
    if (provider === 'all') {
      const info = db.prepare(`DELETE FROM vault_keys WHERE user_id = ?`).run(userId);
      return info.changes;
    }
    const info = db
      .prepare(`DELETE FROM vault_keys WHERE user_id = ? AND provider = ?`)
      .run(userId, provider);
    return info.changes;
  }

  /**
   * Re-encrypts stored vault secret(s) with fresh random 16-byte salt + 12-byte IV
   * while preserving masked key_hint and never returning plaintext.
   */
  function rotateKey(userId, provider) {
    if (!userId) throw new Error('Authenticated userId is required.');
    const providers =
      provider && provider !== 'all'
        ? [provider]
        : db
            .prepare(`SELECT provider FROM vault_keys WHERE user_id = ?`)
            .all(userId)
            .map((r) => r.provider);

    const rotated = [];
    const updatedAt = new Date().toISOString();

    for (const p of providers) {
      const plaintext = decryptKeyInternal(userId, p);
      if (!plaintext) continue;
      const reencrypted = encryptSecret(plaintext, masterSecret);
      const keyHint = maskKeyHint(plaintext);
      db.prepare(`
        UPDATE vault_keys
        SET ciphertext = ?, iv = ?, auth_tag = ?, salt = ?, key_hint = ?, updated_at = ?
        WHERE user_id = ? AND provider = ?
      `).run(
        reencrypted.ciphertext,
        reencrypted.iv,
        reencrypted.authTag,
        reencrypted.salt,
        keyHint,
        updatedAt,
        userId,
        p
      );
      rotated.push({
        provider: p,
        configured: true,
        keyHint,
        consentAccepted: true,
        updatedAt,
      });
    }

    return rotated;
  }

  /**
   * Runs SQLite integrity check and builds a redacted backup snapshot
   * (ciphertext-only vault records, zero plaintext secrets, zero password hashes).
   */
  function createBackupSnapshot(userId = null) {
    const integrityRow = db.prepare(`PRAGMA integrity_check`).get();
    const integrityStatus = integrityRow?.integrity_check ?? 'unknown';
    const createdAtIso = new Date().toISOString();

    const tables = userId
      ? {
          vaultKeysEncrypted: db
            .prepare(
              `SELECT user_id, provider, ciphertext, iv, auth_tag, salt, key_hint, consent_accepted, updated_at FROM vault_keys WHERE user_id = ?`
            )
            .all(userId),
          dailyHuntSchedules: db
            .prepare(`SELECT * FROM daily_hunt_schedules WHERE user_id = ?`)
            .all(userId),
          dailyHuntRuns: db
            .prepare(`SELECT * FROM daily_hunt_runs WHERE user_id = ?`)
            .all(userId),
          userSyncState: db
            .prepare(`SELECT * FROM user_sync_state WHERE user_id = ?`)
            .all(userId),
          sourceHealth: db.prepare(`SELECT * FROM source_health`).all(),
        }
      : {
          usersMetadata: db
            .prepare(`SELECT user_id, email, display_name, created_at FROM users`)
            .all(),
          vaultKeysEncrypted: db
            .prepare(
              `SELECT user_id, provider, ciphertext, iv, auth_tag, salt, key_hint, consent_accepted, updated_at FROM vault_keys`
            )
            .all(),
          dailyHuntSchedules: db.prepare(`SELECT * FROM daily_hunt_schedules`).all(),
          dailyHuntRuns: db.prepare(`SELECT * FROM daily_hunt_runs`).all(),
          userSyncState: db.prepare(`SELECT * FROM user_sync_state`).all(),
          sourceHealth: db.prepare(`SELECT * FROM source_health`).all(),
        };

    const payloadJson = JSON.stringify(tables);
    const sha256 = crypto.createHash('sha256').update(payloadJson).digest('hex');

    return {
      schemaVersion: 2,
      createdAtIso,
      integrityCheck: integrityStatus,
      sha256,
      tables,
    };
  }

  function getUserSyncState(userId) {
    const row = db
      .prepare(`SELECT state_json, updated_at FROM user_sync_state WHERE user_id = ?`)
      .get(userId);
    if (!row) return null;
    return {
      state: JSON.parse(row.state_json),
      updatedAt: row.updated_at,
    };
  }

  function upsertUserSyncState(userId, statePayload) {
    const updatedAt = new Date().toISOString();
    // Strip any accidental plaintext apiKey fields before persisting sync state
    const sanitized = structuredClone(statePayload ?? {});
    if (sanitized?.aiControl?.keys && typeof sanitized.aiControl.keys === 'object') {
      for (const providerKey of Object.keys(sanitized.aiControl.keys)) {
        if (sanitized.aiControl.keys[providerKey]) {
          sanitized.aiControl.keys[providerKey].apiKey = '';
        }
      }
    }
    if (sanitized?.adzunaCredentials) {
      sanitized.adzunaCredentials = { appId: '', appKey: '' };
    }

    db.prepare(`
      INSERT INTO user_sync_state (user_id, state_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        state_json = excluded.state_json,
        updated_at = excluded.updated_at
    `).run(userId, JSON.stringify(sanitized), updatedAt);

    return { state: sanitized, updatedAt };
  }

  function deleteUserAccount(userId) {
    if (!userId) return { deleted: false };
    db.exec('BEGIN');
    try {
      const vaultDeleted = db.prepare(`DELETE FROM vault_keys WHERE user_id = ?`).run(userId).changes;
      const schedulesDeleted = db
        .prepare(`DELETE FROM daily_hunt_schedules WHERE user_id = ?`)
        .run(userId).changes;
      const runsDeleted = db.prepare(`DELETE FROM daily_hunt_runs WHERE user_id = ?`).run(userId).changes;
      const syncDeleted = db.prepare(`DELETE FROM user_sync_state WHERE user_id = ?`).run(userId).changes;
      const sessionsDeleted = db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId).changes;
      const usersDeleted = db.prepare(`DELETE FROM users WHERE user_id = ?`).run(userId).changes;
      db.exec('COMMIT');
      return {
        deleted: true,
        counts: {
          vaultDeleted,
          schedulesDeleted,
          runsDeleted,
          syncDeleted,
          sessionsDeleted,
          usersDeleted,
        },
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function close() {
    db.close();
  }

  return {
    db,
    dbPath,
    masterSecret,
    defaultMasterKeyFile: DEFAULT_MASTER_KEY_FILE,
    setKey,
    listKeysMetadata,
    decryptKeyInternal,
    deleteKey,
    rotateKey,
    createBackupSnapshot,
    getUserSyncState,
    upsertUserSyncState,
    deleteUserAccount,
    close,
  };
}
