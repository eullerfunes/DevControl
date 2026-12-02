begin;
create schema devcontrol;
revoke all on schema devcontrol from public,anon,authenticated;
grant usage on schema devcontrol to authenticated;
create table devcontrol.workspaces (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 state jsonb not null check (jsonb_typeof(state)='object' and state ?& array['projects','clients','tasks','charges','events','checks'] and octet_length(state::text)<=5000000),
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
alter table devcontrol.workspaces enable row level security;
revoke all on devcontrol.workspaces from public,anon,authenticated;
grant select on devcontrol.workspaces to authenticated;
grant update(state,revision,updated_at) on devcontrol.workspaces to authenticated;
create policy workspace_read on devcontrol.workspaces for select to authenticated using (owner_id=(select auth.uid()));
create policy workspace_edit on devcontrol.workspaces for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create view public.devcontrol_workspaces with (security_invoker=true) as select owner_id,state,revision,updated_at from devcontrol.workspaces;
revoke all on public.devcontrol_workspaces from public,anon,authenticated;
grant select on public.devcontrol_workspaces to authenticated;
grant update(state,revision,updated_at) on public.devcontrol_workspaces to authenticated;
commit;