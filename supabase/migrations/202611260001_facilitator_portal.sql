alter type public.member_role rename value 'instructor' to 'facilitator';

create type public.content_review_status as enum ('draft', 'submitted', 'published', 'rejected');

create table private.facilitator_publication_authorizations (
  transaction_id bigint not null,
  actor_id uuid not null,
  table_name text not null,
  content_id uuid not null,
  content_status public.content_review_status not null,
  published boolean not null,
  primary key (transaction_id, actor_id, table_name, content_id)
);
revoke all on private.facilitator_publication_authorizations from public, anon, authenticated;

alter table public.lesson_progress
  add column time_spent_seconds integer not null default 0 check (time_spent_seconds >= 0);

create or replace function public.guard_lesson_time_spent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
    and coalesce(current_setting('app.lesson_time_update', true), '') <> 'recorded' then
    if tg_op = 'INSERT' and new.time_spent_seconds <> 0 then
      raise exception using errcode = '42501', message = 'Lesson time is recorded by the server';
    elsif tg_op = 'UPDATE' and new.time_spent_seconds is distinct from old.time_spent_seconds then
      raise exception using errcode = '42501', message = 'Lesson time is recorded by the server';
    end if;
  end if;
  return new;
end;
$$;
create trigger lesson_progress_guard_time
before insert or update on public.lesson_progress
for each row execute function public.guard_lesson_time_spent();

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
  if learner_id is null or p_lesson_id is null or p_seconds is null or p_seconds < 1 or p_seconds > 60
    or not exists (
      select 1 from public.profiles p where p.id = learner_id and p.role = 'learner' and p.suspended_at is null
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
  insert into public.lesson_progress(user_id, lesson_id, last_seen_at, time_spent_seconds)
  values (learner_id, p_lesson_id, now(), p_seconds)
  on conflict (user_id, lesson_id) do update
  set time_spent_seconds = lesson_progress.time_spent_seconds
        + greatest(0, least(excluded.time_spent_seconds, floor(extract(epoch from (now() - lesson_progress.last_seen_at)))::integer)),
      last_seen_at = now()
  returning time_spent_seconds into total_seconds;
  return total_seconds;
end;
$$;
revoke all on function public.record_lesson_time(uuid, integer) from public, anon;
grant execute on function public.record_lesson_time(uuid, integer) to authenticated;

alter table public.learning_paths
  add column author_id uuid references public.profiles(id) on delete set null,
  add column review_status public.content_review_status not null default 'draft';
alter table public.modules
  add column author_id uuid references public.profiles(id) on delete set null,
  add column review_status public.content_review_status not null default 'draft';
alter table public.lessons
  add column author_id uuid references public.profiles(id) on delete set null,
  add column review_status public.content_review_status not null default 'draft';
alter table public.labs
  add column author_id uuid references public.profiles(id) on delete set null,
  add column review_status public.content_review_status not null default 'draft';
alter table public.lab_questions
  add column author_id uuid references public.profiles(id) on delete set null,
  add column review_status public.content_review_status not null default 'draft';
alter table public.lab_hints
  add column author_id uuid references public.profiles(id) on delete set null,
  add column review_status public.content_review_status not null default 'draft';
alter table public.lab_solutions
  add column author_id uuid references public.profiles(id) on delete set null,
  add column review_status public.content_review_status not null default 'draft';

update public.learning_paths
set review_status = case when published then 'published'::public.content_review_status else 'draft'::public.content_review_status end;
update public.modules
set author_id = path.author_id,
    review_status = case when modules.published then 'published'::public.content_review_status else 'draft'::public.content_review_status end
from public.learning_paths path
where path.id = modules.path_id;
update public.lessons
set author_id = module.author_id,
    review_status = case when lessons.published then 'published'::public.content_review_status else 'draft'::public.content_review_status end
from public.modules module
where module.id = lessons.module_id;
update public.labs
set author_id = module.author_id,
    review_status = case when labs.published then 'published'::public.content_review_status else 'draft'::public.content_review_status end
from public.modules module
where module.id = labs.module_id;
update public.lab_questions question
set author_id = lab.author_id,
    review_status = case when lab.published then 'published'::public.content_review_status else 'draft'::public.content_review_status end
from public.labs lab
where lab.id = question.lab_id;
update public.lab_hints hint
set author_id = lab.author_id,
    review_status = case when lab.published then 'published'::public.content_review_status else 'draft'::public.content_review_status end
from public.labs lab
where lab.id = hint.lab_id;
update public.lab_solutions solution
set author_id = lab.author_id,
    review_status = case when lab.published then 'published'::public.content_review_status else 'draft'::public.content_review_status end
from public.labs lab
where lab.id = solution.lab_id;

create table public.content_review_settings (
  singleton boolean primary key default true check (singleton),
  review_required boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.content_review_settings (singleton, review_required) values (true, true);

create table public.cohorts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (length(title) between 2 and 120),
  invite_code text not null unique default upper(encode(extensions.gen_random_bytes(9), 'hex')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.cohort_members (
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (cohort_id, user_id)
);

create table public.cohort_assignments (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  path_id uuid references public.learning_paths(id) on delete cascade,
  module_id uuid references public.modules(id) on delete cascade,
  lab_id uuid references public.labs(id) on delete cascade,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(path_id, module_id, lab_id) = 1)
);
create unique index cohort_assignment_path_unique on public.cohort_assignments(cohort_id, path_id) where path_id is not null;
create unique index cohort_assignment_module_unique on public.cohort_assignments(cohort_id, module_id) where module_id is not null;
create unique index cohort_assignment_lab_unique on public.cohort_assignments(cohort_id, lab_id) where lab_id is not null;

create or replace function public.guard_cohort_assignment_target()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cohort_owner uuid;
  target_owned boolean := false;
begin
  if coalesce(auth.role(), '') = 'service_role'
    or public.has_role('admin'::public.member_role) then
    return new;
  end if;
  select c.owner_id into cohort_owner from public.cohorts c where c.id = new.cohort_id;
  if cohort_owner is distinct from auth.uid()
    or not public.has_role('facilitator'::public.member_role) then
    raise exception using errcode = '42501', message = 'Cohort assignment ownership required';
  end if;
  if new.path_id is not null then
    select p.published into target_owned
    from public.learning_paths p where p.id = new.path_id;
  elsif new.module_id is not null then
    select m.published and p.published into target_owned
    from public.modules m join public.learning_paths p on p.id = m.path_id
    where m.id = new.module_id;
  else
    select l.published and m.published and p.published into target_owned
    from public.labs l
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where l.id = new.lab_id;
  end if;
  if coalesce(target_owned, false) is false then
    raise exception using errcode = '42501', message = 'Assignment target is unavailable';
  end if;
  return new;
end;
$$;
create trigger cohort_assignments_guard_target before insert or update on public.cohort_assignments
for each row execute function public.guard_cohort_assignment_target();

create table public.cohort_announcements (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (length(title) between 2 and 160),
  body text not null check (length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table public.facilitator_content_requests (
  id uuid primary key default gen_random_uuid(),
  facilitator_id uuid not null references public.profiles(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  request_type text not null check (request_type in ('hint_change', 'answer_change')),
  details text not null check (length(details) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  created_at timestamptz not null default now()
);

create or replace function public.guard_facilitator_cohort()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role'
    or public.has_role('admin'::public.member_role) then
    return new;
  end if;
  if not public.has_role('facilitator'::public.member_role)
    or new.owner_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Facilitator cohort ownership required';
  end if;
  return new;
end;
$$;
create trigger cohorts_guard_owner before insert or update on public.cohorts
for each row execute function public.guard_facilitator_cohort();

create or replace function public.guard_facilitator_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_author uuid;
  parent_id uuid;
  entity_id uuid;
  workflow_authorized boolean := false;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if public.has_role('admin'::public.member_role) then
    return new;
  end if;
  if not public.has_role('facilitator'::public.member_role) then
    raise exception using errcode = '42501', message = 'Facilitator access required';
  end if;
  if tg_op = 'UPDATE' and old.author_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Cannot edit another facilitator’s content';
  end if;
  if tg_op = 'INSERT' then
    new.author_id := auth.uid();
  end if;
  if new.author_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Content owner cannot be changed';
  end if;

  if tg_op = 'UPDATE' and
    (to_jsonb(new) - 'review_status' - 'published')
      is distinct from (to_jsonb(old) - 'review_status' - 'published') then
    new.review_status := 'draft';
    if tg_table_name in ('learning_paths', 'modules', 'lessons', 'labs') then
      new.published := false;
    end if;
  end if;

  entity_id := coalesce(
    nullif(to_jsonb(new) ->> 'id', '')::uuid,
    nullif(to_jsonb(new) ->> 'lab_id', '')::uuid
  );
  select exists (
    select 1
    from private.facilitator_publication_authorizations workflow_marker
    where workflow_marker.transaction_id = txid_current()
      and workflow_marker.actor_id = auth.uid()
      and workflow_marker.table_name = tg_table_name
      and workflow_marker.content_id = entity_id
      and workflow_marker.content_status = new.review_status
      and workflow_marker.published = coalesce(to_jsonb(new) ->> 'published', 'false')::boolean
  ) into workflow_authorized;
  if new.review_status = 'published'
    and coalesce(auth.role(), '') <> 'service_role'
    and not public.has_role('admin'::public.member_role)
    and not workflow_authorized then
    raise exception using errcode = '42501', message = 'Only administrators can publish content';
  end if;
  if tg_table_name in ('learning_paths', 'modules', 'lessons', 'labs')
    and new.published
    and coalesce(auth.role(), '') <> 'service_role'
    and not public.has_role('admin'::public.member_role)
    and not workflow_authorized then
    raise exception using errcode = '42501', message = 'Only the review workflow can publish content';
  end if;
  if tg_table_name = 'learning_paths' then
    return new;
  elsif tg_table_name = 'modules' then
    parent_id := new.path_id;
    select p.author_id into parent_author from public.learning_paths p where p.id = parent_id;
  elsif tg_table_name in ('lessons', 'labs') then
    parent_id := new.module_id;
    select m.author_id into parent_author from public.modules m where m.id = parent_id;
  elsif tg_table_name in ('lab_questions', 'lab_hints', 'lab_solutions') then
    parent_id := new.lab_id;
    select l.author_id into parent_author from public.labs l where l.id = parent_id;
  else
    raise exception using errcode = '22023', message = 'Unsupported content table';
  end if;
  if parent_author is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Parent content is not owned by this facilitator';
  end if;
  if tg_table_name = 'labs' then
    if new.dataset_path not like 'facilitators/' || auth.uid()::text || '/%' then
      raise exception using errcode = '42501', message = 'Dataset path must be inside the facilitator namespace';
    end if;
  end if;
  return new;
end;
$$;

create trigger learning_paths_facilitator_owner before insert or update on public.learning_paths
for each row execute function public.guard_facilitator_content();
create trigger modules_facilitator_owner before insert or update on public.modules
for each row execute function public.guard_facilitator_content();
create trigger lessons_facilitator_owner before insert or update on public.lessons
for each row execute function public.guard_facilitator_content();
create trigger labs_facilitator_owner before insert or update on public.labs
for each row execute function public.guard_facilitator_content();
create trigger questions_facilitator_owner before insert or update on public.lab_questions
for each row execute function public.guard_facilitator_content();
create trigger hints_facilitator_owner before insert or update on public.lab_hints
for each row execute function public.guard_facilitator_content();
create trigger solutions_facilitator_owner before insert or update on public.lab_solutions
for each row execute function public.guard_facilitator_content();

create or replace function public.save_facilitator_question(
  p_user_id uuid,
  p_lab_id uuid,
  p_question_id uuid,
  p_prompt text,
  p_answer_type public.answer_type,
  p_display_order integer,
  p_answer_rule jsonb,
  p_encryption_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role'
    or p_user_id is null or p_lab_id is null or p_prompt is null
    or length(p_prompt) not between 1 and 2000
    or p_answer_type is null or p_display_order is null or p_display_order < 1
    or not exists (
      select 1 from public.profiles p
      where p.id = p_user_id and p.role in ('facilitator', 'admin') and p.suspended_at is null
    )
    or not exists (
      select 1 from public.labs l
      where l.id = p_lab_id and (
        l.author_id = p_user_id
        or exists (select 1 from public.profiles p where p.id = p_user_id and p.role = 'admin')
      )
    ) then
    raise exception using errcode = '42501', message = 'Invalid facilitator question request';
  end if;
  if p_question_id is null then
    insert into public.lab_questions(lab_id, author_id, prompt, answer_type, display_order, review_status)
    values (
      p_lab_id,
      coalesce((select l.author_id from public.labs l where l.id = p_lab_id), p_user_id),
      p_prompt,
      p_answer_type,
      p_display_order,
      'draft'
    )
    returning id into saved_id;
  else
    update public.lab_questions
    set prompt = p_prompt, answer_type = p_answer_type, review_status = 'draft'
    where id = p_question_id and lab_id = p_lab_id and (
      author_id = p_user_id
      or exists (select 1 from public.profiles p where p.id = p_user_id and p.role = 'admin')
    )
    returning id into saved_id;
    if saved_id is null then
      raise exception using errcode = '42501', message = 'Question is not owned by this facilitator';
    end if;
  end if;
  perform public.store_lab_answer(saved_id, p_answer_rule, p_encryption_key);
  return saved_id;
end;
$$;
revoke all on function public.save_facilitator_question(uuid, uuid, uuid, text, public.answer_type, integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.save_facilitator_question(uuid, uuid, uuid, text, public.answer_type, integer, jsonb, text) to service_role;

create or replace function public.save_facilitator_hint(
  p_user_id uuid,
  p_lab_id uuid,
  p_hint_id uuid,
  p_point_cost integer,
  p_display_order integer,
  p_hint_text text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role'
    or p_user_id is null or p_lab_id is null or p_point_cost is null or p_point_cost < 0
    or p_display_order is null or p_display_order < 1
    or p_hint_text is null or length(p_hint_text) not between 1 and 1000
    or not exists (
      select 1 from public.profiles p
      where p.id = p_user_id and p.role in ('facilitator', 'admin') and p.suspended_at is null
    )
    or not exists (
      select 1 from public.labs l
      where l.id = p_lab_id and (
        l.author_id = p_user_id
        or exists (select 1 from public.profiles p where p.id = p_user_id and p.role = 'admin')
      )
    ) then
    raise exception using errcode = '42501', message = 'Invalid facilitator hint request';
  end if;
  if p_hint_id is null then
    insert into public.lab_hints(lab_id, author_id, point_cost, display_order, review_status)
    values (
      p_lab_id,
      coalesce((select l.author_id from public.labs l where l.id = p_lab_id), p_user_id),
      p_point_cost,
      p_display_order,
      'draft'
    )
    returning id into saved_id;
  else
    update public.lab_hints
    set point_cost = p_point_cost, review_status = 'draft'
    where id = p_hint_id and lab_id = p_lab_id and (
      author_id = p_user_id
      or exists (select 1 from public.profiles p where p.id = p_user_id and p.role = 'admin')
    )
    returning id into saved_id;
    if saved_id is null then
      raise exception using errcode = '42501', message = 'Hint is not owned by this facilitator';
    end if;
  end if;
  perform public.store_lab_hint(saved_id, p_hint_text);
  return saved_id;
end;
$$;
revoke all on function public.save_facilitator_hint(uuid, uuid, uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.save_facilitator_hint(uuid, uuid, uuid, integer, integer, text) to service_role;

create or replace function public.submit_facilitator_content(p_table text, p_content_id uuid)
returns public.content_review_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  auto_publish boolean;
  changed integer;
  next_status public.content_review_status;
begin
  if not public.has_role('facilitator'::public.member_role) then
    raise exception using errcode = '42501', message = 'Facilitator access required';
  end if;
  if p_table is null or p_table not in ('learning_paths', 'modules', 'lessons', 'labs', 'lab_questions', 'lab_hints', 'lab_solutions') then
    raise exception using errcode = '22023', message = 'Unsupported content table';
  end if;
  select not review_required into auto_publish
  from public.content_review_settings where singleton;
  next_status := case when coalesce(auto_publish, false) then 'published' else 'submitted' end;
  if auto_publish then
    insert into private.facilitator_publication_authorizations (
      transaction_id, actor_id, table_name, content_id, content_status, published
    ) values (
      txid_current(), owner_id, p_table, p_content_id, 'published', true
    );
  end if;

  if p_table in ('learning_paths', 'modules', 'lessons', 'labs') then
    execute format('update public.%I set review_status = $1, published = $2 where id = $3 and author_id = $4 and review_status in (''draft'', ''rejected'')', p_table)
      using next_status, auto_publish, p_content_id, owner_id;
  else
    execute format('update public.%I set review_status = $1 where id = $2 and author_id = $3 and review_status in (''draft'', ''rejected'')', p_table)
      using next_status, p_content_id, owner_id;
  end if;
  get diagnostics changed = row_count;
  if changed <> 1 then
    raise exception using errcode = 'P0001', message = 'CONTENT_NOT_SUBMITTABLE';
  end if;
  if auto_publish then
    delete from private.facilitator_publication_authorizations
    where transaction_id = txid_current() and actor_id = owner_id
      and table_name = p_table and content_id = p_content_id;
  end if;
  insert into public.admin_audit_log(actor_id, action, entity_type, entity_id)
  values (owner_id, case when auto_publish then 'content_auto_published' else 'content_submitted' end, p_table, p_content_id);
  return next_status;
end;
$$;
revoke all on function public.submit_facilitator_content(text, uuid) from public, anon;
grant execute on function public.submit_facilitator_content(text, uuid) to authenticated;

create or replace function public.review_facilitator_content(
  p_table text,
  p_content_id uuid,
  p_approve boolean,
  p_feedback text default null
)
returns public.content_review_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_status public.content_review_status := case when p_approve then 'published' else 'rejected' end;
  changed integer;
begin
  if not public.has_role('admin'::public.member_role) then
    raise exception using errcode = '42501', message = 'Administrator access required';
  end if;
  if p_table is null or p_table not in ('learning_paths', 'modules', 'lessons', 'labs', 'lab_questions', 'lab_hints', 'lab_solutions')
    or p_feedback is not null and length(p_feedback) > 2000 then
    raise exception using errcode = '22023', message = 'Invalid content review request';
  end if;
  if p_table in ('learning_paths', 'modules', 'lessons', 'labs') then
    execute format('update public.%I set review_status = $1, published = $2 where id = $3 and review_status = ''submitted''', p_table)
      using next_status, p_approve, p_content_id;
  else
    execute format('update public.%I set review_status = $1 where id = $2 and review_status = ''submitted''', p_table)
      using next_status, p_content_id;
  end if;
  get diagnostics changed = row_count;
  if changed <> 1 then
    raise exception using errcode = 'P0001', message = 'CONTENT_NOT_PENDING_REVIEW';
  end if;
  insert into public.admin_audit_log(actor_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    case when p_approve then 'content_approved' else 'content_rejected' end,
    p_table,
    p_content_id,
    jsonb_build_object('feedback', p_feedback)
  );
  return next_status;
end;
$$;
revoke all on function public.review_facilitator_content(text, uuid, boolean, text) from public, anon;
grant execute on function public.review_facilitator_content(text, uuid, boolean, text) to authenticated;

create or replace function public.admin_set_facilitator(p_user_id uuid, p_active boolean)
returns public.member_role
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
    raise exception using errcode = '22023', message = 'Administrator accounts cannot be changed here';
  end if;
  if p_active then
    update public.profiles set role = 'facilitator', suspended_at = null where id = p_user_id;
    target_role := 'facilitator';
  elsif target_role = 'facilitator' then
    update public.profiles set suspended_at = now() where id = p_user_id;
  end if;
  insert into public.admin_audit_log(actor_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    case when p_active then 'facilitator_activated' else 'facilitator_deactivated' end,
    'profile',
    p_user_id,
    jsonb_build_object('role', target_role)
  );
  return target_role;
end;
$$;
revoke all on function public.admin_set_facilitator(uuid, boolean) from public, anon;
grant execute on function public.admin_set_facilitator(uuid, boolean) to authenticated;

create or replace function public.admin_list_facilitator_accounts()
returns table (id uuid, username text, display_name text, role public.member_role, suspended_at timestamptz)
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
    select p.id, p.username, p.display_name, p.role, p.suspended_at
    from public.profiles p
    where p.role in ('learner'::public.member_role, 'facilitator'::public.member_role)
    order by p.created_at desc
    limit 200;
end;
$$;
revoke all on function public.admin_list_facilitator_accounts() from public, anon;
grant execute on function public.admin_list_facilitator_accounts() to authenticated;

create or replace function public.admin_pending_content()
returns table (content_id uuid, table_name text, title text, author_username text, review_status public.content_review_status)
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
    select content.id, 'learning_paths'::text, content.title, profile.username, content.review_status
    from public.learning_paths content join public.profiles profile on profile.id = content.author_id
    where content.review_status = 'submitted'
    union all
    select content.id, 'modules'::text, content.title, profile.username, content.review_status
    from public.modules content join public.profiles profile on profile.id = content.author_id
    where content.review_status = 'submitted'
    union all
    select content.id, 'lessons'::text, content.title, profile.username, content.review_status
    from public.lessons content join public.profiles profile on profile.id = content.author_id
    where content.review_status = 'submitted'
    union all
    select content.id, 'labs'::text, content.title, profile.username, content.review_status
    from public.labs content join public.profiles profile on profile.id = content.author_id
    where content.review_status = 'submitted'
    union all
    select content.id, 'lab_questions'::text, content.prompt, profile.username, content.review_status
    from public.lab_questions content join public.profiles profile on profile.id = content.author_id
    where content.review_status = 'submitted'
    union all
    select content.id, 'lab_hints'::text, 'Hint ' || content.display_order::text, profile.username, content.review_status
    from public.lab_hints content join public.profiles profile on profile.id = content.author_id
    where content.review_status = 'submitted'
    union all
    select content.id, 'lab_solutions'::text, 'Solution', profile.username, content.review_status
    from public.lab_solutions content join public.profiles profile on profile.id = content.author_id
    where content.review_status = 'submitted';
end;
$$;
revoke all on function public.admin_pending_content() from public, anon;
grant execute on function public.admin_pending_content() to authenticated;

create or replace function public.enroll_with_invite(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner_id uuid := auth.uid();
  target_cohort uuid;
begin
  if learner_id is null or not exists (
    select 1 from public.profiles p
    where p.id = learner_id and p.role = 'learner' and p.suspended_at is null
  ) then
    raise exception using errcode = '42501', message = 'Active learner account required';
  end if;
  select c.id into target_cohort from public.cohorts c
  where c.invite_code = upper(trim(p_invite_code)) and c.active;
  if target_cohort is null then
    raise exception using errcode = '22023', message = 'Invite code is invalid or inactive';
  end if;
  insert into public.cohort_members(cohort_id, user_id)
  values (target_cohort, learner_id)
  on conflict (cohort_id, user_id) do nothing;
  return target_cohort;
end;
$$;
revoke all on function public.enroll_with_invite(text) from public, anon;
grant execute on function public.enroll_with_invite(text) to authenticated;

create or replace function public.create_facilitator_cohort(p_title text)
returns table (cohort_id uuid, invite_code text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('facilitator'::public.member_role)
    or p_title is null or length(trim(p_title)) not between 2 and 120 then
    raise exception using errcode = '42501', message = 'Invalid facilitator cohort request';
  end if;
  return query
    insert into public.cohorts(owner_id, title)
    values (auth.uid(), trim(p_title))
    returning id, cohorts.invite_code;
end;
$$;
revoke all on function public.create_facilitator_cohort(text) from public, anon;
grant execute on function public.create_facilitator_cohort(text) to authenticated;

create or replace function public.post_cohort_announcement(p_cohort_id uuid, p_title text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if p_title is null or length(trim(p_title)) not between 2 and 160
    or p_body is null or length(trim(p_body)) not between 1 and 5000
    or not exists (
      select 1 from public.cohorts c
      where c.id = p_cohort_id and c.owner_id = auth.uid() and c.active
    ) then
    raise exception using errcode = '42501', message = 'Invalid cohort announcement';
  end if;
  insert into public.cohort_announcements(cohort_id, author_id, title, body)
  values (p_cohort_id, auth.uid(), trim(p_title), trim(p_body))
  returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.post_cohort_announcement(uuid, text, text) from public, anon;
grant execute on function public.post_cohort_announcement(uuid, text, text) to authenticated;

drop policy "Staff manage paths" on public.learning_paths;
drop policy "Staff manage modules" on public.modules;
drop policy "Staff manage lessons" on public.lessons;
drop policy "Staff manage labs" on public.labs;
drop policy "Staff manage questions" on public.lab_questions;
drop policy "Staff manage hints" on public.lab_hints;
drop policy "Staff manage solutions" on public.lab_solutions;
drop policy "Published paths are readable" on public.learning_paths;
drop policy "Published modules are readable" on public.modules;
drop policy "Published lessons are readable" on public.lessons;
drop policy "Published labs are readable" on public.labs;
drop policy "Published questions are readable" on public.lab_questions;
drop policy "Hints are visible to lab participants" on public.lab_hints;
drop policy "Solutions are visible after solve or to staff" on public.lab_solutions;
drop policy "Staff manage badges" on public.badges;
drop policy "Published badges are readable" on public.badges;
drop policy "Staff read all datasets" on storage.objects;
drop policy "Staff upload datasets" on storage.objects;
drop policy "Staff update datasets" on storage.objects;
drop policy "Staff delete datasets" on storage.objects;

create policy "Paths published or owned"
on public.learning_paths for select to authenticated
using (
  (published and (
    (select public.has_role('learner'::public.member_role))
    or (select public.has_role('facilitator'::public.member_role))
  ))
  or author_id = (select auth.uid())
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators create owned paths"
on public.learning_paths for insert to authenticated
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Facilitators update owned paths"
on public.learning_paths for update to authenticated
using (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Admins delete paths"
on public.learning_paths for delete to authenticated
using ((select public.has_role('admin'::public.member_role)));

create policy "Modules published or owned"
on public.modules for select to authenticated
using (
  (published and exists(select 1 from public.learning_paths p where p.id = path_id and p.published))
  or author_id = (select auth.uid())
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators create owned modules"
on public.modules for insert to authenticated
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Facilitators update owned modules"
on public.modules for update to authenticated
using (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Admins delete modules"
on public.modules for delete to authenticated
using ((select public.has_role('admin'::public.member_role)));

create policy "Lessons published or owned"
on public.lessons for select to authenticated
using (
  (published and exists(select 1 from public.modules m join public.learning_paths p on p.id = m.path_id where m.id = module_id and m.published and p.published))
  or author_id = (select auth.uid())
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators create owned lessons"
on public.lessons for insert to authenticated
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Facilitators update owned lessons"
on public.lessons for update to authenticated
using (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Admins delete lessons"
on public.lessons for delete to authenticated
using ((select public.has_role('admin'::public.member_role)));

create policy "Labs published or owned"
on public.labs for select to authenticated
using (
  (published and exists(select 1 from public.modules m join public.learning_paths p on p.id = m.path_id where m.id = module_id and m.published and p.published))
  or author_id = (select auth.uid())
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators create owned labs"
on public.labs for insert to authenticated
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Facilitators update owned labs"
on public.labs for update to authenticated
using (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Admins delete labs"
on public.labs for delete to authenticated
using ((select public.has_role('admin'::public.member_role)));

create policy "Questions published or owned"
on public.lab_questions for select to authenticated
using (
  exists(select 1 from public.labs l join public.modules m on m.id = l.module_id join public.learning_paths p on p.id = m.path_id where l.id = lab_id and l.published and m.published and p.published)
  or author_id = (select auth.uid())
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators create owned questions"
on public.lab_questions for insert to authenticated
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Facilitators update owned questions"
on public.lab_questions for update to authenticated
using (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Admins delete questions"
on public.lab_questions for delete to authenticated
using ((select public.has_role('admin'::public.member_role)));

create policy "Hints published or owned"
on public.lab_hints for select to authenticated
using (
  exists(select 1 from public.labs l join public.modules m on m.id = l.module_id join public.learning_paths p on p.id = m.path_id where l.id = lab_id and l.published and m.published and p.published)
  or author_id = (select auth.uid())
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators create owned hints"
on public.lab_hints for insert to authenticated
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Facilitators update owned hints"
on public.lab_hints for update to authenticated
using (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Admins delete hints"
on public.lab_hints for delete to authenticated
using ((select public.has_role('admin'::public.member_role)));

create policy "Solutions visible after solve or to author"
on public.lab_solutions for select to authenticated
using (
  author_id = (select auth.uid())
  or (select public.has_role('admin'::public.member_role))
  or exists(select 1 from public.lab_solves s where s.lab_id = public.lab_solutions.lab_id and s.user_id = (select auth.uid()))
);
create policy "Facilitators create owned solutions"
on public.lab_solutions for insert to authenticated
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Facilitators update owned solutions"
on public.lab_solutions for update to authenticated
using (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (author_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Admins delete solutions"
on public.lab_solutions for delete to authenticated
using ((select public.has_role('admin'::public.member_role)));

create policy "Admins manage badges"
on public.badges for all to authenticated
using ((select public.has_role('admin'::public.member_role)))
with check ((select public.has_role('admin'::public.member_role)));
create policy "Published badges or admin readable"
on public.badges for select to authenticated
using (published or (select public.has_role('admin'::public.member_role)));

alter table public.content_review_settings enable row level security;
alter table public.cohorts enable row level security;
alter table public.cohort_members enable row level security;
alter table public.cohort_assignments enable row level security;
alter table public.cohort_announcements enable row level security;
alter table public.facilitator_content_requests enable row level security;

create policy "Admins manage content review settings"
on public.content_review_settings for all to authenticated
using ((select public.has_role('admin'::public.member_role)))
with check ((select public.has_role('admin'::public.member_role)));

create policy "Facilitators manage own cohorts"
on public.cohorts for all to authenticated
using (owner_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (owner_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)));
create policy "Cohort members view own enrollment"
on public.cohort_members for select to authenticated
using (
  user_id = (select auth.uid())
  or exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators manage own assignments"
on public.cohort_assignments for select to authenticated
using (
  exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
  or exists(select 1 from public.cohort_members cm where cm.cohort_id = cohort_id and cm.user_id = (select auth.uid()))
);
create policy "Facilitators create own assignments"
on public.cohort_assignments for insert to authenticated
with check (
  exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators update own assignments"
on public.cohort_assignments for update to authenticated
using (
  exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
)
with check (
  exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators delete own assignments"
on public.cohort_assignments for delete to authenticated
using (
  exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
);
create policy "Cohort announcements visible to members"
on public.cohort_announcements for select to authenticated
using (
  exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or exists(select 1 from public.cohort_members cm where cm.cohort_id = cohort_id and cm.user_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators manage own announcements"
on public.cohort_announcements for all to authenticated
using (
  exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
)
with check (
  author_id = (select auth.uid())
  and exists(select 1 from public.cohorts c where c.id = cohort_id and c.owner_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators manage own content requests"
on public.facilitator_content_requests for all to authenticated
using (facilitator_id = (select auth.uid()) or (select public.has_role('admin'::public.member_role)))
with check (
  facilitator_id = (select auth.uid())
  and exists(select 1 from public.labs l where l.id = lab_id and l.author_id = (select auth.uid()))
  or (select public.has_role('admin'::public.member_role))
);
create policy "Facilitators read cohort learner progress"
on public.lesson_progress for select to authenticated
using (
  exists (
    select 1 from public.cohort_members cm
    join public.cohorts c on c.id = cm.cohort_id
    where cm.user_id = lesson_progress.user_id and c.owner_id = (select auth.uid())
  )
);
create policy "Facilitators read cohort learner attempts"
on public.lab_attempts for select to authenticated
using (
  exists (
    select 1 from public.cohort_members cm
    join public.cohorts c on c.id = cm.cohort_id
    where cm.user_id = lab_attempts.user_id and c.owner_id = (select auth.uid())
  )
);
create policy "Facilitators read cohort learner solves"
on public.lab_solves for select to authenticated
using (
  exists (
    select 1 from public.cohort_members cm
    join public.cohorts c on c.id = cm.cohort_id
    where cm.user_id = lab_solves.user_id and c.owner_id = (select auth.uid())
  )
);

create policy "Facilitators read owned datasets"
on storage.objects for select to authenticated
using (
  bucket_id = 'datasets'
  and exists(select 1 from public.labs l where l.dataset_path = name and l.author_id = (select auth.uid()))
);
create policy "Facilitators upload owned datasets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'datasets'
  and exists(select 1 from public.labs l where l.dataset_path = name and l.author_id = (select auth.uid()))
);
create policy "Facilitators update owned datasets"
on storage.objects for update to authenticated
using (
  bucket_id = 'datasets'
  and exists(select 1 from public.labs l where l.dataset_path = name and l.author_id = (select auth.uid()))
)
with check (
  bucket_id = 'datasets'
  and exists(select 1 from public.labs l where l.dataset_path = name and l.author_id = (select auth.uid()))
);
create policy "Facilitators delete owned datasets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'datasets'
  and exists(select 1 from public.labs l where l.dataset_path = name and l.author_id = (select auth.uid()))
);
create policy "Admins manage datasets"
on storage.objects for all to authenticated
using (bucket_id = 'datasets' and (select public.has_role('admin'::public.member_role)))
with check (bucket_id = 'datasets' and (select public.has_role('admin'::public.member_role)));

create or replace function public.has_role(required_role public.member_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role in (required_role, 'admin'::public.member_role)
      and suspended_at is null
  );
$$;

create index learning_paths_author_idx on public.learning_paths(author_id);
create index modules_author_idx on public.modules(author_id);
create index lessons_author_idx on public.lessons(author_id);
create index labs_author_idx on public.labs(author_id);
create index lab_questions_author_idx on public.lab_questions(author_id);
create index lab_hints_author_idx on public.lab_hints(author_id);
create index cohorts_owner_idx on public.cohorts(owner_id);
create index cohort_members_user_idx on public.cohort_members(user_id, cohort_id);
create index cohort_announcements_cohort_idx on public.cohort_announcements(cohort_id, created_at desc);
create index facilitator_requests_lab_idx on public.facilitator_content_requests(lab_id, created_at desc);

grant select, insert, update, delete on public.learning_paths, public.modules, public.lessons,
  public.labs, public.lab_questions, public.lab_hints, public.lab_solutions to authenticated;
grant select on public.content_review_settings to authenticated;
grant select, insert, update, delete on public.cohorts, public.cohort_assignments,
  public.cohort_announcements, public.facilitator_content_requests to authenticated;
grant insert, update, delete on public.content_review_settings to authenticated;
grant select on public.cohort_members to authenticated;
