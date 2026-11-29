alter table public.modules
  add column if not exists parent_module_id uuid references public.modules(id) on delete cascade,
  add column if not exists week_number integer check (week_number is null or week_number > 0);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.modules'::regclass and conname = 'modules_parent_not_self'
  ) then
    alter table public.modules
      add constraint modules_parent_not_self check (parent_module_id is null or parent_module_id <> id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.modules'::regclass and conname = 'modules_week_only_on_root'
  ) then
    alter table public.modules
      add constraint modules_week_only_on_root check (week_number is null or parent_module_id is null);
  end if;
end;
$$;

create unique index if not exists modules_path_week_unique
  on public.modules(path_id, week_number)
  where week_number is not null;
create index if not exists modules_parent_idx
  on public.modules(parent_module_id, display_order);

create or replace function public.validate_module_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_path_id uuid;
  parent_parent_id uuid;
begin
  if new.parent_module_id is null then
    return new;
  end if;
  if new.parent_module_id = new.id then
    raise exception using errcode = '23514', message = 'A module cannot be its own parent';
  end if;
  select m.path_id, m.parent_module_id
    into parent_path_id, parent_parent_id
    from public.modules m
    where m.id = new.parent_module_id;
  if not found or parent_path_id is distinct from new.path_id or parent_parent_id is not null then
    raise exception using errcode = '23514', message = 'A sub-module must belong to a root module in the same path';
  end if;
  return new;
end;
$$;
drop trigger if exists modules_hierarchy_guard on public.modules;
create trigger modules_hierarchy_guard
before insert or update of path_id, parent_module_id on public.modules
for each row execute function public.validate_module_hierarchy();

alter table public.lesson_progress
  add column if not exists started_at timestamptz not null default now(),
  add column if not exists checkpoint_passed_at timestamptz;

update public.lesson_progress
set completed_at = null
where completed_at is not null and checkpoint_passed_at is null;

