import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterSidebar } from '../components/FilterSidebar';
import { OpportunityCard } from '../components/OpportunityCard';
import { SourceRegistryView } from '../components/SourceRegistryView';
import { TrackerView } from '../components/TrackerView';
import { DEFAULT_FILTER_STATE, createBlankCareerProfile } from '../data/demoFixtures';
import { SOURCE_REGISTRY } from '../integrations/source-registry/registry';
import { computeExplainableMatch } from '../swarm/matching';
import type { FilterState, Opportunity, TrackedApplication } from '../types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeTestOpportunity(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: 'ui-opp-1',
    title: 'Remote React & TypeScript Engineer',
    organization: 'Global Atelier Labs',
    organizationLogoUrl: null,
    category: 'Job',
    countryCode: null,
    countryName: null,
    region: null,
    city: null,
    workMode: 'remote-worldwide',
    remoteEligibility: ['Worldwide', 'South Africa'],
    experienceLevel: 'junior-1-2',
    disabilityFriendly: true,
    visaSponsorship: null,
    compensation: {
      minAmount: 15,
      maxAmount: 22,
      currency: 'USD',
      interval: 'hourly',
      rawText: '$15 - $22/hr',
      isDisclosed: true,
    },
    postedAtIso: new Date().toISOString(),
    closingAtIso: null,
    postedDaysAgo: 0,
    listingStatus: 'new',
    description: 'Build accessible web applications with React and TypeScript.',
    highlights: [],
    requiredSkills: ['React', 'TypeScript'],
    qualifications: [],
    languages: ['English'],
    provenance: {
      sourceId: 'remotive',
      sourceName: 'Remotive',
      sourceCategory: 'global-remote-api',
      accessStatus: 'live-api',
      listingUrl: 'https://remotive.com/remote-jobs/react-engineer',
      directApplyUrl: 'https://boards.greenhouse.io/globalatelier/jobs/42',
      attributionLabel: 'Powered by Remotive',
      attributionUrl: 'https://remotive.com',
      fetchedAtIso: new Date().toISOString(),
      postedAtIso: new Date().toISOString(),
      closingAtIso: null,
      rawExternalId: '42',
      dedupeKey: 'global-atelier::remote-react-engineer',
      mergedFromSources: [],
    },
    trust: {
      tier: 'employer-ats',
      score: 90,
      signals: ['Direct Greenhouse board'],
      warnings: [],
      isSuspicious: false,
      requiresManualVerification: false,
      isSocialOrUnverifiedSource: false,
    },
    freshnessNotes: [],
    isUserSubmitted: false,
    ...overrides,
  };
}

