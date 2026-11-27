create or replace function public.admin_set_account_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role public.member_role;
begin
  if not public.has_role('admin'::public.member_role) or p_user_id is null or p_active is null then
    raise exception using errcode = '42501', message = 'Administrator access required';
  end if;
  select p.role into strict target_role from public.profiles p where p.id = p_user_id;
  if target_role = 'admin' then
    raise exception using errcode = '22023', message = 'Administrator accounts cannot be deactivated here';
  end if;

  update public.profiles
  set suspended_at = case when p_active then null else now() end
  where id = p_user_id;

  insert into public.admin_audit_log(actor_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    case when p_active then 'account_reactivated' else 'account_deactivated' end,
    'profile',
    p_user_id,
    jsonb_build_object('role', target_role)
  );
end;
$$;
revoke all on function public.admin_set_account_active(uuid, boolean) from public, anon;
grant execute on function public.admin_set_account_active(uuid, boolean) to authenticated;