create table if not exists public.cohort_module_unlock_overrides (
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  module_id uuid not null references public.modules(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  reason text not null check (length(reason) between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key (cohort_id, module_id)
);
alter table public.cohort_module_unlock_overrides enable row level security;

create or replace function public.guard_cohort_module_unlock_override()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cohort_owner uuid;
  root_module_id uuid;
  module_published boolean;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  select c.owner_id into cohort_owner from public.cohorts c where c.id = new.cohort_id;
  if public.has_role('admin'::public.member_role) then
    new.created_by := auth.uid();
  elsif not public.has_role('facilitator'::public.member_role)
    or cohort_owner is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Cohort owner or admin access required';
  else
    new.created_by := auth.uid();
  end if;
  select coalesce(m.parent_module_id, m.id), m.published and p.published
    into root_module_id, module_published
    from public.modules m
    join public.learning_paths p on p.id = m.path_id
    where m.id = new.module_id;
  if root_module_id is distinct from new.module_id or not coalesce(module_published, false) then
    raise exception using errcode = '22023', message = 'Unlock overrides require a published week module';
  end if;
  return new;
end;
$$;
drop trigger if exists cohort_module_unlock_override_guard on public.cohort_module_unlock_overrides;
create trigger cohort_module_unlock_override_guard
before insert or update on public.cohort_module_unlock_overrides
for each row execute function public.guard_cohort_module_unlock_override();

drop policy if exists "Cohort members can view unlock overrides" on public.cohort_module_unlock_overrides;
create policy "Cohort members can view unlock overrides"
on public.cohort_module_unlock_overrides for select to authenticated
using (
  public.has_role('admin'::public.member_role)
  or exists (
    select 1 from public.cohorts c
    where c.id = cohort_id and c.owner_id = (select auth.uid())
  )
  or exists (
    select 1 from public.cohort_members cm
    where cm.cohort_id = cohort_id and cm.user_id = (select auth.uid())
  )
);
drop policy if exists "Cohort owners can manage unlock overrides" on public.cohort_module_unlock_overrides;
create policy "Cohort owners can manage unlock overrides"
on public.cohort_module_unlock_overrides for all to authenticated
using (
  public.has_role('admin'::public.member_role)
  or exists (
    select 1 from public.cohorts c
    where c.id = cohort_id and c.owner_id = (select auth.uid())
  )
)
with check (
  public.has_role('admin'::public.member_role)
  or exists (
    select 1 from public.cohorts c
    where c.id = cohort_id and c.owner_id = (select auth.uid())
  )
);
grant select, insert, update, delete on public.cohort_module_unlock_overrides to authenticated;
grant all on public.cohort_module_unlock_overrides to service_role;

create or replace function public.assert_week_unlocked_for_learner(
  p_user_id uuid,
  p_module_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  root_module_id uuid;
  root_path_id uuid;
  current_week integer;
begin
  if not exists (
    select 1 from public.profiles profile
    where profile.id = p_user_id and profile.role = 'learner' and profile.suspended_at is null
  ) then
    raise exception using errcode = '42501', message = 'Active learner access is required';
  end if;
  select root.id, root.path_id, root.week_number
    into root_module_id, root_path_id, current_week
    from public.modules module
    join public.modules root on root.id = coalesce(module.parent_module_id, module.id)
    where module.id = p_module_id;
  if not found then
    raise exception using errcode = '42501', message = 'Learning module not found';
  end if;
  if current_week is null or current_week <= 1 then
    return;
  end if;
  if not exists (
    select 1 from public.modules previous_week
    where previous_week.path_id = root_path_id
      and previous_week.parent_module_id is null
      and previous_week.week_number = current_week - 1
      and previous_week.published
  ) then
    return;
  end if;
  if exists (
    select 1
    from public.cohort_module_unlock_overrides override
    join public.cohort_members member on member.cohort_id = override.cohort_id
    where override.module_id = root_module_id and member.user_id = p_user_id
  ) then
    return;
  end if;
  if exists (
      select 1
      from public.modules previous_week
      join public.modules previous_lesson_module
        on previous_lesson_module.id = previous_week.id
        or previous_lesson_module.parent_module_id = previous_week.id
      join public.lessons previous_lesson on previous_lesson.module_id = previous_lesson_module.id
      where previous_week.path_id = root_path_id
        and previous_week.parent_module_id is null
        and previous_week.week_number = current_week - 1
        and previous_week.published
        and previous_lesson_module.published
        and previous_lesson.published
        and not exists (
          select 1 from public.lesson_progress progress
          where progress.user_id = p_user_id
            and progress.lesson_id = previous_lesson.id
            and progress.completed_at is not null
        )
    )
    or exists (
      select 1
      from public.modules previous_week
      join public.modules previous_lab_module
        on previous_lab_module.id = previous_week.id
        or previous_lab_module.parent_module_id = previous_week.id
      join public.labs previous_lab on previous_lab.module_id = previous_lab_module.id
      where previous_week.path_id = root_path_id
        and previous_week.parent_module_id is null
        and previous_week.week_number = current_week - 1
        and previous_week.published
        and previous_lab_module.published
        and previous_lab.published
        and not exists (
          select 1 from public.lab_solves solve
          where solve.user_id = p_user_id and solve.lab_id = previous_lab.id
        )
    ) then
    raise exception using errcode = '42501', message = 'Complete the previous week before opening this content';
  end if;
end;
$$;
revoke all on function public.assert_week_unlocked_for_learner(uuid, uuid) from public, anon, authenticated;

create or replace function public.guard_lab_attempt_week_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_module_id uuid;
begin
  select lab.module_id into target_module_id from public.labs lab where lab.id = new.lab_id;
  perform public.assert_week_unlocked_for_learner(new.user_id, target_module_id);
  return new;
end;
$$;
drop trigger if exists lab_attempt_week_unlock on public.lab_attempts;
create trigger lab_attempt_week_unlock
before insert on public.lab_attempts
for each row execute function public.guard_lab_attempt_week_unlock();

create or replace function public.guard_hint_week_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_module_id uuid;
begin
  select lab.module_id into target_module_id
  from public.lab_hints hint
  join public.labs lab on lab.id = hint.lab_id
  where hint.id = new.hint_id;
  perform public.assert_week_unlocked_for_learner(new.user_id, target_module_id);
  return new;
end;
$$;
drop trigger if exists unlocked_hint_week_unlock on public.unlocked_hints;
create trigger unlocked_hint_week_unlock
before insert on public.unlocked_hints
for each row execute function public.guard_hint_week_unlock();

create table if not exists public.lesson_checkpoint_questions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  prompt text not null check (length(prompt) between 2 and 2000),
  options jsonb not null check (
    jsonb_typeof(options) = 'array'
    and jsonb_array_length(options) between 2 and 8
  ),
  display_order integer not null check (display_order > 0),
  unique (lesson_id, display_order),
  unique (lesson_id, id)
);

create table if not exists private.lesson_checkpoint_keys (
  question_id uuid primary key references public.lesson_checkpoint_questions(id) on delete cascade,
  salt bytea not null check (octet_length(salt) = 16),
  answer_hash bytea not null check (octet_length(answer_hash) = 32)
);
alter table private.lesson_checkpoint_keys enable row level security;
revoke all on private.lesson_checkpoint_keys from public, anon, authenticated;

create or replace function public.ensure_lesson_checkpoint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  question_id uuid;
  answer_salt bytea := extensions.gen_random_bytes(16);
begin
  if exists (
    select 1 from public.lesson_checkpoint_questions question
    where question.lesson_id = new.id
  ) then
    return new;
  end if;
  insert into public.lesson_checkpoint_questions(lesson_id, prompt, options, display_order)
  values (
    new.id,
    'For "' || new.title || '", which analyst approach is most defensible?',
    '[{"id":"corroborate","text":"Corroborate evidence, preserve context, and document uncertainty."},
      {"id":"assume","text":"Treat the first alert as proof without checking other evidence."},
      {"id":"discard","text":"Close the alert without retaining evidence or rationale."}]'::jsonb,
    1
  )
  returning id into question_id;
  insert into private.lesson_checkpoint_keys(question_id, salt, answer_hash)
  values (
    question_id,
    answer_salt,
    extensions.digest(answer_salt || convert_to('corroborate', 'UTF8'), 'sha256')
  );
  return new;
end;
$$;

drop trigger if exists lessons_ensure_checkpoint on public.lessons;
create trigger lessons_ensure_checkpoint
after insert on public.lessons
for each row execute function public.ensure_lesson_checkpoint();

insert into public.lesson_checkpoint_questions(lesson_id, prompt, options, display_order)
select
  lesson.id,
  'For "' || lesson.title || '", which analyst approach is most defensible?',
  '[{"id":"corroborate","text":"Corroborate evidence, preserve context, and document uncertainty."},
    {"id":"assume","text":"Treat the first alert as proof without checking other evidence."},
    {"id":"discard","text":"Close the alert without retaining evidence or rationale."}]'::jsonb,
  1
