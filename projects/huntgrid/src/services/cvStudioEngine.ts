/**
 * HuntGrid CV Studio Local Intelligence Engine (0-API-Key Baseline)
 *
 * Powers CVMaker-style effortless UX completely locally in the browser:
 * - Role-contextual "Often asked for <Desired job title>" one-click skill pills
 * - Real-time CV Strength Score (0-100) with actionable "+pts" Fix / Suggest jumps
 * - Deterministic local fallback for "Write for me" and 6-mode text polishing
 */

import type { CareerProfile, CareerProfileKind } from '../types';
import type { CvDraft } from './storage';

export type CvStudioStepId =
  | 'personal'
  | 'work'
  | 'education'
  | 'skills'
  | 'summary'
  | 'languages'
  | 'extras';

export interface CvScoreSuggestion {
  id: string;
  label: string;
  points: number;
  step: CvStudioStepId;
  actionKind: 'fix' | 'suggest';
}

export interface CvStrengthScoreReport {
  score: number;
  tier: 'Needs work' | 'Fair' | 'Good' | 'Excellent';
  completedCount: number;
  totalChecks: number;
  suggestions: CvScoreSuggestion[];
}

const ROLE_SKILL_PRESETS: ReadonlyArray<{
  pattern: RegExp;
  skills: readonly string[];
}> = [
  {
    pattern: /\b(?:cashier|retail|shop|store|merchandis|till|clerk|sales\s+assistant)\b/i,
    skills: [
      'Cash Handling',
      'POS Operation',
      'Customer Service',
      'Stock Replenishment',
      'Inventory Counts',
      'Till Reconciliation',
      'Loss Prevention',
      'Attention to Detail',
    ],
  },
  {
    pattern: /\b(?:nurse|nursing|care\s*giver|carer|medical|clinic|hospital|pharmacy|health|paramedic)\b/i,
    skills: [
      'Patient Care',
      'Vital Signs Monitoring',
      'Wound Care',
      'Infection Control',
      'Medication Administration',
      'Clinical Documentation',
      'First Aid / CPR',
      'Empathetic Communication',
    ],
  },
  {
    pattern: /\b(?:admin|reception|secretary|office|personal\s+assistant|data\s+entry|clerk|coordinator)\b/i,
    skills: [
      'Office Administration',
      'Microsoft Excel',
      'Microsoft Word',
      'Diary & Scheduling',
      'Data Entry',
      'Document Filing',
      'Email & Phone Etiquette',
      'Time Management',
    ],
  },
  {
    pattern: /\b(?:customer|call\s*cent|support\s+agent|help\s*desk|bpo|service\s+advisor)\b/i,
    skills: [
      'Customer Support',
      'Conflict Resolution',
      'Active Listening',
      'CRM Systems',
      'Live Chat & Email Support',
      'First-Call Resolution',
      'Ticket Escalation',
      'Clear Communication',
    ],
  },
  {
    pattern: /\b(?:driver|delivery|truck|forklift|warehouse|logistics|courier|dispatch|supply\s+chain)\b/i,
    skills: [
      'Valid Driver Licence',
      'Safe Route Planning',
      'Vehicle Safety Checks',
      'Loading & Unloading',
      'Stock Picking & Packing',
      'Inventory Control',
      'Delivery Documentation',
      'Punctuality & Reliability',
    ],
  },
  {
    pattern: /\b(?:electrician|plumber|mechanic|welder|carpenter|artisan|technician|maintenance|solar|hvac|fitter)\b/i,
    skills: [
      'Fault Finding & Repairs',
      'Preventative Maintenance',
      'Health & Safety (OHS)',
      'Reading Technical Drawings',
      'Hand & Power Tools',
      'Quality Inspection',
      'Site Compliance',
      'Problem Solving',
    ],
  },
  {
    pattern: /\b(?:accountant|bookkeep|finance|payroll|audit|tax|credit|billing|bank)\b/i,
    skills: [
      'Bookkeeping',
      'Bank Reconciliations',
      'Invoicing & Billing',
      'Microsoft Excel',
      'Accounts Payable / Receivable',
      'Financial Reporting',
      'Payroll Administration',
      'Attention to Detail',
    ],
  },
  {
    pattern: /\b(?:chef|cook|waiter|waitress|barista|bartend|hotel|housekeep|hospitality|catering|kitchen)\b/i,
    skills: [
      'Food Safety & Hygiene',
      'Guest Service',
      'Order Preparation',
      'Front Desk & Check-In',
      'Stock Rotation',
      'Team Coordination',
      'Time Management',
      'Point of Sale (POS)',
    ],
  },
  {
    pattern: /\b(?:teacher|educator|tutor|lecturer|child\s*care|ecd|school|trainer)\b/i,
    skills: [
      'Lesson Planning',
      'Classroom Management',
      'Student Assessment',
      'Curriculum Delivery',
      'Parent Communication',
      'Child Safeguarding',
      'Patience & Mentoring',
      'Presentation Skills',
    ],
  },
  {
    pattern: /\b(?:security|guard|patrol|cctv|access\s+control|safety\s+officer)\b/i,
    skills: [
      'Access Control',
      'Site Patrols',
      'CCTV Monitoring',
      'Incident Reporting',
      'Emergency Response',
      'Visitor Management',
      'Conflict De-escalation',
      'Vigilance & Integrity',
    ],
  },
  {
    pattern: /\b(?:developer|engineer|programmer|software|frontend|backend|full[- ]?stack|data\s+analyst|it\s+support)\b/i,
    skills: [
      'TypeScript',
      'JavaScript',
      'SQL',
      'Git',
      'REST APIs',
      'Problem Solving',
      'Testing & Debugging',
      'Technical Documentation',
    ],
  },
];

