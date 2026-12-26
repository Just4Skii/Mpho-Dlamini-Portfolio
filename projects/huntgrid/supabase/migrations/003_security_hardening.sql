-- HuntGrid Security Hardening Migration (003)
-- Closes public write exposure on huntgrid_source_health_snapshots by enabling RLS
-- with public read-only SELECT and no anonymous INSERT/UPDATE/DELETE grants.

alter table public.huntgrid_source_health_snapshots enable row level security;

drop policy if exists "huntgrid_source_health_public_read" on public.huntgrid_source_health_snapshots;
create policy "huntgrid_source_health_public_read"
  on public.huntgrid_source_health_snapshots
  for select
  to anon, authenticated
  using (true);

revoke insert, update, delete on public.huntgrid_source_health_snapshots from anon, authenticated;
