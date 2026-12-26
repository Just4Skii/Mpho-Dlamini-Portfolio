-- HuntGrid Cloud Database Schema (Supabase / PostgreSQL)
-- Enforces POPIA/GDPR privacy boundaries, AES-256-GCM encrypted credential vault metadata,
-- and strict once-per-day per-timezone server-side Daily Hunt idempotency.

create extension if not exists pgcrypto;

-- 1. Multi-CV Career Profiles (private disability preferences stay strictly row-level isolated)
create table if not exists public.huntgrid_profiles (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  kind text not null default 'general',
  country_code text not null default 'ZA',
  region text,
  city text,
  qualification text not null default '',
  nqf_or_framework_level text not null default '',
  experience_level text not null default 'unknown',
  skills jsonb not null default '[]'::jsonb,
  languages jsonb not null default '[]'::jsonb,
  target_countries jsonb not null default '[]'::jsonb,
  target_work_modes jsonb not null default '[]'::jsonb,
  target_roles jsonb not null default '[]'::jsonb,
  portfolio_url text not null default '',
  disability_preference jsonb not null default '{"enabled":false,"preferInclusiveEmployers":false,"accommodationNote":""}'::jsonb,
  cv_file_name text not null default '',
  cv_text text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.huntgrid_profiles enable row level security;
create policy "huntgrid_profiles_owner_all"
  on public.huntgrid_profiles
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. AES-256-GCM Encrypted BYOK & External API Credential Vault
-- Plaintext keys are NEVER persisted; consent_accepted must be true.
create table if not exists public.huntgrid_encrypted_vault (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('gemini', 'openai', 'openrouter', 'adzuna_app_id', 'adzuna_app_key')),
  ciphertext text not null,
  iv text not null,
  auth_tag text not null,
  salt text not null,
  key_hint text not null,
  consent_accepted boolean not null check (consent_accepted = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

alter table public.huntgrid_encrypted_vault enable row level security;
create policy "huntgrid_vault_owner_all"
  on public.huntgrid_encrypted_vault
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Server-Side Daily Hunt Schedules
create table if not exists public.huntgrid_daily_hunt_schedules (
  profile_id text primary key references public.huntgrid_profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  timezone text not null default 'Africa/Johannesburg',
  preferred_local_time text not null default '07:00',
  enabled boolean not null default true,
  paused boolean not null default false,
  target_countries jsonb not null default '["ZA","GB","DE","REMOTE_WORLDWIDE"]'::jsonb,
  query_terms jsonb not null default '["software developer","react","graduate","bursary"]'::jsonb,
  briefing_cap integer not null default 20 check (briefing_cap between 1 and 50),
  deep_intelligence_top_n integer not null default 5 check (deep_intelligence_top_n between 0 and 20),
  last_run_date_tz text,
  updated_at timestamptz not null default now()
);

alter table public.huntgrid_daily_hunt_schedules enable row level security;
create policy "huntgrid_schedules_owner_all"
  on public.huntgrid_daily_hunt_schedules
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Server-Side Daily Hunt Runs with Database-Level 1x/Day Idempotency
create table if not exists public.huntgrid_daily_hunt_runs (
  run_id text primary key,
  profile_id text not null references public.huntgrid_profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  run_date_tz text not null, -- YYYY-MM-DD in user's configured IANA timezone
  timezone text not null,
  mode text not null default 'server-scheduled',
  status text not null default 'completed',
  total_scanned_raw integer not null default 0,
  unique_after_dedupe integer not null default 0,
  filtered_expired_or_removed integer not null default 0,
  curated_briefing_count integer not null default 0,
  overflow_search_count integer not null default 0,
  deep_intelligence_count integer not null default 0,
  summary_json jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz not null default now(),
  constraint uq_huntgrid_daily_hunt_once_per_tz_day unique (profile_id, run_date_tz)
);

alter table public.huntgrid_daily_hunt_runs enable row level security;
create policy "huntgrid_runs_owner_all"
  on public.huntgrid_daily_hunt_runs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Application Tracker (11 lifecycle statuses, human-approved cover notes only)
create table if not exists public.huntgrid_tracked_applications (
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text not null,
  status text not null check (status in (
    'interested', 'saved', 'preparing', 'ready-to-apply', 'applied',
    'assessment', 'interview', 'offer', 'rejected', 'withdrawn', 'expired'
  )),
  profile_id text references public.huntgrid_profiles(id) on delete set null,
  cv_file_name text,
  opportunity_snapshot jsonb not null default '{}'::jsonb,
  notes text not null default '',
  follow_up_date timestamptz,
  tailored_cover_note text not null default '',
  cover_note_approved boolean not null default false,
  applied_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

alter table public.huntgrid_tracked_applications enable row level security;
create policy "huntgrid_tracker_owner_all"
  on public.huntgrid_tracked_applications
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. Source Health Audit Snapshots (non-PII operational telemetry)
create table if not exists public.huntgrid_source_health_snapshots (
  id bigserial primary key,
  source_id text not null,
  source_name text not null,
  access_status text not null,
  status text not null,
  item_count integer not null default 0,
  latency_ms integer,
  error_message text,
  checked_at timestamptz not null default now()
);

create index if not exists idx_huntgrid_source_health_checked_at
  on public.huntgrid_source_health_snapshots (source_id, checked_at desc);
