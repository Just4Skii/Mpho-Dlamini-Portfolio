import { useRef, useState } from 'react';
import {
  ArrowRight,
  Info,
  MessageSquareText,
  Send,
  Square,
  X,
} from 'lucide-react';
import { DEFAULT_FILTER_STATE } from '../data/demoFixtures';
import { runSearchIntentTask } from '../services/byokRouter';
import { computeExplainableMatch } from '../swarm/matching';
import type {
  AiControlCenterState,
  CareerProfile,
  ChatMessage,
  FilterState,
  Opportunity,
  TrackedApplication,
} from '../types';
import { OpportunityCard } from './OpportunityCard';
import { EmptyState, SectionHeader, Sheet } from './ui/EditorialPrimitives';
import { isCareerProfileConfigured } from '../utils/profileHelpers';

export interface AiScavengerViewProps {
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  rankedResults: Array<{ opportunity: Opportunity; matchScore: number }>;
  aiState: AiControlCenterState;
  onUpdateAiState: (next: AiControlCenterState) => void;
  activeProfile: CareerProfile;
  tracked: Record<string, TrackedApplication>;
  onOpenOpportunity: (opp: Opportunity) => void;
  onSaveToggle: (opp: Opportunity) => void;
  onOpenInDiscover: () => void;
  onOpenAiControl: () => void;
}

const STARTER_PROMPTS = [
  'Find disability-inclusive bursaries or graduate programmes in South Africa',
  'Remote customer service or admin roles paying in USD eligible from South Africa',
  'Visa-sponsored healthcare, finance, or engineering roles in Germany',
  'Entry-level retail, logistics, or IT opportunities worldwide',
];

