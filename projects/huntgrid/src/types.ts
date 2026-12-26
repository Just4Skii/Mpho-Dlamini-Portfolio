export type OpportunityCategory =
  | 'Job'
  | 'Bursary'
  | 'Scholarship'
  | 'Internship'
  | 'Learnership'
  | 'Freelance'
  | 'Graduate Programme';

/**
 * Distinct location & remote eligibility modes.
 * Never conflates "Remote Worldwide" with a country.
 */
export type WorkMode =
  | 'remote-worldwide'
  | 'remote-country'
  | 'remote-region'
  | 'hybrid'
  | 'onsite';

export type ExperienceLevel =
  | 'student-nqf-6-7'
  | 'graduate-entry'
  | 'junior-1-2'
  | 'mid-3-plus'
  | 'senior-lead'
  | 'unknown';

export type ListingStatus =
  | 'new'
  | 'active'
  | 'unverified'
  | 'stale'
  | 'closing-soon'
  | 'expired'
  | 'removed'
  | 'access-unavailable';

export type CurrencyCode =
  | 'ZAR'
  | 'USD'
  | 'GBP'
  | 'EUR'
  | 'CAD'
  | 'AUD';

export type CompensationInterval =
  | 'hourly'
  | 'weekly'
  | 'monthly'
  | 'annual'
  | 'once-off';

export interface CompensationData {
  /** Original un-converted minimum amount from the listing, or null when undisclosed. */
  minAmount: number | null;
  /** Original un-converted maximum amount from the listing, or null when undisclosed. */
  maxAmount: number | null;
  currency: CurrencyCode | null;
  interval: CompensationInterval | null;
  /** Original raw text snippet if supplied by the source (e.g. "$120k - $150k/yr"). */
  rawText: string | null;
  /** True only when the listing explicitly states compensation/stipend/bursary value. */
  isDisclosed: boolean;
}

export interface CurrencyConversion {
  targetCurrency: CurrencyCode;
  minConverted: number | null;
  maxConverted: number | null;
  annualisedOriginalMin: number | null;
  annualisedOriginalMax: number | null;
  annualisedTargetMin: number | null;
  annualisedTargetMax: number | null;
  exchangeRateUsed: number | null;
  rateTimestampIso: string;
  isApproximate: boolean;
  disclaimer: string;
}

export type EvidenceLevel =
  | 'confirmed-vacancy'
  | 'confirmed-employer'
  | 'reported-inferred'
  | 'unknown';

export type TrustTier =
  | 'verified-official'
  | 'employer-ats'
  | 'reputable-board'
  | 'community-unverified'
  | 'caution'
  | 'flagged';

export interface TrustIndicator {
  tier: TrustTier;
  score: number; // 0-100
  signals: string[];
  warnings: string[];
  isSuspicious: boolean;
  requiresManualVerification: boolean;
  /** e.g., social posts or user-submitted URLs without direct ATS/official confirmation */
  isSocialOrUnverifiedSource: boolean;
}

export type SourceAccessStatus =
  | 'live-api'
  | 'live-ats-board'
  | 'awaiting-credentials'
  | 'rss-or-directory'
  | 'user-submitted'
  | 'partnership-required'
  | 'developer-terms-restricted'
  | 'prohibited-scraping'
  | 'api-permission-restricted';

export type SourcePermissionStatus =
  | 'public-api-verified'
  | 'cors-proxy-required'
  | 'rss-feed-verified'
  | 'api-awaiting-key'
  | 'permission-required'
  | 'prohibited-or-restricted'
  | 'research-only';

export interface DiscoveredSourceRecord {
  id: string;
  name: string;
  domain: string;
  countries: Array<CountryCode | 'WORLDWIDE'>;
  categories: OpportunityCategory[];
  accessMethod: string;
  apiOrFeedUrl: string | null;
  portalUrl: string;
  commercialRestrictions: string;
  permissionStatus: SourcePermissionStatus;
  testedHttpStatus: number | null;
  corsBrowserAccessible: boolean;
  discoveredAtIso: string;
  lastCheckedAtIso: string;
  isIntegrated: boolean;
  producingUsableListings: boolean;
  newlyDiscovered: boolean;
  notes: string;
}

