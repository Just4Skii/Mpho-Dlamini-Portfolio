import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

function mockLiveApis() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('remotive.com')) {
      return new Response(
        JSON.stringify({
          jobs: [
            {
              id: 5001,
              url: 'https://remotive.com/remote-jobs/software-dev/react-engineer-5001',
              title: 'Junior React & TypeScript Engineer',
              company_name: 'Cape Remote Studio',
              category: 'Software Development',
              tags: ['React', 'TypeScript', 'CSS'],
              job_type: 'full_time',
              publication_date: new Date().toISOString(),
              candidate_required_location: 'Worldwide',
              salary: '$18 - $25/hr',
              description: '<p>Build accessible editorial web interfaces in React and TypeScript.</p>',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('arbeitnow.com')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              slug: 'berlin-softwareentwickler-1',
              company_name: 'Alabaster GmbH',
              title: 'Softwareentwickler TypeScript (m/w/d)',
              description: '<p>Join our Berlin team with visa sponsorship and relocation support.</p>',
              remote: false,
              url: 'https://www.arbeitnow.com/jobs/companies/alabaster/berlin-softwareentwickler-1',
              tags: ['TypeScript', 'React'],
              job_types: ['Full-time'],
              location: 'Berlin, Germany',
              created_at: Math.floor(Date.now() / 1000) - 86400,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    // Simulate outage / 404 on other endpoints to confirm graceful isolation
    return new Response('Unavailable', { status: 503 });
  });
}

describe('App end-to-end UI integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('allows immediate search without registration, filters results, syncs URL, and has zero paywall or Mpho PII', async () => {
    mockLiveApis();
    render(<App />);

    // Wait for mocked live feeds to populate
    await waitFor(() => {
      expect(screen.getByText('Junior React & TypeScript Engineer')).toBeTruthy();
      expect(screen.getByText('Softwareentwickler TypeScript (m/w/d)')).toBeTruthy();
    });

    // Zero paywalls, locked countries, or Mpho PII anywhere in rendered UI
    const fullText = document.body.textContent ?? '';
    expect(fullText).not.toMatch(/Hunter Pass|Pro Career|R49\/mo|R99\/mo|Mpho|mphokhumalo/i);
    expect(fullText).toContain('Zero Paywalls');

    // Filter by country Germany using Discover country dropdown
    const countrySelect = screen.getByLabelText(/Filter by country or remote scope/i);
    fireEvent.change(countrySelect, { target: { value: 'DE' } });

    await waitFor(() => {
      expect(screen.getByText('Softwareentwickler TypeScript (m/w/d)')).toBeTruthy();
      expect(screen.queryByText('Junior React & TypeScript Engineer')).toBeNull();
    });

    expect(window.location.search).toContain('country=DE');

    // Reset country and search by keyword
    fireEvent.change(countrySelect, { target: { value: 'All' } });
    const searchInput = screen.getByLabelText(/Search job titles, skills, bursaries, or employers/i);
    fireEvent.change(searchInput, { target: { value: 'Cape Remote' } });

    await waitFor(() => {
      expect(screen.getByText('Junior React & TypeScript Engineer')).toBeTruthy();
      expect(screen.queryByText('Softwareentwickler TypeScript (m/w/d)')).toBeNull();
    });
    expect(window.location.search).toContain('q=Cape+Remote');
  });

  it('opens the 3-Area Opportunity & Application Intelligence drawer with evidence separation and local cover draft', async () => {
    mockLiveApis();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Junior React & TypeScript Engineer')).toBeTruthy();
    });

    const detailButtons = screen.getAllByRole('button', { name: /Intelligence & Prep/i });
    fireEvent.click(detailButtons[0]);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeTruthy();

    // Switch to Application Intelligence tab
    fireEvent.click(screen.getByRole('tab', { name: /Application Intelligence/i }));
    expect(dialog.textContent).toMatch(/Confirmed/i);
    expect(dialog.textContent).toMatch(/Reported|Inferred/i);
    expect(dialog.textContent).toMatch(/Unknown/i);

    // Switch to Your Preparation tab and draft cover note locally without API key
    fireEvent.click(screen.getByRole('tab', { name: /Your Preparation/i }));
    const draftBtn = screen.getByRole('button', { name: /Draft Cover Note/i });
    fireEvent.click(draftBtn);

    await waitFor(() => {
      const textarea = dialog.querySelector('textarea') as HTMLTextAreaElement | null;
      expect(textarea?.value.length).toBeGreaterThan(40);
    });
  });

  it('degrades honestly without fabricated mock listings when all live APIs fail', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network offline'));
    render(<App />);

    await waitFor(() => {
      expect(document.body.textContent).toMatch(/never substitutes fake listings/i);
    });
  });
});
