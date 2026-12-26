import { useState } from 'react';
import { KeyRound, Shield, Sliders, Trash2, X } from 'lucide-react';
import {
  BYOK_PRIVACY_NOTICE,
  CURATED_PROVIDER_MODELS,
  verifyProviderKey,
} from '../services/byokRouter';
import type { AiControlCenterState, AiKeyStorageMode, ByokProvider } from '../types';

export interface ByokModalProps {
  aiState: AiControlCenterState;
  onUpdateState: (next: AiControlCenterState) => void;
  onClearProviderKey: (provider: ByokProvider) => void;
  onOpenFullControlCentre: () => void;
  onClose: () => void;
}

export function ByokModal({
  aiState,
  onUpdateState,
  onClearProviderKey,
  onOpenFullControlCentre,
  onClose,
}: ByokModalProps) {
  const defaultProvider = aiState.assignments['search-intent'].provider;
  const [provider, setProvider] = useState<ByokProvider>(defaultProvider);
  const [apiKey, setApiKey] = useState(aiState.keys[defaultProvider].apiKey);
  const [model, setModel] = useState(aiState.assignments['search-intent'].model);
  const [storageMode, setStorageMode] = useState<AiKeyStorageMode>(
    aiState.keys[defaultProvider].storageMode
  );
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleProviderChange = (nextProvider: ByokProvider) => {
    setProvider(nextProvider);
    setApiKey(aiState.keys[nextProvider].apiKey);
    setStorageMode(aiState.keys[nextProvider].storageMode);
    setModel(CURATED_PROVIDER_MODELS[nextProvider][0].id);
  };

  const handleSave = () => {
    const nextAssignments = { ...aiState.assignments };
    for (const role of Object.keys(nextAssignments) as Array<keyof typeof nextAssignments>) {
      nextAssignments[role] = {
        ...nextAssignments[role],
        provider,
        model,
      };
    }

    onUpdateState({
      ...aiState,
      keys: {
        ...aiState.keys,
        [provider]: {
          ...aiState.keys[provider],
          apiKey: apiKey.trim(),
          storageMode,
        },
      },
      assignments: nextAssignments,
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Quick BYOK Key Setup" onClick={onClose}>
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
            <KeyRound size={20} color="var(--emerald)" aria-hidden="true" />
            <div>
              <h2 className="serif-heading" style={{ fontSize: '21px' }}>
                Optional AI Key Setup
              </h2>
              <p style={{ fontSize: '12.5px', color: 'var(--ink-secondary)' }}>
                Search, CV matching, and tracking already work free with zero AI keys. Connect your own Gemini, OpenAI, or OpenRouter key to unlock deeper personal help:
              </p>
            </div>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <ul
          style={{
            margin: 0,
            padding: '10px 14px 10px 28px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-tint)',
            border: '1px solid var(--rule-subtle)',
            fontSize: '12.5px',
            color: 'var(--ink-secondary)',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          <li><strong>Plain-language hunting:</strong> Understands everyday requests (e.g. &ldquo;matric + Code 10 driver near Durban&rdquo;).</li>
          <li><strong>Deeper CV gap advice:</strong> Explains transferable skills and what to highlight for each role.</li>
          <li><strong>Tailored cover notes:</strong> Drafts an editable cover note grounded in your real CV (never sent automatically).</li>
          <li><strong>Prep checklists:</strong> Summarizes long job ads into clear documents and questions to prepare.</li>
        </ul>

        <div>
          <div className="field-label">Provider</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {(['gemini', 'openai', 'openrouter'] as ByokProvider[]).map((p) => (
              <button
                key={p}
                type="button"
                className={`chip ${provider === p ? 'active' : ''}`}
                onClick={() => handleProviderChange(p)}
              >
                {p === 'gemini' ? 'Google Gemini' : p === 'openai' ? 'OpenAI' : 'OpenRouter'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid-2">
          <div>
            <label htmlFor="quick-byok-model" className="field-label">
              Default Model
            </label>
            <select
              id="quick-byok-model"
              className="select-control mono"
              style={{ fontSize: '12px' }}
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {CURATED_PROVIDER_MODELS[provider].map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="quick-byok-storage" className="field-label">
              Storage Mode
            </label>
            <select
              id="quick-byok-storage"
              className="select-control"
              value={storageMode}
              onChange={(e) => setStorageMode(e.target.value as AiKeyStorageMode)}
            >
              <option value="session-only">Session-only (Default)</option>
              <option value="persistent-local-opt-in">Opt-in localStorage</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="quick-byok-key" className="field-label">
            API Key
          </label>
          <input
            id="quick-byok-key"
            type="password"
            className="input-control mono"
            placeholder={
              provider === 'gemini'
                ? 'AIzaSy...'
                : provider === 'openai'
                ? 'sk-...'
                : 'sk-or-v1-...'
            }
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px',
            fontSize: '12px',
            color: 'var(--ink-secondary)',
            background: 'var(--bg-tint)',
            padding: '10px 12px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
          }}
        >
          <Shield size={15} color="var(--emerald)" style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{BYOK_PRIVACY_NOTICE}</span>
        </div>

        {testResult && (
          <div
            style={{
              fontSize: '12.5px',
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${testResult.ok ? 'var(--emerald-border)' : 'var(--danger-border)'}`,
              background: testResult.ok ? 'var(--emerald-soft)' : 'var(--danger-bg)',
              color: testResult.ok ? 'var(--emerald)' : 'var(--danger-ink)',
            }}
          >
            {testResult.message}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={testingKey || apiKey.trim().length < 8}
              onClick={async () => {
                setTestingKey(true);
                setTestResult(null);
                const res = await verifyProviderKey({
                  provider,
                  apiKey: apiKey.trim(),
                  model,
                });
                setTestResult({
                  ok: res.ok,
                  message: res.ok
                    ? `${provider} key verified.`
                    : res.errorMessage || 'Key verification failed.',
                });
                setTestingKey(false);
              }}
            >
              <span>{testingKey ? 'Testing...' : 'Test key'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setApiKey('');
                setTestResult(null);
                onClearProviderKey(provider);
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Forget key</span>
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                onClose();
                onOpenFullControlCentre();
              }}
            >
              <Sliders size={14} aria-hidden="true" />
              <span>Full AI Control Centre</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={handleSave}>
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
