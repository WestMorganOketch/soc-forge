create or replace function public.claim_automation_events(p_limit integer default 25)
returns table(event_id uuid, event_type text, recipient_email text, payload jsonb, attempts integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Automation service access required';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception using errcode = '22023', message = 'Claim limit must be between 1 and 100';
  end if;
  update public.automation_outbox
  set status = 'failed', locked_at = null, last_error = 'Maximum delivery attempts exceeded'
  where automation_outbox.attempts >= 5
    and (automation_outbox.status = 'pending'
      or (automation_outbox.status = 'processing' and automation_outbox.locked_at < now() - interval '15 minutes'));
  return query
  with claimable as (
    select outbox.id
    from public.automation_outbox outbox
    join public.profiles profile on profile.id = outbox.recipient_user_id and profile.suspended_at is null
    where outbox.attempts < 5
      and (
        outbox.status = 'pending'
        or (outbox.status = 'processing' and outbox.locked_at < now() - interval '15 minutes')
      )
    order by outbox.created_at, outbox.id
    for update of outbox skip locked
    limit p_limit
  ),
  claimed as (
    update public.automation_outbox outbox
    set status = 'processing', attempts = outbox.attempts + 1, locked_at = now()
    from claimable
    where outbox.id = claimable.id
    returning outbox.id, outbox.event_type, outbox.recipient_user_id, outbox.payload, outbox.attempts
  )
  select claimed.id, claimed.event_type, users.email::text, claimed.payload, claimed.attempts
  from claimed
  join auth.users users on users.id = claimed.recipient_user_id;
end;
$$;
revoke all on function public.claim_automation_events(integer) from public, anon, authenticated;
grant execute on function public.claim_automation_events(integer) to service_role;

create or replace function public.enqueue_weekly_cohort_digests(p_week_start date default date_trunc('week', (now() at time zone 'UTC') - interval '7 days')::date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Automation service access required';
  end if;
  if p_week_start is null or p_week_start > (now() at time zone 'UTC')::date then
    raise exception using errcode = '22023', message = 'Digest week start cannot be in the future';
  end if;
  insert into public.automation_outbox(recipient_user_id, event_type, dedupe_key, payload)
  select
    cohort.owner_id,
    'weekly_cohort_digest',
    'cohort:' || cohort.id::text || ':week:' || p_week_start::text,
    jsonb_build_object(
      'cohort_id', cohort.id,
      'cohort_title', cohort.title,
      'week_start', p_week_start,
      'member_count', (
        select count(*) from public.cohort_members member
        join public.profiles learner on learner.id = member.user_id and learner.suspended_at is null
        where member.cohort_id = cohort.id
      ),
      'completed_lessons', (
        select count(*) from public.lesson_progress progress
        join public.cohort_members member on member.user_id = progress.user_id
        where member.cohort_id = cohort.id
          and progress.completed_at >= (p_week_start::timestamp at time zone 'UTC')
          and progress.completed_at < ((p_week_start + 7)::timestamp at time zone 'UTC')
      ),
      'lab_attempts', (
        select count(*) from public.lab_attempts attempt
        join public.cohort_members member on member.user_id = attempt.user_id
        where member.cohort_id = cohort.id
          and attempt.created_at >= (p_week_start::timestamp at time zone 'UTC')
          and attempt.created_at < ((p_week_start + 7)::timestamp at time zone 'UTC')
      ),
      'lab_solves', (
        select count(*) from public.lab_solves solve
        join public.cohort_members member on member.user_id = solve.user_id
        where member.cohort_id = cohort.id
          and solve.solved_at >= (p_week_start::timestamp at time zone 'UTC')
          and solve.solved_at < ((p_week_start + 7)::timestamp at time zone 'UTC')
      )
    )
  from public.cohorts cohort
  join public.profiles facilitator on facilitator.id = cohort.owner_id
    and facilitator.role = 'facilitator' and facilitator.suspended_at is null
  where cohort.active
  on conflict (dedupe_key) do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;
revoke all on function public.enqueue_weekly_cohort_digests(date) from public, anon, authenticated;
grant execute on function public.enqueue_weekly_cohort_digests(date) to service_role;
