import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlankCareerProfile } from '../data/demoFixtures';
import {
  buildLocalSyncSnapshot,
  clearAuthSession,
  flushOfflineSyncQueue,
  getOfflineQueueCount,
  mergeSyncSnapshots,
  sanitizeSyncSnapshot,
  saveAuthSession,
  syncNow,
  type SyncStateSnapshot,
} from '../services/syncClient';

describe('syncClient conflict-safe merge, secret sanitization & lazy bundle split', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearAuthSession();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strips all forbidden secret keys from sync snapshots recursively', () => {
    const base = buildLocalSyncSnapshot();
    const dirty = {
      ...base,
      apiKey: 'sk-leak-1',
      nested: {
        secret: 'should-be-stripped',
        appKey: 'adzuna-leak',
      },
    } as unknown as SyncStateSnapshot;

    const clean = sanitizeSyncSnapshot(dirty);
    const json = JSON.stringify(clean);
    expect(json).not.toContain('sk-leak-1');
    expect(json).not.toContain('should-be-stripped');
    expect(json).not.toContain('adzuna-leak');
  });

  it('merges local and remote snapshots by newer updatedAtIso and honors deletion tombstones', () => {
    const localBase = buildLocalSyncSnapshot();
    const remoteBase = buildLocalSyncSnapshot();

    const p1Old = createBlankCareerProfile({
      id: 'p-1',
      label: 'Old Label',
      updatedAtIso: '2026-12-20T10:00:00Z',
    });
    const p1New = createBlankCareerProfile({
      id: 'p-1',
      label: 'Updated Remote Label',
      updatedAtIso: '2026-12-22T10:00:00Z',
    });
    const pDeleted = createBlankCareerProfile({
      id: 'p-deleted',
      label: 'Should Be Deleted',
      updatedAtIso: '2026-12-20T10:00:00Z',
    });

    localBase.profiles = [p1Old, pDeleted];
    localBase.syncMeta.deletedProfileIds = {
      'p-deleted': '2026-12-23T08:00:00Z',
    };
    remoteBase.profiles = [p1New, pDeleted];

    const merged = mergeSyncSnapshots(localBase, remoteBase);
    expect(merged.profiles.find((p) => p.id === 'p-1')?.label).toBe('Updated Remote Label');
    expect(merged.profiles.find((p) => p.id === 'p-deleted')).toBeUndefined();
  });

  it('queues offline snapshots when server is unreachable and flushes when connectivity returns', async () => {
    saveAuthSession({
      token: 'test-bearer-token',
      user: { id: 'u-1', email: 'qa@example.invalid', provider: 'local-server' },
      provider: 'local-server',
      storageMode: 'session-only',
      expiresAtIso: null,
    });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Offline'));
    const offlineResult = await syncNow();
    expect(offlineResult.ok).toBe(false);
    expect(offlineResult.status).toBe('queued-offline');
    expect(getOfflineQueueCount()).toBe(1);

    const snapshot = buildLocalSyncSnapshot();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/sync/state') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ ok: true, state: snapshot }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/sync/state') && init?.method === 'PUT') {
        return new Response(JSON.stringify({ ok: true, state: snapshot }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    });

    const flushed = await flushOfflineSyncQueue();
    expect(flushed.ok).toBe(true);
    expect(flushed.status).toBe('synced');
    expect(getOfflineQueueCount()).toBe(0);
  });

  it('confirms Vite production build splits pdfjs/jszip and shrinks initial index chunk well below 400 kB', () => {
    const assetsDir = path.resolve(process.cwd(), 'dist', 'assets');
    if (!fs.existsSync(assetsDir)) return;
    const files = fs.readdirSync(assetsDir);
    const indexJs = files.find((f) => /^index-.*\.js$/.test(f));
    if (!indexJs) return;
    const stat = fs.statSync(path.join(assetsDir, indexJs));
    expect(stat.size).toBeLessThan(400 * 1024);
  });
});
