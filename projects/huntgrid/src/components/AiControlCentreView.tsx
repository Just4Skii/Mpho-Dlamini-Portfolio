import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  BYOK_PRIVACY_NOTICE,
  CURATED_PROVIDER_MODELS,
  discoverProviderModels,
  verifyProviderKey,
  type DiscoveredModelInfo,
} from '../services/byokRouter';
import type {
  AiAgentRole,
  AiControlCenterState,
  AiKeyStorageMode,
  ByokProvider,
} from '../types';
import type {
  BackendHealthPayload,
  BackendVaultKeySummary,
} from './backendClient';
import { SectionHeader, Sheet } from './ui/EditorialPrimitives';

export interface AiControlCentreViewProps {
  state: AiControlCenterState;
  onUpdateState: (next: AiControlCenterState) => void;
  onClearProviderKey: (provider: ByokProvider) => void;
  backendHealth?: BackendHealthPayload | null;
  backendVaultKeys?: BackendVaultKeySummary[];
  onSaveKeyToServerVault?: (
    provider: string,
    apiKey: string,
    consentAccepted: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteKeyFromServerVault?: (provider: string) => Promise<void>;
}

const PROVIDERS: Array<{ id: ByokProvider; label: string; placeholder: string; costNote: string }> = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    placeholder: 'AIzaSy...',
    costNote: 'Direct Google AI Studio billing / free tier quota per your key.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    placeholder: 'sk-...',
    costNote: 'Direct OpenAI API usage billed to your OpenAI account.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    placeholder: 'sk-or-v1-...',
    costNote: 'Unified routing across Gemini, Claude, OpenAI & free-tier open models.',
  },
];

const AGENT_ROLES: Array<{ role: AiAgentRole; label: string; purpose: string }> = [
  {
    role: 'search-intent',
    label: 'AI Scavenger Intent',
    purpose: 'Extracts structured country, category, work mode & skill filters from natural language.',
  },
  {
    role: 'query-expansion',
    label: 'Daily Hunt Query Expansion',
    purpose: 'Expands profile roles into multilingual & regional query variations.',
  },
  {
    role: 'cv-matching',
    label: 'CV Match Explainer',
    purpose: 'Summarises strengths, missing skills, and neutral unknown fields.',
  },
  {
    role: 'application-intelligence',
    label: 'Application Intelligence',
    purpose: 'Synthesises ATS & preparation checklists while preserving evidence tiers.',
  },
  {
    role: 'cover-letter',
    label: 'Cover Note Drafter',
    purpose: 'Drafts human-approved cover notes strictly grounded in your CV and listing.',
  },
];

