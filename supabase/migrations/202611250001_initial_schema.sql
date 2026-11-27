create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create type public.member_role as enum ('learner', 'instructor', 'admin');
create type public.answer_type as enum ('exact', 'case_insensitive', 'regex', 'numeric_range');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[A-Za-z0-9_]{3,24}$'),
  display_name text not null default '',
  avatar_path text,
  role public.member_role not null default 'learner',
  suspended_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null,
  display_order integer not null default 0,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  slug text not null,
  title text not null,
  summary text not null default '',
  display_order integer not null default 0,
  published boolean not null default false,
  unique (path_id, slug)
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  slug text not null,
  title text not null,
  body_markdown text not null default '',
  estimated_minutes integer not null default 10 check (estimated_minutes > 0),
  display_order integer not null default 0,
  published boolean not null default false,
  unique (module_id, slug)
);

create table public.labs (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  slug text not null,
  title text not null,
  scenario text not null,
  objectives text[] not null default '{}',
  dataset_path text not null,
  difficulty text not null default 'beginner' check (difficulty in ('beginner', 'intermediate', 'advanced')),
  estimated_minutes integer not null default 20 check (estimated_minutes > 0),
  points integer not null default 100 check (points >= 0),
  tags text[] not null default '{}',
  attack_ids text[] not null default '{}',
  display_order integer not null default 0,
  published boolean not null default false,
  first_blood_at timestamptz,
  unique (module_id, slug)
);

create table public.lab_questions (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  prompt text not null,
  answer_type public.answer_type not null,
  points integer not null default 10 check (points >= 0),
  display_order integer not null default 0,
  unique (lab_id, display_order)
);

create table private.answer_keys (
  question_id uuid primary key references public.lab_questions(id) on delete cascade,
  salt bytea not null,
  answer_hash bytea not null,
  encrypted_rule bytea
);
alter table private.answer_keys enable row level security;