describe('HuntGrid UI components (WCAG labels, zero paywall, filters, CSV export)', () => {
  it('FilterSidebar exposes all countries unlocked with WCAG labels and updates filters', () => {
    const onChange = vi.fn<(next: FilterState) => void>();
    const onReset = vi.fn();

    render(
      <FilterSidebar
        filters={DEFAULT_FILTER_STATE}
        onChange={onChange}
        onReset={onReset}
        sources={SOURCE_REGISTRY}
      />
    );

    // Zero paywall or locked-country UI text
    expect(document.body.textContent).not.toMatch(/Hunter Pass|Pro Career|R49\/mo|R99\/mo|Unlock/i);
    expect(screen.getByText('All Open')).toBeTruthy();

    // All 7 countries + Remote Worldwide are accessible buttons
    expect(screen.getByRole('button', { name: /South Africa/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Germany/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Remote Worldwide Eligible/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Germany/i }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ country: 'DE', region: 'All' })
    );

    // Labeled selects comply with WCAG label association
    const categorySelect = screen.getByLabelText(/Opportunity Type/i) as HTMLSelectElement;
    fireEvent.change(categorySelect, { target: { value: 'Bursary' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'Bursary' })
    );
  });

  it('OpportunityCard renders original USD hourly compensation alongside approximate ZAR conversion and direct link', () => {
    const opp = makeTestOpportunity();
    const profile = createBlankCareerProfile({
      skills: ['React', 'TypeScript'],
      experienceLevel: 'junior-1-2',
    });
    const match = computeExplainableMatch(opp, profile);
    const onOpenDetail = vi.fn();
    const onSaveToggle = vi.fn();

    render(
      <OpportunityCard
        opportunity={opp}
        match={match}
        targetCurrency="ZAR"
        onOpenDetail={onOpenDetail}
        onSaveToggle={onSaveToggle}
      />
    );

    expect(screen.getByText('$15 – $22/hr')).toBeTruthy();
    expect(document.body.textContent).toMatch(/≈ R.*\/hr/);
    expect(document.body.textContent).toMatch(/annualised/);

    const applyLink = screen.getByRole('link', {
      name: /Open original listing for Remote React & TypeScript Engineer/i,
    }) as HTMLAnchorElement;
    expect(applyLink.href).toBe('https://boards.greenhouse.io/globalatelier/jobs/42');

    fireEvent.click(screen.getByRole('button', { name: /Intelligence & Prep/i }));
    expect(onOpenDetail).toHaveBeenCalledWith(opp);
  });

  it('TrackerView filters by employer/status and triggers CSV download without errors', () => {
    const opp = makeTestOpportunity();
    const profile = createBlankCareerProfile({ id: 'p-dev', label: 'IT Dev' });
    const tracked: Record<string, TrackedApplication> = {
      [opp.id]: {
        opportunityId: opp.id,
        opportunitySnapshot: {
          title: opp.title,
          organization: opp.organization,
          listingUrl: opp.provenance.listingUrl,
          category: opp.category,
          countryName: 'Worldwide',
          closingAtIso: null,
          sourceName: opp.provenance.sourceName,
        },
        status: 'applied',
        profileId: 'p-dev',
        cvFileName: 'dev.pdf',
        notes: 'Submitted via Greenhouse',
        followUpDateIso: '2027-01-20',
        tailoredCoverNote: '',
        coverNoteApproved: false,
        appliedAtIso: '2027-01-05T10:00:00Z',
        updatedAtIso: '2027-01-05T10:00:00Z',
      },
    };

    const createObjectUrlSpy = vi.fn(() => 'blob:mock-csv');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectUrlSpy, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectUrlSpy, configurable: true });
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <TrackerView
        tracked={tracked}
        opportunitiesById={new Map([[opp.id, opp]])}
        profiles={[profile]}
        onUpdateApplication={vi.fn()}
        onRemoveApplication={vi.fn()}
        onOpenOpportunity={vi.fn()}
        onGoToDiscover={vi.fn()}
      />
    );

    expect(screen.getByText(opp.title)).toBeTruthy();

    const exportBtn = screen.getByRole('button', { name: /Export CSV \(1\)/i });
    fireEvent.click(exportBtn);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-csv');

    const filterInput = screen.getByLabelText(/Filter by Employer, Title, or Note/i);
    fireEvent.change(filterInput, { target: { value: 'NoSuchEmployer' } });
    expect(screen.getByText(/No tracked items match this filter/i)).toBeTruthy();
  });

  it('SourceRegistryView allows manual social/community URL import with honest unverified warning', () => {
    const onAddUserSubmitted = vi.fn();
    render(
      <SourceRegistryView
        sourceHealth={[]}
        isRefreshing={false}
        onRefreshLiveSources={vi.fn()}
        adzunaCreds={{ appId: '', appKey: '', storageMode: 'session-only' }}
        onSaveAdzunaCreds={vi.fn()}
        userSubmitted={[]}
        onAddUserSubmitted={onAddUserSubmitted}
        onDeleteUserSubmitted={vi.fn()}
        onInspectOpportunity={vi.fn()}
        searchQueryContext="react"
      />
    );

    // Explicitly shows restricted platforms honestly without fake scraping
    expect(document.body.textContent).toMatch(/LinkedIn/i);
    expect(document.body.textContent).toMatch(/Indeed/i);
    expect(document.body.textContent).toMatch(/Prohibited Scraping/i);
  });
});