export function AiControlCentreView({
  state,
  onUpdateState,
  onClearProviderKey,
  backendHealth = null,
  backendVaultKeys = [],
  onSaveKeyToServerVault,
  onDeleteKeyFromServerVault,
}: AiControlCentreViewProps) {
  const [vaultConsent, setVaultConsent] = useState(false);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<ByokProvider, boolean>>({
    gemini: false,
    openai: false,
    openrouter: false,
  });
  const [discoveredModels, setDiscoveredModels] = useState<
    Record<ByokProvider, DiscoveredModelInfo[]>
  >({
    gemini: CURATED_PROVIDER_MODELS.gemini,
    openai: CURATED_PROVIDER_MODELS.openai,
    openrouter: CURATED_PROVIDER_MODELS.openrouter,
  });
  const [verifyStatus, setVerifyStatus] = useState<
    Record<ByokProvider, { loading: boolean; message: string | null; ok: boolean | null }>
  >({
    gemini: { loading: false, message: null, ok: null },
    openai: { loading: false, message: null, ok: null },
    openrouter: { loading: false, message: null, ok: null },
  });
  const [discovering, setDiscovering] = useState<Record<ByokProvider, boolean>>({
    gemini: false,
    openai: false,
    openrouter: false,
  });

  const abortRef = useRef<AbortController | null>(null);

  const updateKeyField = (
    provider: ByokProvider,
    patch: Partial<{ apiKey: string; storageMode: AiKeyStorageMode; verifiedAtIso: string | null }>
  ) => {
    const current = state.keys[provider];
    onUpdateState({
      ...state,
      keys: {
        ...state.keys,
        [provider]: {
          ...current,
          ...patch,
        },
      },
    });
  };

  const handleVerify = async (provider: ByokProvider) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const keyEntry = state.keys[provider];
    const assignedModel =
      Object.values(state.assignments).find((a) => a.provider === provider)?.model ??
      CURATED_PROVIDER_MODELS[provider][0].id;

    setVerifyStatus((prev) => ({
      ...prev,
      [provider]: { loading: true, message: 'Verifying key...', ok: null },
    }));

    const res = await verifyProviderKey({
      provider,
      apiKey: keyEntry.apiKey,
      model: assignedModel,
      signal: controller.signal,
    });

    if (res.ok) {
      updateKeyField(provider, { verifiedAtIso: new Date().toISOString() });
      setVerifyStatus((prev) => ({
        ...prev,
        [provider]: { loading: false, message: 'Key verified directly with provider.', ok: true },
      }));
    } else {
      setVerifyStatus((prev) => ({
        ...prev,
        [provider]: {
          loading: false,
          message: res.errorMessage || 'Verification failed.',
          ok: false,
        },
      }));
    }
  };

  const handleDiscoverModels = async (provider: ByokProvider) => {
    setDiscovering((prev) => ({ ...prev, [provider]: true }));
    try {
      const res = await discoverProviderModels(provider, state.keys[provider].apiKey);
      setDiscoveredModels((prev) => ({ ...prev, [provider]: res.models }));
      setVerifyStatus((prev) => ({
        ...prev,
        [provider]: {
          loading: false,
          ok: res.errorMessage ? false : true,
          message:
            res.errorMessage ??
            `Loaded ${res.models.length} models (${res.source === 'live-api' ? 'live provider list' : 'curated defaults'}).`,
        },
      }));
    } finally {
      setDiscovering((prev) => ({ ...prev, [provider]: false }));
    }
  };

  const callPct = Math.min(
    100,
    Math.round(
      (state.budget.callsUsedThisSession / Math.max(1, state.budget.maxCallsPerSession)) * 100
    )
  );
  const tokenPct = Math.min(
    100,
    Math.round(
      (state.budget.estimatedTokensUsedThisSession /
        Math.max(1, state.budget.maxEstimatedTokensPerSession)) *
        100
    )
  );

  return (
    <div className="page-container" style={{ maxWidth: '1220px' }}>
      <SectionHeader
        kicker="Bring Your Own Key · Model Routing & Cost Guardrails"
        title="AI Control Centre"
        subtitle="Connect Google Gemini, OpenAI, or OpenRouter keys in your browser. HuntGrid never proxies keys, never silently switches paid models, and runs 100% deterministic search even with zero AI keys."
      />

      {/* Privacy & Storage Notice */}
      <Sheet subtle ariaLabel="BYOK privacy notice">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
          <Shield size={18} color="var(--emerald)" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
            <strong style={{ color: 'var(--ink)' }}>Session-Only Default:</strong>{' '}
            {BYOK_PRIVACY_NOTICE}
          </div>
        </div>
      </Sheet>

      {/* Optional Server Encrypted Vault (AES-256-GCM + scrypt) */}
      <div style={{ marginTop: '12px' }}>
        <Sheet ariaLabel="Encrypted Server Background Vault">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Shield size={16} color="var(--jade)" aria-hidden="true" />
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>
                Encrypted Background Vault (Optional Server Mode)
              </h3>
            </div>
            <span className={`badge badge-mono ${backendHealth ? 'badge-emerald' : ''}`}>
              {backendHealth
                ? `${backendHealth.vault.encryption.toUpperCase()} · ${backendHealth.vault.keyCount} key(s)`
                : 'Server Offline'}
            </span>
          </div>

          {!backendHealth ? (
            <p style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
              Running in client-only static SPA mode. Start the local Node 24 server via{' '}
              <span className="mono">npm run dev:server</span> to unlock AES-256-GCM encrypted SQLite key storage for background Daily Hunt execution.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={vaultConsent}
                  onChange={(e) => setVaultConsent(e.target.checked)}
                  style={{ accentColor: 'var(--obsidian)' }}
                />
                <span>
                  I consent to encrypting &amp; storing selected API keys in the local Node SQLite vault (AES-256-GCM)
                </span>
              </label>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {PROVIDERS.map((prov) => {
                  const hasBrowserKey = state.keys[prov.id].apiKey.trim().length >= 8;
                  const stored = backendVaultKeys.find((k) => k.provider === prov.id);
                  return (
                    <div
                      key={prov.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 9px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--rule)',
                        background: 'var(--bg-pure)',
                        fontSize: '12px',
                      }}
                    >
                      <strong>{prov.label}:</strong>
                      <span className="mono">
                        {stored ? `Vault (${stored.keyHint})` : 'Not in vault'}
                      </span>
                      {onSaveKeyToServerVault && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '3px 7px', fontSize: '11px' }}
                          disabled={!hasBrowserKey || !vaultConsent}
                          onClick={async () => {
                            const res = await onSaveKeyToServerVault(
                              prov.id,
                              state.keys[prov.id].apiKey.trim(),
                              vaultConsent
                            );
                            setVaultNotice(
                              res.ok
                                ? `Encrypted & stored ${prov.label} key in local SQLite vault.`
                                : res.error || 'Could not store key in vault.'
                            );
                          }}
                        >
                          Encrypt &amp; Save
                        </button>
                      )}
                      {stored && onDeleteKeyFromServerVault && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '3px 7px', fontSize: '11px' }}
                          onClick={() => void onDeleteKeyFromServerVault(prov.id)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {vaultNotice && (
                <div className="mono" style={{ fontSize: '11.5px', color: 'var(--jade)' }}>
                  {vaultNotice}
                </div>
              )}
            </div>
          )}
        </Sheet>
      </div>

      {/* Provider Keys Grid */}
      <div className="grid-3" style={{ marginTop: '14px' }}>
        {PROVIDERS.map((prov) => {
          const entry = state.keys[prov.id];
          const status = verifyStatus[prov.id];
          const hasKey = entry.apiKey.trim().length >= 8;

          return (
            <Sheet key={prov.id} as="section" ariaLabel={`${prov.label} key settings`}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <KeyRound size={15} color="var(--emerald)" aria-hidden="true" />
                  <h3 className="serif-heading" style={{ fontSize: '18px' }}>
                    {prov.label}
                  </h3>
                </div>
                <span className={`badge ${hasKey ? 'badge-emerald' : ''}`}>
                  {hasKey ? 'Key Configured' : 'No Key'}
                </span>
              </div>

              <div style={{ marginBottom: '10px' }}>
                <label htmlFor={`key-${prov.id}`} className="field-label">
                  API Key
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id={`key-${prov.id}`}
                    type={revealed[prov.id] ? 'text' : 'password'}
                    className="input-control mono"
                    style={{ fontSize: '12.5px' }}
                    placeholder={prov.placeholder}
                    value={entry.apiKey}
                    onChange={(e) =>
                      updateKeyField(prov.id, {
                        apiKey: e.target.value,
                        verifiedAtIso: null,
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    aria-label={revealed[prov.id] ? `Hide ${prov.label} key` : `Show ${prov.label} key`}
                    onClick={() =>
                      setRevealed((prev) => ({ ...prev, [prov.id]: !prev[prov.id] }))
                    }
                  >
                    {revealed[prov.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div style={{ marginBottom: '10px' }}>
                <label htmlFor={`storage-${prov.id}`} className="field-label">
                  Key Persistence
                </label>
                <select
                  id={`storage-${prov.id}`}
                  className="select-control"
                  value={entry.storageMode}
                  onChange={(e) =>
                    updateKeyField(prov.id, {
                      storageMode: e.target.value as AiKeyStorageMode,
                    })
                  }
                >
                  <option value="session-only">Session-only (cleared when tab closes)</option>
                  <option value="persistent-local-opt-in">
                    Opt-in localStorage (persist on this device)
                  </option>
                </select>
              </div>

              <p style={{ fontSize: '11.5px', color: 'var(--ink-muted)', marginBottom: '10px' }}>
                {prov.costNote}
              </p>

              {status.message && (
                <div
                  style={{
                    fontSize: '12px',
                    padding: '7px 9px',
                    borderRadius: 'var(--radius-sm)',
                    marginBottom: '10px',
                    background: status.ok ? 'var(--emerald-soft)' : 'var(--amber-bg)',
                    color: status.ok ? 'var(--emerald)' : 'var(--amber-ink)',
                    border: `1px solid ${
                      status.ok ? 'var(--emerald-border)' : 'var(--amber-border)'
                    }`,
                  }}
                >
                  {status.message}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!hasKey || status.loading}
                  onClick={() => void handleVerify(prov.id)}
                >
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{status.loading ? 'Testing...' : 'Verify'}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={discovering[prov.id]}
                  onClick={() => void handleDiscoverModels(prov.id)}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>{discovering[prov.id] ? 'Loading...' : 'Models'}</span>
                </button>
                {hasKey && (
                  <button
                    type="button"
                    className="btn-secondary"
                    aria-label={`Clear ${prov.label} key`}
                    onClick={() => {
                      onClearProviderKey(prov.id);
                      setVerifyStatus((prev) => ({
                        ...prev,
                        [prov.id]: { loading: false, message: 'Key cleared.', ok: null },
                      }));
                    }}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </Sheet>
          );
        })}
      </div>

      {/* Per-Agent Assignments & Budget Caps */}
      <div className="grid-2" style={{ marginTop: '14px' }}>
        <Sheet ariaLabel="Agent-to-model routing assignments">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <Bot size={17} color="var(--emerald)" aria-hidden="true" />
            <h3 className="serif-heading" style={{ fontSize: '19px' }}>
              Agent-to-Model Assignments
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {AGENT_ROLES.map((item) => {
              const assignment = state.assignments[item.role];
              const modelOptions = discoveredModels[assignment.provider];
              const hasModelInList = modelOptions.some((m) => m.id === assignment.model);

              return (
                <div
                  key={item.role}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-tint)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '6px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '13.5px' }}>{item.label}</div>
                      <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                        {item.purpose}
                      </div>
                    </div>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={assignment.enabled}
                        onChange={(e) =>
                          onUpdateState({
                            ...state,
                            assignments: {
                              ...state.assignments,
                              [item.role]: { ...assignment, enabled: e.target.checked },
                            },
                          })
                        }
                        style={{ accentColor: 'var(--emerald)' }}
                      />
                      <span>Active</span>
                    </label>
                  </div>

                  <div className="grid-2">
                    <select
                      aria-label={`${item.label} provider`}
                      className="select-control"
                      value={assignment.provider}
                      onChange={(e) => {
                        const nextProv = e.target.value as ByokProvider;
                        const firstModel =
                          discoveredModels[nextProv][0]?.id ??
                          CURATED_PROVIDER_MODELS[nextProv][0].id;
                        onUpdateState({
                          ...state,
                          assignments: {
                            ...state.assignments,
                            [item.role]: {
                              ...assignment,
                              provider: nextProv,
                              model: firstModel,
                            },
                          },
                        });
                      }}
                    >
                      <option value="gemini">Google Gemini</option>
                      <option value="openai">OpenAI</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>

                    <select
                      aria-label={`${item.label} model`}
                      className="select-control mono"
                      style={{ fontSize: '12px' }}
                      value={assignment.model}
                      onChange={(e) =>
                        onUpdateState({
                          ...state,
                          assignments: {
                            ...state.assignments,
                            [item.role]: { ...assignment, model: e.target.value },
                          },
                        })
                      }
                    >
                      {!hasModelInList && (
                        <option value={assignment.model}>{assignment.model}</option>
                      )}
                      {modelOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </Sheet>

        {/* Budget & Fallback Controls */}
        <Sheet ariaLabel="Token budgets and fallback policies">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <Cpu size={17} color="var(--terracotta)" aria-hidden="true" />
            <h3 className="serif-heading" style={{ fontSize: '19px' }}>
              Token &amp; Call Budgets + Fallback Rules
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="grid-2">
              <div>
                <label htmlFor="budget-max-calls" className="field-label">
                  Max AI Calls / Session
                </label>
                <input
                  id="budget-max-calls"
                  type="number"
                  min={1}
                  max={500}
                  className="input-control mono"
                  value={state.budget.maxCallsPerSession}
                  onChange={(e) =>
                    onUpdateState({
                      ...state,
                      budget: {
                        ...state.budget,
                        maxCallsPerSession: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                />
              </div>
              <div>
                <label htmlFor="budget-max-tokens" className="field-label">
                  Max Est. Tokens / Session
                </label>
                <input
                  id="budget-max-tokens"
                  type="number"
                  min={500}
                  step={5000}
                  className="input-control mono"
                  value={state.budget.maxEstimatedTokensPerSession}
                  onChange={(e) =>
                    onUpdateState({
                      ...state,
                      budget: {
                        ...state.budget,
                        maxEstimatedTokensPerSession: Math.max(
                          500,
                          Number(e.target.value) || 500
                        ),
                      },
                    })
                  }
                />
              </div>
            </div>

            <div
              style={{
                padding: '12px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border)',
                background: 'var(--bg-tint)',
              }}
            >
              <div className="kv-row">
                <span>Session Calls Used</span>
                <span className="mono">
                  {state.budget.callsUsedThisSession} / {state.budget.maxCallsPerSession} ({callPct}%)
                </span>
              </div>
              <div className="kv-row">
                <span>Estimated Tokens Used</span>
                <span className="mono">
                  {state.budget.estimatedTokensUsedThisSession.toLocaleString()} /{' '}
                  {state.budget.maxEstimatedTokensPerSession.toLocaleString()} ({tokenPct}%)
                </span>
              </div>
              <div style={{ marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    onUpdateState({
                      ...state,
                      budget: {
                        ...state.budget,
                        callsUsedThisSession: 0,
                        estimatedTokensUsedThisSession: 0,
                      },
                    })
                  }
                >
                  Reset Session Usage Counters
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '9px 11px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                <span>Fallback to local deterministic engine on key/budget/API failure</span>
                <input
                  type="checkbox"
                  checked={state.budget.allowFallbackToLocalDeterministic}
                  onChange={(e) =>
                    onUpdateState({
                      ...state,
                      budget: {
                        ...state.budget,
                        allowFallbackToLocalDeterministic: e.target.checked,
                      },
                    })
                  }
                  style={{ accentColor: 'var(--emerald)' }}
                />
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '9px 11px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                <span>Always notify visibly when falling back (never switch paid models silently)</span>
                <input
                  type="checkbox"
                  checked={state.budget.notifyOnFallback}
                  onChange={(e) =>
                    onUpdateState({
                      ...state,
                      budget: {
                        ...state.budget,
                        notifyOnFallback: e.target.checked,
                      },
                    })
                  }
                  style={{ accentColor: 'var(--emerald)' }}
                />
              </label>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--amber-bg)',
                border: '1px solid var(--amber-border)',
                color: 'var(--amber-ink)',
                fontSize: '12px',
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                Cost Transparency: HuntGrid charges $0. Any live LLM call uses your own API quota directly. If budget limits hit, search and matching continue seamlessly via deterministic rules.
              </span>
            </div>
          </div>
        </Sheet>
      </div>

      {/* Usage Log */}
      <div style={{ marginTop: '14px' }}>
        <Sheet ariaLabel="AI usage telemetry log">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '10px',
            }}
          >
            <h3 className="serif-heading" style={{ fontSize: '19px' }}>
              Session AI Call Log ({state.usageLog.length})
            </h3>
            {state.usageLog.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onUpdateState({ ...state, usageLog: [] })}
              >
                Clear Log
              </button>
            )}
          </div>

          {state.usageLog.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--ink-muted)' }}>
              No AI calls recorded yet in this session.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="editorial-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Role</th>
                    <th>Provider / Model</th>
                    <th>Tokens (In/Out)</th>
                    <th>Status</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {state.usageLog.slice(0, 25).map((rec) => (
                    <tr key={rec.id}>
                      <td className="mono">{rec.timestampIso.slice(11, 19)}</td>
                      <td>{rec.role}</td>
                      <td className="mono">
                        {rec.provider} · {rec.model}
                      </td>
                      <td className="mono">
                        {rec.estimatedInputTokens} / {rec.estimatedOutputTokens}
                      </td>
                      <td>
                        <span
                          className={`badge badge-mono ${
                            rec.status === 'success'
                              ? 'badge-emerald'
                              : rec.status === 'fallback'
                              ? 'badge-amber'
                              : 'badge-danger'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </td>
                      <td style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                        {rec.message || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Sheet>
      </div>
    </div>
  );
}