const CATEGORY_FALLBACK_SKILLS: Record<CareerProfileKind, readonly string[]> = {
  general: [
    'Communication',
    'Customer Service',
    'Microsoft Office',
    'Time Management',
    'Teamwork',
    'Problem Solving',
    'Reliability',
    'Attention to Detail',
  ],
  'support-ops': [
    'Customer Service',
    'Office Administration',
    'Microsoft Excel',
    'Data Entry',
    'Scheduling',
    'Email & Phone Etiquette',
    'CRM Systems',
    'Problem Solving',
  ],
  healthcare: [
    'Patient Care',
    'Vital Signs Monitoring',
    'Wound Care',
    'Infection Control',
    'First Aid / CPR',
    'Clinical Record Keeping',
    'Medication Safety',
    'Empathy & Teamwork',
  ],
  'finance-business': [
    'Bookkeeping',
    'Microsoft Excel',
    'Invoicing',
    'Reconciliations',
    'Sales Support',
    'Financial Reporting',
    'Client Relations',
    'Attention to Detail',
  ],
  'hospitality-retail': [
    'Cash Handling',
    'POS Operation',
    'Customer Service',
    'Stock Management',
    'Food Safety & Hygiene',
    'Merchandising',
    'Shift Teamwork',
    'Conflict Resolution',
  ],
  'trades-logistics': [
    'Health & Safety (OHS)',
    'Warehouse & Inventory',
    'Safe Driving',
    'Preventative Maintenance',
    'Fault Diagnosis',
    'Equipment Operation',
    'Stock Dispatch',
    'Quality Control',
  ],
  'education-public': [
    'Lesson Planning',
    'Tutoring & Mentoring',
    'Classroom Support',
    'Public Speaking',
    'Report Writing',
    'Community Outreach',
    'Record Keeping',
    'Microsoft Office',
  ],
  'graduate-bursary': [
    'Academic Research',
    'Microsoft Excel',
    'Report Writing',
    'Presentation Skills',
    'Time Management',
    'Team Collaboration',
    'Analytical Thinking',
    'Fast Learner',
  ],
  'it-dev': [
    'JavaScript',
    'TypeScript',
    'SQL',
    'Git',
    'Technical Support',
    'Troubleshooting',
    'Testing & QA',
    'Documentation',
  ],
  custom: [
    'Communication',
    'Time Management',
    'Problem Solving',
    'Teamwork',
    'Customer Service',
    'Microsoft Office',
    'Organisation',
    'Adaptability',
  ],
};

