import type { CareerProfile } from '../types';

/**
 * Distinguishes a genuinely configured user profile (uploaded CV, skills, CV text,
 * or personal qualification) from an untouched blank starter template.
 */
export function isCareerProfileConfigured(profile: CareerProfile | null | undefined): boolean {
  if (!profile) return false;
  return Boolean(
    profile.cvFileName.trim() ||
      profile.cvText.trim() ||
      profile.skills.length > 0 ||
      profile.qualification.trim() ||
      profile.fullName.trim()
  );
}