export interface SourceHealthAlert {
  sourceId: string;
  sourceName: string;
  severity: 'warning' | 'critical';
  reason: string;
  detectedAtIso: string;
}

export interface SourceScoutReport {
  generatedAtIso: string;
  integratedSourcesCount: number;
  integratedOperationalCount: number;
  newlyDiscoveredSources: DiscoveredSourceRecord[];
  integratedRegistryEntries: SourceRegistryEntry[];
  healthAlerts: SourceHealthAlert[];
  flaggedStoppedWorkingIds: string[];
  recommendedPromotions: DiscoveredSourceRecord[];
}

export type SourceCategory =
  | 'global-remote-api'
  | 'regional-job-api'
  | 'employer-ats'
  | 'aggregator-api'
  | 'funding-portal'
  | 'south-africa-board'
  | 'restricted-platform'
  | 'user-import';

export interface SourceProvenance {
  sourceId: string;
  sourceName: string;
  sourceCategory: SourceCategory;
  accessStatus: SourceAccessStatus;
  /** Canonical listing URL on the source or ATS (never a fabricated homepage). */
  listingUrl: string;
  /** Direct application URL when distinct from listingUrl, else null. */
  directApplyUrl: string | null;
  /** Required attribution string for APIs like Remotive/Jobicy. */
  attributionLabel: string;
  attributionUrl: string;
  fetchedAtIso: string;
  postedAtIso: string | null;
  closingAtIso: string | null;
  rawExternalId: string;
  /** Fingerprint used for cross-source deduplication. */
  dedupeKey: string;
  /** Other sources where the same listing was observed after deduplication. */
  mergedFromSources: Array<{
    sourceId: string;
    sourceName: string;
    listingUrl: string;
  }>;
}

/**
 * Normalised global opportunity schema.
 * Nullable fields MUST remain null when unknown — never fabricated.
 */
export interface Opportunity {
  id: string;
  title: string;
  organization: string;
  organizationLogoUrl: string | null;
  category: OpportunityCategory;

  /** ISO-3166-1 alpha-2 country code (e.g. 'ZA', 'GB', 'DE') or null for Remote Worldwide / unspecified multi-region. */
  countryCode: CountryCode | null;
  /** Human-readable country name or null if worldwide/unspecified. */
  countryName: string | null;
  /** Province / State / Bundesland / County / Region, or null if unknown. */
  region: string | null;
  /** City / Locality, or null if unknown. */
  city: string | null;

  workMode: WorkMode;
  /** Explicit remote geographic restrictions (e.g., ["South Africa", "EMEA"] or ["Worldwide"]). */
  remoteEligibility: string[];

  experienceLevel: ExperienceLevel;
  /** Nullable: true only when explicitly stated in listing/employer docs; false when explicitly excluded; null when unknown. */
  disabilityFriendly: boolean | null;
  /** Nullable: true only when explicitly stated; false when explicitly stated no sponsorship; null when unknown. */
  visaSponsorship: boolean | null;

  compensation: CompensationData;

  /** ISO 8601 date/datetime strings or null when unknown. */
  postedAtIso: string | null;
  closingAtIso: string | null;
  /** Number of days since posted, computed from postedAtIso when available, else null. */
  postedDaysAgo: number | null;

  listingStatus: ListingStatus;
  /** Plain-text sanitised summary/description. */
  description: string;
  /** Extracted bullet highlights (empty if none parsed). */
  highlights: string[];
  requiredSkills: string[];
  qualifications: string[];
  languages: string[];

  provenance: SourceProvenance;
  trust: TrustIndicator;

  /** Populated by freshness evaluation. */
  freshnessNotes: string[];
  /** Populated when a listing is user-imported or requires user check. */
  isUserSubmitted: boolean;
}

/* -------------------------------------------------------------------------- */
/* Country & Regional Config                                                  */
/* -------------------------------------------------------------------------- */

