import type {
  ApplicationIntelligenceReport,
  AtsDetectionResult,
  CareerProfile,
  CountryCode,
  DeduplicationStats,
  ExperienceLevel,
  FreshnessAssessment,
  MatchExplanation,
  Opportunity,
  OpportunityCategory,
  TrustIndicator,
  WorkMode,
} from '../types';

export function decodeHtmlEntities(input: string): string;
export function stripHtmlToText(html: string | null | undefined): string;
export function extractHighlightsFromText(plainText: string, maxItems?: number): string[];

export interface DetectedLocation {
  countryCode: CountryCode | null;
  countryName: string | null;
  region: string | null;
  city: string | null;
  isWorldwideSignal: boolean;
  detectedCountries: CountryCode[];
}

export interface NormalizedLocationAndWorkMode {
  countryCode: CountryCode | null;
  countryName: string | null;
  region: string | null;
  city: string | null;
  workMode: WorkMode;
  remoteEligibility: string[];
}

export function detectLocationFromText(rawLocation: string | null | undefined): DetectedLocation;
export function normalizeLocationAndWorkMode(params: {
  rawLocation: string | null | undefined;
  isRemoteFlag?: boolean | null;
  workplaceTypeHint?: string | null;
  description?: string;
  title?: string;
  locationRestrictions?: string[];
}): NormalizedLocationAndWorkMode;

export function inferCategoryFromSignals(
  title: string,
  tags?: string[],
  employmentType?: string | null
): OpportunityCategory;
export function inferExperienceLevelFromSignals(
  title: string,
  description: string,
  explicitLevel?: string | null
): ExperienceLevel;
export function extractSkillsFromSignals(
  title: string,
  description: string,
  tags?: string[]
): string[];
export function extractQualificationsFromText(text: string): string[];
export function extractLanguagesFromText(text: string): string[];
export function detectDisabilityMention(text: string): boolean | null;
export function detectVisaSponsorshipMention(text: string): boolean | null;
export function computeDaysAgo(postedAtIso: string | null, now?: Date): number | null;
export function safeIsoDate(input: string | number | null | undefined): string | null;
export function buildDedupeKey(
  organization: string,
  title: string,
  countryCode: CountryCode | null
): string;
export function expandMultilingualQueryTerms(
  query: string,
  targetCountries?: Array<CountryCode | 'REMOTE_WORLDWIDE'>
): string[];

export function deduplicateOpportunities(opportunities: Opportunity[]): {
  opportunities: Opportunity[];
  stats: DeduplicationStats;
};

export interface FreshnessThresholds {
  newWindowDays: number;
  closingSoonWindowDays: number;
  staleWindowDays: number;
}

export const DEFAULT_FRESHNESS_THRESHOLDS: FreshnessThresholds;
export function evaluateOpportunityFreshness(
  opp: Opportunity,
  now?: Date,
  thresholds?: FreshnessThresholds
): FreshnessAssessment;
export function applyFreshnessAudit(
  opportunities: Opportunity[],
  now?: Date,
  thresholds?: FreshnessThresholds
): {
  opportunities: Opportunity[];
  assessments: FreshnessAssessment[];
};

export function evaluateLegitimacy(opp: Opportunity): TrustIndicator;
export function applyLegitimacyAudit(opportunities: Opportunity[]): Opportunity[];

export function computeExplainableMatch(
  opp: Opportunity,
  profile: CareerProfile
): MatchExplanation;

export function detectAtsFromUrl(url: string | null | undefined): AtsDetectionResult;
export function buildApplicationIntelligence(
  opp: Opportunity,
  profile: CareerProfile,
  options?: { usedAiSynthesis?: boolean; extraAiNotes?: string[] }
): ApplicationIntelligenceReport;
