import { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  deleteAccountAndAllData,
  getOfflineQueueCount,
  getSupabaseConfigFromEnv,
  loginAccount,
  logoutAccount,
  registerAccount,
  syncNow,
  type AuthProviderKind,
  type AuthSession,
  type SyncOperationResult,
} from '../services/syncClient';

export interface AccountSyncModalProps {
  session: AuthSession | null;
  backendOnline: boolean;
  lastSyncedAtIso: string | null;
  onSessionChanged: (next: AuthSession | null) => void;
  onSyncCompleted: (res: SyncOperationResult) => void;
  onAccountWiped: () => void;
  onClose: () => void;
}

export function AccountSyncModal({
  session,
  backendOnline,
  lastSyncedAtIso,
  onSessionChanged,
  onSyncCompleted,
  onAccountWiped,
  onClose,
}: AccountSyncModalProps) {
  const supabaseConfig = getSupabaseConfigFromEnv();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [provider, setProvider] = useState<AuthProviderKind>(
    supabaseConfig ? 'supabase' : 'local-server'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberSession, setRememberSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const queuedCount = getOfflineQueueCount();

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setNotice({ ok: false, text: 'Enter both email and password.' });
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setNotice({ ok: false, text: 'Password must be at least 8 characters long.' });
      return;
    }
    if (provider === 'local-server' && !backendOnline) {
      setNotice({
        ok: false,
        text: 'Local HuntGrid server is offline on this static site. Switch to Supabase Cloud Auth or keep using HuntGrid locally with no account.',
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const fn = mode === 'register' ? registerAccount : loginAccount;
      const res = await fn({
        email,
        password,
        provider,
        rememberSession,
        supabaseConfig,
      });
      if (res.ok && res.session) {
        onSessionChanged(res.session);
        setPassword('');
        setNotice({
          ok: true,
          text: `Signed in as ${res.session.user.email} (${res.session.provider}).`,
        });
      } else {
        setNotice({
          ok: res.ok,
          text: res.error || 'Authentication could not be completed.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await syncNow({ session });
      onSyncCompleted(res);
      setNotice({
        ok: res.ok,
        text: res.ok
          ? `Synced clean state at ${(res.syncedAtIso ?? new Date().toISOString()).slice(11, 19)} UTC.`
          : res.error || `Sync status: ${res.status}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logoutAccount({ supabaseConfig });
      onSessionChanged(null);
      setNotice({ ok: true, text: 'Signed out. Local browser tools remain active.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await deleteAccountAndAllData({ session });
      onSessionChanged(null);
      onAccountWiped();
      setConfirmDelete(false);
      setNotice({
        ok: res.ok,
        text: res.remoteDeleted
          ? 'Remote account & all local HuntGrid data permanently deleted.'
          : res.error || 'All local HuntGrid data wiped.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Account and Cloud Sync"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {session ? (
              <Cloud size={20} color="var(--jade)" aria-hidden="true" />
            ) : (
              <CloudOff size={20} color="var(--ink-muted)" aria-hidden="true" />
            )}
            <div>
              <div className="editorial-kicker">Account &amp; Sync · Zero Paywalls</div>
              <h2 style={{ fontSize: '20px', fontWeight: 600 }}>
                Account &amp; Cloud Sync
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            aria-label="Close account modal"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--rule)',
            background: 'var(--bg-chalk)',
            fontSize: '12.5px',
            color: 'var(--ink-secondary)',
          }}
        >
          <strong>Anonymous Search Always Open:</strong> All 7 countries, live feeds, CV building, and job matching work with zero account. Sign in only if you want an optional account — your browser AI keys stay strictly on your device and are never synced. You can wipe all local data at any time under My CV.
        </div>

        {notice && (
          <div
            style={{
              padding: '9px 11px',
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${
                notice.ok ? 'var(--jade-border)' : 'var(--amber-border)'
              }`,
              background: notice.ok ? 'var(--jade-soft)' : 'var(--amber-bg)',
              color: notice.ok ? 'var(--jade)' : 'var(--amber-ink)',
              fontSize: '12.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
            }}
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>{notice.text}</span>
          </div>
        )}

        {session ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div
              style={{
                padding: '12px',
                borderRadius: 'var(--radius)',
                border: '1px solid var(--rule)',
                background: 'var(--bg-sheet)',
              }}
            >
              <div className="kv-row">
                <span>Signed-in Email</span>
                <strong className="mono">{session.user.email}</strong>
              </div>
              <div className="kv-row">
                <span>Auth Provider</span>
                <span className="badge badge-mono badge-emerald">{session.provider}</span>
              </div>
              <div className="kv-row">
                <span>Session Persistence</span>
                <span className="mono">{session.storageMode}</span>
              </div>
              <div className="kv-row">
                <span>Last Synced</span>
                <span className="mono">
                  {lastSyncedAtIso ? lastSyncedAtIso.slice(0, 19).replace('T', ' ') : 'Not synced yet'}
                </span>
              </div>
              <div className="kv-row">
                <span>Offline Queue</span>
                <span className="mono">{queuedCount} pending</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => void handleSyncNow()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{busy ? 'Syncing...' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy}
                  onClick={() => void handleLogout()}
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>

              <button
                type="button"
                className="btn-secondary"
                style={{ color: 'var(--danger-ink)', borderColor: 'var(--danger-border)' }}
                onClick={() => setConfirmDelete((v) => !v)}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete Account &amp; Data</span>
              </button>
            </div>

            {confirmDelete && (
              <div
                style={{
                  padding: '11px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--danger-border)',
                  background: 'var(--danger-bg)',
                  color: 'var(--danger-ink)',
                  fontSize: '12.5px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 700 }}>
                  <ShieldAlert size={15} />
                  <span>Permanently delete your account, remote state, vault keys, and local data?</span>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-accent"
                    disabled={busy}
                    onClick={() => void handleDeleteAccount()}
                  >
                    Confirm Permanent Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleAuthSubmit}
            style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}
          >
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`chip ${mode === 'login' ? 'active' : ''}`}
                onClick={() => setMode('login')}
              >
                <LogIn size={12} aria-hidden="true" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                className={`chip ${mode === 'register' ? 'active' : ''}`}
                onClick={() => setMode('register')}
              >
                <UserPlus size={12} aria-hidden="true" />
                <span>Create Account</span>
              </button>
            </div>

            <div className="grid-2">
              <div>
                <label htmlFor="sync-provider" className="field-label">
                  Sync Backend
                </label>
                <select
                  id="sync-provider"
                  className="select-control"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as AuthProviderKind)}
                >
                  {supabaseConfig && (
                    <option value="supabase">Supabase Cloud Auth</option>
                  )}
                  {(backendOnline || !supabaseConfig) && (
                    <option value="local-server">
                      Local HuntGrid Server ({backendOnline ? 'Online' : 'Offline'})
                    </option>
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="sync-email" className="field-label">
                  Email
                </label>
                <input
                  id="sync-email"
                  type="email"
                  className="input-control"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="sync-password" className="field-label">
                Password
              </label>
              <input
                id="sync-password"
                type="password"
                className="input-control"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={rememberSession}
                onChange={(e) => setRememberSession(e.target.checked)}
                style={{ accentColor: 'var(--obsidian)' }}
              />
              <span>Keep me signed in on this browser (otherwise signs out when you close this tab)</span>
            </label>

            {!backendOnline && provider === 'local-server' && (
              <p style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                Cloud account sync is not connected on this site yet. Everything you save stays privately on this device.
              </p>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={busy || (provider === 'local-server' && !backendOnline)}
              >
                {mode === 'register' ? 'Create Account' : 'Sign In'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
