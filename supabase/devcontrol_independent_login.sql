begin;
create table devcontrol.login_credentials (
 owner_id uuid primary key references devcontrol.workspaces(owner_id),
 email text unique not null,
 password_hash text not null,
 failed_attempts int not null default 0,
 blocked_until timestamptz
);
create table devcontrol.login_sessions (
 token_hash bytea primary key,
 owner_id uuid not null references devcontrol.login_credentials(owner_id) on delete cascade,
 expires_at timestamptz not null
);
alter table devcontrol.login_credentials enable row level security;
alter table devcontrol.login_sessions enable row level security;
revoke all on devcontrol.login_credentials,devcontrol.login_sessions from public,anon,authenticated;
grant usage on schema devcontrol to service_role;
grant select,insert,update,delete on devcontrol.login_credentials,devcontrol.login_sessions to service_role;
grant select,update on devcontrol.workspaces to service_role;
create function public.devcontrol_private_api(op text, payload jsonb, token text default null) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,devcontrol,extensions as $$
declare c devcontrol.login_credentials%rowtype; sid uuid; t text; result jsonb; rev int;
begin
 if op='login' then
  if length(coalesce(payload->>'password',''))>72 or length(coalesce(payload->>'email',''))>254 then return jsonb_build_object('error','invalid_credentials'); end if;
  select * into c from devcontrol.login_credentials where email=lower(trim(payload->>'email')) for update;
  if not found then return jsonb_build_object('error','invalid_credentials'); end if;
  if c.blocked_until>now() then return jsonb_build_object('error','rate_limited'); end if;
  if extensions.crypt(coalesce(payload->>'password',''),c.password_hash) is distinct from c.password_hash then
   update devcontrol.login_credentials set failed_attempts=case when c.blocked_until is not null and c.blocked_until<=now() then 1 else c.failed_attempts+1 end,
   blocked_until=case when (case when c.blocked_until is not null and c.blocked_until<=now() then 1 else c.failed_attempts+1 end)>=5 then now()+interval '5 minutes' else null end where owner_id=c.owner_id;
   return jsonb_build_object('error','invalid_credentials');
  end if;
  update devcontrol.login_credentials set failed_attempts=0,blocked_until=null where owner_id=c.owner_id;
  delete from devcontrol.login_sessions where expires_at<=now();
  t=encode(extensions.gen_random_bytes(32),'hex');
  insert into devcontrol.login_sessions(token_hash,owner_id,expires_at) values(extensions.digest(t,'sha256'),c.owner_id,now()+interval '8 hours');
  return jsonb_build_object('access_token',t,'expires_in',28800,'user',jsonb_build_object('id',c.owner_id));
 end if;
 if token is null or token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','unauthorized'); end if;
 select owner_id into sid from devcontrol.login_sessions where token_hash=extensions.digest(token,'sha256') and expires_at>now();
 if not found then return jsonb_build_object('error','unauthorized'); end if;
 if op='logout' then delete from devcontrol.login_sessions where token_hash=extensions.digest(token,'sha256'); return jsonb_build_object('ok',true); end if;
 if op='load' then select jsonb_build_array(jsonb_build_object('state',state,'revision',revision)) into result from devcontrol.workspaces where owner_id=sid; return coalesce(result,'[]'::jsonb); end if;
 if op='save' then
  rev=(payload->>'revision')::int;
  if rev<2 or jsonb_typeof(payload->'state') is distinct from 'object' or not (payload->'state' ?& array['projects','clients','tasks','charges','events','checks']) or octet_length((payload->'state')::text)>5000000 then return jsonb_build_object('error','invalid_data'); end if;
  update devcontrol.workspaces set state=payload->'state',revision=rev,updated_at=now() where owner_id=sid and revision=rev-1 returning jsonb_build_array(jsonb_build_object('revision',revision)) into result;
  return coalesce(result,'[]'::jsonb);
 end if;
 return jsonb_build_object('error','invalid_operation');
end $$;
revoke all on function public.devcontrol_private_api(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.devcontrol_private_api(text,jsonb,text) to service_role;
commit;