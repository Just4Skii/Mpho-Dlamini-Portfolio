import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { createBlankCareerProfile } from '../data/demoFixtures';
import { ProfileSwitcherPopover } from '../components/ui/ProfileSwitcherPopover';
import { isCareerProfileConfigured } from '../utils/profileHelpers';

function mockBasicLiveFeed() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('remotive.com')) {
      return new Response(
        JSON.stringify({
          jobs: [
            {
              id: 8801,
              url: 'https://remotive.com/remote-jobs/customer-support/support-specialist-8801',
              title: 'Remote Customer Support Specialist',
              company_name: 'Karoo Care',
              category: 'Customer Service',
              tags: ['Customer Support', 'Communication'],
              job_type: 'full_time',
              publication_date: new Date().toISOString(),
              candidate_required_location: 'Worldwide',
              salary: '$16 - $22/hr',
              description: '<p>Help everyday customers via email and chat.</p>',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Unavailable', { status: 503 });
  });
}

describe('Career Profile Switcher, Listing Counts, and Landing Page UX', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('distinguishes empty starter templates from configured user CVs in the custom listbox', () => {
    const savedCv = createBlankCareerProfile({
      id: 'saved-1',
      label: 'Customer Support CV',
      cvFileName: 'support-cv.pdf',
      skills: ['Customer Support'],
    });
    const blankTemplate = createBlankCareerProfile({
      id: 'tpl-1',
      label: 'General Career',
    });

    expect(isCareerProfileConfigured(savedCv)).toBe(true);
    expect(isCareerProfileConfigured(blankTemplate)).toBe(false);

    const onSelect = vi.fn();
    render(
      <ProfileSwitcherPopover
        profiles={[blankTemplate, savedCv]}
        activeProfile={blankTemplate}
        onSelectProfile={onSelect}
        onOpenMyCv={() => {}}
      />
    );

    expect(screen.getByText(/No CV set yet/i)).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Change active career profile/i }));
    const listbox = screen.getByRole('listbox', { name: /Career profiles for matching/i });
    expect(listbox.textContent).toContain('Your Saved Profiles');
    expect(listbox.textContent).toContain('Starter Templates (No CV Uploaded)');

    fireEvent.click(screen.getByRole('option', { name: /Customer Support CV/i }));
    expect(onSelect).toHaveBeenCalledWith('saved-1');
  });

  it('keeps category selection separate from career profile, preserves filters on profile switch, and explains zero-match counts honestly', async () => {
    mockBasicLiveFeed();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Remote Customer Support Specialist')).toBeTruthy();
    });

    // No native profile <select> in hero
    expect(document.querySelector('.cobalt-profile-select')).toBeNull();

    // Filter to Bursaries & Scholarships (0 matches out of 1 active)
    fireEvent.click(screen.getByRole('button', { name: /Bursaries & Scholarships/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/1 opportunities are available across HuntGrid, but none match your current filters/i)
      ).toBeTruthy();
    });

    // Status strip distinguishes 0 matching vs total active
    const statusText = screen.getByRole('status').textContent ?? '';
    expect(statusText).toContain('0 matching results');
    expect(statusText).toContain('1 active across HuntGrid');

    // Switching career profile must NOT wipe out the active category filter
    fireEvent.click(screen.getByRole('button', { name: /Change active career profile/i }));
    fireEvent.click(screen.getByRole('option', { name: /Customer Care, Admin & Ops/i }));
    expect(
      screen.getByText(/1 opportunities are available across HuntGrid, but none match your current filters/i)
    ).toBeTruthy();

    // Landing / How HuntGrid works page opens cleanly and returns to Discover
    fireEvent.click(screen.getByRole('button', { name: /How HuntGrid works/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Three simple steps from search to application/i)
      ).toBeTruthy();
    });

    // Multi-word non-contiguous search ("remote support") matches "Remote Customer Support Specialist"
    fireEvent.click(screen.getByRole('button', { name: /Browse Open Jobs/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Discover All/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Discover All/i }));
    const searchInput = screen.getByLabelText(/Search job titles, skills, bursaries, or employers/i);
    fireEvent.change(searchInput, { target: { value: 'remote support' } });
    await waitFor(() => {
      expect(screen.getByText('Remote Customer Support Specialist')).toBeTruthy();
    });
  });
});
