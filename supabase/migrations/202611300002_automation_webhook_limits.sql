create table private.automation_webhook_nonces (
  nonce uuid primary key,
  created_at timestamptz not null default now()
);
revoke all on private.automation_webhook_nonces from public, anon, authenticated, service_role;

create or replace function public.register_automation_webhook_request(p_nonce uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_requests integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Automation service access required';
  end if;
  if p_nonce is null then
    raise exception using errcode = '22023', message = 'Automation nonce is required';
  end if;
  perform pg_advisory_xact_lock(894372615);
  delete from private.automation_webhook_nonces
  where created_at < now() - interval '10 minutes';
  if exists (select 1 from private.automation_webhook_nonces where nonce = p_nonce) then
    raise exception using errcode = '23505', message = 'AUTOMATION_REQUEST_REPLAYED';
  end if;
  select count(*)::integer into recent_requests
  from private.automation_webhook_nonces
  where created_at >= now() - interval '1 minute';
  if recent_requests >= 60 then
    raise exception using errcode = 'P0001', message = 'AUTOMATION_RATE_LIMITED';
  end if;
  insert into private.automation_webhook_nonces(nonce) values (p_nonce);
end;
$$;
revoke all on function public.register_automation_webhook_request(uuid) from public, anon, authenticated;
grant execute on function public.register_automation_webhook_request(uuid) to service_role;
