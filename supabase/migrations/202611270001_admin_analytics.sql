create or replace function public.admin_dashboard_metrics()
returns table (
  total_users bigint,
  active_facilitators bigint,
  published_paths bigint,
  published_lessons bigint,
  published_labs bigint,
  completed_lessons bigint,
  lab_attempts bigint,
  lab_solves bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin'::public.member_role) then
    raise exception using errcode = '42501', message = 'Administrator access required';
  end if;
  return query
  select
    (select count(*) from public.profiles),
    (select count(*) from public.profiles p where p.role = 'facilitator' and p.suspended_at is null),
    (select count(*) from public.learning_paths p where p.published),
    (select count(*) from public.lessons l where l.published),
    (select count(*) from public.labs l where l.published),
    (select count(*) from public.lesson_progress p where p.completed_at is not null),
    (select count(*) from public.lab_attempts),
    (select count(*) from public.lab_solves);
end;
$$;
revoke all on function public.admin_dashboard_metrics() from public, anon;
grant execute on function public.admin_dashboard_metrics() to authenticated;