create or replace function public.store_lab_answer(
  p_question_id uuid,
  p_answer_rule jsonb,
  p_encryption_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_question_id uuid := p_question_id;
  question_answer_type public.answer_type;
  answer_salt bytea := extensions.gen_random_bytes(16);
  answer_hash bytea;
  encrypted bytea;
  normalized_answer text;
begin
  if coalesce(auth.role(), '') <> 'service_role' or length(p_encryption_key) < 32 then
    raise exception 'Not authorized';
  end if;

  select q.answer_type into strict question_answer_type
  from public.lab_questions q where q.id = target_question_id;

  if question_answer_type in ('exact', 'case_insensitive') then
    normalized_answer := p_answer_rule ->> 'answer';
    if normalized_answer is null or length(normalized_answer) > 500 then
      raise exception 'Invalid answer rule';
    end if;
    if question_answer_type = 'case_insensitive' then
      normalized_answer := lower(normalized_answer);
    end if;
    answer_hash := extensions.digest(answer_salt || convert_to(normalized_answer, 'UTF8'), 'sha256');
  elsif question_answer_type = 'regex' then
    normalized_answer := p_answer_rule ->> 'pattern';
    if normalized_answer is null or length(normalized_answer) > 256 then
      raise exception 'Invalid answer rule';
    end if;
    encrypted := extensions.pgp_sym_encrypt(normalized_answer, p_encryption_key);
    answer_hash := extensions.digest(answer_salt, 'sha256');
  else
    if (p_answer_rule ->> 'min') is null or (p_answer_rule ->> 'max') is null
      or (p_answer_rule ->> 'min')::numeric > (p_answer_rule ->> 'max')::numeric then
      raise exception 'Invalid numeric range';
    end if;
    encrypted := extensions.pgp_sym_encrypt(p_answer_rule::text, p_encryption_key);
    answer_hash := extensions.digest(answer_salt, 'sha256');
  end if;

  insert into private.answer_keys (question_id, salt, answer_hash, encrypted_rule)
  values (target_question_id, answer_salt, answer_hash, encrypted)
  on conflict (question_id) do update
  set salt = excluded.salt,
      answer_hash = excluded.answer_hash,
      encrypted_rule = excluded.encrypted_rule;
end;
$$;
revoke all on function public.store_lab_answer(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.store_lab_answer(uuid, jsonb, text) to service_role;

create or replace function public.verify_lab_answer(
  p_question_id uuid,
  p_submitted_answer text,
  p_encryption_key text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  question_answer_type public.answer_type;
  stored_salt bytea;
  stored_hash bytea;
  encrypted_rule bytea;
  rule_text text;
  range_rule jsonb;
  normalized_answer text;
  submitted_number numeric;
begin
  if coalesce(auth.role(), '') <> 'service_role' or length(p_encryption_key) < 32
    or p_submitted_answer is null or length(p_submitted_answer) > 500 then
    raise exception 'Not authorized or invalid answer';
  end if;

  select q.answer_type, a.salt, a.answer_hash, a.encrypted_rule
  into strict question_answer_type, stored_salt, stored_hash, encrypted_rule
  from public.lab_questions q
  join private.answer_keys a on a.question_id = q.id
  where q.id = p_question_id;

  if question_answer_type in ('exact', 'case_insensitive') then
    normalized_answer := p_submitted_answer;
    if question_answer_type = 'case_insensitive' then
      normalized_answer := lower(normalized_answer);
    end if;
    return extensions.digest(stored_salt || convert_to(normalized_answer, 'UTF8'), 'sha256') = stored_hash;
  elsif question_answer_type = 'regex' then
    rule_text := extensions.pgp_sym_decrypt(encrypted_rule, p_encryption_key);
    return p_submitted_answer ~ rule_text;
  end if;

  if p_submitted_answer !~ '^-?[0-9]{1,24}(\.[0-9]{1,12})?$' then
    return false;
  end if;
  submitted_number := p_submitted_answer::numeric;
  range_rule := extensions.pgp_sym_decrypt(encrypted_rule, p_encryption_key)::jsonb;
  return submitted_number between (range_rule ->> 'min')::numeric and (range_rule ->> 'max')::numeric;
end;
$$;
revoke all on function public.verify_lab_answer(uuid, text, text) from public, anon, authenticated;
grant execute on function public.verify_lab_answer(uuid, text, text) to service_role;

create or replace function public.derive_dynamic_flag(
  user_id uuid,
  lab_id uuid,
  flag_secret text
)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'SW{' || encode(
    extensions.hmac(
      convert_to(user_id::text || ':' || lab_id::text, 'UTF8'),
      convert_to(flag_secret, 'UTF8'),
      'sha256'
    ),
    'hex'
  ) || '}';
$$;
revoke all on function public.derive_dynamic_flag(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.derive_dynamic_flag(uuid, uuid, text) to service_role;

create or replace function public.submit_lab_answer(
  p_user_id uuid,
  p_lab_id uuid,
  p_question_id uuid,
  p_submitted_answer text,
  p_encryption_key text,
  p_digest_key text
)
returns table (
  answer_correct boolean,
  lab_solved boolean,
  points_awarded integer,
  first_blood boolean,
  attempts_remaining integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  lab_points integer;
  recent_attempts integer;
  solved_now boolean := false;
  first_blood_now boolean := false;
  correct_answer boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role'
    or p_user_id is null or p_lab_id is null or p_question_id is null
    or p_submitted_answer is null or length(p_submitted_answer) > 500
    or length(p_encryption_key) < 32 or length(p_digest_key) < 32 then
    raise exception using errcode = '42501', message = 'Not authorized or invalid answer';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':' || p_lab_id::text, 0)
  );

  if not exists (
    select 1 from public.profiles profile
    where profile.id = p_user_id and profile.suspended_at is null
  ) then
    raise exception using errcode = '42501', message = 'Account unavailable';
  end if;

  select l.points into strict lab_points
  from public.labs l
  join public.modules m on m.id = l.module_id
  join public.learning_paths p on p.id = m.path_id
  join public.lab_questions q on q.lab_id = l.id
  where l.id = p_lab_id and q.id = p_question_id
    and l.published and m.published and p.published;

  select count(*)::integer into recent_attempts
  from public.lab_attempts a
  where a.user_id = p_user_id and a.lab_id = p_lab_id
    and a.created_at > now() - interval '1 minute';
  if recent_attempts >= 8 then
    raise exception using errcode = 'P0001', message = 'RATE_LIMITED';
  end if;

  correct_answer := public.verify_lab_answer(
    p_question_id, p_submitted_answer, p_encryption_key
  );

  insert into public.lab_attempts (
    user_id, lab_id, question_id, answer_digest, correct
  )
  values (
    p_user_id,
    p_lab_id,
    p_question_id,
    extensions.hmac(
      convert_to(p_submitted_answer, 'UTF8'),
      convert_to(p_digest_key, 'UTF8'),
      'sha256'
    ),
    correct_answer
  );

  if correct_answer and not exists (
    select 1
    from public.lab_questions q
    where q.lab_id = p_lab_id
      and not exists (
        select 1 from public.lab_attempts a
        where a.user_id = p_user_id and a.question_id = q.id and a.correct
      )
  ) then
    insert into public.lab_solves (user_id, lab_id, points_awarded)
    values (p_user_id, p_lab_id, lab_points)
    on conflict (user_id, lab_id) do nothing
    returning true into solved_now;

    if solved_now then
      update public.labs l
      set first_blood_at = now()
      where l.id = p_lab_id and l.first_blood_at is null
      returning true into first_blood_now;
    end if;
  end if;

  return query select
    correct_answer,
    exists (
      select 1 from public.lab_solves s
      where s.user_id = p_user_id and s.lab_id = p_lab_id
    ),
    case when solved_now then lab_points else 0 end,
    first_blood_now,
    greatest(0, 7 - recent_attempts);
end;
$$;
revoke all on function public.submit_lab_answer(uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_lab_answer(uuid, uuid, uuid, text, text, text)
  to service_role;

create table public.lab_hints (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  point_cost integer not null default 0 check (point_cost >= 0),
  display_order integer not null default 0,
  unique (lab_id, display_order)
);

create table private.lab_hint_content (
  hint_id uuid primary key references public.lab_hints(id) on delete cascade,
  hint_text text not null
);
alter table private.lab_hint_content enable row level security;

create or replace function public.unlock_lab_hint(
  p_user_id uuid,
  p_hint_id uuid
)
returns table (hint_text text, points_remaining integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_hint public.lab_hints%rowtype;
  selected_hint_text text;
  points_earned integer;
  points_spent integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_user_id is null or p_hint_id is null then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':hint', 0)
  );

  if not exists (
    select 1 from public.profiles profile
    where profile.id = p_user_id and profile.suspended_at is null
  ) then
    raise exception using errcode = '42501', message = 'Account unavailable';
  end if;

  select h.* into strict selected_hint
  from public.lab_hints h
  join public.labs l on l.id = h.lab_id
  join public.modules m on m.id = l.module_id
  join public.learning_paths p on p.id = m.path_id
  where h.id = p_hint_id and l.published and m.published and p.published;
  select c.hint_text into strict selected_hint_text
  from private.lab_hint_content c where c.hint_id = p_hint_id;

  if exists (
    select 1 from public.unlocked_hints u
    where u.user_id = p_user_id and u.hint_id = p_hint_id
  ) then
    return query
      select selected_hint_text,
        greatest(0,
          coalesce((select sum(s.points_awarded)::integer from public.lab_solves s where s.user_id = p_user_id), 0)
          - coalesce((select sum(u.points_spent)::integer from public.unlocked_hints u where u.user_id = p_user_id), 0)
        );
    return;
  end if;

  select coalesce(sum(s.points_awarded)::integer, 0) into points_earned
  from public.lab_solves s where s.user_id = p_user_id;
  select coalesce(sum(u.points_spent)::integer, 0) into points_spent
  from public.unlocked_hints u where u.user_id = p_user_id;

  if points_earned - points_spent < selected_hint.point_cost then
    raise exception using errcode = 'P0001', message = 'INSUFFICIENT_POINTS';
  end if;

  insert into public.unlocked_hints (user_id, hint_id, points_spent)
  values (p_user_id, p_hint_id, selected_hint.point_cost);

  return query select selected_hint_text,
    points_earned - points_spent - selected_hint.point_cost;
end;
$$;
revoke all on function public.unlock_lab_hint(uuid, uuid) from public, anon, authenticated;
grant execute on function public.unlock_lab_hint(uuid, uuid) to service_role;

create or replace function public.store_lab_hint(
  p_hint_id uuid,
  p_hint_text text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
    or p_hint_id is null or p_hint_text is null
    or length(p_hint_text) < 1 or length(p_hint_text) > 1000 then
    raise exception using errcode = '42501', message = 'Not authorized or invalid hint';
  end if;
  insert into private.lab_hint_content (hint_id, hint_text)
  values (p_hint_id, p_hint_text)
  on conflict (hint_id) do update set hint_text = excluded.hint_text;
end;
$$;
revoke all on function public.store_lab_hint(uuid, text) from public, anon, authenticated;
grant execute on function public.store_lab_hint(uuid, text) to service_role;

create table public.lab_solutions (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  solution_markdown text not null
);

create table public.lesson_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  completed_at timestamptz,
  last_seen_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table public.lab_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  question_id uuid not null references public.lab_questions(id) on delete cascade,
  answer_digest bytea not null,
  correct boolean not null,
  created_at timestamptz not null default now()
);

create table public.lab_solves (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  points_awarded integer not null check (points_awarded >= 0),
  solved_at timestamptz not null default now(),
  primary key (user_id, lab_id)
);

create table public.unlocked_hints (
  user_id uuid not null references public.profiles(id) on delete cascade,
  hint_id uuid not null references public.lab_hints(id) on delete cascade,
  points_spent integer not null check (points_spent >= 0),
  unlocked_at timestamptz not null default now(),
  primary key (user_id, hint_id)
);

create table public.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table public.lesson_notes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table public.badges (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null,
  icon text not null default 'award',
  published boolean not null default false
);

create table public.ranks (
  slug text primary key,
  title text not null unique,
  minimum_points integer not null unique check (minimum_points >= 0),
  display_order integer not null unique
);

insert into public.ranks (slug, title, minimum_points, display_order) values
  ('script-kiddie', 'Script Kiddie', 0, 1),
  ('analyst-trainee', 'Analyst Trainee', 100, 2),
  ('tier-1', 'Tier 1', 500, 3),
  ('tier-2', 'Tier 2', 1500, 4),
  ('tier-3', 'Tier 3', 3500, 5),
  ('soc-lead', 'SOC Lead', 7000, 6)
on conflict (slug) do update set
  title = excluded.title,
  minimum_points = excluded.minimum_points,
  display_order = excluded.display_order;

insert into public.badges (slug, title, description, icon, published) values
  ('first-solve', 'First Case Closed', 'Solve your first practical lab.', 'badge-check', true),
  ('five-solves', 'Investigator', 'Solve five practical labs.', 'search-check', true),
  ('ten-lessons', 'Dedicated Learner', 'Complete ten lessons.', 'book-open-check', true)
on conflict (slug) do update set
  title = excluded.title,
  description = excluded.description,
  icon = excluded.icon,
  published = excluded.published;

create table public.user_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_id uuid not null references public.badges(id) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create or replace function public.award_badges_for_solve()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_badges (user_id, badge_id)
  select new.user_id, b.id
  from public.badges b
  where b.published
    and (
      b.slug = 'first-solve'
      or (b.slug = 'five-solves' and (
        select count(*) from public.lab_solves s where s.user_id = new.user_id
      ) >= 5)
    )
  on conflict (user_id, badge_id) do nothing;
  return new;
end;
$$;
create trigger lab_solve_awards_badges
after insert on public.lab_solves
for each row execute function public.award_badges_for_solve();

create or replace function public.award_badge(p_user_id uuid, p_badge_slug text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  awarded boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role'
    or p_user_id is null or p_badge_slug is null then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  insert into public.user_badges (user_id, badge_id)
  select p_user_id, b.id
  from public.badges b
  where b.slug = p_badge_slug and b.published
  on conflict (user_id, badge_id) do nothing
  returning true into awarded;
  return coalesce(awarded, false);
end;
$$;
revoke all on function public.award_badge(uuid, text) from public, anon, authenticated;
grant execute on function public.award_badge(uuid, text) to service_role;

create table public.user_streaks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_date date not null,
  primary key (user_id, activity_date)
);

create or replace function public.record_learner_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_streaks (user_id, activity_date)
  values (new.user_id, (now() at time zone 'UTC')::date)
  on conflict (user_id, activity_date) do nothing;
  return new;
end;
$$;
create trigger lesson_completion_records_activity
after insert or update of completed_at on public.lesson_progress
for each row
when (new.completed_at is not null)
execute function public.record_learner_activity();

create or replace function public.award_lesson_badges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.completed_at is not null then
    insert into public.user_badges (user_id, badge_id)
    select new.user_id, b.id
    from public.badges b
    where b.slug = 'ten-lessons' and b.published
      and (
        select count(*) from public.lesson_progress p
        where p.user_id = new.user_id and p.completed_at is not null
      ) >= 10
    on conflict (user_id, badge_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger lesson_completion_awards_badges
after insert or update of completed_at on public.lesson_progress
for each row
when (new.completed_at is not null)
execute function public.award_lesson_badges();

create trigger lab_attempt_records_activity
after insert on public.lab_attempts
for each row execute function public.record_learner_activity();

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  verification_token uuid not null unique default gen_random_uuid(),
  storage_path text,
  issued_at timestamptz not null default now(),
  unique (user_id, path_id)
);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create or replace function public.get_my_gamification()
returns table (
  points integer,
  labs_solved integer,
  current_streak integer,
  rank_slug text,
  rank_title text,
  badges jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with balances as (
    select
      coalesce((
        select sum(s.points_awarded)::integer
        from public.lab_solves s
        where s.user_id = (select auth.uid())
      ), 0)
      - coalesce((
        select sum(u.points_spent)::integer
        from public.unlocked_hints u
        where u.user_id = (select auth.uid())
      ), 0) as available_points,
      (
        select count(*)::integer
        from public.lab_solves s
        where s.user_id = (select auth.uid())
      ) as solve_count
  ),
  streak_groups as (
    select
      s.activity_date,
      s.activity_date - row_number() over (order by s.activity_date)::integer as group_start
    from public.user_streaks s
    where s.user_id = (select auth.uid())
  ),
  latest_streak as (
    select count(*)::integer as day_count, max(g.activity_date) as last_activity
    from streak_groups g
    where g.group_start = (
      select latest.group_start
      from streak_groups latest
      order by latest.activity_date desc
      limit 1
    )
  )
  select
    greatest(0, b.available_points),
    b.solve_count,
    case
      when s.last_activity >= (now() at time zone 'UTC')::date - 1 then s.day_count
      else 0
    end,
    learner_rank.slug,
    learner_rank.title,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', badge.slug, 'title', badge.title, 'description', badge.description,
        'icon', badge.icon, 'awarded_at', award.awarded_at
      ) order by award.awarded_at desc)
      from public.user_badges award
      join public.badges badge on badge.id = award.badge_id
      where award.user_id = (select auth.uid()) and badge.published
    ), '[]'::jsonb)
  from balances b
  cross join latest_streak s
  cross join lateral (
    select r.slug, r.title from public.ranks r
    where r.minimum_points <= greatest(0, b.available_points)
    order by r.minimum_points desc
    limit 1
  ) learner_rank;
