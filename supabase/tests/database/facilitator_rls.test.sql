begin;

create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (
  id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-4000-8000-000000000201', 'authenticated', 'authenticated', 'facilitator-a@local.test', '{}', '{"username":"facilitator_a"}', now(), now()),
  ('00000000-0000-4000-8000-000000000202', 'authenticated', 'authenticated', 'facilitator-b@local.test', '{}', '{"username":"facilitator_b"}', now(), now()),
  ('00000000-0000-4000-8000-000000000203', 'authenticated', 'authenticated', 'learner-a@local.test', '{}', '{"username":"learner_a"}', now(), now()),
  ('00000000-0000-4000-8000-000000000204', 'authenticated', 'authenticated', 'learner-b@local.test', '{}', '{"username":"learner_b"}', now(), now());

set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);
update public.profiles set role = 'facilitator' where id in (
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000202'
);
insert into public.learning_paths (id, slug, title, description, author_id)
values
  ('00000000-0000-4000-8000-000000000211', 'fac-a-private', 'Facilitator A Private', 'Owned by A.', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000212', 'fac-b-private', 'Facilitator B Private', 'Owned by B.', '00000000-0000-4000-8000-000000000202');
insert into public.modules (id, path_id, slug, title, author_id)
values
  ('00000000-0000-4000-8000-000000000221', '00000000-0000-4000-8000-000000000211', 'module-a', 'Module A', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000222', '00000000-0000-4000-8000-000000000212', 'module-b', 'Module B', '00000000-0000-4000-8000-000000000202');
insert into public.lessons (id, module_id, slug, title, body_markdown, author_id)
values
  ('00000000-0000-4000-8000-000000000231', '00000000-0000-4000-8000-000000000221', 'lesson-a', 'Lesson A', 'A.', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000232', '00000000-0000-4000-8000-000000000222', 'lesson-b', 'Lesson B', 'B.', '00000000-0000-4000-8000-000000000202');
insert into public.labs (id, module_id, slug, title, scenario, dataset_path, author_id)
values
  ('00000000-0000-4000-8000-000000000251', '00000000-0000-4000-8000-000000000221', 'lab-a', 'Lab A', 'A.', 'facilitators/00000000-0000-4000-8000-000000000201/lab-a.json', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000252', '00000000-0000-4000-8000-000000000222', 'lab-b', 'Lab B', 'B.', 'facilitators/00000000-0000-4000-8000-000000000202/lab-b.json', '00000000-0000-4000-8000-000000000202');
insert into public.lab_questions (id, lab_id, prompt, answer_type, author_id)
values
  ('00000000-0000-4000-8000-000000000261', '00000000-0000-4000-8000-000000000251', 'Question A', 'exact', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000262', '00000000-0000-4000-8000-000000000252', 'Question B', 'exact', '00000000-0000-4000-8000-000000000202');
insert into public.cohorts (id, owner_id, title, invite_code)
values
  ('00000000-0000-4000-8000-000000000241', '00000000-0000-4000-8000-000000000201', 'Cohort A', 'COHORTA201'),
  ('00000000-0000-4000-8000-000000000242', '00000000-0000-4000-8000-000000000202', 'Cohort B', 'COHORTB202');
insert into public.cohort_members (cohort_id, user_id)
values ('00000000-0000-4000-8000-000000000241', '00000000-0000-4000-8000-000000000203');
insert into public.cohort_announcements (cohort_id, author_id, title, body)
values ('00000000-0000-4000-8000-000000000241', '00000000-0000-4000-8000-000000000201', 'Cohort A notice', 'A-only announcement.');
insert into public.lesson_progress (user_id, lesson_id, completed_at)
values
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000231', now()),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000232', now());
insert into public.lab_attempts (user_id, lab_id, question_id, answer_digest, correct)
values
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000251', '00000000-0000-4000-8000-000000000261', decode(repeat('01', 32), 'hex'), false),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000252', '00000000-0000-4000-8000-000000000262', decode(repeat('02', 32), 'hex'), false);
insert into public.lab_solves (user_id, lab_id, points_awarded)
values
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000251', 100),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000252', 100);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000201', true);
select is(
  (select count(*)::integer from public.learning_paths where id = '00000000-0000-4000-8000-000000000211'),
  1,
  'facilitator can read own draft course'
);
select is(
  (select count(*)::integer from public.learning_paths where id = '00000000-0000-4000-8000-000000000212'),
  0,
  'facilitator cannot read another facilitator draft'
);
select is(
  (select count(*)::integer from public.lessons where id = '00000000-0000-4000-8000-000000000231'),
  1,
  'facilitator can read own lesson'
);
select is(
  (select count(*)::integer from public.lessons where id = '00000000-0000-4000-8000-000000000232'),
  0,
  'facilitator cannot read another facilitator lesson'
);
select is(
  (with changed as (
    update public.lessons set title = 'Unauthorized lesson edit'
    where id = '00000000-0000-4000-8000-000000000232'
    returning id
  ) select count(*)::integer from changed),
  0,
  'facilitator cannot edit another facilitator lesson'
);
select is(
  (with changed as (
    update public.learning_paths set title = 'Unauthorized edit'
    where id = '00000000-0000-4000-8000-000000000212'
    returning id
  ) select count(*)::integer from changed),
  0,
  'facilitator cannot edit another facilitator course'
);
select is(
  (select count(*)::integer from public.lesson_progress where user_id = '00000000-0000-4000-8000-000000000203'),
  1,
  'facilitator can read a cohort member progress row'
);
select is(
  (select count(*)::integer from public.lesson_progress where user_id = '00000000-0000-4000-8000-000000000204'),
  0,
  'facilitator cannot read non-cohort learner progress'
);
select is(
  (select count(*)::integer from public.lab_attempts where user_id = '00000000-0000-4000-8000-000000000203'),
  1,
  'facilitator can read cohort learner attempts'
);
select is(
  (select count(*)::integer from public.lab_attempts where user_id = '00000000-0000-4000-8000-000000000204'),
  0,
  'facilitator cannot read non-cohort learner attempts'
);
select is(
  (select count(*)::integer from public.lab_solves where user_id = '00000000-0000-4000-8000-000000000203'),
  1,
  'facilitator can read cohort learner scores'
);
select is(
  (select count(*)::integer from public.lab_solves where user_id = '00000000-0000-4000-8000-000000000204'),
  0,
  'facilitator cannot read non-cohort learner scores'
);
select is(
  (select count(*)::integer from public.cohort_announcements),
  1,
  'facilitator can read own cohort announcements'
);
select ok(not public.has_role('admin'::public.member_role), 'facilitator is not an administrator');
select throws_ok(
  $$insert into public.cohorts(owner_id, title) values ('00000000-0000-4000-8000-000000000203', 'Learner-created cohort')$$,
  '42501',
  'Facilitator cohort ownership required',
  'learner cannot create a facilitator cohort'
);

select * from finish();
rollback;