from public.lessons lesson
where not exists (
  select 1 from public.lesson_checkpoint_questions question
  where question.lesson_id = lesson.id
)
on conflict (lesson_id, display_order) do nothing;

insert into private.lesson_checkpoint_keys(question_id, salt, answer_hash)
select question.id, salt.value,
  extensions.digest(salt.value || convert_to('corroborate', 'UTF8'), 'sha256')
from public.lesson_checkpoint_questions question
cross join lateral (select extensions.gen_random_bytes(16) as value) salt
where question.prompt like 'For "%", which analyst approach is most defensible?'
  and not exists (
    select 1 from private.lesson_checkpoint_keys key
    where key.question_id = question.id
  );

create table if not exists public.lesson_checkpoint_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  score_percent integer not null default 0 check (score_percent between 0 and 100),
  passed boolean not null default false,
  submitted_at timestamptz not null default now()
);

create table if not exists public.lesson_checkpoint_responses (
  submission_id uuid not null references public.lesson_checkpoint_submissions(id) on delete cascade,
  question_id uuid not null references public.lesson_checkpoint_questions(id) on delete cascade,
  answer_digest bytea not null check (octet_length(answer_digest) = 32),
  correct boolean not null,
  primary key (submission_id, question_id)
);

create table if not exists public.lesson_section_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  section_index integer not null check (section_index > 0),
  seen_at timestamptz not null default now(),
  primary key (user_id, lesson_id, section_index)
);

alter table public.lesson_checkpoint_questions enable row level security;
alter table public.lesson_checkpoint_submissions enable row level security;
alter table public.lesson_checkpoint_responses enable row level security;
alter table public.lesson_section_progress enable row level security;

drop policy if exists "Published lesson checkpoint questions are readable" on public.lesson_checkpoint_questions;
create policy "Published lesson checkpoint questions are readable"
on public.lesson_checkpoint_questions for select to authenticated
using (
  exists (
    select 1
    from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where l.id = lesson_id and l.published and m.published and p.published
  )
);