$$;
revoke all on function public.get_my_gamification() from public, anon;
grant execute on function public.get_my_gamification() to authenticated;

create or replace function public.issue_my_certificate(p_path_id uuid)
returns table (verification_token uuid, issued_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner_id uuid := auth.uid();
  published_lessons bigint;
  completed_lessons bigint;
  published_labs bigint;
  solved_labs bigint;
begin
  if learner_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not exists (
    select 1 from public.learning_paths p
    where p.id = p_path_id and p.published
  ) then
    raise exception using errcode = '22023', message = 'Learning path is not available';
  end if;

  select count(*) into published_lessons
  from public.lessons l
  join public.modules m on m.id = l.module_id
  where m.path_id = p_path_id and m.published and l.published;
  select count(*) into completed_lessons
  from public.lesson_progress progress
  join public.lessons l on l.id = progress.lesson_id
  join public.modules m on m.id = l.module_id
  where progress.user_id = learner_id and progress.completed_at is not null
    and m.path_id = p_path_id and m.published and l.published;
  select count(*) into published_labs
  from public.labs l
  join public.modules m on m.id = l.module_id
  where m.path_id = p_path_id and m.published and l.published;
  select count(*) into solved_labs
  from public.lab_solves solve
  join public.labs l on l.id = solve.lab_id
  join public.modules m on m.id = l.module_id
  where solve.user_id = learner_id and m.path_id = p_path_id
    and m.published and l.published;

  if published_lessons + published_labs = 0
    or completed_lessons <> published_lessons
    or solved_labs <> published_labs then
    raise exception using errcode = 'P0001', message = 'PATH_NOT_COMPLETE';
  end if;

  insert into public.certificates (user_id, path_id)
  values (learner_id, p_path_id)
  on conflict (user_id, path_id) do nothing;
  return query
    select c.verification_token, c.issued_at
    from public.certificates c
    where c.user_id = learner_id and c.path_id = p_path_id;
end;
$$;
revoke all on function public.issue_my_certificate(uuid) from public, anon;
grant execute on function public.issue_my_certificate(uuid) to authenticated;

create or replace function public.get_leaderboard(
  p_path_id uuid default null,
  p_limit integer default 20
)
returns table (
  "position" bigint,
  username text,
  points integer,
  labs_solved integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception using errcode = '42501', message = 'Not authorized or invalid leaderboard limit';
  end if;
  if p_path_id is not null and not exists (
    select 1 from public.learning_paths p
    where p.id = p_path_id and p.published
  ) then
    raise exception using errcode = '22023', message = 'Learning path is not available';
  end if;

  return query
  with totals as (
    select
      s.user_id,
      count(*)::integer as solve_count,
      sum(s.points_awarded)::integer as earned,
      coalesce((
        select sum(u.points_spent)::integer
        from public.unlocked_hints u
        join public.lab_hints h on h.id = u.hint_id
        join public.labs hint_lab on hint_lab.id = h.lab_id
        join public.modules hint_module on hint_module.id = hint_lab.module_id
        where u.user_id = s.user_id
            and (p_path_id is null or hint_module.path_id = p_path_id)
            and hint_lab.published and hint_module.published
            and exists (
              select 1 from public.learning_paths hint_path
              where hint_path.id = hint_module.path_id and hint_path.published
            )
      ), 0) as spent
    from public.lab_solves s
    join public.labs l on l.id = s.lab_id
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where (p_path_id is null or m.path_id = p_path_id)
      and l.published and m.published and p.published
    group by s.user_id
  ),
  ranked as (
    select
      row_number() over (order by greatest(0, t.earned - t.spent) desc, profile.username)::bigint as row_position,
      profile.username,
      greatest(0, t.earned - t.spent)::integer as score,
      t.solve_count
    from totals t
    join public.profiles profile on profile.id = t.user_id
    where profile.suspended_at is null
  )
  select r.row_position, r.username, r.score, r.solve_count
  from ranked r
  order by r.row_position
  limit p_limit;
end;
$$;
revoke all on function public.get_leaderboard(uuid, integer) from public, anon;
grant execute on function public.get_leaderboard(uuid, integer) to authenticated;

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
revoke all on function public.has_role(public.member_role) from public;
grant execute on function public.has_role(public.member_role) to authenticated;

create or replace function public.guard_profile_security_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.role is distinct from old.role or new.suspended_at is distinct from old.suspended_at)
    and coalesce(auth.role(), '') <> 'service_role'
    and not public.has_role('admin'::public.member_role) then
    raise exception 'Only an administrator may change protected profile fields';
  end if;
  return new;
end;
$$;
create trigger profiles_guard_security_fields before update on public.profiles
for each row execute function public.guard_profile_security_fields();

create or replace function public.get_my_profile()
returns table (
  id uuid,
  username text,
  display_name text,
  role public.member_role,
  suspended_at timestamptz,
  avatar_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.role, p.suspended_at, p.avatar_path
  from public.profiles p
  where p.id = (select auth.uid());
$$;
revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate text;
begin
  candidate := coalesce(
    nullif(new.raw_user_meta_data ->> 'username', ''),
    'analyst_' || substr(replace(new.id::text, '-', ''), 1, 12)
  );
  if candidate !~ '^[A-Za-z0-9_]{3,24}$'
    or exists (select 1 from public.profiles p where p.username = candidate) then
    candidate := 'analyst_' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, candidate, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end;
$$;
create trigger auth_user_profile after insert on auth.users
for each row execute function public.create_profile_for_new_user();

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'learning_paths', 'modules', 'lessons', 'labs', 'lab_questions',
    'lab_hints', 'lab_solutions', 'lesson_progress', 'lab_attempts', 'lab_solves', 'unlocked_hints',
    'bookmarks', 'lesson_notes', 'badges', 'ranks', 'user_badges', 'user_streaks',
    'certificates', 'admin_audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end;
$$;

create policy "Profiles are visible to signed-in users"
on public.profiles for select to authenticated using (true);
create policy "Users update their own profile"
on public.profiles for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));
create policy "Admins manage profiles"
on public.profiles for all to authenticated
using ((select public.has_role('admin'::public.member_role)))
with check ((select public.has_role('admin'::public.member_role)));