export type CountryCode = 'ZA' | 'GB' | 'US' | 'CA' | 'DE' | 'AU' | 'NL';

export type DivisionType =
  | 'Province'
  | 'Country / Region'
  | 'State'
  | 'Province / Territory'
  | 'Bundesland'
  | 'State / Territory';

export interface QualificationFramework {
  code: string;
  name: string;
  entryLevelNotes: string;
  examples: string[];
}

export interface WorkAuthorisationNote {
  summary: string;
  visaRoutes: string[];
  remoteCrossBorderNote: string;
}

export interface MultilingualQueryTerm {
  languageCode: string;
  languageName: string;
  englishTerm: string;
  localTerms: string[];
}

export interface CountryConfig {
  code: CountryCode;
  name: string;
  nativeName: string;
  flag: string;
  currency: CurrencyCode;
  divisionType: DivisionType;
  divisions: string[];
  majorHubs: string[];
  primaryLanguages: string[];
  timezone: string;
  qualificationFramework: QualificationFramework;
  workAuthorisation: WorkAuthorisationNote;
  multilingualTerms: MultilingualQueryTerm[];
  localComplianceNotes: string[];
}

export interface RemoteEligibilityOption {
  id: 'all' | 'remote-worldwide' | 'remote-country' | 'remote-region' | 'hybrid' | 'onsite';
  label: string;
  description: string;
}

/* -------------------------------------------------------------------------- */
/* Search & Filtering                                                         */
/* -------------------------------------------------------------------------- */

export interface FilterState {
  query: string;
  /** 'All' | CountryCode ('ZA', 'GB', ...) | 'REMOTE_WORLDWIDE' */
  country: 'All' | CountryCode | 'REMOTE_WORLDWIDE';
  region: string;
  category: OpportunityCategory | 'All';
  workMode: WorkMode | 'All';
  experienceLevel: ExperienceLevel | 'All';
  /** When true, only includes listings explicitly marked disabilityFriendly === true. */
  disabilityFriendlyOnly: boolean;
  /** When true, only includes listings explicitly marked visaSponsorship === true. */
  visaSponsorshipOnly: boolean;
  /** When true, excludes expired/removed/access-unavailable listings (default true). */
  hideExpiredAndUnavailable: boolean;
  /** Minimum annualised compensation in user's preferred target currency (0 = no filter, keeps undisclosed when 0). */
  minAnnualCompensationTarget: number;
  targetCurrency: CurrencyCode;
  sourceId: string | 'All';
  sortBy: 'match' | 'newest' | 'closing' | 'compensation';
}

/* -------------------------------------------------------------------------- */
/* Multi-CV & Career Profiles                                                 */
/* -------------------------------------------------------------------------- */

export type CareerProfileKind =
  | 'general'
  | 'graduate-bursary'
  | 'support-ops'
  | 'healthcare'
  | 'finance-business'
  | 'hospitality-retail'
  | 'trades-logistics'
  | 'education-public'
  | 'it-dev'
  | 'custom';

/**
 * Strictly private user preference — never shared in external payloads without explicit user intent.
 */
export interface DisabilityPreference {
  enabled: boolean;
  preferInclusiveEmployers: boolean;
  accommodationNote: string;
}

export interface ExtractedCvReview {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  fileType: 'pdf' | 'docx' | 'txt' | 'md' | 'image' | 'unknown';
  extractedAtIso: string;
  rawText: string;
  suggestedTitle: string;
  suggestedSkills: string[];
  suggestedQualifications: string[];
  suggestedLanguages: string[];
  suggestedSummary: string;
  warnings: string[];
  /** Explicit user review gate: extracted fields are NOT applied to active profile until approved. */
  approved: boolean;
  status: 'ready-for-review' | 'approved' | 'rejected' | 'error';
  errorMessage: string | null;
}