export function suggestSkillsForJobTitle(
  desiredJobTitle: string,
  category: CareerProfileKind = 'general',
  existingSkills: readonly string[] = []
): string[] {
  const existingLower = new Set(existingSkills.map((s) => s.trim().toLowerCase()));
  const trimmedTitle = desiredJobTitle.trim();

  let pool: readonly string[] = CATEGORY_FALLBACK_SKILLS[category] ?? CATEGORY_FALLBACK_SKILLS.general;
  if (trimmedTitle) {
    const matched = ROLE_SKILL_PRESETS.find((preset) => preset.pattern.test(trimmedTitle));
    if (matched) {
      pool = matched.skills;
    }
  }

  return pool.filter((s) => !existingLower.has(s.toLowerCase())).slice(0, 8);
}

export const LANGUAGE_PROFICIENCY_OPTIONS: readonly string[] = [
  'Native speaker',
  'C2 — Mastered',
  'C1 — Proficient',
  'B2 — Upper Intermediate',
  'B1 — Conversational',
  'A2 — Elementary',
  'A1 — Beginner',
  'Fluent',
  'Intermediate',
  'Basic',
];

export const SKILL_LEVEL_CYCLE: readonly string[] = [
  'Standard',
  'Beginner',
  'Intermediate',
  'Advanced',
  'Expert',
];

export const EXTRA_SECTION_CATALOG: ReadonlyArray<{
  kind: 'certificates' | 'courses' | 'internships' | 'volunteering' | 'hobbies' | 'references' | 'custom';
  title: string;
  description: string;
  placeholder: string;
}> = [
  {
    kind: 'certificates',
    title: 'Certificates & Licences',
    description: 'First Aid, Code 10/14 Licence, PSIRA, Trade Test, Food Hygiene, etc.',
    placeholder: 'e.g. First Aid Level 1 (2025)\nCode 10 Driver Licence with PrDP',
  },
  {
    kind: 'courses',
    title: 'Courses & Training',
    description: 'Short courses, workshops, or online training completed.',
    placeholder: 'e.g. Microsoft Excel Intermediate — 2025',
  },
  {
    kind: 'internships',
    title: 'Internships & Learnerships',
    description: 'Work-integrated learning, WIL placements, or practicals.',
    placeholder: 'e.g. Retail Learnership — Local Supermarket (2024)',
  },
  {
    kind: 'volunteering',
    title: 'Volunteering & Community',
    description: 'Community support, tutoring, youth projects, or charity work.',
    placeholder: 'e.g. Weekend Youth Reading Tutor — Community Library (2023–2025)',
  },
  {
    kind: 'references',
    title: 'References',
    description: 'Referees or a clean "Available upon request" line.',
    placeholder: 'e.g. Ms. Thandi Mokoena — Store Manager, Sample Store (082 000 0000)',
  },
  {
    kind: 'hobbies',
    title: 'Interests & Hobbies',
    description: 'Brief personal interests that show teamwork or initiative.',
    placeholder: 'e.g. Community soccer, reading, cooking',
  },
];

/**
 * Computes an instant, transparent 0-100 CV Strength Score with actionable Fix / Suggest items.
 */