create policy "Published paths are readable"
on public.learning_paths for select to authenticated
using (published or (select public.has_role('instructor'::public.member_role)));
create policy "Staff manage paths"
on public.learning_paths for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));

create policy "Published modules are readable"
on public.modules for select to authenticated
using (
  (published and exists (
    select 1 from public.learning_paths p where p.id = path_id and p.published
  )) or (select public.has_role('instructor'::public.member_role))
);
create policy "Staff manage modules"
on public.modules for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));

create policy "Published lessons are readable"
on public.lessons for select to authenticated
using (
  (published and exists (
    select 1 from public.modules m join public.learning_paths p on p.id = m.path_id
    where m.id = module_id and m.published and p.published
  )) or (select public.has_role('instructor'::public.member_role))
);
create policy "Staff manage lessons"
on public.lessons for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));

create policy "Published labs are readable"
on public.labs for select to authenticated
using (
  (published and exists (
    select 1 from public.modules m join public.learning_paths p on p.id = m.path_id
    where m.id = module_id and m.published and p.published
  )) or (select public.has_role('instructor'::public.member_role))
);
create policy "Staff manage labs"
on public.labs for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));

create policy "Published questions are readable"
on public.lab_questions for select to authenticated
using (
  exists (
    select 1 from public.labs l
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where l.id = lab_id and l.published and m.published and p.published
  )
  or (select public.has_role('instructor'::public.member_role))
);
create policy "Staff manage questions"
on public.lab_questions for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));

