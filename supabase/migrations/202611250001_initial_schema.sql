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
  display_order integer not null default 0
);

create table private.answer_keys (
  question_id uuid primary key references public.lab_questions(id) on delete cascade,
  salt bytea not null,
  answer_hash bytea not null,
  encrypted_rule bytea
);
alter table private.answer_keys enable row level security;

create or replace function public.store_lab_answer(
  question_id uuid,
  answer_rule jsonb,
  encryption_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  question_answer_type public.answer_type;
  answer_salt bytea := extensions.gen_random_bytes(16);
  answer_hash bytea;
  encrypted bytea;
  normalized_answer text;
begin
  if auth.role() <> 'service_role' or length(encryption_key) < 32 then
    raise exception 'Not authorized';
  end if;

  select q.answer_type into strict question_answer_type
  from public.lab_questions q where q.id = question_id;

  if question_answer_type in ('exact', 'case_insensitive') then
    normalized_answer := answer_rule ->> 'answer';
    if normalized_answer is null or length(normalized_answer) > 500 then
      raise exception 'Invalid answer rule';
    end if;
    if question_answer_type = 'case_insensitive' then
      normalized_answer := lower(normalized_answer);
    end if;
    answer_hash := extensions.digest(answer_salt || convert_to(normalized_answer, 'UTF8'), 'sha256');
  elsif question_answer_type = 'regex' then
    normalized_answer := answer_rule ->> 'pattern';
    if normalized_answer is null or length(normalized_answer) > 256 then
      raise exception 'Invalid answer rule';
    end if;
    encrypted := extensions.pgp_sym_encrypt(normalized_answer, encryption_key);
    answer_hash := extensions.digest(answer_salt, 'sha256');
  else
    if (answer_rule ->> 'min') is null or (answer_rule ->> 'max') is null
      or (answer_rule ->> 'min')::numeric > (answer_rule ->> 'max')::numeric then
      raise exception 'Invalid numeric range';
    end if;
    encrypted := extensions.pgp_sym_encrypt(answer_rule::text, encryption_key);
    answer_hash := extensions.digest(answer_salt, 'sha256');
  end if;

  insert into private.answer_keys (question_id, salt, answer_hash, encrypted_rule)
  values (question_id, answer_salt, answer_hash, encrypted)
  on conflict (question_id) do update
  set salt = excluded.salt,
      answer_hash = excluded.answer_hash,
      encrypted_rule = excluded.encrypted_rule;
end;
$$;
revoke all on function public.store_lab_answer(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.store_lab_answer(uuid, jsonb, text) to service_role;

create or replace function public.verify_lab_answer(
  question_id uuid,
  submitted_answer text,
  encryption_key text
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
  if auth.role() <> 'service_role' or length(encryption_key) < 32
    or submitted_answer is null or length(submitted_answer) > 500 then
    raise exception 'Not authorized or invalid answer';
  end if;

  select q.answer_type, a.salt, a.answer_hash, a.encrypted_rule
  into strict question_answer_type, stored_salt, stored_hash, encrypted_rule
  from public.lab_questions q
  join private.answer_keys a on a.question_id = q.id
  where q.id = question_id;

  if question_answer_type in ('exact', 'case_insensitive') then
    normalized_answer := submitted_answer;
    if question_answer_type = 'case_insensitive' then
      normalized_answer := lower(normalized_answer);
    end if;
    return extensions.digest(stored_salt || convert_to(normalized_answer, 'UTF8'), 'sha256') = stored_hash;
  elsif question_answer_type = 'regex' then
    rule_text := extensions.pgp_sym_decrypt(encrypted_rule, encryption_key);
    return submitted_answer ~ rule_text;
  end if;

  if submitted_answer !~ '^-?[0-9]{1,24}(\.[0-9]{1,12})?$' then
    return false;
  end if;
  submitted_number := submitted_answer::numeric;
  range_rule := extensions.pgp_sym_decrypt(encrypted_rule, encryption_key)::jsonb;
  return submitted_number between (range_rule ->> 'min')::numeric and (range_rule ->> 'max')::numeric;
end;
$$;
revoke all on function public.verify_lab_answer(uuid, text, text) from public, anon, authenticated;
grant execute on function public.verify_lab_answer(uuid, text, text) to service_role;

create table public.lab_hints (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  hint_text text not null,
  point_cost integer not null default 0 check (point_cost >= 0),
  display_order integer not null default 0
);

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

create table public.user_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_id uuid not null references public.badges(id) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create table public.user_streaks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_date date not null,
  primary key (user_id, activity_date)
);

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
    'bookmarks', 'lesson_notes', 'badges', 'user_badges', 'user_streaks',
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
    select 1 from public.unlocked_hints u
    where u.hint_id = id and u.user_id = (select auth.uid())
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
on public.lab_solves for select to authenticated using (true);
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
  where c.verification_token = token;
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
  public.lab_solves to authenticated;
grant select on public.certificates to authenticated;
grant select, update on public.profiles to authenticated;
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
