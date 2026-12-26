/**
 * HuntGrid AI Engine Facade
 *
 * Clean, paywall-free migration facade delegating all multi-provider BYOK tasks
 * (Gemini, OpenAI, OpenRouter), budget enforcement, AbortController cancellation,
 * and deterministic fallbacks through `src/services/byokRouter.ts`.
 */

import type {
  AiControlCenterState,
  ByokConfig,
  CareerProfile,
  FilterState,
  Opportunity,
} from '../types';
import {
  extractDeterministicFilters,
  runCoverLetterTask,
  runCvMatchExplanationTask,
  runSearchIntentTask,
  type AiTaskResult,
} from './byokRouter';
import { loadAiControlCenterState } from './storage';

export interface MatchBreakdown {
  score: number;
  matchedSkills: string[];
  reasons: string[];
  neutralUnknownFields: string[];
}

export function computeMatchScore(
  opp: Opportunity,
  profile: CareerProfile
): MatchBreakdown {
  const userSkillsLower = new Set(profile.skills.map((s) => s.toLowerCase()));
  const cvLower = `${profile.cvText} ${profile.qualification}`.toLowerCase();

  const matchedSkills: string[] = [];
  for (const req of opp.requiredSkills) {
    const reqLower = req.toLowerCase();
    if (
      userSkillsLower.has(reqLower) ||
      Array.from(userSkillsLower).some((u) => u.includes(reqLower) || reqLower.includes(u)) ||
      cvLower.includes(reqLower)
    ) {
      matchedSkills.push(req);
    }
  }

  const skillRatio =
    opp.requiredSkills.length > 0 ? matchedSkills.length / opp.requiredSkills.length : 0.5;

  let score = 45 + Math.round(skillRatio * 37);
  const reasons: string[] = [];
  const neutralUnknownFields: string[] = [];

  if (matchedSkills.length > 0) {
    reasons.push(`Matches ${matchedSkills.slice(0, 4).join(', ')}`);
  }

  if (profile.disabilityPreference.enabled && opp.disabilityFriendly === true) {
    score += 8;
    reasons.push('Explicitly states disability-inclusive eligibility');
  }

  const isRemoteGlobal = opp.workMode === 'remote-worldwide';
  const matchesTargetCountry =
    opp.countryCode !== null && profile.targetCountries.includes(opp.countryCode);
  const sameHomeCountry = opp.countryCode === profile.countryCode;

  if (isRemoteGlobal) {
    score += 5;
    reasons.push('Remote worldwide eligibility');
  } else if (sameHomeCountry || matchesTargetCountry) {
    score += 5;
    if (opp.city && profile.city && opp.city.toLowerCase().includes(profile.city.split(',')[0].trim().toLowerCase())) {
      score += 3;
      reasons.push(`Located in ${opp.city}`);
    } else if (opp.countryName) {
      reasons.push(`Matches target location (${opp.countryName})`);
    }
  }

  if (opp.visaSponsorship === true && opp.countryCode !== profile.countryCode) {
    score += 4;
    reasons.push('Visa sponsorship stated in listing');
  }

  // Missing listing metadata is treated neutrally — never a hidden penalty.
  if (opp.visaSponsorship === null) neutralUnknownFields.push('visaSponsorship');
  if (opp.disabilityFriendly === null) neutralUnknownFields.push('disabilityFriendly');
  if (!opp.compensation.isDisclosed) neutralUnknownFields.push('compensation');

  return {
    score: Math.min(99, Math.max(40, score)),
    matchedSkills,
    reasons,
    neutralUnknownFields,
  };
}

export function extractSmartFiltersFromPrompt(prompt: string): Partial<FilterState> {
  return extractDeterministicFilters(prompt);
}

export function mergeFlatByokIntoState(
  byok?: ByokConfig,
  baseState?: AiControlCenterState
): AiControlCenterState {
  const state = baseState ?? loadAiControlCenterState();
  if (!byok || !byok.apiKey.trim()) return state;

  return {
    ...state,
    keys: {
      ...state.keys,
      [byok.provider]: {
        ...state.keys[byok.provider],
        provider: byok.provider,
        apiKey: byok.apiKey.trim(),
      },
    },
    assignments: {
      'search-intent': {
        role: 'search-intent',
        provider: byok.provider,
        model: byok.model || state.assignments['search-intent'].model,
        enabled: true,
      },
      'query-expansion': {
        role: 'query-expansion',
        provider: byok.provider,
        model: byok.model || state.assignments['query-expansion'].model,
        enabled: true,
      },
      'cv-matching': {
        role: 'cv-matching',
        provider: byok.provider,
        model: byok.model || state.assignments['cv-matching'].model,
        enabled: true,
      },
      'application-intelligence': {
        role: 'application-intelligence',
        provider: byok.provider,
        model: byok.model || state.assignments['application-intelligence'].model,
        enabled: true,
      },
      'cover-letter': {
        role: 'cover-letter',
        provider: byok.provider,
        model: byok.model || state.assignments['cover-letter'].model,
        enabled: true,
      },
    },
  };
}

