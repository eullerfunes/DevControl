-- Execute somente no novo projeto DevControl.
begin;
create table public.devcontrol_workspaces (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint state_shape check (
    jsonb_typeof(state) = 'object'
    and state ?& array['projects','clients','tasks','charges','events','checks']
    and jsonb_typeof(state->'projects') = 'array'
    and jsonb_typeof(state->'clients') = 'array'
    and jsonb_typeof(state->'tasks') = 'array'
    and jsonb_typeof(state->'charges') = 'array'
    and jsonb_typeof(state->'events') = 'array'
    and jsonb_typeof(state->'checks') = 'array'
    and octet_length(state::text) <= 5000000
  )
);
alter table public.devcontrol_workspaces enable row level security;
revoke all on public.devcontrol_workspaces from public, anon, authenticated;
grant select, insert, update on public.devcontrol_workspaces to authenticated;
create policy "owner reads" on public.devcontrol_workspaces for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner creates" on public.devcontrol_workspaces for insert to authenticated
  with check (owner_id = (select auth.uid()) and revision = 1);
create policy "owner edits" on public.devcontrol_workspaces for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
commit;