create policy "Hints are visible to lab participants"
on public.lab_hints for select to authenticated
using (
  exists (
    select 1 from public.labs l
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where l.id = lab_id and l.published and m.published and p.published
  )
  or (select public.has_role('instructor'::public.member_role))
);
create policy "Staff manage hints"
on public.lab_hints for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));

create policy "Solutions are visible after solve or to staff"
on public.lab_solutions for select to authenticated
using (
  (select public.has_role('instructor'::public.member_role))
  or exists (
    select 1 from public.lab_solves s
    where s.lab_id = public.lab_solutions.lab_id and s.user_id = (select auth.uid())
  )
);
create policy "Staff manage solutions"
on public.lab_solutions for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));

create policy "Own progress is readable"
on public.lesson_progress for select to authenticated using (user_id = (select auth.uid()));
create policy "Own progress can be written"
on public.lesson_progress for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where l.id = lesson_id and l.published and m.published and p.published
  )
);
create policy "Own progress can be updated"
on public.lesson_progress for update to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where l.id = lesson_id and l.published and m.published and p.published
  )
);

create policy "Own attempts are readable"
on public.lab_attempts for select to authenticated using (user_id = (select auth.uid()));
create policy "Solves are visible to signed-in users"
on public.lab_solves for select to authenticated using (user_id = (select auth.uid()));
create policy "Own hint unlocks are readable"
on public.unlocked_hints for select to authenticated using (user_id = (select auth.uid()));