export function AiScavengerView({
  filters,
  onChangeFilters,
  rankedResults,
  aiState,
  onUpdateAiState,
  activeProfile,
  tracked,
  onOpenOpportunity,
  onSaveToggle,
  onOpenInDiscover,
  onOpenAiControl,
}: AiScavengerViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'scavenger-intro',
      role: 'assistant',
      content:
        'Describe what you want to hunt for in plain language (e.g. country, visa sponsorship, disability inclusion, bursaries, or German/remote roles). HuntGrid extracts transparent filter chips synced directly with your URL and Discover feed — even with zero AI keys.',
      timestampIso: new Date().toISOString(),
      mode: 'local-deterministic',
    },
  ]);
  const [promptInput, setPromptInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeProvider = aiState.assignments['search-intent'].provider;
  const hasKey = aiState.keys[activeProvider].apiKey.trim().length >= 8;

  const handleRunPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isRunning) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestampIso: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setPromptInput('');
    setIsRunning(true);
    setStatusNotice(null);

    try {
      const res = await runSearchIntentTask({
        prompt: trimmed,
        state: aiState,
        signal: controller.signal,
        onStateChange: onUpdateAiState,
      });

      const extracted = res.data.appliedFilters;
      // Start fresh from DEFAULT_FILTER_STATE (preserving user currency/sort) so old prompt filters never leak!
      const nextFilters: FilterState = {
        ...DEFAULT_FILTER_STATE,
        targetCurrency: filters.targetCurrency,
        sortBy: filters.sortBy,
        ...extracted,
        region: 'All',
      };
      onChangeFilters(nextFilters);

      if (res.notification) {
        setStatusNotice(res.notification);
      }

      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: `${res.data.summary}\nApplied filters synced with your URL & Discover feed.`,
        timestampIso: new Date().toISOString(),
        appliedFilters: extracted,
        mode: res.mode,
        modelUsed: res.modelUsed,
        warnings: res.notification ? [res.notification] : undefined,
      };
      setMessages((prev) => [...prev, aiMsg]);
    } finally {
      setIsRunning(false);
    }
  };

  const activeChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (filters.query) {
    activeChips.push({
      key: 'query',
      label: `Query: "${filters.query}"`,
      onClear: () => onChangeFilters({ ...filters, query: '' }),
    });
  }
  if (filters.country !== 'All') {
    activeChips.push({
      key: 'country',
      label: `Country: ${filters.country}`,
      onClear: () => onChangeFilters({ ...filters, country: 'All', region: 'All' }),
    });
  }
  if (filters.category !== 'All') {
    activeChips.push({
      key: 'category',
      label: `Type: ${filters.category}`,
      onClear: () => onChangeFilters({ ...filters, category: 'All' }),
    });
  }
  const workModeLabels: Record<string, string> = {
    'remote-worldwide': 'Remote Worldwide',
    'remote-country': 'Remote (Country)',
    'remote-region': 'Remote (Regional)',
    hybrid: 'Hybrid',
    onsite: 'On-site',
  };
  if (filters.workMode !== 'All') {
    activeChips.push({
      key: 'workMode',
      label: `Mode: ${workModeLabels[filters.workMode] ?? filters.workMode}`,
      onClear: () => onChangeFilters({ ...filters, workMode: 'All' }),
    });
  }
  if (filters.disabilityFriendlyOnly) {
    activeChips.push({
      key: 'disability',
      label: 'Disability-Inclusive Only',
      onClear: () =>
        onChangeFilters({ ...filters, disabilityFriendlyOnly: false }),
    });
  }
  if (filters.visaSponsorshipOnly) {
    activeChips.push({
      key: 'visa',
      label: 'Visa Sponsorship Only',
      onClear: () => onChangeFilters({ ...filters, visaSponsorshipOnly: false }),
    });
  }

  return (
    <div className="page-container" style={{ maxWidth: '1320px' }}>
      <SectionHeader
        kicker="Natural-language filter builder"
        title="Search Assistant"
        subtitle="Describe what you are looking for in everyday words. HuntGrid turns your request into editable search filters — works free with zero AI keys, or even smarter with your own optional AI key."
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={onOpenAiControl}>
              <span>{hasKey ? `BYOK: ${activeProvider.toUpperCase()}` : 'Configure Optional AI Key'}</span>
            </button>
            <button type="button" className="btn-primary" onClick={onOpenInDiscover}>
              <span>Open in Discover ({rankedResults.length})</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </>
        }
      />

      {!hasKey && (
        <Sheet subtle ariaLabel="Deterministic fallback notice">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
            <Info size={16} color="var(--emerald)" />
            <span>
              <strong>Built-In Assistant Active:</strong> No AI key is connected yet for{' '}
              <strong>{activeProvider}</strong>. HuntGrid still understands everyday job searches right away — connect an optional AI key anytime for deeper CV advice and cover-note drafts.
            </span>
          </div>
        </Sheet>
      )}

      {statusNotice && (
        <div
          style={{
            marginTop: '10px',
            padding: '9px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--amber-bg)',
            border: '1px solid var(--amber-border)',
            color: 'var(--amber-ink)',
            fontSize: '12.5px',
          }}
        >
          {statusNotice}
        </div>
      )}

      <div className="grid-2" style={{ marginTop: '14px', alignItems: 'start' }}>
        {/* Left: Conversation + Editable Filter Chips */}
        <Sheet ariaLabel="AI Scavenger conversation">
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              maxHeight: '380px',
              overflowY: 'auto',
              marginBottom: '14px',
            }}
          >
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  background: m.role === 'user' ? 'var(--emerald-soft)' : 'var(--bg-tint)',
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '94%',
                  fontSize: '13px',
                  whiteSpace: 'pre-wrap',
                }}
              >
                <div
                  className="mono"
                  style={{
                    fontSize: '10.5px',
                    color: 'var(--ink-muted)',
                    marginBottom: '4px',
                  }}
                >
                  {m.role === 'user'
                    ? 'You'
                    : m.mode === 'live-byok'
                    ? `AI · ${m.modelUsed ?? activeProvider}`
                    : 'Built-In Assistant'}
                </div>
                {m.content}
              </div>
            ))}
          </div>

          {/* Transparent Editable Filter Chips */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'var(--bg-paper)',
              marginBottom: '12px',
            }}
          >
            <div className="field-label">
              <span>Active Synced Filter Chips (Editable Before or After Search)</span>
              <span className="mono">{activeChips.length} active</span>
            </div>
            {activeChips.length === 0 ? (
              <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                No active filters — showing all opportunities matched against &ldquo;{activeProfile.label}&rdquo;.
              </span>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="chip active"
                    onClick={chip.onClear}
                    title="Click to remove filter"
                  >
                    <span>{chip.label}</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Starter Prompts */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
            {STARTER_PROMPTS.map((sp) => (
              <button
                key={sp}
                type="button"
                className="chip"
                onClick={() => void handleRunPrompt(sp)}
              >
                <MessageSquareText size={12} color="var(--accent)" aria-hidden="true" />
                <span>{sp}</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunPrompt(promptInput);
            }}
            style={{ display: 'flex', gap: '8px' }}
          >
            <input
              aria-label="Ask AI Scavenger"
              className="input-control"
              placeholder="e.g. Remote customer service, nursing, accounting, trades, or IT roles..."
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
            />
            {isRunning ? (
              <button
                type="button"
                className="btn-accent"
                onClick={() => abortRef.current?.abort()}
              >
                <Square size={14} aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                className="btn-primary"
                disabled={!promptInput.trim()}
              >
                <Send size={14} aria-hidden="true" />
                <span>Hunt</span>
              </button>
            )}
          </form>
        </Sheet>

        {/* Right: Live Synced Matches */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 4px',
            }}
          >
            <span style={{ fontSize: '13.5px', fontWeight: 700 }}>
              Synced Matches ({rankedResults.length})
            </span>
            <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
              Profile: {activeProfile.label}
            </span>
          </div>

          {rankedResults.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText size={20} />}
              title="No live matches for these filters"
              description="Click any active chip on the left to broaden your search, or refresh live feeds in Sources."
            />
          ) : (
            rankedResults.slice(0, 8).map(({ opportunity }) => (
              <OpportunityCard
                key={opportunity.id}
                opportunity={opportunity}
                match={
                  isCareerProfileConfigured(activeProfile)
                    ? computeExplainableMatch(opportunity, activeProfile)
                    : undefined
                }
                targetCurrency={filters.targetCurrency}
                tracked={tracked[opportunity.id]}
                onOpenDetail={onOpenOpportunity}
                onSaveToggle={onSaveToggle}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
