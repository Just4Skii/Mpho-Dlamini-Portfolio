/**
 * Legacy compatibility module — all hardcoded mock listings and personal details
 * have been removed in favour of live source adapters (src/integrations/) and
 * synthetic dev/test fixtures (src/data/demoFixtures.ts).
 */

import { COUNTRIES } from '../config/countries';
import type { Opportunity } from '../types';
import { createBlankCareerProfile } from './demoFixtures';

export { COUNTRIES };

/** Empty in production; live listings come exclusively from real adapters. */
export const OPPORTUNITIES: Opportunity[] = [];

/** Blank, zero-PII starter profile. */
export const DEFAULT_USER_PROFILE = createBlankCareerProfile({
  id: 'default-general',
  label: 'General / Multi-Track',
  kind: 'general',
});