drop policy if exists "Own checkpoint submissions are readable" on public.lesson_checkpoint_submissions;
create policy "Own checkpoint submissions are readable"
on public.lesson_checkpoint_submissions for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Own checkpoint responses are readable" on public.lesson_checkpoint_responses;
create policy "Own checkpoint responses are readable"
on public.lesson_checkpoint_responses for select to authenticated
using (
  exists (
    select 1 from public.lesson_checkpoint_submissions s
    where s.id = submission_id and s.user_id = (select auth.uid())
  )
);

drop policy if exists "Own section progress is readable" on public.lesson_section_progress;
create policy "Own section progress is readable"
on public.lesson_section_progress for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Own progress can be written" on public.lesson_progress;
drop policy if exists "Own progress can be updated" on public.lesson_progress;
revoke insert, update on public.lesson_progress from authenticated;
grant select on public.lesson_checkpoint_questions,
  public.lesson_checkpoint_submissions,
  public.lesson_checkpoint_responses,
  public.lesson_section_progress to authenticated;
grant all on public.lesson_checkpoint_questions,
  public.lesson_checkpoint_submissions,
  public.lesson_checkpoint_responses,
  public.lesson_section_progress to service_role;
grant all on private.lesson_checkpoint_keys to service_role;

create index if not exists lesson_checkpoint_questions_lesson_order_idx
  on public.lesson_checkpoint_questions(lesson_id, display_order);
create index if not exists lesson_checkpoint_submissions_user_lesson_idx
  on public.lesson_checkpoint_submissions(user_id, lesson_id, submitted_at desc);