export interface CareerProfile {
  id: string;
  label: string; // e.g., "Software / .NET & React", "IT Support", "Graduate / Bursary"
  kind: CareerProfileKind;
  fullName: string;
  email: string;
  phone: string;
  countryCode: CountryCode;
  region: string;
  city: string;
  targetCountries: Array<CountryCode | 'REMOTE_WORLDWIDE'>;
  targetWorkModes: WorkMode[];
  qualification: string;
  nqfOrFrameworkLevel: string;
  experienceLevel: ExperienceLevel;
  skills: string[];
  languages: string[];
  targetRoles: string[];
  portfolioUrl: string;
  /** Strictly private disability inclusion preference. */
  disabilityPreference: DisabilityPreference;
  cvFileName: string;
  cvText: string;
  updatedAtIso: string;
}

export interface SavedSearch {
  id: string;
  name: string;
  filters: FilterState;
  createdAtIso: string;
  lastRunAtIso: string | null;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  country: FilterState['country'];
  resultCount: number;
  timestampIso: string;
}

/* -------------------------------------------------------------------------- */
/* Application Tracker (11 Statuses) & Feedback                               */
/* -------------------------------------------------------------------------- */

export type ApplicationStatus =
  | 'interested'
  | 'saved'
  | 'preparing'
  | 'ready-to-apply'
  | 'applied'
  | 'assessment'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'withdrawn'
  | 'expired';

export interface TrackedApplication {
  opportunityId: string;
  /** Snapshot metadata so tracker persists even if live API listing ages out. */
  opportunitySnapshot: {
    title: string;
    organization: string;
    listingUrl: string;
    category: OpportunityCategory;
    countryName: string | null;
    closingAtIso: string | null;
    sourceName: string;
  };
  status: ApplicationStatus;
  profileId: string | null;
  cvFileName: string | null;
  notes: string;
  followUpDateIso: string | null;
  tailoredCoverNote: string;
  /** Must be explicitly reviewed/approved by the user; HuntGrid never auto-submits. */
  coverNoteApproved: boolean;
  appliedAtIso: string | null;
  updatedAtIso: string;
}

export type DailyHuntFeedbackAction =
  | 'interested'
  | 'not-relevant'
  | 'saved'
  | 'applied'
  | 'suspicious'
  | 'expired';

export interface DailyHuntFeedback {
  opportunityId: string;
  action: DailyHuntFeedbackAction;
  reason?: string;
  timestampIso: string;
}

/* -------------------------------------------------------------------------- */
/* AI Control Centre & BYOK                                                   */
/* -------------------------------------------------------------------------- */

export type ByokProvider = 'gemini' | 'openai' | 'openrouter';

export type AiKeyStorageMode = 'session-only' | 'persistent-local-opt-in';

export type AiAgentRole =
  | 'search-intent'
  | 'query-expansion'
  | 'cv-matching'
  | 'application-intelligence'
  | 'cover-letter';

export interface ByokProviderKey {
  provider: ByokProvider;
  apiKey: string;
  storageMode: AiKeyStorageMode;
  verifiedAtIso: string | null;
}

export interface AiModelAssignment {
  role: AiAgentRole;
  provider: ByokProvider;
  model: string;
  enabled: boolean;
}

export interface AiBudgetConfig {
  maxCallsPerSession: number;
  maxEstimatedTokensPerSession: number;
  callsUsedThisSession: number;
  estimatedTokensUsedThisSession: number;
  allowFallbackToLocalDeterministic: boolean;
  /** Never silently switch to another paid model; ask/notify explicitly. */
  notifyOnFallback: boolean;
}

export interface AiUsageRecord {
  id: string;
  timestampIso: string;
  role: AiAgentRole;
  provider: ByokProvider | 'local-deterministic';
  model: string;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  durationMs: number;
  status: 'success' | 'fallback' | 'budget-blocked' | 'cancelled' | 'error';
  message?: string;
}

export interface AiControlCenterState {
  keys: Record<ByokProvider, ByokProviderKey>;
  assignments: Record<AiAgentRole, AiModelAssignment>;
  budget: AiBudgetConfig;
  usageLog: AiUsageRecord[];
}