export function computeCvStrengthScore(
  profile: CareerProfile,
  draft: CvDraft
): CvStrengthScoreReport {
  const checks: Array<{
    passed: boolean;
    points: number;
    suggestion: CvScoreSuggestion;
  }> = [];

  const hasName = profile.fullName.trim().length >= 2;
  const hasContact = Boolean(profile.email.trim() || profile.phone.trim());
  const hasDesiredTitle = Boolean(draft.desiredJobTitle?.trim() || profile.targetRoles.length > 0);
  const validJobs = (draft.jobs ?? []).filter((j) => j.title.trim() || j.employer.trim());
  const hasWorkHistory = validJobs.length > 0 || draft.experience.trim().length >= 20;
  const hasDetailedWork =
    validJobs.some((j) => j.duties.trim().length >= 60) || draft.experience.trim().length >= 100;
  const hasEducation = Boolean(
    (draft.educationItems ?? []).some((e) => e.degree.trim() || e.institution.trim()) ||
      draft.education.trim().length >= 5 ||
      profile.qualification.trim().length >= 3
  );
  const hasEnoughSkills = profile.skills.length >= 5;
  const hasGoodSummary = (draft.summary ?? '').trim().length >= 80;
  const hasLanguages = profile.languages.length >= 1;
  const hasCity = Boolean(profile.city.trim());

  checks.push(
    {
      passed: hasName,
      points: 12,
      suggestion: {
        id: 'name',
        label: 'Add your full name',
        points: 12,
        step: 'personal',
        actionKind: 'fix',
      },
    },
    {
      passed: hasContact,
      points: 12,
      suggestion: {
        id: 'contact',
        label: 'Add an email address or phone number',
        points: 12,
        step: 'personal',
        actionKind: 'fix',
      },
    },
    {
      passed: hasCity,
      points: 6,
      suggestion: {
        id: 'city',
        label: 'Add your city or town',
        points: 6,
        step: 'personal',
        actionKind: 'fix',
      },
    },
    {
      passed: hasDesiredTitle,
      points: 10,
      suggestion: {
        id: 'desired-title',
        label: 'Set your desired job title (unlocks tailored skill ideas)',
        points: 10,
        step: 'personal',
        actionKind: 'fix',
      },
    },
    {
      passed: hasWorkHistory,
      points: 15,
      suggestion: {
        id: 'work',
        label: 'Add at least one job, internship, or volunteering role',
        points: 15,
        step: 'work',
        actionKind: 'fix',
      },
    },
    {
      passed: hasDetailedWork,
      points: 10,
      suggestion: {
        id: 'work-detail',
        label: 'Describe your key duties (aim for 150–400 characters)',
        points: 10,
        step: 'work',
        actionKind: 'suggest',
      },
    },
    {
      passed: hasEducation,
      points: 12,
      suggestion: {
        id: 'education',
        label: 'Add your school, college, university, or certificate',
        points: 12,
        step: 'education',
        actionKind: 'fix',
      },
    },
    {
      passed: hasEnoughSkills,
      points: 10,
      suggestion: {
        id: 'skills',
        label: `Add at least 5 relevant skills (${profile.skills.length}/5 added)`,
        points: 10,
        step: 'skills',
        actionKind: 'suggest',
      },
    },
    {
      passed: hasGoodSummary,
      points: 10,
      suggestion: {
        id: 'summary',
        label: 'Write a 2–3 sentence profile summary',
        points: 10,
        step: 'summary',
        actionKind: 'suggest',
      },
    },
    {
      passed: hasLanguages,
      points: 3,
      suggestion: {
        id: 'languages',
        label: 'List the languages you speak',
        points: 3,
        step: 'languages',
        actionKind: 'fix',
      },
    }
  );

  const score = checks.reduce((sum, c) => sum + (c.passed ? c.points : 0), 0);
  const completedCount = checks.filter((c) => c.passed).length;
  const tier: CvStrengthScoreReport['tier'] =
    score >= 85 ? 'Excellent' : score >= 65 ? 'Good' : score >= 40 ? 'Fair' : 'Needs work';

  return {
    score,
    tier,
    completedCount,
    totalChecks: checks.length,
    suggestions: checks.filter((c) => !c.passed).map((c) => c.suggestion),
  };
}

export function buildLocalSummaryDraft(profile: CareerProfile, draft: CvDraft): string {
  const role = draft.desiredJobTitle?.trim() || profile.targetRoles[0] || 'motivated candidate';
  const city = profile.city.trim();
  const topSkills = profile.skills.slice(0, 4).join(', ');
  const firstJob = (draft.jobs ?? []).find((j) => j.title.trim() || j.employer.trim());
  const qual =
    (draft.educationItems ?? []).find((e) => e.degree.trim())?.degree.trim() ||
    profile.qualification.trim();

  const parts: string[] = [];
  parts.push(
    `Reliable and detail-oriented ${role}${city ? ` based in ${city}` : ''}${
      firstJob?.title ? ` with practical experience as a ${firstJob.title}${firstJob.employer ? ` at ${firstJob.employer}` : ''}` : ''
    }.`
  );
  if (qual) {
    parts.push(`Holds ${qual}.`);
  }
  if (topSkills) {
    parts.push(`Brings strong capabilities in ${topSkills} and a commitment to dependable, high-quality work.`);
  }
  return parts.join(' ');
}
