begin;
do $$begin
 if (select count(*) from devcontrol.workspaces)<>1 or exists(select 1 from devcontrol.login_credentials) or exists(select 1 from devcontrol.login_sessions) then raise exception 'Unexpected DevControl state; migration stopped'; end if;
end$$;
revoke all on public.devcontrol_workspaces from public,anon,authenticated;
revoke all on devcontrol.workspaces from public,anon,authenticated;
revoke all on schema devcontrol from public,anon,authenticated;
alter table devcontrol.workspaces drop constraint workspaces_owner_id_fkey;
update devcontrol.workspaces set owner_id=gen_random_uuid();
create table devcontrol.activation (
 owner_id uuid primary key references devcontrol.workspaces(owner_id),
 email text unique not null,
 code_hash bytea not null,
 expires_at timestamptz not null
);
alter table devcontrol.activation enable row level security;
revoke all on devcontrol.activation from public,anon,authenticated;
grant select,delete on devcontrol.activation to service_role;
create function public.devcontrol_activate(payload jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,devcontrol,extensions as $$
declare a devcontrol.activation%rowtype;
begin
 if coalesce(payload->>'code','') !~ '^[a-f0-9]{64}$' or octet_length(coalesce(payload->>'password','')) not between 12 and 72 or length(coalesce(payload->>'email',''))>254 then return jsonb_build_object('error','invalid_activation'); end if;
 select * into a from devcontrol.activation where email=lower(trim(payload->>'email')) and code_hash=extensions.digest(payload->>'code','sha256') and expires_at>now() for update;
 if not found then return jsonb_build_object('error','invalid_activation'); end if;
 insert into devcontrol.login_credentials(owner_id,email,password_hash) values(a.owner_id,a.email,extensions.crypt(payload->>'password',extensions.gen_salt('bf',12)));
 delete from devcontrol.activation where owner_id=a.owner_id;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.devcontrol_activate(jsonb) from public,anon,authenticated;
grant execute on function public.devcontrol_activate(jsonb) to service_role;
commit;