/** Legacy-compatible flat BYOK config view for simple calls. */
export interface ByokConfig {
  provider: ByokProvider;
  apiKey: string;
  model: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestampIso: string;
  matchedIds?: string[];
  appliedFilters?: Partial<FilterState>;
  mode?: 'live-byok' | 'local-deterministic';
  modelUsed?: string;
  warnings?: string[];
}

/* -------------------------------------------------------------------------- */
/* Source Registry & Live Feed Status                                         */
/* -------------------------------------------------------------------------- */

export interface SourceRegistryEntry {
  id: string;
  name: string;
  category: SourceCategory;
  accessStatus: SourceAccessStatus;
  countriesSupported: Array<CountryCode | 'WORLDWIDE'>;
  endpointUrl: string | null;
  docsOrTermsUrl: string;
  requiresCredentials: boolean;
  corsBrowserAccessible: boolean;
  attributionRequired: boolean;
  attributionText: string | null;
  complianceNote: string;
  supportsDirectSearchUrlBuilder: boolean;
}

export interface SourceHealthRecord {
  sourceId: string;
  sourceName: string;
  accessStatus: SourceAccessStatus;
  status: 'ok' | 'degraded' | 'failed' | 'awaiting-credentials' | 'restricted-link-only' | 'skipped';
  itemCount: number;
  fetchedAtIso: string | null;
  latencyMs: number | null;
  errorMessage: string | null;
  searchUrl?: string | null;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  httpStatus?: number | null;
  returnedListingCount?: number;
  usableListingCount?: number;
  cacheAgeSeconds?: number | null;
  failureReason?: string | null;
  nextRetryAt?: string | null;
  fromCache?: boolean;
}

export interface AdapterFetchResult {
  sourceId: string;
  opportunities: Opportunity[];
  health: SourceHealthRecord;
}

export interface UserSubmittedOpportunityInput {
  title: string;
  organization: string;
  listingUrl: string;
  category: OpportunityCategory;
  countryCode: CountryCode | null;
  region: string | null;
  city: string | null;
  workMode: WorkMode;
  closingAtIso: string | null;
  description: string;
  sourceNote: string;
}

/* -------------------------------------------------------------------------- */
/* Application Intelligence & Evidence Tiers                                  */
/* -------------------------------------------------------------------------- */

export type AtsVendor =
  | 'Workday'
  | 'Greenhouse'
  | 'Lever'
  | 'Ashby'
  | 'Taleo'
  | 'SmartRecruiters'
  | 'iCIMS'
  | 'Workable'
  | 'MCIDirectHire'
  | 'Pulse'
  | 'BambooHR'
  | 'DirectEmployerPortal'
  | 'JobBoardRedirect'
  | 'Unknown';

export interface AtsDetectionResult {
  vendor: AtsVendor;
  evidenceLevel: EvidenceLevel;
  confidenceNote: string;
  matchedHost: string | null;
  /** Known typical flow ONLY as reported/inferred pattern — never presented as confirmed vacancy stages unless observed. */
  typicalStepsHint: string[];
}

export interface EvidenceItem {
  label: string;
  detail: string;
  evidenceLevel: EvidenceLevel;
  sourceUrl: string | null;
}

export interface PrepChecklistItem {
  id: string;
  label: string;
  required: boolean;
  evidenceLevel: EvidenceLevel;
  note: string;
}

export interface ApplicationIntelligenceReport {
  opportunityId: string;
  generatedAtIso: string;
  ats: AtsDetectionResult;
  /** Confirmed facts directly observed on the listing / ATS URL. */
  confirmedFacts: EvidenceItem[];
  /** Employer-level or reported patterns clearly distinguished from vacancy-specific facts. */
  reportedPatterns: EvidenceItem[];
  /** Explicitly lists what HuntGrid could NOT verify (stages, response SLAs, visa, salary, etc.). */
  unknowns: string[];
  documentChecklist: PrepChecklistItem[];
  complianceAndSafetyNotes: string[];
  usedAiSynthesis: boolean;
}

/* -------------------------------------------------------------------------- */
/* Swarm Agents, Matching, Deduplication, Freshness, Legitimacy, Daily Hunt   */
/* -------------------------------------------------------------------------- */

