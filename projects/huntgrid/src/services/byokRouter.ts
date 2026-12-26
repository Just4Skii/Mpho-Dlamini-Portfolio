/**
 * HuntGrid Multi-Provider BYOK AI Router
 *
 * Supports Google Gemini, OpenAI, and OpenRouter across all 5 specialist AI roles:
 * - search-intent (natural language -> FilterState sync)
 * - query-expansion (Daily Hunt multilingual & synonym expansion)
 * - cv-matching (explainable CV match narrative)
 * - application-intelligence (evidence-grounded ATS & preparation summary)
 * - cover-letter (human-approved cover note draft)
 *
 * Guarantees:
 * - Session-only API key storage by default (explicit opt-in required for localStorage)
 * - Strict call & estimated token budget caps
 * - Explicit fallback notifications (never silently switches between paid providers/models)
 * - AbortController cancellation support on every network call
 * - Grounding guardrails: never invent listings, salaries, closing dates, or visa sponsorships
 */

import { getCountryConfig } from '../config/countries';
import type {
  AiAgentRole,
  AiControlCenterState,
  AiUsageRecord,
  ApplicationIntelligenceReport,
  ByokProvider,
  CareerProfile,
  CareerProfileKind,
  CountryCode,
  ExperienceLevel,
  FilterState,
  MatchExplanation,
  Opportunity,
  OpportunityCategory,
  WorkMode,
} from '../types';
import { CV_TEMPLATES, type CvJob, type CvTemplateId } from './cvDocx';
import { extractStructuredCvFields } from './cvParser';
import { buildLocalSummaryDraft, suggestSkillsForJobTitle } from './cvStudioEngine';
import type { CvDraft } from './storage';
import {
  loadAiControlCenterState,
  saveAiControlCenterState,
} from './storage';

export interface DiscoveredModelInfo {
  id: string;
  label: string;
  provider: ByokProvider;
  contextWindow?: number;
  isRecommended?: boolean;
}

export const BYOK_PRIVACY_NOTICE =
  'Your API keys stay strictly in your browser and are sent only to the AI provider endpoint you choose. Keys default to tab-only storage (cleared when this tab closes) unless you explicitly opt in to saving them on this device.';

/**
 * Maps retired/deprecated default model IDs to current recommended replacements
 * verified against provider documentation (Google AI Studio & OpenAI).
 */
export const RETIRED_MODEL_MIGRATIONS: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'google/gemini-2.5-flash': 'google/gemini-3.5-flash-lite',
  'google/gemini-2.5-pro': 'google/gemini-3.8-flash',
  'google/gemini-2.0-flash': 'google/gemini-3.5-flash-lite',
  'google/gemini-2.0-flash-001': 'google/gemini-3.5-flash-lite',
};

export function migrateRetiredModelId(modelId: string): {
  model: string;
  migratedFrom: string | null;
} {
  const replacement = RETIRED_MODEL_MIGRATIONS[modelId];
  if (replacement) {
    return { model: replacement, migratedFrom: modelId };
  }
  return { model: modelId, migratedFrom: null };
}

