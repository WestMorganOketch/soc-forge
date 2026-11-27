create table public.automation_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null,
  event_type text not null check (event_type in (
    'welcome',
    'facilitator_content_submitted',
    'facilitator_content_approved',
    'facilitator_content_rejected',
    'assignment_deadline_reminder',
    'weekly_cohort_digest'
  )),
  dedupe_key text not null unique,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'processing', 'delivered', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  locked_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index automation_outbox_pending_idx on public.automation_outbox(status, created_at);
alter table public.automation_outbox enable row level security;
revoke all on public.automation_outbox from public, anon, authenticated;
grant select, insert, update on public.automation_outbox to service_role;

create or replace function public.enqueue_welcome_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.automation_outbox(recipient_user_id, event_type, dedupe_key, payload)
  values (
    new.id,
    'welcome',
    'welcome:' || new.id::text,
    jsonb_build_object('username', new.raw_user_meta_data ->> 'username')
  )
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
create trigger auth_user_automation_welcome
after insert on auth.users
for each row execute function public.enqueue_welcome_event();

create or replace function public.enqueue_moderation_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
  recipient record;
  event_name text;
  target_title text;
begin
  if new.action = 'content_submitted' then
    event_name := 'facilitator_content_submitted';
    for recipient in
      select p.id as user_id, p.username
      from public.profiles p
      where p.role = 'admin' and p.suspended_at is null
    loop
      insert into public.automation_outbox(recipient_user_id, event_type, dedupe_key, payload)
      values (
        recipient.user_id,
        event_name,
        'audit:' || new.id::text || ':' || recipient.user_id::text,
        jsonb_build_object(
          'content_id', new.entity_id,
          'content_type', new.entity_type,
          'author_username', (select p.username from public.profiles p where p.id = new.actor_id)
        )
      )
      on conflict (dedupe_key) do nothing;
    end loop;
  elsif new.action in ('content_approved', 'content_rejected', 'content_auto_published') then
    if new.entity_type not in ('learning_paths', 'modules', 'lessons', 'labs', 'lab_questions', 'lab_hints', 'lab_solutions') then
      return new;
    end if;
    execute format('select author_id from public.%I where id = $1', new.entity_type)
      into owner_id using new.entity_id;
    if owner_id is null then
      return new;
    end if;
    event_name := case
      when new.action = 'content_rejected' then 'facilitator_content_rejected'
      else 'facilitator_content_approved'
    end;
    execute format(
      'select coalesce(to_jsonb(content) ->> ''title'', to_jsonb(content) ->> ''prompt'', ''Content item'') from public.%I content where id = $1',
      new.entity_type
    ) into target_title using new.entity_id;
    insert into public.automation_outbox(recipient_user_id, event_type, dedupe_key, payload)
    values (
      owner_id,
      event_name,
      'audit:' || new.id::text || ':' || owner_id::text,
      jsonb_build_object(
        'content_id', new.entity_id,
        'content_type', new.entity_type,
        'title', target_title,
        'feedback', new.metadata ->> 'feedback'
      )
    )
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$$;
create trigger admin_audit_automation_outbox
after insert on public.admin_audit_log
for each row execute function public.enqueue_moderation_event();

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

create or replace function public.complete_automation_event(p_event_id uuid, p_success boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Automation service access required';
  end if;
  if p_event_id is null or p_success is null or p_error is not null and length(p_error) > 1000 then
    raise exception using errcode = '22023', message = 'Invalid automation acknowledgement';
  end if;
  update public.automation_outbox outbox
  set status = case when p_success then 'delivered' when attempts >= 5 then 'failed' else 'pending' end,
      delivered_at = case when p_success then now() else null end,
      last_error = case when p_success then null else p_error end,
      locked_at = null
  where outbox.id = p_event_id and outbox.status = 'processing';
  if not found then
    raise exception using errcode = 'P0002', message = 'Automation event is not currently claimed';
  end if;
end;
$$;
revoke all on function public.complete_automation_event(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.complete_automation_event(uuid, boolean, text) to service_role;

create or replace function public.enqueue_assignment_deadline_reminders(p_horizon interval default interval '24 hours')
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
  if p_horizon is null or p_horizon <= interval '0 seconds' or p_horizon > interval '7 days' then
    raise exception using errcode = '22023', message = 'Reminder horizon must be within 7 days';
  end if;
  insert into public.automation_outbox(recipient_user_id, event_type, dedupe_key, payload)
  select
    member.user_id,
    'assignment_deadline_reminder',
    'assignment:' || assignment.id::text || ':' || member.user_id::text || ':' || assignment.due_at::text,
    jsonb_build_object(
      'assignment_id', assignment.id,
      'cohort_title', cohort.title,
      'due_at', assignment.due_at,
      'target_type', case
        when assignment.path_id is not null then 'path'
        when assignment.module_id is not null then 'module'
        else 'lab'
      end,
      'target_id', coalesce(assignment.path_id, assignment.module_id, assignment.lab_id)
    )
  from public.cohort_assignments assignment
  join public.cohorts cohort on cohort.id = assignment.cohort_id and cohort.active
  join public.cohort_members member on member.cohort_id = cohort.id
  join public.profiles learner on learner.id = member.user_id and learner.role = 'learner' and learner.suspended_at is null
  where assignment.due_at > now() and assignment.due_at <= now() + p_horizon
  on conflict (dedupe_key) do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;
revoke all on function public.enqueue_assignment_deadline_reminders(interval) from public, anon, authenticated;
grant execute on function public.enqueue_assignment_deadline_reminders(interval) to service_role;

create or replace function public.enqueue_weekly_cohort_digests(p_week_start date default date_trunc('week', now() at time zone 'UTC')::date)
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