export type SwarmAgentId =
  | 'source-scout'
  | 'orchestrator'
  | 'source-scanner'
  | 'normalizer'
  | 'deduplicator'
  | 'freshness-auditor'
  | 'legitimacy-guard'
  | 'cv-matcher'
  | 'ats-intelligence'
  | 'daily-hunt-curator'
  | 'cover-note-drafter';

export interface MatchDimension {
  name: 'skills' | 'qualification' | 'location-remote' | 'work-auth' | 'experience' | 'inclusivity';
  label: string;
  score: number; // 0-100
  weight: number;
  status: 'strong' | 'partial' | 'neutral-unknown' | 'mismatch';
  explanation: string;
}

export interface MatchExplanation {
  opportunityId: string;
  overallScore: number; // 0-100
  matchedSkills: string[];
  missingOrUnlistedSkills: string[];
  dimensions: MatchDimension[];
  reasons: string[];
  /** Missing fields on the listing (e.g. undisclosed salary/visa) never act as hidden disqualifiers. */
  neutralUnknownFields: string[];
  profileIdUsed: string;
}

export interface FreshnessAssessment {
  opportunityId: string;
  status: ListingStatus;
  daysSincePosted: number | null;
  daysUntilClosing: number | null;
  notes: string[];
  shouldSuppressFromDailyHunt: boolean;
}

export interface DeduplicationStats {
  inputCount: number;
  uniqueCount: number;
  duplicatesMerged: number;
  duplicateGroups: Array<{
    canonicalId: string;
    mergedIds: string[];
    reason: string;
  }>;
}

export type DailyHuntScheduleMode = 'foreground-manual' | 'foreground-session-timer' | 'server-scheduled-unavailable';

export interface DailyHuntStageLog {
  stageNumber: number; // 1..10
  stageName: string;
  agentId: SwarmAgentId;
  status: 'completed' | 'degraded' | 'skipped' | 'failed';
  durationMs: number;
  summary: string;
}

export interface DailyHuntConfig {
  enabled: boolean;
  paused: boolean;
  /** Default 20 curated items in briefing; overflow remains discoverable in Search. */
  briefingCap: number;
  /** Top N (default 5) receive automatic deep Application Intelligence reports. */
  deepIntelligenceTopN: number;
  timezone: string; // e.g. 'Africa/Johannesburg'
  preferredLocalTime: string; // e.g. '07:00'
  scheduleMode: DailyHuntScheduleMode;
  targetCountries: Array<CountryCode | 'REMOTE_WORLDWIDE'>;
  queryTerms: string[];
}

export interface DailyHuntBriefingItem {
  opportunity: Opportunity;
  match: MatchExplanation;
  intelligence: ApplicationIntelligenceReport | null;
  rank: number;
}

export interface DailyHuntRun {
  runId: string;
  /** YYYY-MM-DD in user's configured timezone — enforces 1x/day idempotency. */
  localDateKey: string;
  timezone: string;
  startedAtIso: string;
  completedAtIso: string;
  mode: DailyHuntScheduleMode;
  wasCachedForToday: boolean;
  totalScannedRaw: number;
  uniqueAfterDedupe: number;
  filteredExpiredOrRemoved: number;
  curatedBriefingCount: number;
  overflowSearchCount: number;
  deepIntelligenceGeneratedCount: number;
  stages: DailyHuntStageLog[];
  sourceHealth: SourceHealthRecord[];
  sourceScoutReport?: SourceScoutReport | null;
  curatedItems: DailyHuntBriefingItem[];
  /** Overflow opportunities beyond the top-20 briefing cap remain discoverable in Search. */
  overflowOpportunities: Opportunity[];
  errors: string[];
}

export interface UserPreferences {
  targetCurrency: CurrencyCode;
  activeProfileId: string;
  dailyHunt: DailyHuntConfig;
  notifications: {
    inAppMorningBriefing: boolean;
    closingSoonReminders: boolean;
    browserNotificationsOptIn: boolean;
  };
  analyticsAggregateOnly: boolean;
}