export const CURATED_PROVIDER_MODELS: Record<ByokProvider, DiscoveredModelInfo[]> = {
  gemini: [
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fast & Low Cost)', provider: 'gemini', isRecommended: true },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (High Performance)', provider: 'gemini' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Lightweight)', provider: 'gemini' },
  ],
  openai: [
    { id: 'gpt-4o-mini', label: 'GPT-4o mini (Fast & Economical)', provider: 'openai', isRecommended: true },
    { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', provider: 'openai' },
    { id: 'gpt-4o', label: 'GPT-4o', provider: 'openai' },
    { id: 'o4-mini', label: 'o4-mini (Reasoning)', provider: 'openai' },
  ],
  openrouter: [
    { id: 'google/gemini-3.5-flash-lite', label: 'Google: Gemini 3.5 Flash-Lite (via OpenRouter)', provider: 'openrouter', isRecommended: true },
    { id: 'google/gemini-3.8-flash', label: 'Google: Gemini 3.8 Flash (via OpenRouter)', provider: 'openrouter' },
    { id: 'openai/gpt-4o-mini', label: 'OpenAI: GPT-4o mini (via OpenRouter)', provider: 'openrouter' },
    { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Meta: Llama 3.3 70B Instruct (Free Tier)', provider: 'openrouter' },
  ],
};

/**
 * Strips personal contact details, ID numbers, and street addresses from CV text
 * before sending any excerpt to an external AI provider.
 */
export function sanitizeCvExcerptForAi(rawText: string): string {
  if (!rawText) return '';
  return rawText
    // Emails
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email removed]')
    // 13-digit South African IDs & US SSNs (and explicit ID/Passport labels)
    .replace(/\b(?:id(?:\s*(?:no|number|#))?|passport(?:\s*(?:no|number|#))?)\s*[:#-]?\s*[A-Z0-9-]{6,18}\b/gi, '[ID removed]')
    .replace(/\b\d{13}\b/g, '[ID removed]')
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[ID removed]')
    // Phone numbers (international +27 82 555 0199 / +44 / +1, local 0xx xxx xxxx, parenthesized)
    .replace(/(?:\+\d{1,3}[\s.-]?(?:\(0\)\s*)?\(?\d{1,4}\)?|\(?0\d{2}\)?)[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g, '[phone removed]')
    .replace(/\b\d{3}[\s.-]\d{3}[\s.-]\d{4}\b/g, '[phone removed]')
    // Street addresses (e.g. "35 Lanzerac, 203 Avondale Road", "14 Mkhiwane Crescent", "742 Evergreen Terrace")
    .replace(
      /\b\d{1,5}\s+[A-Za-z0-9'.-]+(?:\s+[A-Za-z0-9'.-]+){0,3}\s+(?:road|rd\.?|street|st\.?|avenue|ave\.?|crescent|cres\.?|drive|dr\.?|lane|ln\.?|way|close|cl\.?|boulevard|blvd\.?|terrace|court|ct\.?|place|pl\.?)\b(?:,\s*[A-Za-z\s'-]{2,30})?(?:,?\s*\d{4,5})?/gi,
      '[address removed]'
    )
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function isReasoningModel(model: string): boolean {
  const slug = model.toLowerCase().replace(/^openai\//, '');
  return /^(?:o1|o3|o4|gpt-5)(?:[-.]|$)/.test(slug);
}

export interface AiTaskResult<T> {
  data: T;
  mode: 'live-byok' | 'local-deterministic';
  status: 'success' | 'fallback' | 'budget-blocked' | 'missing-key' | 'disabled' | 'cancelled' | 'error';
  providerUsed: ByokProvider | 'local-deterministic';
  modelUsed: string;
  notification: string | null;
  aborted: boolean;
  updatedState: AiControlCenterState;
}

const GROUNDING_SYSTEM_RULE =
  'STRICT FACTUALITY RULE: Never invent job listings, employers, salaries, closing dates, visa sponsorships, or application stages. Use ONLY the verified data supplied in this prompt. State "Unknown" when a field is missing.';

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

/**
 * Discovers available models from provider endpoints when supported,
 * gracefully falling back to curated defaults without breaking offline or keyless use.
 */
export async function discoverProviderModels(
  provider: ByokProvider,
  apiKey: string,
  signal?: AbortSignal
): Promise<{
  models: DiscoveredModelInfo[];
  source: 'live-api' | 'curated-default';
  errorMessage: string | null;
}> {
  const trimmedKey = apiKey.trim();
  const defaults = CURATED_PROVIDER_MODELS[provider];

  if (provider !== 'openrouter' && trimmedKey.length < 8) {
    return {
      models: defaults,
      source: 'curated-default',
      errorMessage: null,
    };
  }

  try {
    if (provider === 'gemini') {
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models',
        {
          method: 'GET',
          headers: { 'x-goog-api-key': trimmedKey },
          signal,
        }
      );
      if (!res.ok) throw new Error(`Gemini models HTTP ${res.status}`);
      const json = (await res.json()) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
          inputTokenLimit?: number;
        }>;
      };
      const discovered = (json.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => {
          const id = (m.name ?? '').replace(/^models\//, '');
          return {
            id,
            label: m.displayName ? `${m.displayName} (${id})` : id,
            provider: 'gemini' as const,
            contextWindow: m.inputTokenLimit,
          };
        })
        .filter((m) => m.id.startsWith('gemini'))
        .slice(0, 20);

      return {
        models: discovered.length > 0 ? discovered : defaults,
        source: discovered.length > 0 ? 'live-api' : 'curated-default',
        errorMessage: null,
      };
    }

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${trimmedKey}` },
        signal,
      });
      if (!res.ok) throw new Error(`OpenAI models HTTP ${res.status}`);
      const json = (await res.json()) as { data?: Array<{ id: string }> };
      const discovered = (json.data ?? [])
        .filter(
          (m) =>
            /^(gpt-|o1|o3|o4)/.test(m.id) &&
            !/realtime|audio|transcribe|tts|whisper|dall-e|embedding|moderation|sora|instruct|search-preview|codex/i.test(
              m.id
            )
        )
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, 25)
        .map((m) => ({
          id: m.id,
          label: m.id,
          provider: 'openai' as const,
        }));

      return {
        models: discovered.length > 0 ? discovered : defaults,
        source: discovered.length > 0 ? 'live-api' : 'curated-default',
        errorMessage: null,
      };
    }

    // OpenRouter public model directory
    const headers: Record<string, string> = {};
    if (trimmedKey.length >= 8) {
      headers.Authorization = `Bearer ${trimmedKey}`;
    }
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers,
      signal,
    });
    if (!res.ok) throw new Error(`OpenRouter models HTTP ${res.status}`);
    const json = (await res.json()) as {
      data?: Array<{ id: string; name?: string; context_length?: number }>;
    };
    const discovered = (json.data ?? []).slice(0, 40).map((m) => ({
      id: m.id,
      label: m.name || m.id,
      provider: 'openrouter' as const,
      contextWindow: m.context_length,
    }));

    return {
      models: discovered.length > 0 ? discovered : defaults,
      source: discovered.length > 0 ? 'live-api' : 'curated-default',
      errorMessage: null,
    };
  } catch (err) {
    if (isAbortError(err)) {
      return {
        models: defaults,
        source: 'curated-default',
        errorMessage: 'Model discovery cancelled.',
      };
    }
    return {
      models: defaults,
      source: 'curated-default',
      errorMessage: err instanceof Error ? err.message : 'Model discovery unavailable',
    };
  }
}

export interface MultimodalAttachment {
  mimeType: string;
  base64Data: string;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  // Node.js test runtime fallback
  return Buffer.from(bytes).toString('base64');
}

async function callProviderCompletion(params: {
  provider: ByokProvider;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  attachment?: MultimodalAttachment;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const {
    provider,
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    attachment,
    temperature = 0.3,
    maxTokens = 450,
    signal,
  } = params;

  if (provider === 'gemini') {
    const userParts: Array<Record<string, unknown>> = [];
    if (attachment) {
      userParts.push({
        inline_data: {
          mime_type: attachment.mimeType,
          data: attachment.base64Data,
        },
      });
    }
    userParts.push({ text: userPrompt });

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: userParts,
            },
          ],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error('Gemini returned an empty response.');
    }
    return text.trim();
  }

  const endpoint =
    provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1/chat/completions'
      : 'https://api.openai.com/v1/chat/completions';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['X-Title'] = 'HuntGrid Opportunity Intelligence';
  }

  const userContent: unknown =
    attachment && attachment.mimeType.startsWith('image/')
      ? [
          { type: 'text', text: userPrompt },
          {
            type: 'image_url',
            image_url: {
              url: `data:${attachment.mimeType};base64,${attachment.base64Data}`,
            },
          },
        ]
      : userPrompt;

  const reasoning = isReasoningModel(model);
  const requestPayload: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
  };

  if (provider === 'openai') {
    // OpenAI Chat Completions: max_completion_tokens works across GPT-4o, GPT-4.1, o-series, and GPT-5;
    // reasoning models reject custom temperature values.
    requestPayload.max_completion_tokens = maxTokens;
    if (!reasoning) {
      requestPayload.temperature = temperature;
    }
  } else {
    // OpenRouter unified Chat Completions schema
    requestPayload.max_tokens = maxTokens;
    if (!reasoning) {
      requestPayload.temperature = temperature;
    }
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(requestPayload),
  });

  if (!res.ok) {
    throw new Error(`${provider} HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = json.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error(`${provider} returned an empty response.`);
  }
  return text.trim();
}

function recordUsageAndPersist(
  state: AiControlCenterState,
  entry: Omit<AiUsageRecord, 'id' | 'timestampIso'>,
  countAgainstBudget: boolean
): AiControlCenterState {
  const fullEntry: AiUsageRecord = {
    ...entry,
    id: `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestampIso: new Date().toISOString(),
  };

  const tokenSum = entry.estimatedInputTokens + entry.estimatedOutputTokens;
  const nextState: AiControlCenterState = {
    ...state,
    budget: {
      ...state.budget,
      callsUsedThisSession: countAgainstBudget
        ? state.budget.callsUsedThisSession + 1
        : state.budget.callsUsedThisSession,
      estimatedTokensUsedThisSession: countAgainstBudget
        ? state.budget.estimatedTokensUsedThisSession + tokenSum
        : state.budget.estimatedTokensUsedThisSession,
    },
    usageLog: [fullEntry, ...state.usageLog].slice(0, 100),
  };

  saveAiControlCenterState(nextState);
  return nextState;
}

/**
 * Core single-flight BYOK execution wrapper with:
 * - Assignment lookup for the requested role
 * - Budget cap enforcement (calls & estimated tokens)
 * - No silent cross-provider/paid-model switching
 * - Deterministic local fallback with explicit user notification
 */
async function executeRoutedAiTask<T>(params: {
  role: AiAgentRole;
  systemPrompt: string;
  userPrompt: string;
  attachment?: MultimodalAttachment;
  parseLiveOutput: (rawText: string) => T;
  buildLocalFallback: () => T;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  temperature?: number;
  maxTokens?: number;
  onStateChange?: (nextState: AiControlCenterState) => void;
}): Promise<AiTaskResult<T>> {
  const currentState = params.state ?? loadAiControlCenterState();
  const assignment = currentState.assignments[params.role];
  const providerKey = currentState.keys[assignment.provider];
  const trimmedKey = providerKey?.apiKey.trim() ?? '';
  const estimatedInputTokens = estimateTokenCount(params.systemPrompt + '\n' + params.userPrompt);
  const startedAt = Date.now();

  const finishWithLocal = (
    status: AiTaskResult<T>['status'],
    notification: string | null,
    aborted = false
  ): AiTaskResult<T> => {
    const fallbackData = params.buildLocalFallback();
    const updatedState = recordUsageAndPersist(
      currentState,
      {
        role: params.role,
        provider: 'local-deterministic',
        model: 'huntgrid-local-deterministic',
        estimatedInputTokens: 0,
        estimatedOutputTokens: 0,
        durationMs: Date.now() - startedAt,
        status:
          status === 'budget-blocked'
            ? 'budget-blocked'
            : status === 'cancelled'
            ? 'cancelled'
            : status === 'error'
            ? 'error'
            : 'fallback',
        message: notification ?? undefined,
      },
      false
    );
    params.onStateChange?.(updatedState);
    return {
      data: fallbackData,
      mode: 'local-deterministic',
      status,
      providerUsed: 'local-deterministic',
      modelUsed: 'huntgrid-local-deterministic',
      notification: currentState.budget.notifyOnFallback ? notification : null,
      aborted,
      updatedState,
    };
  };

  if (params.signal?.aborted) {
    return finishWithLocal('cancelled', 'AI request was cancelled before execution.', true);
  }

  if (!assignment.enabled) {
    return finishWithLocal(
      'disabled',
      `AI role "${params.role}" is disabled in AI Control Centre. Using local deterministic matching.`
    );
  }

  if (trimmedKey.length < 8) {
    return finishWithLocal(
      'missing-key',
      `No ${assignment.provider.toUpperCase()} API key configured for ${params.role}. Using HuntGrid local deterministic logic (no data sent to external LLMs).`
    );
  }

  const { callsUsedThisSession, maxCallsPerSession, estimatedTokensUsedThisSession, maxEstimatedTokensPerSession } =
    currentState.budget;

  if (callsUsedThisSession >= maxCallsPerSession) {
    return finishWithLocal(
      'budget-blocked',
      `Session AI call budget reached (${callsUsedThisSession}/${maxCallsPerSession} calls). Stopped external AI call and preserved results with local logic.`
    );
  }

  if (estimatedTokensUsedThisSession + estimatedInputTokens > maxEstimatedTokensPerSession) {
    return finishWithLocal(
      'budget-blocked',
      `Session AI token budget cap reached (${estimatedTokensUsedThisSession}/${maxEstimatedTokensPerSession} est. tokens). Stopped external AI call without losing search results.`
    );
  }

  try {
    const rawOutput = await callProviderCompletion({
      provider: assignment.provider,
      apiKey: trimmedKey,
      model: assignment.model,
      systemPrompt: `${GROUNDING_SYSTEM_RULE}\n\n${params.systemPrompt}`,
      userPrompt: params.userPrompt,
      attachment: params.attachment,
      temperature: params.temperature,
      maxTokens: params.maxTokens,
      signal: params.signal,
    });

    const parsed = params.parseLiveOutput(rawOutput);
    const estimatedOutputTokens = estimateTokenCount(rawOutput);
    const updatedState = recordUsageAndPersist(
      currentState,
      {
        role: params.role,
        provider: assignment.provider,
        model: assignment.model,
        estimatedInputTokens,
        estimatedOutputTokens,
        durationMs: Date.now() - startedAt,
        status: 'success',
      },
      true
    );
    params.onStateChange?.(updatedState);

    return {
      data: parsed,
      mode: 'live-byok',
      status: 'success',
      providerUsed: assignment.provider,
      modelUsed: assignment.model,
      notification: null,
      aborted: false,
      updatedState,
    };
  } catch (err) {
    if (isAbortError(err)) {
      return finishWithLocal('cancelled', 'AI request cancelled by user.', true);
    }

    const msg = err instanceof Error ? err.message : 'Unknown provider error';
    // Never silently switch to another paid model or provider — always notify explicitly!
    return finishWithLocal(
      'fallback',
      `${assignment.provider.toUpperCase()} (${assignment.model}) failed (${msg}). Did not switch paid models automatically; fell back to local deterministic mode.`
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Deterministic Local Intent Extraction (0-AI Baseline)                      */
/* -------------------------------------------------------------------------- */

const COUNTRY_KEYWORDS: ReadonlyArray<{ code: CountryCode | 'REMOTE_WORLDWIDE'; keywords: string[] }> = [
  {
    code: 'ZA',
    keywords: ['south africa', ' za', 'za ', 'durban', 'kzn', 'kwazulu', 'johannesburg', 'cape town', 'pretoria', 'gauteng'],
  },
  {
    code: 'GB',
    keywords: ['united kingdom', ' uk', 'uk ', 'london', 'manchester', 'britain', 'england'],
  },
  {
    code: 'US',
    keywords: ['united states', ' usa', 'usa ', ' america', 'new york', 'san francisco'],
  },
  {
    code: 'CA',
    keywords: ['canada', 'toronto', 'vancouver', 'montreal', 'ottawa'],
  },
  {
    code: 'DE',
    keywords: ['germany', 'deutschland', 'berlin', 'munich', 'mÃ¼nchen', 'hamburg', 'frankfurt'],
  },
  {
    code: 'AU',
    keywords: ['australia', 'sydney', 'melbourne', 'brisbane'],
  },
  {
    code: 'NL',
    keywords: ['netherlands', 'holland', 'amsterdam', 'rotterdam', 'utrecht'],
  },
  {
    code: 'REMOTE_WORLDWIDE',
    keywords: ['worldwide', 'anywhere', 'global remote'],
  },
];

export function extractDeterministicFilters(prompt: string): Partial<FilterState> {
  const p = ` ${prompt.toLowerCase()} `;
  const next: Partial<FilterState> = {};

  for (const entry of COUNTRY_KEYWORDS) {
    if (entry.keywords.some((kw) => p.includes(kw))) {
      next.country = entry.code;
      break;
    }
  }

  if (/\bbursar|\bscholarship|\bfunding|\btuition\b/i.test(p)) {
    next.category = p.includes('scholarship') ? 'Scholarship' : 'Bursary';
  } else if (/\bgraduate\s+programme\b|\bgrad\s+programme\b/i.test(p)) {
    next.category = 'Graduate Programme';
  } else if (/\bintern/i.test(p)) {
    next.category = 'Internship';
  } else if (/\blearnership/i.test(p)) {
    next.category = 'Learnership';
  } else if (/\bfreelance|\bcontract/i.test(p)) {
    next.category = 'Freelance';
  } else if (/\bjob|\bdeveloper|\bengineer|\bsupport|\banalyst/i.test(p)) {
    next.category = 'Job';
  }

  if (/\bworldwide\b|\banywhere\b/i.test(p) && /\bremote\b/i.test(p)) {
    next.workMode = 'remote-worldwide';
  } else if (/\bremote\b|\bwork from home\b|\bwfh\b/i.test(p)) {
    next.workMode = 'remote-country';
  } else if (/\bhybrid\b/i.test(p)) {
    next.workMode = 'hybrid';
  } else if (/\bon-?site\b/i.test(p)) {
    next.workMode = 'onsite';
  }

  if (/\bdisabilit|\bpwd\b|\binclusive/i.test(p)) {
    next.disabilityFriendlyOnly = true;
  }

  if (/\bvisa\b|\bsponsor|\brelocat/i.test(p)) {
    next.visaSponsorshipOnly = true;
  }

  // Extract salient role, trade, industry, or skill keywords across all fields
  const domainTerms = [
    'nursing', 'nurse', 'healthcare', 'pharmacist', 'caregiver', 'medical',
    'teacher', 'teaching', 'tutor', 'lecturer', 'education',
    'accounting', 'accountant', 'bookkeeping', 'finance', 'auditor', 'payroll',
    'admin', 'administrator', 'administration', 'receptionist', 'clerk', 'secretary', 'data entry',
    'customer service', 'customer support', 'call centre', 'call center', 'bpo',
    'sales', 'retail', 'cashier', 'store manager', 'marketing', 'social media', 'copywriting',
    'hr', 'human resources', 'recruitment', 'recruiter',
    'logistics', 'driver', 'delivery', 'warehouse', 'supply chain', 'forklift',
    'chef', 'cook', 'hospitality', 'waiter', 'barista', 'cleaning', 'housekeeping', 'security',
    'electrician', 'plumber', 'mechanic', 'carpenter', 'welder', 'artisan', 'maintenance', 'construction',
    'legal', 'paralegal', 'compliance', 'project manager', 'operations',
    'c#', 'react', 'typescript', 'javascript', 'python', 'java', '.net', 'sql', 'qa', 'docker', 'azure', 'support',
  ];
  const foundTerms = domainTerms.filter((t) => p.includes(t));
  if (foundTerms.length > 0) {
    next.query = foundTerms.slice(0, 4).join(' ');
  }

  return next;
}

/* -------------------------------------------------------------------------- */
/* 5 Specialist AI Task Routers                                               */
/* -------------------------------------------------------------------------- */

export interface SearchIntentOutput {
  appliedFilters: Partial<FilterState>;
  summary: string;
}

export async function runSearchIntentTask(params: {
  prompt: string;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<SearchIntentOutput>> {
  const localFilters = extractDeterministicFilters(params.prompt);

  return executeRoutedAiTask<SearchIntentOutput>({
    role: 'search-intent',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 260,
    systemPrompt:
      'Extract structured HuntGrid search filters from the user request. Respond ONLY with valid JSON: {"country": "All"|"ZA"|"GB"|"US"|"CA"|"DE"|"AU"|"NL"|"REMOTE_WORLDWIDE", "category": "All"|"Job"|"Bursary"|"Scholarship"|"Internship"|"Learnership"|"Freelance"|"Graduate Programme", "workMode": "All"|"remote-worldwide"|"remote-country"|"remote-region"|"hybrid"|"onsite", "disabilityFriendlyOnly": boolean, "visaSponsorshipOnly": boolean, "query": string, "summary": string}.',
    userPrompt: `User search prompt: "${params.prompt}"`,
    parseLiveOutput: (rawText) => {
      try {
        const cleaned = rawText.replace(/```json|```/gi, '').trim();
        const parsed = JSON.parse(cleaned) as Partial<FilterState> & { summary?: string };
        const validCategories: Array<OpportunityCategory | 'All'> = [
          'All',
          'Job',
          'Bursary',
          'Scholarship',
          'Internship',
          'Learnership',
          'Freelance',
          'Graduate Programme',
        ];
        const validWorkModes: Array<WorkMode | 'All'> = [
          'All',
          'remote-worldwide',
          'remote-country',
          'remote-region',
          'hybrid',
          'onsite',
        ];
        const nextFilters: Partial<FilterState> = { ...localFilters };
        if (parsed.country) nextFilters.country = parsed.country;
        if (parsed.category && validCategories.includes(parsed.category)) {
          nextFilters.category = parsed.category;
        }
        if (parsed.workMode && validWorkModes.includes(parsed.workMode)) {
          nextFilters.workMode = parsed.workMode;
        }
        if (typeof parsed.disabilityFriendlyOnly === 'boolean') {
          nextFilters.disabilityFriendlyOnly = parsed.disabilityFriendlyOnly;
        }
        if (typeof parsed.visaSponsorshipOnly === 'boolean') {
          nextFilters.visaSponsorshipOnly = parsed.visaSponsorshipOnly;
        }
        if (typeof parsed.query === 'string' && parsed.query.trim()) {
          nextFilters.query = parsed.query.trim();
        }
        return {
          appliedFilters: nextFilters,
          summary: parsed.summary || 'Filters extracted from your search prompt.',
        };
      } catch {
        return {
          appliedFilters: localFilters,
          summary: 'Extracted filters using deterministic fallback after non-JSON AI output.',
        };
      }
    },
    buildLocalFallback: () => ({
      appliedFilters: localFilters,
      summary: 'Extracted search filters locally without external AI.',
    }),
  });
}

export async function runQueryExpansionTask(params: {
  baseQuery: string;
  targetCountries: Array<CountryCode | 'REMOTE_WORLDWIDE'>;
  profile: CareerProfile;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<string[]>> {
  const buildLocalTerms = (): string[] => {
    const terms = new Set<string>();
    if (params.baseQuery.trim()) terms.add(params.baseQuery.trim());
    for (const role of params.profile.targetRoles.slice(0, 3)) {
      terms.add(role);
    }
    for (const c of params.targetCountries) {
      if (c === 'REMOTE_WORLDWIDE') continue;
      const meta = getCountryConfig(c);
      if (meta) {
        for (const mt of meta.multilingualTerms.slice(0, 2)) {
          for (const local of mt.localTerms.slice(0, 2)) {
            terms.add(local);
          }
        }
      }
    }
    return Array.from(terms).slice(0, 10);
  };

  return executeRoutedAiTask<string[]>({
    role: 'query-expansion',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 200,
    systemPrompt:
      'Generate concise job/bursary search query variations (including local-language equivalents like German/Dutch if relevant). Return ONLY a JSON array of up to 8 short strings.',
    userPrompt: `Base query: "${params.baseQuery}"\nTarget countries: ${params.targetCountries.join(', ')}\nCandidate roles: ${params.profile.targetRoles.join(', ')}\nTop skills: ${params.profile.skills.slice(0, 8).join(', ')}`,
    parseLiveOutput: (rawText) => {
      try {
        const cleaned = rawText.replace(/```json|```/gi, '').trim();
        const arr = JSON.parse(cleaned) as unknown;
        if (Array.isArray(arr)) {
          return arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 8);
        }
      } catch {
        // Fallback below
      }
      return buildLocalTerms();
    },
    buildLocalFallback: buildLocalTerms,
  });
}

export async function runCvMatchExplanationTask(params: {
  opportunity: Opportunity;
  profile: CareerProfile;
  match: MatchExplanation;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<string>> {
  const { opportunity, profile, match } = params;

  const localSummary = () => {
    const matched = match.matchedSkills.length > 0 ? match.matchedSkills.join(', ') : 'No direct skill tags matched yet';
    const missing =
      match.missingOrUnlistedSkills.length > 0
        ? match.missingOrUnlistedSkills.slice(0, 4).join(', ')
        : 'None flagged';
    const unknownNote =
      match.neutralUnknownFields.length > 0
        ? ` Unlisted fields (${match.neutralUnknownFields.join(', ')}) were treated neutrally.`
        : '';
    return `${opportunity.title} at ${opportunity.organization} scores ${match.overallScore}% against "${profile.label}". Matched skills: ${matched}. Gaps/unlisted: ${missing}.${unknownNote}`;
  };

  return executeRoutedAiTask<string>({
    role: 'cv-matching',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 280,
    systemPrompt:
      'Explain why this opportunity fits or partially fits the candidate CV in under 120 words. Cite ONLY the provided matched skills, missing skills, and verified listing fields. Never invent visa sponsorship or salary.',
    userPrompt: `Role: ${opportunity.title} @ ${opportunity.organization} (${opportunity.countryName ?? 'Worldwide'}, ${opportunity.workMode})\nScore: ${match.overallScore}%\nMatched skills: ${match.matchedSkills.join(', ') || 'None'}\nMissing skills: ${match.missingOrUnlistedSkills.join(', ') || 'None'}\nCandidate qualification: ${profile.qualification || 'Not stated'}\nNeutral unknown listing fields: ${match.neutralUnknownFields.join(', ') || 'None'}`,
    parseLiveOutput: (rawText) => rawText,
    buildLocalFallback: localSummary,
  });
}

export async function runApplicationIntelligenceSummaryTask(params: {
  opportunity: Opportunity;
  report: ApplicationIntelligenceReport;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<string>> {
  const { opportunity, report } = params;

  const localSummary = () => {
    const confirmed = report.confirmedFacts.map((f) => `${f.label}: ${f.detail}`).join('; ') || 'Listing URL verified';
    const unknowns = report.unknowns.slice(0, 3).join('; ') || 'None';
    return `ATS: ${report.ats.vendor} (${report.ats.evidenceLevel}). Confirmed: ${confirmed}. Unverified / Unknown: ${unknowns}.`;
  };

  return executeRoutedAiTask<string>({
    role: 'application-intelligence',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 300,
    systemPrompt:
      'Summarize application preparation clearly in under 130 words. Strictly separate Confirmed facts from Reported/Inferred patterns and Unknowns. Never fabricate interview rounds or response times.',
    userPrompt: `Vacancy: ${opportunity.title} @ ${opportunity.organization}\nATS: ${report.ats.vendor} (${report.ats.evidenceLevel})\nConfirmed facts:\n${report.confirmedFacts.map((f) => `- ${f.label}: ${f.detail}`).join('\n')}\nReported patterns:\n${report.reportedPatterns.map((r) => `- ${r.label}: ${r.detail}`).join('\n')}\nUnknowns:\n${report.unknowns.map((u) => `- ${u}`).join('\n')}`,
    parseLiveOutput: (rawText) => rawText,
    buildLocalFallback: localSummary,
  });
}

export function buildCoverLetterAiPrompt(params: {
  opportunity: Opportunity;
  profile: CareerProfile;
  match?: MatchExplanation;
}): string {
  const { opportunity, profile, match } = params;
  const sanitizedCv = sanitizeCvExcerptForAi(profile.cvText.slice(0, 1200));
  return [
    `Opportunity: ${opportunity.title} at ${opportunity.organization} (${opportunity.countryName ?? 'Remote'}, ${opportunity.workMode})`,
    `Required skills: ${opportunity.requiredSkills.join(', ') || 'See description'}`,
    `Qualification: ${sanitizeCvExcerptForAi(profile.qualification || 'Not provided')}`,
    `Matched skills: ${match?.matchedSkills.join(', ') || profile.skills.slice(0, 6).join(', ')}`,
    `Portfolio: ${profile.portfolioUrl || 'Not provided'}`,
    `CV excerpt (contact details, IDs, and addresses removed):`,
    sanitizedCv || 'No CV text provided.',
  ].join('\n');
}

export async function runCoverLetterTask(params: {
  opportunity: Opportunity;
  profile: CareerProfile;
  match?: MatchExplanation;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<string>> {
  const { opportunity, profile, match } = params;

  const localDraft = () => {
    const matched = match?.matchedSkills.length
      ? match.matchedSkills.slice(0, 5).join(', ')
      : profile.skills.slice(0, 5).join(', ');
    const qualLine = profile.qualification
      ? `I hold / am completing ${profile.qualification}${profile.nqfOrFrameworkLevel ? ` (${profile.nqfOrFrameworkLevel})` : ''}. `
      : '';
    const portfolioLine = profile.portfolioUrl
      ? `My portfolio and work samples are available at ${profile.portfolioUrl}. `
      : '';
    const contactFooter = [profile.fullName || '[Your Name]', profile.email || '[Your Email]', profile.phone]
      .filter(Boolean)
      .join(' | ');

    const workModeLabels: Record<WorkMode, string> = {
      'remote-worldwide': 'Remote (Worldwide)',
      'remote-country': 'Remote',
      'remote-region': 'Remote (Regional)',
      hybrid: 'Hybrid',
      onsite: 'On-site',
    };
    const workModeReadable = workModeLabels[opportunity.workMode] ?? opportunity.workMode;

    return `Dear ${opportunity.organization} Hiring Team,

I am applying for the ${opportunity.title} opportunity (${opportunity.countryName ?? 'Remote'} — ${workModeReadable}). ${qualLine}${
      matched ? `My practical background includes ${matched}. ` : ''
    }${portfolioLine}I would welcome the chance to discuss how I can contribute to your team.

Kind regards,
${contactFooter}`;
  };

  return executeRoutedAiTask<string>({
    role: 'cover-letter',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 360,
    temperature: 0.45,
    systemPrompt:
      'Draft a concise, genuine ~130-word cover note tailored to the vacancy. Use ONLY facts present in the candidate profile and listing. Do not fabricate metrics, employers, or credentials. Keep it ready for human review (never claim submission).',
    userPrompt: buildCoverLetterAiPrompt({ opportunity, profile, match }),
    parseLiveOutput: (rawText) => rawText,
    buildLocalFallback: localDraft,
  });
}

/* -------------------------------------------------------------------------- */
/* Deep AI CV OCR & Profile Auto-Fill + Guided AI CV Draft Assistant          */
/* -------------------------------------------------------------------------- */

const VALID_CAREER_KINDS: ReadonlySet<CareerProfileKind> = new Set([
  'general',
  'graduate-bursary',
  'support-ops',
  'healthcare',
  'finance-business',
  'hospitality-retail',
  'trades-logistics',
  'education-public',
  'it-dev',
  'custom',
]);

const VALID_EXPERIENCE_LEVELS: ReadonlySet<ExperienceLevel> = new Set([
  'student-nqf-6-7',
  'graduate-entry',
  'junior-1-2',
  'mid-3-plus',
  'senior-lead',
  'unknown',
]);

const VALID_COUNTRY_CODES: ReadonlySet<CountryCode> = new Set([
  'ZA',
  'GB',
  'US',
  'CA',
  'DE',
  'AU',
  'NL',
]);

export interface DeepCvAutofillResult {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  countryCode: CountryCode | null;
  category: CareerProfileKind;
  qualification: string;
  experienceLevel: ExperienceLevel;
  summary: string;
  skills: string[];
  languages: string[];
  targetRoles: string[];
  education: string;
  jobs: CvJob[];
  rawText: string;
}

function parseJsonObjectSafe(rawText: string): Record<string, unknown> | null {
  const stripped = rawText.replace(/```json|```/gi, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1)) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function cleanStringArray(value: unknown, limit = 20): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((x): x is string => typeof x === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, limit);
}

function cleanJobsArray(value: unknown): CvJob[] {
  if (!Array.isArray(value)) return [];
  const out: CvJob[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const employer = typeof obj.employer === 'string' ? obj.employer.trim() : '';
    const dates = typeof obj.dates === 'string' ? obj.dates.trim() : '';
    const duties = typeof obj.duties === 'string' ? obj.duties.trim() : '';
    if (title || employer || duties) {
      out.push({ title, employer, dates, duties });
    }
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Deeply OCRs / reads an uploaded CV (PDF, DOCX, TXT, or CV photo) using the user's BYOK AI key
 * so scanned PDFs, complex multi-column layouts, and photos auto-fill the profile & CV builder.
 * Gemini natively accepts PDF and image bytes; OpenAI/OpenRouter accept image data URLs and text.
 */
export async function runDeepCvOcrAndAutofillTask(params: {
  fileName: string;
  mimeType: string;
  bytes?: Uint8Array;
  extractedText?: string;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<DeepCvAutofillResult>> {
  const currentState = params.state ?? loadAiControlCenterState();
  const assignment = currentState.assignments['cv-matching'];
  const lowerMime = params.mimeType.toLowerCase();
  const isPdf = lowerMime === 'application/pdf' || params.fileName.toLowerCase().endsWith('.pdf');
  const isImage =
    lowerMime.startsWith('image/') || /\.(?:png|jpe?g|webp)$/i.test(params.fileName);

  const buildLocalFallback = (): DeepCvAutofillResult => {
    const text = (params.extractedText ?? '').trim();
    const extracted = extractStructuredCvFields(text);
    const emailMatch = text.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
    const phoneMatch = text.match(/(?:\+\d{1,3}[\s.-]?|\b0\d{2}[\s.-]?)\d{3}[\s.-]?\d{4}\b/);
    return {
      fullName: '',
      email: emailMatch?.[0] ?? '',
      phone: phoneMatch?.[0] ?? '',
      city: '',
      countryCode: null,
      category: 'general',
      qualification: extracted.qualifications[0] ?? '',
      experienceLevel: 'unknown',
      summary: extracted.summary,
      skills: extracted.skills,
      languages: extracted.languages.length > 0 ? extracted.languages : ['English'],
      targetRoles: extracted.titles,
      education: extracted.qualifications.join('\n'),
      jobs: [],
      rawText: text,
    };
  };

  let attachment: MultimodalAttachment | undefined;
  if (params.bytes && params.bytes.byteLength > 0 && params.bytes.byteLength <= 8 * 1024 * 1024) {
    if (isImage) {
      const normalizedMime = lowerMime.startsWith('image/')
        ? lowerMime
        : params.fileName.toLowerCase().endsWith('.png')
        ? 'image/png'
        : params.fileName.toLowerCase().endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
      attachment = {
        mimeType: normalizedMime,
        base64Data: bytesToBase64(params.bytes),
      };
    } else if (isPdf && assignment.provider === 'gemini') {
      attachment = {
        mimeType: 'application/pdf',
        base64Data: bytesToBase64(params.bytes),
      };
    }
  }

  const textSnippet = (params.extractedText ?? '').trim().slice(0, 14000);
  if (!attachment && !textSnippet) {
    // Scanned PDF with non-Gemini provider and zero selectable text
    const fallback = buildLocalFallback();
    return {
      data: fallback,
      mode: 'local-deterministic',
      status: 'fallback',
      providerUsed: 'local-deterministic',
      modelUsed: 'huntgrid-local-deterministic',
      notification:
        'Scanned PDF OCR works natively with a Google Gemini key (free tier available). For OpenAI/OpenRouter, upload a clear PNG/JPG photo of your CV page or a Word (.docx) file.',
      aborted: false,
      updatedState: currentState,
    };
  }

  return executeRoutedAiTask<DeepCvAutofillResult>({
    role: 'cv-matching',
    state: currentState,
    signal: params.signal,
    onStateChange: params.onStateChange,
    attachment,
    maxTokens: 1200,
    temperature: 0.1,
    systemPrompt:
      'You are an accurate CV OCR and structured profile extractor for EVERY industry (healthcare, retail, trades, hospitality, finance, admin, education, logistics, bursaries, and IT). Read ONLY facts actually present in the document. Never invent skills, jobs, or qualifications. Skip skills the candidate says they lack. Return ONLY valid JSON matching this schema: {"fullName": string, "email": string, "phone": string, "city": string, "countryCode": "ZA"|"GB"|"US"|"CA"|"DE"|"AU"|"NL"|null, "category": "general"|"graduate-bursary"|"support-ops"|"healthcare"|"finance-business"|"hospitality-retail"|"trades-logistics"|"education-public"|"it-dev"|"custom", "qualification": string, "experienceLevel": "student-nqf-6-7"|"graduate-entry"|"junior-1-2"|"mid-3-plus"|"senior-lead"|"unknown", "summary": string, "skills": string[], "languages": string[], "targetRoles": string[], "education": string, "jobs": [{"title": string, "employer": string, "dates": string, "duties": string}], "rawText": string}.',
    userPrompt: attachment
      ? `Deeply OCR and extract all CV details from the attached file "${params.fileName}".${
          textSnippet ? `\n\nSupplementary extracted text:\n${textSnippet.slice(0, 4000)}` : ''
        }`
      : `Extract all structured CV details from "${params.fileName}":\n\n${textSnippet}`,
    parseLiveOutput: (rawOutput) => {
      const fallback = buildLocalFallback();
      const obj = parseJsonObjectSafe(rawOutput);
      if (!obj) return fallback;

      const rawCat = typeof obj.category === 'string' ? (obj.category as CareerProfileKind) : 'general';
      const rawExp =
        typeof obj.experienceLevel === 'string'
          ? (obj.experienceLevel as ExperienceLevel)
          : 'unknown';
      const rawCountry =
        typeof obj.countryCode === 'string' ? (obj.countryCode.toUpperCase() as CountryCode) : null;

      return {
        fullName: typeof obj.fullName === 'string' ? obj.fullName.trim() : fallback.fullName,
        email: typeof obj.email === 'string' ? obj.email.trim() : fallback.email,
        phone: typeof obj.phone === 'string' ? obj.phone.trim() : fallback.phone,
        city: typeof obj.city === 'string' ? obj.city.trim() : fallback.city,
        countryCode: rawCountry && VALID_COUNTRY_CODES.has(rawCountry) ? rawCountry : null,
        category: VALID_CAREER_KINDS.has(rawCat) ? rawCat : 'general',
        qualification:
          typeof obj.qualification === 'string'
            ? obj.qualification.trim()
            : fallback.qualification,
        experienceLevel: VALID_EXPERIENCE_LEVELS.has(rawExp) ? rawExp : 'unknown',
        summary: typeof obj.summary === 'string' ? obj.summary.trim() : fallback.summary,
        skills: cleanStringArray(obj.skills, 25),
        languages:
          cleanStringArray(obj.languages, 10).length > 0
            ? cleanStringArray(obj.languages, 10)
            : fallback.languages,
        targetRoles: cleanStringArray(obj.targetRoles, 8),
        education: typeof obj.education === 'string' ? obj.education.trim() : fallback.education,
        jobs: cleanJobsArray(obj.jobs),
        rawText:
          typeof obj.rawText === 'string' && obj.rawText.trim().length > 20
            ? obj.rawText.trim()
            : fallback.rawText ||
              [
                typeof obj.fullName === 'string' ? obj.fullName : '',
                typeof obj.summary === 'string' ? obj.summary : '',
                typeof obj.education === 'string' ? obj.education : '',
              ]
                .filter(Boolean)
                .join('\n\n'),
      };
    },
    buildLocalFallback,
  });
}


export interface AiCvDraftResult {
  summary: string;
  jobs: CvJob[];
  education: string;
  skills: string[];
  qualification: string;
  targetRoles: string[];
  references: string;
}

/**
 * Guided AI CV Builder Assistant: turns plain-English notes from the user into a clean,
 * honest, single-column CV matching their chosen regional format (Classic, Modern, Graduate,
 * US/Canada, UK, Australian, or German Lebenslauf). Never invents employers, dates, or degrees.
 */
export async function runAiCvDraftAssistantTask(params: {
  userNotes: string;
  templateId: CvTemplateId;
  profile: CareerProfile;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<AiCvDraftResult>> {
  const template = CV_TEMPLATES[params.templateId] ?? CV_TEMPLATES.classic;
  const notes = params.userNotes.trim();

  const buildLocalFallback = (): AiCvDraftResult => {
    const extracted = extractStructuredCvFields(notes);
    return {
      summary: notes.slice(0, 320),
      jobs: [],
      education: extracted.qualifications.join('\n') || params.profile.qualification,
      skills: Array.from(new Set([...params.profile.skills, ...extracted.skills])),
      qualification: extracted.qualifications[0] || params.profile.qualification,
      targetRoles: Array.from(new Set([...params.profile.targetRoles, ...extracted.titles])),
      references: params.templateId === 'au' ? 'Available upon request.' : '',
    };
  };

  return executeRoutedAiTask<AiCvDraftResult>({
    role: 'cover-letter',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 1000,
    temperature: 0.3,
    systemPrompt: `You are a helpful, honest CV writer for everyday job seekers across all industries. Format the candidate's real background cleanly for the "${template.label}" template (${template.paper === 'letter' ? 'US Letter' : 'A4'}${params.templateId === 'de' ? ', write concise German Lebenslauf phrasing if appropriate' : ''}). STRICT RULE: Never invent employers, job titles, dates, degrees, or certificates that the user did not mention. Polish grammar and make bullet duties clear and ATS-friendly. Return ONLY valid JSON: {"summary": string, "jobs": [{"title": string, "employer": string, "dates": string, "duties": string}], "education": string, "skills": string[], "qualification": string, "targetRoles": string[], "references": string}.`,
    userPrompt: [
      `Selected CV format: ${template.label}`,
      `Category: ${params.profile.kind}`,
      `Existing skills: ${params.profile.skills.join(', ') || 'None yet'}`,
      `Existing qualification: ${params.profile.qualification || 'None yet'}`,
      `What the user shared about themselves:`,
      notes || 'No extra notes provided; organize existing profile details cleanly.',
    ].join('\n'),
    parseLiveOutput: (rawOutput) => {
      const fallback = buildLocalFallback();
      const obj = parseJsonObjectSafe(rawOutput);
      if (!obj) return fallback;
      const skills = cleanStringArray(obj.skills, 20);
      const targetRoles = cleanStringArray(obj.targetRoles, 8);
      return {
        summary: typeof obj.summary === 'string' ? obj.summary.trim() : fallback.summary,
        jobs: cleanJobsArray(obj.jobs),
        education: typeof obj.education === 'string' ? obj.education.trim() : fallback.education,
        skills: skills.length > 0 ? skills : fallback.skills,
        qualification:
          typeof obj.qualification === 'string' && obj.qualification.trim()
            ? obj.qualification.trim()
            : fallback.qualification,
        targetRoles: targetRoles.length > 0 ? targetRoles : fallback.targetRoles,
        references: typeof obj.references === 'string' ? obj.references.trim() : fallback.references,
      };
    },
    buildLocalFallback,
  });
}

/* -------------------------------------------------------------------------- */
/* 6-Mode AI Rewrite ("Write for me" + Impact / Results / Shorter / etc.)     */
/* -------------------------------------------------------------------------- */

export type CvRewriteMode =
  | 'write-for-me'
  | 'impact'
  | 'results'
  | 'shorter'
  | 'grammar'
  | 'confident';

export const CV_REWRITE_OPTIONS: ReadonlyArray<{
  mode: CvRewriteMode;
  label: string;
  description: string;
}> = [
  { mode: 'impact', label: 'Rewrite for impact', description: 'Stronger action verbs & clarity' },
  { mode: 'results', label: 'Highlight measurable results', description: 'Outcome-focused phrasing without inventing stats' },
  { mode: 'shorter', label: 'Make it shorter', description: 'Tight, scannable recruiter phrasing' },
  { mode: 'grammar', label: 'Fix spelling & grammar', description: 'Clean polish while keeping your voice' },
  { mode: 'confident', label: 'More confident tone', description: 'Direct, professional phrasing' },
  { mode: 'write-for-me', label: 'Start over from my details', description: 'Fresh draft built strictly from your entered info' },
];

export async function runAiCvRewriteTask(params: {
  mode: CvRewriteMode;
  fieldType: 'work' | 'education' | 'summary';
  currentText: string;
  contextTitle?: string;
  contextOrganization?: string;
  desiredJobTitle?: string;
  profile: CareerProfile;
  draft?: CvDraft;
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<string>> {
  const {
    mode,
    fieldType,
    currentText,
    contextTitle = '',
    contextOrganization = '',
    desiredJobTitle = '',
    profile,
    draft,
  } = params;

  const modeInstruction: Record<CvRewriteMode, string> = {
    'write-for-me':
      fieldType === 'summary'
        ? 'Write a concise, genuine 2–3 sentence professional CV summary (200–380 characters) using ONLY the candidate details provided.'
        : fieldType === 'education'
        ? 'Write 2 concise lines summarizing the qualification and relevant coursework or strengths mentioned. Never invent grades or subjects not provided.'
        : 'Write 3–4 clean bullet points (prefixed with "• ") describing realistic day-to-day responsibilities for this role based strictly on the job title, employer, and notes given. Never fabricate specific percentages or revenue numbers.',
    impact:
      'Rewrite the text with stronger, clear action verbs and crisp scannable structure while preserving every factual detail.',
    results:
      'Rewrite to emphasize concrete outcomes and value delivered. Never invent numbers; if the user did not supply a metric, keep the outcome qualitative or mark optional placeholders like [number] only where helpful.',
    shorter:
      'Condense the text by ~35% into tighter, punchier recruiter-friendly phrasing without losing key facts.',
    grammar:
      'Fix spelling, punctuation, capitalization, and grammar cleanly while keeping the user’s original wording and facts intact.',
    confident:
      'Rewrite in a clear, direct, confident professional tone without exaggerating or inventing credentials.',
  };

  const buildLocalFallback = (): string => {
    const cleaned = currentText.trim();
    if (fieldType === 'summary' && (mode === 'write-for-me' || !cleaned)) {
      return buildLocalSummaryDraft(profile, draft ?? { experience: '', education: '', desiredJobTitle });
    }
    if (!cleaned) {
      if (fieldType === 'work') {
        const roleLabel = contextTitle || desiredJobTitle || 'team member';
        const orgLabel = contextOrganization ? ` at ${contextOrganization}` : '';
        return `• Carried out daily ${roleLabel} responsibilities${orgLabel} reliably and accurately.\n• Assisted customers, colleagues, and supervisors with clear communication.\n• Maintained clean, organised work standards and met daily schedules.`;
      }
      if (fieldType === 'education') {
        const qual = contextTitle || profile.qualification || 'qualification';
        return `Completed ${qual}${contextOrganization ? ` at ${contextOrganization}` : ''}, building practical foundational knowledge and disciplined study habits.`;
      }
      return buildLocalSummaryDraft(profile, draft ?? { experience: '', education: '', desiredJobTitle });
    }
    if (mode === 'shorter') {
      const lines = cleaned
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const condensed = lines
        .slice(0, Math.max(1, Math.min(2, lines.length)))
        .map((l) => (l.length > 95 ? `${l.slice(0, 92).replace(/\s+\S*$/, '')}.` : l))
        .join('\n');
      return condensed.length < cleaned.length ? condensed : cleaned.slice(0, Math.max(60, Math.floor(cleaned.length * 0.7))).trim();
    }
    // Simple local polish: preserve bullet prefix cleanly while capitalising sentence start
    return cleaned
      .split('\n')
      .map((line) => {
        const t = line.trim().replace(/[ \t]{2,}/g, ' ');
        if (!t) return '';
        const bulletMatch = t.match(/^([•*-]\s*)(.+)$/);
        if (bulletMatch) {
          const rest = bulletMatch[2].trim();
          return `${bulletMatch[1]}${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
        }
        return t.charAt(0).toUpperCase() + t.slice(1);
      })
      .join('\n');
  };

  return executeRoutedAiTask<string>({
    role: 'cover-letter',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 320,
    temperature: mode === 'grammar' ? 0.1 : 0.35,
    systemPrompt: `You are an honest CV writing assistant helping everyday job seekers across all industries. ${modeInstruction[mode]} Return ONLY the final text (no preamble, no markdown code fences, no quotes around the whole answer).`,
    userPrompt: [
      `Field: ${fieldType}`,
      desiredJobTitle ? `Desired job title: ${desiredJobTitle}` : null,
      contextTitle ? `Role / Qualification: ${contextTitle}` : null,
      contextOrganization ? `Employer / Institution: ${contextOrganization}` : null,
      profile.skills.length > 0 ? `Candidate skills: ${profile.skills.slice(0, 10).join(', ')}` : null,
      draft?.jobs && draft.jobs.length > 0 && fieldType === 'summary'
        ? `Work history: ${draft.jobs
            .filter((j) => j.title || j.employer)
            .map((j) => `${j.title} at ${j.employer}`.trim())
            .join('; ')}`
        : null,
      currentText.trim() ? `Current text:\n${currentText.trim()}` : 'Current text: (empty — write an honest starter draft)',
    ]
      .filter(Boolean)
      .join('\n'),
    parseLiveOutput: (raw) => raw.replace(/^["']|["']$/g, '').trim(),
    buildLocalFallback,
  });
}

/**
 * Suggests 8 role-specific skills for a user's Desired Job Title ("Often asked for <Role>").
 * Uses BYOK AI when connected, falling back instantly to local role presets when keyless.
 */
export async function runAiSuggestSkillsTask(params: {
  desiredJobTitle: string;
  category: CareerProfileKind;
  existingSkills: string[];
  state?: AiControlCenterState;
  signal?: AbortSignal;
  onStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<string[]>> {
  const localSuggestions = () =>
    suggestSkillsForJobTitle(params.desiredJobTitle, params.category, params.existingSkills);

  if (!params.desiredJobTitle.trim()) {
    const state = params.state ?? loadAiControlCenterState();
    return {
      data: localSuggestions(),
      mode: 'local-deterministic',
      status: 'fallback',
      providerUsed: 'local-deterministic',
      modelUsed: 'huntgrid-local-deterministic',
      notification: null,
      aborted: false,
      updatedState: state,
    };
  }

  return executeRoutedAiTask<string[]>({
    role: 'query-expansion',
    state: params.state,
    signal: params.signal,
    onStateChange: params.onStateChange,
    maxTokens: 160,
    temperature: 0.25,
    systemPrompt:
      'Suggest 8 practical, concise skills employers commonly look for in the given job title (any industry: retail, healthcare, trades, finance, admin, hospitality, education, tech). Return ONLY a JSON array of 8 short skill strings.',
    userPrompt: `Desired job title: "${params.desiredJobTitle.trim()}"\nAlready added skills (exclude these): ${params.existingSkills.join(', ') || 'None'}`,
    parseLiveOutput: (rawText) => {
      try {
        const cleaned = rawText.replace(/```json|```/gi, '').trim();
        const arr = JSON.parse(cleaned) as unknown;
        if (Array.isArray(arr)) {
          const existingLower = new Set(params.existingSkills.map((s) => s.toLowerCase()));
          const parsed = arr
            .filter((x): x is string => typeof x === 'string')
            .map((s) => s.trim())
            .filter((s) => s.length > 0 && !existingLower.has(s.toLowerCase()))
            .slice(0, 8);
          if (parsed.length > 0) return parsed;
        }
      } catch {
        // Fallback below
      }
      return localSuggestions();
    },
    buildLocalFallback: localSuggestions,
  });
}

/**
 * Verifies a provider API key with a minimal token probe.
 */
export async function verifyProviderKey(params: {
  provider: ByokProvider;
  apiKey: string;
  model: string;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; errorMessage: string | null }> {
  const trimmedKey = params.apiKey.trim();
  if (trimmedKey.length < 8) {
    return { ok: false, errorMessage: 'API key looks too short.' };
  }
  try {
    await callProviderCompletion({
      provider: params.provider,
      apiKey: trimmedKey,
      model: params.model,
      systemPrompt: 'Respond with OK.',
      userPrompt: 'Ping',
      temperature: 0,
      maxTokens: 8,
      signal: params.signal,
    });
    return { ok: true, errorMessage: null };
  } catch (err) {
    if (isAbortError(err)) {
      return { ok: false, errorMessage: 'Verification cancelled.' };
    }
    return {
      ok: false,
      errorMessage: err instanceof Error ? err.message : 'Verification failed',
    };
  }
}