create policy "Own bookmarks are manageable"
on public.bookmarks for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
create policy "Own notes are manageable"
on public.lesson_notes for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "Published badges are readable"
on public.badges for select to authenticated
using (published or (select public.has_role('instructor'::public.member_role)));
create policy "Staff manage badges"
on public.badges for all to authenticated
using ((select public.has_role('instructor'::public.member_role)))
with check ((select public.has_role('instructor'::public.member_role)));
create policy "Ranks are readable"
on public.ranks for select to authenticated using (true);
create policy "Badge awards are visible"
on public.user_badges for select to authenticated using (true);
create policy "Own streaks are readable"
on public.user_streaks for select to authenticated using (user_id = (select auth.uid()));
create policy "Own certificates are readable"
on public.certificates for select to authenticated using (user_id = (select auth.uid()));
create policy "Audit log is admin-readable"
on public.admin_audit_log for select to authenticated
using ((select public.has_role('admin'::public.member_role)));

create or replace function public.verify_certificate(token uuid)
returns table (path_title text, username text, issued_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.title, profile.username, c.issued_at
  from public.certificates c
  join public.learning_paths p on p.id = c.path_id
  join public.profiles profile on profile.id = c.user_id
  where c.verification_token = token and p.published and profile.suspended_at is null;
$$;
revoke all on function public.verify_certificate(uuid) from public;
grant execute on function public.verify_certificate(uuid) to anon, authenticated;

create index modules_path_order_idx on public.modules(path_id, display_order);
create index lessons_module_order_idx on public.lessons(module_id, display_order);
create index labs_module_order_idx on public.labs(module_id, display_order);
create index questions_lab_order_idx on public.lab_questions(lab_id, display_order);
create index hints_lab_order_idx on public.lab_hints(lab_id, display_order);
create index attempts_user_time_idx on public.lab_attempts(user_id, created_at desc);
create index attempts_lab_question_idx on public.lab_attempts(lab_id, question_id, created_at desc);
create index solves_lab_time_idx on public.lab_solves(lab_id, solved_at);

grant usage on schema public to anon, authenticated;
grant select on public.learning_paths, public.modules, public.lessons, public.labs,
  public.lab_questions, public.lab_hints, public.lab_solutions, public.badges, public.user_badges,
  public.lab_solves, public.ranks to authenticated;
grant select on public.certificates to authenticated;
revoke all on public.profiles from authenticated;
grant select (username, display_name, avatar_path) on public.profiles to authenticated;
grant update (username, display_name, avatar_path) on public.profiles to authenticated;
grant execute on function public.get_my_profile() to authenticated;
grant select, insert, update on public.lesson_progress to authenticated;
grant select on public.lab_attempts, public.lab_solves, public.unlocked_hints to authenticated;
grant select, insert, update, delete on public.bookmarks, public.lesson_notes to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values
  ('datasets', 'datasets', false, 52428800),
  ('certificates', 'certificates', false, 10485760)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit;

create policy "Learners read datasets for published labs"
on storage.objects for select to authenticated
using (
  bucket_id = 'datasets'
  and exists (
    select 1
    from public.labs l
    join public.modules m on m.id = l.module_id
    join public.learning_paths p on p.id = m.path_id
    where l.dataset_path = name and l.published and m.published and p.published
  )
);
create policy "Staff read all datasets"
on storage.objects for select to authenticated
using (
  bucket_id = 'datasets'
  and (select public.has_role('instructor'::public.member_role))
);
create policy "Staff upload datasets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'datasets'
  and (select public.has_role('instructor'::public.member_role))
);
create policy "Staff update datasets"
on storage.objects for update to authenticated
using (
  bucket_id = 'datasets'
  and (select public.has_role('instructor'::public.member_role))
)
with check (
  bucket_id = 'datasets'
  and (select public.has_role('instructor'::public.member_role))
);
create policy "Staff delete datasets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'datasets'
  and (select public.has_role('instructor'::public.member_role))
);
create policy "Learners read own certificates"
on storage.objects for select to authenticated
using (
  bucket_id = 'certificates'
  and exists (
    select 1 from public.certificates c
    where c.user_id = (select auth.uid())
      and c.storage_path = name
  )
);