create or replace function public.store_lesson_checkpoint_answer(
  p_question_id uuid,
  p_correct_option_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  answer_salt bytea := extensions.gen_random_bytes(16);
begin
  if coalesce(auth.role(), '') <> 'service_role'
    or p_question_id is null
    or p_correct_option_id is null
    or length(p_correct_option_id) not between 1 and 100
    or not exists (
      select 1
      from public.lesson_checkpoint_questions q,
        jsonb_array_elements(q.options) option_item
      where q.id = p_question_id
        and option_item ->> 'id' = p_correct_option_id
    ) then
    raise exception using errcode = '42501', message = 'Not authorized or invalid checkpoint answer';
  end if;

  insert into private.lesson_checkpoint_keys(question_id, salt, answer_hash)
  values (
    p_question_id,
    answer_salt,
    extensions.digest(answer_salt || convert_to(p_correct_option_id, 'UTF8'), 'sha256')
  )
  on conflict (question_id) do update
  set salt = excluded.salt,
      answer_hash = excluded.answer_hash;
end;
$$;
revoke all on function public.store_lesson_checkpoint_answer(uuid, text) from public, anon, authenticated;
grant execute on function public.store_lesson_checkpoint_answer(uuid, text) to service_role;

create or replace function public.start_lesson(p_lesson_id uuid)
returns table (
  required_reading_seconds integer,
  time_spent_seconds integer,
  completed_at timestamptz,
  checkpoint_passed boolean,
  seen_sections integer[]
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner_id uuid := auth.uid();
  lesson_body text;
  current_module_id uuid;
begin
  if learner_id is null
    or not exists (
      select 1 from public.profiles p
      where p.id = learner_id and p.role = 'learner' and p.suspended_at is null
    ) then
    raise exception using errcode = '42501', message = 'Active learner access is required';
  end if;

  select l.body_markdown, m.id
    into lesson_body, current_module_id
  from public.lessons l
  join public.modules m on m.id = l.module_id
  join public.learning_paths p on p.id = m.path_id
  where l.id = p_lesson_id and l.published and m.published and p.published;
  if lesson_body is null then
    raise exception using errcode = '42501', message = 'Published lesson not found';
  end if;
  perform public.assert_week_unlocked_for_learner(learner_id, current_module_id);

  insert into public.lesson_progress(user_id, lesson_id, started_at, last_seen_at)
  values (learner_id, p_lesson_id, now(), now())
  on conflict (user_id, lesson_id) do update
    set last_seen_at = now();

  return query
  select greatest(30, ceil(length(lesson_body)::numeric / 18)::integer),
    progress.time_spent_seconds,
    progress.completed_at,
    progress.checkpoint_passed_at is not null,
    coalesce((
      select array_agg(section.section_index order by section.section_index)
      from public.lesson_section_progress section
      where section.user_id = learner_id and section.lesson_id = p_lesson_id
    ), '{}'::integer[])
  from public.lesson_progress progress
  where progress.user_id = learner_id and progress.lesson_id = p_lesson_id;
end;
$$;
revoke all on function public.start_lesson(uuid) from public, anon;
grant execute on function public.start_lesson(uuid) to authenticated;

create or replace function public.record_lesson_time(p_lesson_id uuid, p_seconds integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner_id uuid := auth.uid();
  total_seconds integer;
begin
  if learner_id is null
    or p_lesson_id is null
    or p_seconds is null
    or p_seconds < 1
    or p_seconds > 60
    or not exists (
      select 1 from public.profiles p
      where p.id = learner_id and p.role = 'learner' and p.suspended_at is null
    )
    or not exists (
      select 1 from public.lessons l
      join public.modules m on m.id = l.module_id
      join public.learning_paths path on path.id = m.path_id
      where l.id = p_lesson_id and l.published and m.published and path.published
    ) then
    raise exception using errcode = '42501', message = 'Invalid lesson time update';
  end if;

  perform set_config('app.lesson_time_update', 'recorded', true);
  update public.lesson_progress progress
  set time_spent_seconds = progress.time_spent_seconds
        + greatest(0, least(60, floor(extract(epoch from (now() - progress.last_seen_at)))::integer)),
      last_seen_at = now()
  where progress.user_id = learner_id and progress.lesson_id = p_lesson_id
  returning time_spent_seconds into total_seconds;
  if not found then
    raise exception using errcode = '42501', message = 'Start the lesson before recording reading time';
  end if;
  return total_seconds;
end;
$$;
revoke all on function public.record_lesson_time(uuid, integer) from public, anon;
grant execute on function public.record_lesson_time(uuid, integer) to authenticated;

create or replace function public.record_lesson_section(p_lesson_id uuid, p_section_index integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner_id uuid := auth.uid();
  lesson_body text;
  section_total integer;
begin
  if learner_id is null
    or p_section_index is null
    or p_section_index < 1
    or not exists (
      select 1 from public.profiles p
      where p.id = learner_id and p.role = 'learner' and p.suspended_at is null
    ) then
    raise exception using errcode = '42501', message = 'Invalid lesson section';
  end if;

  select l.body_markdown into lesson_body
  from public.lessons l
  join public.modules m on m.id = l.module_id
  join public.learning_paths p on p.id = m.path_id
  where l.id = p_lesson_id and l.published and m.published and p.published;
  if lesson_body is null or not exists (
    select 1 from public.lesson_progress progress
    where progress.user_id = learner_id and progress.lesson_id = p_lesson_id
  ) then
    raise exception using errcode = '42501', message = 'Start the lesson before acknowledging a section';
  end if;

  select greatest(1, count(*)::integer) into section_total
  from regexp_matches(lesson_body, '(?m)^#{1,3}[[:space:]]+.+$', 'g');
  if p_section_index > section_total then
    raise exception using errcode = '22023', message = 'Unknown lesson section';
  end if;

  insert into public.lesson_section_progress(user_id, lesson_id, section_index)
  values (learner_id, p_lesson_id, p_section_index)
  on conflict (user_id, lesson_id, section_index) do nothing;
end;
$$;
revoke all on function public.record_lesson_section(uuid, integer) from public, anon;
grant execute on function public.record_lesson_section(uuid, integer) to authenticated;

create or replace function public.submit_lesson_checkpoint(p_lesson_id uuid, p_answers jsonb)
returns table (score_percent integer, passed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner_id uuid := auth.uid();
  checkpoint_question record;
  question_total integer;
  correct_total integer := 0;
  submitted_option text;
  is_correct boolean;
  submission_id uuid := extensions.gen_random_uuid();
  response_salt bytea;
  score integer;
  did_pass boolean;
begin
  if learner_id is null
    or p_answers is null
    or jsonb_typeof(p_answers) <> 'object'
    or not exists (
      select 1 from public.profiles p
      where p.id = learner_id and p.role = 'learner' and p.suspended_at is null
    )
    or not exists (
      select 1 from public.lessons l
      join public.modules m on m.id = l.module_id
      join public.learning_paths path on path.id = m.path_id
      where l.id = p_lesson_id and l.published and m.published and path.published
    )
    or not exists (
      select 1 from public.lesson_progress progress
      where progress.user_id = learner_id and progress.lesson_id = p_lesson_id
    ) then
    raise exception using errcode = '42501', message = 'Start a published lesson before submitting its checkpoint';
  end if;

  select count(*)::integer into question_total
  from public.lesson_checkpoint_questions q where q.lesson_id = p_lesson_id;
  if question_total = 0
    or (select count(*) from jsonb_object_keys(p_answers)) <> question_total then
    raise exception using errcode = '22023', message = 'Answer every checkpoint question exactly once';
  end if;

  insert into public.lesson_checkpoint_submissions(id, user_id, lesson_id)
  values (submission_id, learner_id, p_lesson_id);

  for checkpoint_question in
    select q.id, q.options, answer.salt, answer.answer_hash
    from public.lesson_checkpoint_questions q
    join private.lesson_checkpoint_keys answer on answer.question_id = q.id
    where q.lesson_id = p_lesson_id
    order by q.display_order
  loop
    submitted_option := p_answers ->> checkpoint_question.id::text;
    if submitted_option is null or not exists (
      select 1 from jsonb_array_elements(checkpoint_question.options) option_item
      where option_item ->> 'id' = submitted_option
    ) then
      raise exception using errcode = '22023', message = 'Invalid checkpoint option';
    end if;
    is_correct := extensions.digest(
      checkpoint_question.salt || convert_to(submitted_option, 'UTF8'),
      'sha256'
    ) = checkpoint_question.answer_hash;
    if is_correct then
      correct_total := correct_total + 1;
    end if;
    response_salt := extensions.gen_random_bytes(16);
    insert into public.lesson_checkpoint_responses(submission_id, question_id, answer_digest, correct)
    values (
      submission_id,
      checkpoint_question.id,
      extensions.digest(response_salt || convert_to(submitted_option, 'UTF8'), 'sha256'),
      is_correct
    );
  end loop;

  score := floor(correct_total * 100.0 / question_total)::integer;
  did_pass := score >= 70;
  update public.lesson_checkpoint_submissions
  set score_percent = score, passed = did_pass
  where id = submission_id;
  if did_pass then
    update public.lesson_progress
    set checkpoint_passed_at = coalesce(checkpoint_passed_at, now())
    where user_id = learner_id and lesson_id = p_lesson_id;
  end if;
  return query select score, did_pass;
end;
$$;
revoke all on function public.submit_lesson_checkpoint(uuid, jsonb) from public, anon;
grant execute on function public.submit_lesson_checkpoint(uuid, jsonb) to authenticated;

create or replace function public.complete_lesson(p_lesson_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner_id uuid := auth.uid();
  lesson_body text;
  required_seconds integer;
  required_sections integer;
  seen_sections integer;
  progress public.lesson_progress%rowtype;
begin
  if learner_id is null
    or not exists (
      select 1 from public.profiles p
      where p.id = learner_id and p.role = 'learner' and p.suspended_at is null
    ) then
    raise exception using errcode = '42501', message = 'Active learner access is required';
  end if;

  select l.body_markdown into lesson_body
  from public.lessons l
  join public.modules m on m.id = l.module_id
  join public.learning_paths path on path.id = m.path_id
  where l.id = p_lesson_id and l.published and m.published and path.published;
  if lesson_body is null then
    raise exception using errcode = '42501', message = 'Published lesson not found';
  end if;
  select * into progress from public.lesson_progress p
  where p.user_id = learner_id and p.lesson_id = p_lesson_id;
  if not found then
    raise exception using errcode = '42501', message = 'Open the lesson before completing it';
  end if;
  required_seconds := greatest(30, ceil(length(lesson_body)::numeric / 18)::integer);
  if progress.time_spent_seconds < required_seconds then
    raise exception using errcode = '23514', message = 'The minimum reading time has not elapsed';
  end if;
  select greatest(1, count(*)::integer) into required_sections
  from regexp_matches(lesson_body, '(?m)^#{1,3}[[:space:]]+.+$', 'g');
  select count(distinct section_index)::integer into seen_sections
  from public.lesson_section_progress section
  where section.user_id = learner_id and section.lesson_id = p_lesson_id;
  if seen_sections < required_sections then
    raise exception using errcode = '23514', message = 'View every lesson section before completing it';
  end if;
  if progress.checkpoint_passed_at is null then
    raise exception using errcode = '23514', message = 'Pass the lesson checkpoint before completing it';
  end if;

  update public.lesson_progress
  set completed_at = coalesce(completed_at, now())
  where user_id = learner_id and lesson_id = p_lesson_id
  returning completed_at into progress.completed_at;
  return progress.completed_at;
end;
$$;
revoke all on function public.complete_lesson(uuid) from public, anon;
grant execute on function public.complete_lesson(uuid) to authenticated;
