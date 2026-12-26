import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import {
  AlertTriangle,
  Award,
  Bookmark,
  Briefcase,
  Globe,
  GraduationCap,
  Laptop,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { FilterSidebar } from './components/FilterSidebar';
import { OpportunityCard } from './components/OpportunityCard';
import { WildernessCanopyBackdrop } from './components/WildernessCanopyBackdrop';

const AccountSyncModal = lazy(() =>
  import('./components/AccountSyncModal').then((m) => ({
    default: m.AccountSyncModal,
  }))
);
const AiControlCentreView = lazy(() =>
  import('./components/AiControlCentreView').then((m) => ({
    default: m.AiControlCentreView,
  }))
);
const AiScavengerView = lazy(() =>
  import('./components/AiScavengerView').then((m) => ({
    default: m.AiScavengerView,
  }))
);
const ByokModal = lazy(() =>
  import('./components/ByokModal').then((m) => ({ default: m.ByokModal }))
);
const CvVaultView = lazy(() =>
  import('./components/CvVaultView').then((m) => ({ default: m.CvVaultView }))
);
const DailyHuntView = lazy(() =>
  import('./components/DailyHuntView').then((m) => ({ default: m.DailyHuntView }))
);
const OpportunityModal = lazy(() =>
  import('./components/OpportunityModal').then((m) => ({
    default: m.OpportunityModal,
  }))
);
const SourceRegistryView = lazy(() =>
  import('./components/SourceRegistryView').then((m) => ({
    default: m.SourceRegistryView,
  }))
);
const TrackerView = lazy(() =>
  import('./components/TrackerView').then((m) => ({ default: m.TrackerView }))
);
import {
  SERVER_PROXIED_SOURCE_IDS,
  deleteBackendVaultKey,
  fetchBackendDailyHuntStatus,
  fetchBackendSourcesHealth,
  fetchBackendVaultKeys,
  fetchServerProxiedSources,
  isSupabaseEdgeProxyConfigured,
  probeBackendHealth,
  saveBackendVaultKey,
  syncBackendDailyHuntSchedule,
  triggerBackendDailyHuntRun,
  type BackendDailyHuntStatus,
  type BackendHealthPayload,
  type BackendVaultKeySummary,
} from './components/backendClient';
import { EmptyState, Sheet } from './components/ui/EditorialPrimitives';
import {
  NavigationShell,
  type HuntGridNavRoute,
} from './components/ui/NavigationShell';
import { ProfileSwitcherPopover } from './components/ui/ProfileSwitcherPopover';
import { isCareerProfileConfigured } from './utils/profileHelpers';

const LandingView = lazy(() =>
  import('./components/LandingView').then((m) => ({ default: m.LandingView }))
);
import { COUNTRIES } from './config/countries';
import {
  DEFAULT_FILTER_STATE,
  createBlankCareerProfile,
} from './data/demoFixtures';
import {
  fetchAdzunaJobs,
  fetchAllLiveSources,
  fetchRemotiveJobs,
} from './integrations/jobs';
import { SOURCE_REGISTRY } from './integrations/source-registry/registry';
import { refreshLiveExchangeRates } from './services/currency';
import {
  clearAiProviderKey,
  deleteCareerProfile,
  deleteSavedSearch,
  deleteUserSubmittedOpportunity,
  exportAllUserDataJson,
  loadAdzunaCredentials,
  loadAiControlCenterState,
  loadCareerProfiles,
  loadDailyHuntFeedback,
  loadDailyHuntRuns,
  loadSavedSearches,
  loadTrackedApplications,
  loadUserPreferences,
  loadUserSubmittedOpportunities,
  migrateLegacyStorageIfNeeded,
  recordSearchHistory,
  removeTrackedApplication,
  saveAdzunaCredentials,
  saveAiControlCenterState,
  saveCareerProfiles,
  saveDailyHuntFeedback,
  saveDailyHuntRun,
  saveSavedSearch,
  saveUserPreferences,
  saveUserSubmittedOpportunity,
  upsertCareerProfile,
  upsertTrackedApplication,
  wipeAllUserData,
  type AdzunaCredentials,
} from './services/storage';
import {
  attachOnlineSyncListener,
  loadAuthSession,
  type AuthSession,
} from './services/syncClient';
import { deduplicateOpportunities } from './swarm/deduplication';
import { applyFreshnessAudit } from './swarm/freshness';
import { applyLegitimacyAudit } from './swarm/legitimacy';
import { computeExplainableMatch } from './swarm/matching';
import {
  HuntGridSwarmOrchestrator,
  filterAndRankOpportunities,
  getLocalDateKey,
} from './swarm/orchestrator';
import type {
  AiControlCenterState,
  ByokProvider,
  CareerProfile,
  CareerProfileKind,
  CountryCode,
  CurrencyCode,
  DailyHuntConfig,
  DailyHuntFeedback,
  DailyHuntFeedbackAction,
  DailyHuntRun,
  ExperienceLevel,
  FilterState,
  Opportunity,
  OpportunityCategory,
  SavedSearch,
  SourceHealthRecord,
  TrackedApplication,
  UserPreferences,
  WorkMode,
} from './types';

type QuickLensId =
  | 'all'
  | 'jobs'
  | 'remote'
  | 'internships-grads'
  | 'bursaries-scholarships'
  | 'freelance';

const VALID_ROUTES: HuntGridNavRoute[] = [
  'discover',
  'about',
  'daily-hunt',
  'scavenger',
  'tracker',
  'vault',
  'sources',
  'ai-control',
];

function parseStateFromUrl(
  baseCurrency: CurrencyCode
): { route: HuntGridNavRoute; filters: FilterState } {
  if (typeof window === 'undefined') {
    return {
      route: 'discover',
      filters: { ...DEFAULT_FILTER_STATE, targetCurrency: baseCurrency },
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawView = params.get('view') as HuntGridNavRoute | null;
  const route: HuntGridNavRoute =
    rawView && VALID_ROUTES.includes(rawView) ? rawView : 'discover';

  const rawCountry = params.get('country');
  const validCountries = new Set<string>([
    'All',
    'REMOTE_WORLDWIDE',
    ...COUNTRIES.map((c) => c.code),
  ]);
  const country: FilterState['country'] =
    rawCountry && validCountries.has(rawCountry)
      ? (rawCountry as FilterState['country'])
      : 'All';

  const rawCategory = params.get('type') as OpportunityCategory | 'All' | null;
  const rawWorkMode = params.get('remote') as WorkMode | 'All' | null;
  const rawLevel = params.get('level') as ExperienceLevel | 'All' | null;
  const rawSort = params.get('sort') as FilterState['sortBy'] | null;
  const rawCurrency = params.get('currency') as CurrencyCode | null;

  return {
    route,
    filters: {
      ...DEFAULT_FILTER_STATE,
      query: params.get('q') ?? '',
      country,
      region: params.get('region') ?? 'All',
      category: rawCategory || 'All',
      workMode: rawWorkMode || 'All',
      experienceLevel: rawLevel || 'All',
      disabilityFriendlyOnly: params.get('disability') === '1',
      visaSponsorshipOnly: params.get('visa') === '1',
      sortBy:
        rawSort && ['match', 'newest', 'closing', 'compensation'].includes(rawSort)
          ? rawSort
          : 'match',
      targetCurrency:
        rawCurrency && ['ZAR', 'USD', 'GBP', 'EUR', 'CAD', 'AUD'].includes(rawCurrency)
          ? rawCurrency
          : baseCurrency,
    },
  };
}

function buildSearchStringFromState(
  route: HuntGridNavRoute,
  filters: FilterState
): string {
  const params = new URLSearchParams();
  if (route !== 'discover') params.set('view', route);
  if (filters.query.trim()) params.set('q', filters.query.trim());
  if (filters.country !== 'All') params.set('country', filters.country);
  if (filters.region !== 'All' && filters.region.trim()) {
    params.set('region', filters.region);
  }
  if (filters.category !== 'All') params.set('type', filters.category);
  if (filters.workMode !== 'All') params.set('remote', filters.workMode);
  if (filters.experienceLevel !== 'All') params.set('level', filters.experienceLevel);
  if (filters.disabilityFriendlyOnly) params.set('disability', '1');
  if (filters.visaSponsorshipOnly) params.set('visa', '1');
  if (filters.sortBy !== 'match') params.set('sort', filters.sortBy);
  if (filters.targetCurrency !== 'ZAR') params.set('currency', filters.targetCurrency);

  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function inferQuickLens(filters: FilterState): QuickLensId {
  if (filters.workMode.startsWith('remote') && filters.category === 'All') {
    return 'remote';
  }
  if (filters.category === 'Job') return 'jobs';
  if (
    filters.category === 'Internship' ||
    filters.category === 'Graduate Programme' ||
    filters.category === 'Learnership'
  ) {
    return 'internships-grads';
  }
  if (filters.category === 'Bursary' || filters.category === 'Scholarship') {
    return 'bursaries-scholarships';
  }
  if (filters.category === 'Freelance') return 'freelance';
  return 'all';
}

function countActiveAdvancedFilters(filters: FilterState): number {
  let count = 0;
  if (filters.category !== 'All') count += 1;
  if (filters.region !== 'All') count += 1;
  if (filters.workMode !== 'All') count += 1;
  if (filters.experienceLevel !== 'All') count += 1;
  if (filters.sourceId !== 'All') count += 1;
  if (filters.minAnnualCompensationTarget > 0) count += 1;
  if (filters.disabilityFriendlyOnly) count += 1;
  if (filters.visaSponsorshipOnly) count += 1;
  return count;
}

export function App() {
  const [initializedStorage] = useState(() => {
    migrateLegacyStorageIfNeeded();
    return true;
  });
  void initializedStorage;

  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadUserPreferences()
  );
  const initialUrlState = useMemo(
    () => parseStateFromUrl(preferences.targetCurrency),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [activeRoute, setActiveRoute] = useState<HuntGridNavRoute>(
    initialUrlState.route
  );
  const [filters, setFilters] = useState<FilterState>(initialUrlState.filters);
  const [lensMode, setLensMode] = useState<QuickLensId>(() =>
    inferQuickLens(initialUrlState.filters)
  );

  const [profiles, setProfiles] = useState<CareerProfile[]>(() =>
    loadCareerProfiles()
  );
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>(() =>
    loadSavedSearches()
  );
  const [tracked, setTracked] = useState<Record<string, TrackedApplication>>(() =>
    loadTrackedApplications()
  );
  const [aiState, setAiState] = useState<AiControlCenterState>(() =>
    loadAiControlCenterState()
  );
  const [adzunaCreds, setAdzunaCreds] = useState<AdzunaCredentials>(() =>
    loadAdzunaCredentials()
  );
  const [userSubmitted, setUserSubmitted] = useState<Opportunity[]>(() =>
    loadUserSubmittedOpportunities()
  );
  const [dailyHuntFeedback, setDailyHuntFeedback] = useState<
    Record<string, DailyHuntFeedback>
  >(() => loadDailyHuntFeedback());
  const [dailyHuntRuns, setDailyHuntRuns] = useState<Record<string, DailyHuntRun>>(
    () => loadDailyHuntRuns()
  );

  const [liveRawOpportunities, setLiveRawOpportunities] = useState<Opportunity[]>([]);
  const [sourceHealth, setSourceHealth] = useState<SourceHealthRecord[]>([]);
  const [isLoadingLive, setIsLoadingLive] = useState(true);
  const [isRunningDailyHunt, setIsRunningDailyHunt] = useState(false);

  const [backendHealth, setBackendHealth] = useState<BackendHealthPayload | null>(null);
  const [backendVaultKeys, setBackendVaultKeys] = useState<BackendVaultKeySummary[]>([]);
  const [backendDailyHuntStatus, setBackendDailyHuntStatus] =
    useState<BackendDailyHuntStatus | null>(null);
  const [backendDailyHuntNotice, setBackendDailyHuntNotice] = useState<string | null>(null);
  const [proxiedOpportunities, setProxiedOpportunities] = useState<Opportunity[]>([]);

  const [selectedOppModal, setSelectedOppModal] = useState<Opportunity | null>(null);
  const [showQuickByok, setShowQuickByok] = useState(false);
  const [showAccountSync, setShowAccountSync] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    loadAuthSession()
  );
  const [lastSyncedAtIso, setLastSyncedAtIso] = useState<string | null>(null);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(initialUrlState.filters.query);

  const liveAbortRef = useRef<AbortController | null>(null);
  const orchestratorRef = useRef(new HuntGridSwarmOrchestrator());
  const lastCommittedRouteRef = useRef<HuntGridNavRoute>(initialUrlState.route);

  const activeProfile = useMemo(
    () =>
      profiles.find((p) => p.id === preferences.activeProfileId) ??
      profiles[0] ??
      createBlankCareerProfile(),
    [profiles, preferences.activeProfileId]
  );

  const hasConfiguredProfile = useMemo(
    () => isCareerProfileConfigured(activeProfile),
    [activeProfile]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = buildSearchStringFromState(activeRoute, filters);
    const routeChanged = lastCommittedRouteRef.current !== activeRoute;
    lastCommittedRouteRef.current = activeRoute;

    if (window.location.search !== nextSearch) {
      const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
      if (routeChanged) {
        window.history.pushState({ route: activeRoute }, '', nextUrl);
      } else {
        window.history.replaceState({ route: activeRoute }, '', nextUrl);
      }
    }
  }, [activeRoute, filters]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseStateFromUrl(preferences.targetCurrency);
      lastCommittedRouteRef.current = parsed.route;
      setActiveRoute(parsed.route);
      setFilters(parsed.filters);
      setSearchDraft(parsed.filters.query);
      setLensMode(inferQuickLens(parsed.filters));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [preferences.targetCurrency]);

  const refreshLiveFeeds = useCallback(
    async (queryHint = '') => {
      liveAbortRef.current?.abort();
      const controller = new AbortController();
      liveAbortRef.current = controller;
      setIsLoadingLive(true);

      try {
        const targetCountries: CountryCode[] =
          filters.country !== 'All' && filters.country !== 'REMOTE_WORLDWIDE'
            ? [filters.country]
            : ['ZA', 'GB', 'DE', 'US'];

        const res = await fetchAllLiveSources({
          query: queryHint || filters.query,
          targetCountries,
          includeUnreliableCorsApis: false,
          adzunaCredentials:
            adzunaCreds.appId && adzunaCreds.appKey
              ? { appId: adzunaCreds.appId, appKey: adzunaCreds.appKey }
              : null,
          signal: controller.signal,
        });

        setLiveRawOpportunities((prev) =>
          (queryHint || filters.query).trim()
            ? [...res.opportunities, ...prev]
            : res.opportunities
        );
        setSourceHealth(res.sourceHealth);

        if (backendHealth || isSupabaseEdgeProxyConfigured()) {
          const proxiedIds =
            backendHealth && backendHealth.proxy.allowlistedSources.length > 0
              ? backendHealth.proxy.allowlistedSources
              : SERVER_PROXIED_SOURCE_IDS;
          const proxied = await fetchServerProxiedSources(
            proxiedIds,
            controller.signal
          );
          if (!controller.signal.aborted) {
            setProxiedOpportunities(proxied.opportunities);
            if (proxied.health.length > 0) {
              const byId = new Map(res.sourceHealth.map((h) => [h.sourceId, h]));
              for (const ph of proxied.health) byId.set(ph.sourceId, ph);
              setSourceHealth(Array.from(byId.values()));
            }
          }
        }
      } catch {
        // Adapter failures isolated inside fetchAllLiveSources
      } finally {
        setIsLoadingLive(false);
      }
    },
    [adzunaCreds.appId, adzunaCreds.appKey, backendHealth, filters.country, filters.query]
  );

  useEffect(() => {
    void refreshLiveExchangeRates();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    liveAbortRef.current = controller;

    void Promise.all([
      fetchAllLiveSources({
        query: filters.query,
        targetCountries:
          filters.country !== 'All' && filters.country !== 'REMOTE_WORLDWIDE'
            ? [filters.country]
            : ['ZA', 'GB', 'DE', 'US'],
        includeUnreliableCorsApis: false,
        adzunaCredentials:
          adzunaCreds.appId && adzunaCreds.appKey
            ? { appId: adzunaCreds.appId, appKey: adzunaCreds.appKey }
            : null,
        signal: controller.signal,
      }),
      probeBackendHealth(controller.signal),
    ])
      .then(async ([res, health]) => {
        if (controller.signal.aborted) return;
        let mergedHealth = res.sourceHealth;
        setLiveRawOpportunities(res.opportunities);
        setBackendHealth(health);

        if (health) {
          const proxiedIds =
            health.proxy.allowlistedSources.length > 0
              ? health.proxy.allowlistedSources
              : SERVER_PROXIED_SOURCE_IDS;
          const [keys, status, proxied, healthSnapshot] = await Promise.all([
            fetchBackendVaultKeys(controller.signal),
            fetchBackendDailyHuntStatus(
              activeProfile.id,
              preferences.dailyHunt.timezone,
              controller.signal
            ),
            fetchServerProxiedSources(proxiedIds, controller.signal),
            fetchBackendSourcesHealth(controller.signal),
          ]);
          if (controller.signal.aborted) return;
          setBackendVaultKeys(keys);
          setBackendDailyHuntStatus(status);
          setProxiedOpportunities(proxied.opportunities);
          const byId = new Map(mergedHealth.map((h) => [h.sourceId, h]));
          for (const sh of healthSnapshot) byId.set(sh.sourceId, sh);
          for (const ph of proxied.health) byId.set(ph.sourceId, ph);
          mergedHealth = Array.from(byId.values());
        } else if (isSupabaseEdgeProxyConfigured()) {
          const proxied = await fetchServerProxiedSources(
            SERVER_PROXIED_SOURCE_IDS,
            controller.signal
          );
          if (!controller.signal.aborted) {
            setProxiedOpportunities(proxied.opportunities);
            if (proxied.health.length > 0) {
              const byId = new Map(mergedHealth.map((h) => [h.sourceId, h]));
              for (const ph of proxied.health) byId.set(ph.sourceId, ph);
              mergedHealth = Array.from(byId.values());
            }
          }
        }
        setSourceHealth(mergedHealth);
      })
      .catch(() => {
        // Adapter failures isolated inside fetchAllLiveSources
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingLive(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allAuditedOpportunities = useMemo(() => {
    const combined = [...userSubmitted, ...proxiedOpportunities, ...liveRawOpportunities];
    const deduped = deduplicateOpportunities(combined);
    const fresh = applyFreshnessAudit(deduped.opportunities);
    return applyLegitimacyAudit(fresh.opportunities);
  }, [userSubmitted, proxiedOpportunities, liveRawOpportunities]);

  const opportunitiesById = useMemo(
    () => new Map(allAuditedOpportunities.map((o) => [o.id, o])),
    [allAuditedOpportunities]
  );

  const activeSourceOptions = useMemo(() => {
    const byId = new Map<string, { id: string; name: string; count: number }>();
    for (const opp of allAuditedOpportunities) {
      const id = opp.provenance.sourceId;
      const existing = byId.get(id);
      if (existing) {
        existing.count += 1;
      } else {
        const regName = SOURCE_REGISTRY.find((s) => s.id === id)?.name;
        byId.set(id, {
          id,
          name: regName || opp.provenance.sourceName || id,
          count: 1,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.count - a.count);
  }, [allAuditedOpportunities]);

  const rankedDiscoveryResults = useMemo(() => {
    const baseRanked = filterAndRankOpportunities({
      opportunities: allAuditedOpportunities,
      filters,
      profile: activeProfile,
    });

    if (lensMode === 'remote' && filters.workMode === 'All') {
      return baseRanked.filter(({ opportunity }) =>
        opportunity.workMode.startsWith('remote')
      );
    }
    if (lensMode === 'internships-grads' && filters.category === 'All') {
      return baseRanked.filter(
        ({ opportunity }) =>
          opportunity.category === 'Internship' ||
          opportunity.category === 'Graduate Programme' ||
          opportunity.category === 'Learnership'
      );
    }
    if (lensMode === 'bursaries-scholarships' && filters.category === 'All') {
      return baseRanked.filter(
        ({ opportunity }) =>
          opportunity.category === 'Bursary' ||
          opportunity.category === 'Scholarship'
      );
    }
    return baseRanked;
  }, [allAuditedOpportunities, filters, activeProfile, lensMode]);

  const todayDateKey = getLocalDateKey(preferences.dailyHunt.timezone);
  const latestDailyHuntRun = useMemo(() => {
    if (dailyHuntRuns[todayDateKey]) return dailyHuntRuns[todayDateKey];
    const sorted = Object.values(dailyHuntRuns).sort((a, b) =>
      b.completedAtIso.localeCompare(a.completedAtIso)
    );
    return sorted[0] ?? null;
  }, [dailyHuntRuns, todayDateKey]);

  const handleRunDailyHunt = useCallback(
    async (forceRefresh: boolean) => {
      if (isRunningDailyHunt) return;
      setIsRunningDailyHunt(true);
      try {
        const existingForToday = dailyHuntRuns[todayDateKey] ?? null;
        const run = await orchestratorRef.current.runDailyHunt({
          profile: activeProfile,
          config: preferences.dailyHunt,
          existingRunForToday: existingForToday,
          forceRefresh,
          userSubmittedOpportunities: userSubmitted,
          feedbackHistory: Object.values(dailyHuntFeedback),
          adzunaCredentials:
            adzunaCreds.appId && adzunaCreds.appKey
              ? { appId: adzunaCreds.appId, appKey: adzunaCreds.appKey }
              : null,
        });
        saveDailyHuntRun(run);
        setDailyHuntRuns(loadDailyHuntRuns());
        if (run.sourceHealth.length > 0) {
          setSourceHealth(run.sourceHealth);
        }
      } finally {
        setIsRunningDailyHunt(false);
      }
    },
    [
      isRunningDailyHunt,
      dailyHuntRuns,
      todayDateKey,
      activeProfile,
      preferences.dailyHunt,
      userSubmitted,
      dailyHuntFeedback,
      adzunaCreds.appId,
      adzunaCreds.appKey,
    ]
  );

  const reloadAllFromStorage = useCallback(() => {
    setProfiles(loadCareerProfiles());
    setPreferences(loadUserPreferences());
    setTracked(loadTrackedApplications());
    setSavedSearches(loadSavedSearches());
    setAiState(loadAiControlCenterState());
    setAdzunaCreds(loadAdzunaCredentials());
    setUserSubmitted(loadUserSubmittedOpportunities());
    setDailyHuntFeedback(loadDailyHuntFeedback());
    setDailyHuntRuns(loadDailyHuntRuns());
  }, []);

  useEffect(() => {
    return attachOnlineSyncListener((res) => {
      if (res.ok && res.syncedAtIso) {
        setLastSyncedAtIso(res.syncedAtIso);
        reloadAllFromStorage();
      }
    });
  }, [reloadAllFromStorage]);

  const handleUpdatePreferences = (next: UserPreferences) => {
    setPreferences(next);
    saveUserPreferences(next);
  };

  const handleUpdateAiState = (next: AiControlCenterState) => {
    setAiState(next);
    saveAiControlCenterState(next);
  };

  const handleClearProviderKey = (provider: ByokProvider) => {
    const updatedKeys = clearAiProviderKey(provider);
    setAiState({
      ...aiState,
      keys: updatedKeys,
    });
  };

  const buildTrackedFromOpportunity = (
    opp: Opportunity,
    status: TrackedApplication['status'],
    existing?: TrackedApplication
  ): TrackedApplication => {
    const nowIso = new Date().toISOString();
    return {
      opportunityId: opp.id,
      opportunitySnapshot: {
        title: opp.title,
        organization: opp.organization,
        listingUrl: opp.provenance.directApplyUrl || opp.provenance.listingUrl,
        category: opp.category,
        countryName: opp.countryName,
        closingAtIso: opp.closingAtIso,
        sourceName: opp.provenance.sourceName,
      },
      status,
      profileId: existing?.profileId ?? activeProfile.id,
      cvFileName: existing?.cvFileName ?? (activeProfile.cvFileName || null),
      notes: existing?.notes ?? '',
      followUpDateIso: existing?.followUpDateIso ?? null,
      tailoredCoverNote: existing?.tailoredCoverNote ?? '',
      coverNoteApproved: existing?.coverNoteApproved ?? false,
      appliedAtIso:
        status === 'applied'
          ? existing?.appliedAtIso ?? nowIso
          : existing?.appliedAtIso ?? null,
      updatedAtIso: nowIso,
    };
  };

  const handleSaveToggle = (opp: Opportunity) => {
    const existing = tracked[opp.id];
    if (existing) {
      setTracked(removeTrackedApplication(opp.id));
      return;
    }
    setTracked(upsertTrackedApplication(buildTrackedFromOpportunity(opp, 'saved')));
  };

  const handleUpsertTracked = (entry: TrackedApplication) => {
    setTracked(upsertTrackedApplication(entry));
  };

  const handleRemoveTracked = (opportunityId: string) => {
    setTracked(removeTrackedApplication(opportunityId));
  };

  const handleRecordDailyHuntFeedback = (
    opportunityId: string,
    action: DailyHuntFeedbackAction
  ) => {
    const nextFeedback = saveDailyHuntFeedback(opportunityId, action);
    setDailyHuntFeedback(nextFeedback);

    if (action === 'saved' || action === 'applied' || action === 'interested') {
      const opp = opportunitiesById.get(opportunityId);
      if (opp) {
        const status =
          action === 'applied'
            ? 'applied'
            : action === 'saved'
            ? 'saved'
            : 'interested';
        setTracked(
          upsertTrackedApplication(
            buildTrackedFromOpportunity(opp, status, tracked[opportunityId])
          )
        );
      }
    }
  };

  const handleApplyLens = (lens: QuickLensId) => {
    setLensMode(lens);
    if (lens === 'all') {
      setFilters((f) => ({ ...f, category: 'All', workMode: 'All' }));
    } else if (lens === 'jobs') {
      setFilters((f) => ({ ...f, category: 'Job', workMode: 'All' }));
    } else if (lens === 'remote') {
      setFilters((f) => ({ ...f, category: 'All', workMode: 'All' }));
    } else if (lens === 'internships-grads') {
      setFilters((f) => ({ ...f, category: 'All', workMode: 'All' }));
    } else if (lens === 'bursaries-scholarships') {
      setFilters((f) => ({ ...f, category: 'All', workMode: 'All' }));
    } else if (lens === 'freelance') {
      setFilters((f) => ({ ...f, category: 'Freelance', workMode: 'All' }));
    }
  };

  const handleDiscoverSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedQuery = searchDraft.trim();
    const next = { ...filters, query: cleanedQuery };
    setFilters(next);
    recordSearchHistory({
      query: cleanedQuery,
      country: next.country,
      resultCount: rankedDiscoveryResults.length,
    });
    // Quietly fetch additional keyword matches from query-capable live APIs without blocking or wiping results
    if (cleanedQuery.length >= 2) {
      const targetCountry: CountryCode =
        next.country !== 'All' && next.country !== 'REMOTE_WORLDWIDE'
          ? next.country
          : 'ZA';
      const backgroundTasks = [fetchRemotiveJobs({ query: cleanedQuery, limit: 25 })];
      if (adzunaCreds.appId && adzunaCreds.appKey) {
        backgroundTasks.push(
          fetchAdzunaJobs({
            credentials: { appId: adzunaCreds.appId, appKey: adzunaCreds.appKey },
            countryCode: targetCountry,
            query: cleanedQuery,
            resultsPerPage: 20,
          })
        );
      }
      void Promise.allSettled(backgroundTasks).then((settled) => {
        const extra: Opportunity[] = [];
        for (const outcome of settled) {
          if (outcome.status === 'fulfilled' && outcome.value.opportunities.length > 0) {
            extra.push(...outcome.value.opportunities);
          }
        }
        if (extra.length > 0) {
          setLiveRawOpportunities((prev) => [...extra, ...prev]);
        }
      });
    }
  };

  useEffect(() => {
    if (!filterDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filterDrawerOpen]);

  const activeByokProvider = aiState.assignments['search-intent'].provider;
  const hasLiveAiKey = aiState.keys[activeByokProvider].apiKey.trim().length >= 8;

  const okSourceCount = sourceHealth.filter((s) => s.status === 'ok').length;
  const advancedFilterCount = countActiveAdvancedFilters(filters);

  return (
    <NavigationShell
      activeRoute={activeRoute}
      onSelectRoute={(route) => setActiveRoute(route)}
      trackedCount={Object.keys(tracked).length}
      dailyHuntCount={latestDailyHuntRun?.curatedBriefingCount}
      hasLiveAiKey={hasLiveAiKey}
      activeProviderLabel={activeByokProvider.toUpperCase()}
      onOpenAiControl={() => setShowQuickByok(true)}
      signedInEmail={authSession?.user.email ?? null}
      onOpenAccountSync={() => setShowAccountSync(true)}
    >
      {/* 0. ABOUT / HOW HUNTGRID WORKS LANDING PAGE */}
      {activeRoute === 'about' && (
        <Suspense
          fallback={
            <div className="page-container">
              <Sheet>
                <p className="mono" style={{ fontSize: '12.5px' }}>
                  Loading overview...
                </p>
              </Sheet>
            </div>
          }
        >
          <LandingView
            totalActiveOpportunities={allAuditedOpportunities.length}
            onStartSearching={() => setActiveRoute('discover')}
            onOpenMyCv={() => setActiveRoute('vault')}
            onOpenSources={() => setActiveRoute('sources')}
            onOpenAiSettings={() => setActiveRoute('ai-control')}
          />
        </Suspense>
      )}

      {/* 1. DISCOVER WORKBENCH */}
      {activeRoute === 'discover' && (
        <>
          {/* 1. Deep Alpine Canopy Twilight Top Band + Photorealistic Wilderness Optics */}
          <section className="search-header-band" aria-label="Opportunity search">
            <WildernessCanopyBackdrop imageSrc="./assets/wilderness-hero.jpg" variant="hero" />

            <div className="search-header-inner">
              <div className="search-header-top">
                <h1 className="page-title-serif">
                  Find your next job or bursary
                </h1>
                <div className="trust-caption">
                  <span>Zero Paywalls · Free for everyone</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    className="hero-about-link"
                    onClick={() => setActiveRoute('about')}
                  >
                    How HuntGrid works
                  </button>
                </div>
              </div>

              {/* Oversized Frosted Birch Search Bar + Glacier Dew Search Button */}
              <form className="search-bar-unified" onSubmit={handleDiscoverSearchSubmit}>
                <div className="search-field">
                  <Search size={19} color="var(--canopy-mid)" aria-hidden="true" />
                  <input
                    aria-label="Search job titles, skills, bursaries, or employers"
                    type="search"
                    placeholder="What job or bursary are you looking for?"
                    value={searchDraft}
                    onChange={(e) => {
                      setSearchDraft(e.target.value);
                      setFilters((f) => ({ ...f, query: e.target.value }));
                    }}
                  />
                </div>

                <div className="search-field">
                  <MapPin size={19} color="var(--canopy-mid)" aria-hidden="true" />
                  <select
                    aria-label="Filter by country or remote scope"
                    value={filters.country}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        country: e.target.value as FilterState['country'],
                        region: 'All',
                      }))
                    }
                  >
                    <option value="All">Any country</option>
                    <option value="REMOTE_WORLDWIDE">Work from home anywhere</option>
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="search-seam-btn"
                  onClick={() => setFilterDrawerOpen(true)}
                >
                  <SlidersHorizontal size={17} aria-hidden="true" />
                  <span>
                    More filters{advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ''}
                  </span>
                </button>

                <button type="submit" className="search-seam-submit">
                  <Search size={18} strokeWidth={2.25} aria-hidden="true" />
                  <span>Search</span>
                </button>
              </form>
            </div>
          </section>

          {/* 2. Full-Width Cool Sky Strip (#EEF4FB) */}
          <section className="sky-wayfinding-band" aria-label="Browse categories and listing count">
            <div className="sky-wayfinding-inner">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                }}
              >
                <div className="lens-strip" role="group" aria-label="Quick category lenses">
                  <button
                    type="button"
                    className={`lens-btn ${lensMode === 'all' ? 'active' : ''}`}
                    onClick={() => handleApplyLens('all')}
                  >
                    <Globe size={15} aria-hidden="true" />
                    <span>Discover All</span>
                  </button>
                  <button
                    type="button"
                    className={`lens-btn ${lensMode === 'jobs' ? 'active' : ''}`}
                    onClick={() => handleApplyLens('jobs')}
                  >
                    <Briefcase size={15} aria-hidden="true" />
                    <span>Jobs</span>
                  </button>
                  <button
                    type="button"
                    className={`lens-btn ${lensMode === 'remote' ? 'active' : ''}`}
                    onClick={() => handleApplyLens('remote')}
                  >
                    <Laptop size={15} aria-hidden="true" />
                    <span>Remote</span>
                  </button>
                  <button
                    type="button"
                    className={`lens-btn ${lensMode === 'internships-grads' ? 'active' : ''}`}
                    onClick={() => handleApplyLens('internships-grads')}
                  >
                    <GraduationCap size={15} aria-hidden="true" />
                    <span>Internships &amp; Grads</span>
                  </button>
                  <button
                    type="button"
                    className={`lens-btn ${
                      lensMode === 'bursaries-scholarships' ? 'active' : ''
                    }`}
                    onClick={() => handleApplyLens('bursaries-scholarships')}
                  >
                    <Award size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>Bursaries &amp; Scholarships</span>
                  </button>
                  <button
                    type="button"
                    className={`lens-btn ${lensMode === 'freelance' ? 'active' : ''}`}
                    onClick={() => handleApplyLens('freelance')}
                  >
                    <Wrench size={15} aria-hidden="true" />
                    <span>Freelance</span>
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const label =
                        filters.query.trim() ||
                        `${filters.country} ${filters.category}`.trim();
                      setSavedSearches(saveSavedSearch(label, filters));
                    }}
                  >
                    <Bookmark size={15} aria-hidden="true" />
                    <span>Save Search</span>
                  </button>

                  <select
                    aria-label="Sort opportunities"
                    className="select-control"
                    style={{ width: 'auto', padding: '9px 14px', fontSize: '15px' }}
                    value={filters.sortBy}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        sortBy: e.target.value as FilterState['sortBy'],
                      }))
                    }
                  >
                    <option value="match">Sort: Best fit for my CV</option>
                    <option value="newest">Sort: Newest first</option>
                    <option value="closing">Sort: Closing soon</option>
                    <option value="compensation">Sort: Highest pay</option>
                  </select>
                </div>
              </div>

              <div className="freshness-bar-inline" role="status" aria-live="polite">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span className="live-beacon" aria-hidden="true" />
                  <span>
                    {isLoadingLive ? (
                      <strong>Looking for open jobs and bursaries...</strong>
                    ) : okSourceCount === 0 && allAuditedOpportunities.length === 0 ? (
                      <strong>Could not reach job websites right now</strong>
                    ) : rankedDiscoveryResults.length === 0 && allAuditedOpportunities.length > 0 ? (
                      <>
                        <strong className="tabular">0</strong> matching results ·{' '}
                        <strong className="tabular">{allAuditedOpportunities.length}</strong>{' '}
                        active across HuntGrid
                      </>
                    ) : rankedDiscoveryResults.length < allAuditedOpportunities.length ? (
                      <>
                        Showing <strong className="tabular">{rankedDiscoveryResults.length}</strong>{' '}
                        of <strong className="tabular">{allAuditedOpportunities.length}</strong>{' '}
                        active opportunities — updated today
                      </>
                    ) : (
                      <>
                        <strong className="tabular">{allAuditedOpportunities.length}</strong>{' '}
                        open opportunities — updated today
                      </>
                    )}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={isLoadingLive}
                    onClick={() => void refreshLiveFeeds()}
                  >
                    <RefreshCw size={15} aria-hidden="true" />
                    <span>{isLoadingLive ? 'Refreshing...' : 'Refresh'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setActiveRoute('sources')}
                  >
                    <span>Check sources</span>
                  </button>
                </div>
              </div>

              <ProfileSwitcherPopover
                profiles={profiles}
                activeProfile={activeProfile}
                onSelectProfile={(profileId) =>
                  handleUpdatePreferences({
                    ...preferences,
                    activeProfileId: profileId,
                  })
                }
                onOpenMyCv={() => setActiveRoute('vault')}
              />
            </div>
          </section>

          {/* 3. Single-Column Classic Classifieds Board */}
          <div className="page-container">
            {!isLoadingLive &&
              okSourceCount === 0 &&
              allAuditedOpportunities.length > 0 && (
              <div
                style={{
                  marginBottom: '18px',
                  padding: '14px 16px',
                  borderRadius: 'var(--radius)',
                  background: 'var(--amber-bg)',
                  border: '1px solid var(--amber-border)',
                  color: 'var(--amber-ink)',
                  fontSize: '15px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={18} aria-hidden="true" />
                  <span>
                    We could not reach job websites right now (your connection may be offline). HuntGrid never substitutes fake listings — you can check sources or add a job link yourself.
                  </span>
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setActiveRoute('sources')}
                >
                  Check sources
                </button>
              </div>
            )}

            {/* Active Filter Chips Bar (Always shows what is filtering results) */}
            {(filters.query.trim() ||
              filters.country !== 'All' ||
              filters.region !== 'All' ||
              filters.category !== 'All' ||
              lensMode !== 'all' ||
              filters.workMode !== 'All' ||
              filters.experienceLevel !== 'All' ||
              filters.sourceId !== 'All' ||
              filters.minAnnualCompensationTarget > 0 ||
              filters.disabilityFriendlyOnly ||
              filters.visaSponsorshipOnly) && (
              <div
                aria-label="Active search filters"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '7px',
                  alignItems: 'center',
                  marginBottom: '14px',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                  Active filters:
                </span>
                {filters.query.trim() && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => {
                      setSearchDraft('');
                      setFilters((f) => ({ ...f, query: '' }));
                    }}
                  >
                    <span>Search: &ldquo;{filters.query.trim()}&rdquo;</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.country !== 'All' && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => setFilters((f) => ({ ...f, country: 'All', region: 'All' }))}
                  >
                    <span>
                      {filters.country === 'REMOTE_WORLDWIDE'
                        ? 'Remote Worldwide'
                        : COUNTRIES.find((c) => c.code === filters.country)?.name || filters.country}
                    </span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.region !== 'All' && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => setFilters((f) => ({ ...f, region: 'All' }))}
                  >
                    <span>Region: {filters.region}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {(filters.category !== 'All' || lensMode !== 'all') && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => {
                      setLensMode('all');
                      setFilters((f) => ({ ...f, category: 'All' }));
                    }}
                  >
                    <span>
                      {filters.category !== 'All'
                        ? `Type: ${filters.category}`
                        : lensMode === 'remote'
                        ? 'Remote'
                        : lensMode === 'internships-grads'
                        ? 'Internships & Grads'
                        : lensMode === 'bursaries-scholarships'
                        ? 'Bursaries & Scholarships'
                        : lensMode}
                    </span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.workMode !== 'All' && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => setFilters((f) => ({ ...f, workMode: 'All' }))}
                  >
                    <span>Mode: {filters.workMode}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.experienceLevel !== 'All' && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => setFilters((f) => ({ ...f, experienceLevel: 'All' }))}
                  >
                    <span>Level: {filters.experienceLevel}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.sourceId !== 'All' && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => setFilters((f) => ({ ...f, sourceId: 'All' }))}
                  >
                    <span>
                      Source:{' '}
                      {activeSourceOptions.find((s) => s.id === filters.sourceId)?.name ||
                        filters.sourceId}
                    </span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.minAnnualCompensationTarget > 0 && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() =>
                      setFilters((f) => ({ ...f, minAnnualCompensationTarget: 0 }))
                    }
                  >
                    <span>
                      Min: {filters.minAnnualCompensationTarget.toLocaleString()}{' '}
                      {filters.targetCurrency}/yr
                    </span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.disabilityFriendlyOnly && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() =>
                      setFilters((f) => ({ ...f, disabilityFriendlyOnly: false }))
                    }
                  >
                    <span>Disability-Inclusive</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {filters.visaSponsorshipOnly && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => setFilters((f) => ({ ...f, visaSponsorshipOnly: false }))}
                  >
                    <span>Visa Sponsorship</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setFilters({
                      ...DEFAULT_FILTER_STATE,
                      targetCurrency: preferences.targetCurrency,
                    });
                    setSearchDraft('');
                    setLensMode('all');
                  }}
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Saved Searches Strip */}
            {savedSearches.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '8px',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <span style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--ink)' }}>
                  Saved searches:
                </span>
                {savedSearches.map((ss) => (
                  <span key={ss.id} className="chip">
                    <button
                      type="button"
                      onClick={() => {
                        setFilters(ss.filters);
                        setSearchDraft(ss.filters.query);
                        setLensMode(inferQuickLens(ss.filters));
                      }}
                    >
                      {ss.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete saved search ${ss.name}`}
                      onClick={() => setSavedSearches(deleteSavedSearch(ss.id))}
                    >
                      <X size={14} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {isLoadingLive && allAuditedOpportunities.length === 0 ? (
              <Sheet>
                <p style={{ fontSize: '16px', color: 'var(--ink-secondary)' }}>
                  Looking for open jobs and bursaries...
                </p>
              </Sheet>
            ) : rankedDiscoveryResults.length === 0 ? (
              okSourceCount === 0 && allAuditedOpportunities.length === 0 ? (
                <EmptyState
                  icon={<AlertTriangle size={22} />}
                  title="Could not reach job websites right now"
                  description="Your connection may be offline or public job websites are temporarily unreachable. HuntGrid never substitutes fake listings — try refreshing, checking sources, or adding a job link manually."
                  action={
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => void refreshLiveFeeds()}
                      >
                        Try again
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setActiveRoute('sources')}
                      >
                        Check sources or add a link
                      </button>
                    </div>
                  }
                />
              ) : (
                <EmptyState
                  icon={<Search size={22} />}
                  title="No jobs or bursaries match your current filters"
                  description={
                    allAuditedOpportunities.length > 0
                      ? `${allAuditedOpportunities.length} opportunities are available across HuntGrid, but none match your current filters. Try clearing your category or country filter, or add a listing link manually.`
                      : 'No live listings are loaded yet. Check live sources or add a job or bursary link manually.'
                  }
                  action={
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => {
                          const reset = {
                            ...DEFAULT_FILTER_STATE,
                            targetCurrency: preferences.targetCurrency,
                          };
                          setFilters(reset);
                          setSearchDraft('');
                          setLensMode('all');
                        }}
                      >
                        {allAuditedOpportunities.length > 0
                          ? `Show all ${allAuditedOpportunities.length} opportunities`
                          : 'Clear all filters'}
                      </button>
                      {filters.country !== 'All' && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() =>
                            setFilters((f) => ({ ...f, country: 'All', region: 'All' }))
                          }
                        >
                          Try Any country
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setActiveRoute('sources')}
                      >
                        Add a link manually
                      </button>
                    </div>
                  }
                />
              )
            ) : (
              <section
                className="classifieds-board"
                aria-label="Opportunity results"
              >
                <div className="classifieds-board-header">
                  <span>{rankedDiscoveryResults.length} matching openings</span>
                  <span>Pay shown in {filters.targetCurrency}</span>
                </div>

                {rankedDiscoveryResults.map(({ opportunity }) => (
                  <OpportunityCard
                    key={opportunity.id}
                    opportunity={opportunity}
                    match={
                      hasConfiguredProfile
                        ? computeExplainableMatch(opportunity, activeProfile)
                        : undefined
                    }
                    targetCurrency={filters.targetCurrency}
                    tracked={tracked[opportunity.id]}
                    onSelectRow={(opp) => setSelectedOppModal(opp)}
                    onOpenDetail={(opp) => setSelectedOppModal(opp)}
                    onSaveToggle={handleSaveToggle}
                  />
                ))}
              </section>
            )}
          </div>

          {/* Slide-Over Filters Drawer (Desktop & Mobile) */}
          {filterDrawerOpen && (
            <div
              className="drawer-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Filters"
              onClick={() => setFilterDrawerOpen(false)}
            >
              <div
                className="drawer-panel"
                style={{ width: 'min(400px, 94vw)' }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="drawer-header">
                  <div>
                    <h2 style={{ fontSize: '19px', fontWeight: 600 }}>
                      Filters
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    aria-label="Close filters"
                    onClick={() => setFilterDrawerOpen(false)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="drawer-body">
                  <FilterSidebar
                    filters={filters}
                    onChange={(next) => {
                      const categoryChanged = next.category !== filters.category;
                      const workModeChanged = next.workMode !== filters.workMode;
                      setFilters(next);
                      setSearchDraft(next.query);
                      if (categoryChanged || workModeChanged) {
                        setLensMode(inferQuickLens(next));
                      }
                    }}
                    onReset={() => {
                      const reset = {
                        ...DEFAULT_FILTER_STATE,
                        targetCurrency: preferences.targetCurrency,
                      };
                      setFilters(reset);
                      setSearchDraft('');
                      setLensMode('all');
                    }}
                    sources={SOURCE_REGISTRY}
                    activeSourceOptions={activeSourceOptions}
                  />
                </div>
                <div
                  style={{
                    position: 'sticky',
                    bottom: 0,
                    padding: '12px 16px',
                    borderTop: '1px solid var(--border)',
                    background: 'var(--bg-sheet)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <span style={{ fontSize: '13px', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                    {rankedDiscoveryResults.length} matching
                  </span>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setFilterDrawerOpen(false)}
                  >
                    Show {rankedDiscoveryResults.length} results
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* 2. DAILY HUNT ("YOUR HUNTGRID") */}
      {activeRoute === 'daily-hunt' && (
        <Suspense
          fallback={
            <div className="page-container">
              <Sheet>
                <p className="mono" style={{ fontSize: '12.5px' }}>
                  Loading Daily Hunt briefing module...
                </p>
              </Sheet>
            </div>
          }
        >
          <DailyHuntView
            config={preferences.dailyHunt}
            latestRun={latestDailyHuntRun}
            isRunning={isRunningDailyHunt}
            feedback={dailyHuntFeedback}
            targetCurrency={filters.targetCurrency}
            activeProfileLabel={activeProfile.label}
            onUpdateConfig={(nextConfig: DailyHuntConfig) =>
              handleUpdatePreferences({ ...preferences, dailyHunt: nextConfig })
            }
            onRunNow={(forceRefresh) => void handleRunDailyHunt(forceRefresh)}
            onRecordFeedback={handleRecordDailyHuntFeedback}
            onInspectOpportunity={(opp) => setSelectedOppModal(opp)}
            onOpenOverflowInSearch={() => setActiveRoute('discover')}
            backendHealth={backendHealth}
            backendStatus={backendDailyHuntStatus}
            backendNotice={backendDailyHuntNotice}
            onSyncServerSchedule={async () => {
              const ok = await syncBackendDailyHuntSchedule(
                activeProfile.id,
                preferences.dailyHunt
              );
              setBackendDailyHuntNotice(
                ok
                  ? 'Daily schedule saved.'
                  : 'Failed to sync schedule with server.'
              );
              const nextStatus = await fetchBackendDailyHuntStatus(
                activeProfile.id,
                preferences.dailyHunt.timezone
              );
              if (nextStatus) setBackendDailyHuntStatus(nextStatus);
            }}
            onRunServerScheduledNow={async () => {
              setIsRunningDailyHunt(true);
              setBackendDailyHuntNotice(null);
              try {
                const res = await triggerBackendDailyHuntRun(
                  activeProfile.id,
                  preferences.dailyHunt.timezone
                );
                if (res.blocked) {
                  setBackendDailyHuntNotice(
                    res.reason ||
                      'Daily Hunt already ran today for this profile & timezone (409 DB guard).'
                  );
                } else if (res.executed && res.run) {
                  saveDailyHuntRun(res.run);
                  setDailyHuntRuns(loadDailyHuntRuns());
                  if (res.proxiedOpportunities && res.proxiedOpportunities.length > 0) {
                    setProxiedOpportunities(res.proxiedOpportunities);
                  }
                  setBackendDailyHuntNotice(
                    `Server Daily Hunt completed (${res.run.curatedBriefingCount} curated).`
                  );
                } else {
                  setBackendDailyHuntNotice(res.reason || 'Server Daily Hunt did not run.');
                }
                const nextStatus = await fetchBackendDailyHuntStatus(
                  activeProfile.id,
                  preferences.dailyHunt.timezone
                );
                if (nextStatus) setBackendDailyHuntStatus(nextStatus);
              } finally {
                setIsRunningDailyHunt(false);
              }
            }}
          />
        </Suspense>
      )}

      {/* 3. AI SCAVENGER */}
      {activeRoute === 'scavenger' && (
        <Suspense
          fallback={
            <div className="page-container">
              <Sheet>
                <p className="mono" style={{ fontSize: '12.5px' }}>
                  Loading AI Scavenger desk...
                </p>
              </Sheet>
            </div>
          }
        >
          <AiScavengerView
            filters={filters}
            onChangeFilters={(next) => {
              setFilters(next);
              setSearchDraft(next.query);
              setLensMode(inferQuickLens(next));
            }}
            rankedResults={rankedDiscoveryResults}
            aiState={aiState}
            onUpdateAiState={handleUpdateAiState}
            activeProfile={activeProfile}
            tracked={tracked}
            onOpenOpportunity={(opp) => setSelectedOppModal(opp)}
            onSaveToggle={handleSaveToggle}
            onOpenInDiscover={() => setActiveRoute('discover')}
            onOpenAiControl={() => setActiveRoute('ai-control')}
          />
        </Suspense>
      )}

      {/* 4. SAVED & APPLICATION TRACKER */}
      {activeRoute === 'tracker' && (
        <Suspense
          fallback={
            <div className="page-container">
              <Sheet>
                <p className="mono" style={{ fontSize: '12.5px' }}>
                  Loading Application Ledger...
                </p>
              </Sheet>
            </div>
          }
        >
          <TrackerView
            tracked={tracked}
            opportunitiesById={opportunitiesById}
            profiles={profiles}
            onUpdateApplication={handleUpsertTracked}
            onRemoveApplication={handleRemoveTracked}
            onOpenOpportunity={(opp) => setSelectedOppModal(opp)}
            onGoToDiscover={() => setActiveRoute('discover')}
          />
        </Suspense>
      )}

      {/* 5. CAREER PROFILES / CV VAULT */}
      {activeRoute === 'vault' && (
        <Suspense
          fallback={
            <div className="page-container">
              <Sheet>
                <p className="mono" style={{ fontSize: '12.5px' }}>
                  Loading CV Vault &amp; Document Parser...
                </p>
              </Sheet>
            </div>
          }
        >
          <CvVaultView
            profiles={profiles}
            activeProfileId={activeProfile.id}
            aiState={aiState}
            onUpdateAiState={handleUpdateAiState}
            onOpenAiSettings={() => setShowQuickByok(true)}
            onSelectProfile={(id) =>
              handleUpdatePreferences({ ...preferences, activeProfileId: id })
            }
            onUpdateProfile={(updated) => {
              setProfiles(upsertCareerProfile(updated));
            }}
            onCreateProfile={(kind: CareerProfileKind, label: string) => {
              const created = createBlankCareerProfile({ kind, label });
              const nextList = [...profiles, created];
              saveCareerProfiles(nextList);
              setProfiles(nextList);
              handleUpdatePreferences({ ...preferences, activeProfileId: created.id });
            }}
            onDuplicateProfile={(sourceProfile) => {
              const copy = {
                ...sourceProfile,
                id: `profile-${Date.now().toString(36)}`,
                label: `${sourceProfile.label} (Copy)`,
                updatedAtIso: new Date().toISOString(),
              };
              const nextList = [...profiles, copy];
              saveCareerProfiles(nextList);
              setProfiles(nextList);
              handleUpdatePreferences({ ...preferences, activeProfileId: copy.id });
            }}
            onDeleteProfile={(id) => {
              const nextList = deleteCareerProfile(id);
              setProfiles(nextList);
              if (preferences.activeProfileId === id && nextList[0]) {
                handleUpdatePreferences({
                  ...preferences,
                  activeProfileId: nextList[0].id,
                });
              }
            }}
            onExportAllJson={() => {
              const json = exportAllUserDataJson();
              const blob = new Blob([json], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `huntgrid-export-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onWipeAllData={() => {
              wipeAllUserData();
              setProfiles(loadCareerProfiles());
              setPreferences(loadUserPreferences());
              setTracked(loadTrackedApplications());
              setSavedSearches(loadSavedSearches());
              setAiState(loadAiControlCenterState());
              setAdzunaCreds(loadAdzunaCredentials());
              setUserSubmitted(loadUserSubmittedOpportunities());
              setDailyHuntFeedback(loadDailyHuntFeedback());
              setDailyHuntRuns(loadDailyHuntRuns());
            }}
          />
        </Suspense>
      )}

      {/* 6. SOURCE REGISTRY & LIVE FEED STATUS */}
      {activeRoute === 'sources' && (
        <Suspense
          fallback={
            <div className="page-container">
              <Sheet>
                <p className="mono" style={{ fontSize: '12.5px' }}>
                  Loading Source Registry...
                </p>
              </Sheet>
            </div>
          }
        >
          <SourceRegistryView
            sourceHealth={sourceHealth}
            isRefreshing={isLoadingLive}
            onRefreshLiveSources={() => void refreshLiveFeeds()}
            adzunaCreds={adzunaCreds}
            onSaveAdzunaCreds={(creds) => {
              saveAdzunaCredentials(creds);
              setAdzunaCreds(creds);
            }}
            userSubmitted={userSubmitted}
            onAddUserSubmitted={(opp) => {
              setUserSubmitted(saveUserSubmittedOpportunity(opp));
            }}
            onDeleteUserSubmitted={(id) => {
              setUserSubmitted(deleteUserSubmittedOpportunity(id));
            }}
            onInspectOpportunity={(opp) => setSelectedOppModal(opp)}
            searchQueryContext={filters.query}
            backendHealth={backendHealth}
            onRefreshServerProxied={async () => {
              setIsLoadingLive(true);
              try {
                const proxiedIds =
                  backendHealth && backendHealth.proxy.allowlistedSources.length > 0
                    ? backendHealth.proxy.allowlistedSources
                    : SERVER_PROXIED_SOURCE_IDS;
                const proxied = await fetchServerProxiedSources(proxiedIds);
                setProxiedOpportunities(proxied.opportunities);
                if (proxied.health.length > 0) {
                  setSourceHealth((prev) => {
                    const byId = new Map(prev.map((h) => [h.sourceId, h]));
                    for (const ph of proxied.health) byId.set(ph.sourceId, ph);
                    return Array.from(byId.values());
                  });
                }
              } finally {
                setIsLoadingLive(false);
              }
            }}
          />
        </Suspense>
      )}

      {/* 7. AI CONTROL CENTRE */}
      {activeRoute === 'ai-control' && (
        <Suspense
          fallback={
            <div className="page-container">
              <Sheet>
                <p className="mono" style={{ fontSize: '12.5px' }}>
                  Loading AI Control Centre...
                </p>
              </Sheet>
            </div>
          }
        >
          <AiControlCentreView
            state={aiState}
            onUpdateState={handleUpdateAiState}
            onClearProviderKey={handleClearProviderKey}
            backendHealth={backendHealth}
            backendVaultKeys={backendVaultKeys}
            onSaveKeyToServerVault={async (provider, apiKey, consentAccepted) => {
              const res = await saveBackendVaultKey({
                provider,
                apiKey,
                consentAccepted,
              });
              if (res.ok) {
                setBackendVaultKeys(res.keys);
                const nextHealth = await probeBackendHealth();
                if (nextHealth) setBackendHealth(nextHealth);
              }
              return { ok: res.ok, error: res.error };
            }}
            onDeleteKeyFromServerVault={async (provider) => {
              const res = await deleteBackendVaultKey(provider);
              if (res.ok) {
                setBackendVaultKeys(res.keys);
                const nextHealth = await probeBackendHealth();
                if (nextHealth) setBackendHealth(nextHealth);
              }
            }}
          />
        </Suspense>
      )}

      {/* FULL 3-AREA OPPORTUNITY & APPLICATION INTELLIGENCE DRAWER MODAL */}
      {selectedOppModal && (
        <Suspense fallback={null}>
          <OpportunityModal
            opportunity={selectedOppModal}
            profile={activeProfile}
            targetCurrency={filters.targetCurrency}
            aiState={aiState}
            onUpdateAiState={handleUpdateAiState}
            trackedEntry={tracked[selectedOppModal.id]}
            onUpsertTracked={handleUpsertTracked}
            onClose={() => setSelectedOppModal(null)}
          />
        </Suspense>
      )}

      {/* QUICK BYOK KEY MODAL */}
      {showQuickByok && (
        <Suspense fallback={null}>
          <ByokModal
            aiState={aiState}
            onUpdateState={handleUpdateAiState}
            onClearProviderKey={handleClearProviderKey}
            onOpenFullControlCentre={() => setActiveRoute('ai-control')}
            onClose={() => setShowQuickByok(false)}
          />
        </Suspense>
      )}

      {/* ACCOUNT & CLOUD SYNC MODAL */}
      {showAccountSync && (
        <Suspense fallback={null}>
          <AccountSyncModal
            session={authSession}
            backendOnline={Boolean(backendHealth)}
            lastSyncedAtIso={lastSyncedAtIso}
            onSessionChanged={(nextSession) => {
              setAuthSession(nextSession);
              if (backendHealth) {
                void fetchBackendVaultKeys().then(setBackendVaultKeys);
              }
            }}
            onSyncCompleted={(res) => {
              if (res.ok && res.syncedAtIso) {
                setLastSyncedAtIso(res.syncedAtIso);
                reloadAllFromStorage();
              }
            }}
            onAccountWiped={() => {
              reloadAllFromStorage();
              setBackendVaultKeys([]);
            }}
            onClose={() => setShowAccountSync(false)}
          />
        </Suspense>
      )}
    </NavigationShell>
  );
}

export default App;
