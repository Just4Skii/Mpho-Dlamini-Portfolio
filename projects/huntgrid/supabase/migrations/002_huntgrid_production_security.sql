-- HuntGrid Production Security, Sync Tables, Private CV Storage, and Rich Source Telemetry
-- Builds on 001_huntgrid_schema.sql.

-- 1. Enforce strict multi-user idempotency constraint on Daily Hunt runs
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'uq_huntgrid_daily_hunt_user_profile_tz_day'
  ) then
    alter table public.huntgrid_daily_hunt_runs
      add constraint uq_huntgrid_daily_hunt_user_profile_tz_day
      unique (user_id, profile_id, run_date_tz);
  end if;
end $$;

-- 2. Private Supabase Storage bucket for candidate CV files (never public)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'huntgrid-cvs',
  'huntgrid-cvs',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760;

drop policy if exists "huntgrid_cvs_owner_select" on storage.objects;
create policy "huntgrid_cvs_owner_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'huntgrid-cvs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "huntgrid_cvs_owner_insert" on storage.objects;
create policy "huntgrid_cvs_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'huntgrid-cvs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "huntgrid_cvs_owner_update" on storage.objects;
create policy "huntgrid_cvs_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'huntgrid-cvs'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'huntgrid-cvs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "huntgrid_cvs_owner_delete" on storage.objects;
create policy "huntgrid_cvs_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'huntgrid-cvs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- 3. AI Control Centre Budgets & Assignments (zero plaintext API keys)
create table if not exists public.huntgrid_ai_budgets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  assignments jsonb not null default '{}'::jsonb,
  max_calls_per_session integer not null default 25 check (max_calls_per_session >= 1),
  max_estimated_tokens_per_session integer not null default 60000 check (max_estimated_tokens_per_session >= 500),
  allow_fallback_to_local_deterministic boolean not null default true,
  notify_on_fallback boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.huntgrid_ai_budgets enable row level security;
drop policy if exists "huntgrid_ai_budgets_owner_all" on public.huntgrid_ai_budgets;
create policy "huntgrid_ai_budgets_owner_all"
  on public.huntgrid_ai_budgets
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Saved Searches
create table if not exists public.huntgrid_saved_searches (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_run_at timestamptz,
  primary key (user_id, id)
);

alter table public.huntgrid_saved_searches enable row level security;
drop policy if exists "huntgrid_saved_searches_owner_all" on public.huntgrid_saved_searches;
create policy "huntgrid_saved_searches_owner_all"
  on public.huntgrid_saved_searches
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Saved / User-Submitted Opportunities
create table if not exists public.huntgrid_saved_opportunities (
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text not null,
  opportunity_json jsonb not null,
  is_user_submitted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

alter table public.huntgrid_saved_opportunities enable row level security;
drop policy if exists "huntgrid_saved_opportunities_owner_all" on public.huntgrid_saved_opportunities;
create policy "huntgrid_saved_opportunities_owner_all"
  on public.huntgrid_saved_opportunities
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. User Preferences & Sync Watermark
create table if not exists public.huntgrid_user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  target_currency text not null default 'ZAR',
  active_profile_id text not null default 'default',
  daily_hunt_config jsonb not null default '{}'::jsonb,
  notifications jsonb not null default '{"inAppMorningBriefing":true,"closingSoonReminders":true,"browserNotificationsOptIn":false}'::jsonb,
  analytics_aggregate_only boolean not null default true,
  search_history jsonb not null default '[]'::jsonb,
  daily_hunt_feedback jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.huntgrid_user_preferences enable row level security;
drop policy if exists "huntgrid_user_preferences_owner_all" on public.huntgrid_user_preferences;
create policy "huntgrid_user_preferences_owner_all"
  on public.huntgrid_user_preferences
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 7. Extended Source Health Telemetry Columns
alter table public.huntgrid_source_health_snapshots
  add column if not exists last_success_at timestamptz,
  add column if not exists last_failure_at timestamptz,
  add column if not exists http_status integer,
  add column if not exists returned_listing_count integer not null default 0,
  add column if not exists usable_listing_count integer not null default 0,
  add column if not exists cache_age_seconds integer,
  add column if not exists failure_reason text,
  add column if not exists next_retry_at timestamptz;