export async function runByokScavengerQuery(params: {
  prompt: string;
  profile: CareerProfile;
  opportunities: Opportunity[];
  byok?: ByokConfig;
  aiState?: AiControlCenterState;
  signal?: AbortSignal;
  onAiStateChange?: (next: AiControlCenterState) => void;
}): Promise<{
  reply: string;
  matchedIds: string[];
  appliedFilters: Partial<FilterState>;
  mode: 'live-byok' | 'local-deterministic';
  modelUsed: string;
  warnings: string[];
  aborted: boolean;
}> {
  const effectiveState = mergeFlatByokIntoState(params.byok, params.aiState);

  const intentRes = await runSearchIntentTask({
    prompt: params.prompt,
    state: effectiveState,
    signal: params.signal,
    onStateChange: params.onAiStateChange,
  });

  const appliedFilters = intentRes.data.appliedFilters;
  const warnings: string[] = [];
  if (intentRes.notification) warnings.push(intentRes.notification);

  const scored = params.opportunities
    .filter((o) => {
      if (appliedFilters.country && appliedFilters.country !== 'All') {
        if (appliedFilters.country === 'REMOTE_WORLDWIDE') {
          if (o.workMode !== 'remote-worldwide') return false;
        } else if (o.countryCode !== appliedFilters.country) {
          return false;
        }
      }
      if (appliedFilters.category && appliedFilters.category !== 'All' && o.category !== appliedFilters.category) {
        return false;
      }
      if (appliedFilters.workMode && appliedFilters.workMode !== 'All' && o.workMode !== appliedFilters.workMode) {
        return false;
      }
      if (appliedFilters.disabilityFriendlyOnly && o.disabilityFriendly !== true) {
        return false;
      }
      if (appliedFilters.visaSponsorshipOnly && o.visaSponsorship !== true) {
        return false;
      }
      return true;
    })
    .map((o) => ({ opp: o, match: computeMatchScore(o, params.profile) }))
    .sort((a, b) => b.match.score - a.match.score);

  const top = scored.slice(0, 5);
  const matchedIds = top.map((t) => t.opp.id);

  if (top.length === 0) {
    return {
      reply:
        'No active listings matched all extracted filters. Try broadening the country, work mode, or category filter chips.',
      matchedIds: [],
      appliedFilters,
      mode: intentRes.mode,
      modelUsed: intentRes.modelUsed,
      warnings,
      aborted: intentRes.aborted,
    };
  }

  // If live BYOK succeeded on intent and wasn't aborted, provide a grounded match explanation for the #1 pick
  if (intentRes.mode === 'live-byok' && !intentRes.aborted) {
    const topItem = top[0];
    const explainRes = await runCvMatchExplanationTask({
      opportunity: topItem.opp,
      profile: params.profile,
      match: {
        opportunityId: topItem.opp.id,
        overallScore: topItem.match.score,
        matchedSkills: topItem.match.matchedSkills,
        missingOrUnlistedSkills: topItem.opp.requiredSkills.filter(
          (s) => !topItem.match.matchedSkills.includes(s)
        ),
        dimensions: [],
        reasons: topItem.match.reasons,
        neutralUnknownFields: topItem.match.neutralUnknownFields,
        profileIdUsed: params.profile.id,
      },
      state: intentRes.updatedState,
      signal: params.signal,
      onStateChange: params.onAiStateChange,
    });
    if (explainRes.notification) warnings.push(explainRes.notification);
    const listLines = top
      .map(
        (t, idx) =>
          `${idx + 1}. ${t.opp.title} (${t.opp.organization}) — ${t.match.score}% match · ${
            t.opp.countryName ?? 'Remote Worldwide'
          } · ${t.opp.compensation.rawText ?? 'Compensation undisclosed'}`
      )
      .join('\n');

    return {
      reply: `${explainRes.data}\n\nTop matches:\n${listLines}`,
      matchedIds,
      appliedFilters,
      mode: explainRes.mode,
      modelUsed: explainRes.modelUsed,
      warnings,
      aborted: explainRes.aborted,
    };
  }

  const lines = top.map(
    (t, i) =>
      `${i + 1}. ${t.opp.title} (${t.opp.organization}) — ${t.match.score}% match · ${
        t.opp.countryName ?? 'Remote Worldwide'
      } · ${t.opp.compensation.rawText ?? 'Compensation undisclosed'}`
  );

  return {
    reply: `Matched ${top.length} opportunities locally against "${params.profile.label}":\n\n${lines.join(
      '\n'
    )}\n\nOpen any listing to inspect Application Intelligence evidence tiers or generate a human-approved cover note.`,
    matchedIds,
    appliedFilters,
    mode: intentRes.mode,
    modelUsed: intentRes.modelUsed,
    warnings,
    aborted: intentRes.aborted,
  };
}

export async function generateTailoredCoverNoteResult(params: {
  opportunity: Opportunity;
  profile: CareerProfile;
  byok?: ByokConfig;
  aiState?: AiControlCenterState;
  signal?: AbortSignal;
  onAiStateChange?: (next: AiControlCenterState) => void;
}): Promise<AiTaskResult<string>> {
  const effectiveState = mergeFlatByokIntoState(params.byok, params.aiState);
  const match = computeMatchScore(params.opportunity, params.profile);

  return runCoverLetterTask({
    opportunity: params.opportunity,
    profile: params.profile,
    match: {
      opportunityId: params.opportunity.id,
      overallScore: match.score,
      matchedSkills: match.matchedSkills,
      missingOrUnlistedSkills: params.opportunity.requiredSkills.filter(
        (s) => !match.matchedSkills.includes(s)
      ),
      dimensions: [],
      reasons: match.reasons,
      neutralUnknownFields: match.neutralUnknownFields,
      profileIdUsed: params.profile.id,
    },
    state: effectiveState,
    signal: params.signal,
    onStateChange: params.onAiStateChange,
  });
}

export async function generateTailoredPitch(params: {
  opportunity: Opportunity;
  profile: CareerProfile;
  byok?: ByokConfig;
  aiState?: AiControlCenterState;
  signal?: AbortSignal;
  onAiStateChange?: (next: AiControlCenterState) => void;
}): Promise<string> {
  const result = await generateTailoredCoverNoteResult(params);
  return result.data;
}
