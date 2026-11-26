begin;

create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (
  id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000100',
  'authenticated',
  'authenticated',
  'gamification-test@local.test',
  '{}'::jsonb,
  '{"username":"gamification_test"}'::jsonb,
  now(),
  now()
);

set local role service_role;
insert into public.learning_paths (id, slug, title, description, published)
values (
  '00000000-0000-4000-8000-000000000001',
  'gamification-test',
  'Gamification Test Path',
  'Local database test content.',
  true
);
insert into public.modules (id, path_id, slug, title, published)
values (
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000001',
  'test-module',
  'Test Module',
  true
);
insert into public.lessons (id, module_id, slug, title, body_markdown, published)
values (
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000002',
  'test-lesson',
  'Test Lesson',
  'Local test lesson.',
  true
);
insert into public.labs (id, module_id, slug, title, scenario, dataset_path, published, points)
values
  ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000002', 'test-lab-1', 'Test Lab 1', 'Local test.', 'test/1.json', true, 100),
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000002', 'test-lab-2', 'Test Lab 2', 'Local test.', 'test/2.json', true, 100),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', 'test-lab-3', 'Test Lab 3', 'Local test.', 'test/3.json', true, 100),
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000002', 'test-lab-4', 'Test Lab 4', 'Local test.', 'test/4.json', true, 100),
  ('00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000002', 'test-lab-5', 'Test Lab 5', 'Local test.', 'test/5.json', true, 100);
insert into public.lab_questions (id, lab_id, prompt, answer_type)
values (
  '00000000-0000-4000-8000-000000000020',
  '00000000-0000-4000-8000-000000000010',
  'Test prompt',
  'exact'
);
insert into public.lesson_progress (user_id, lesson_id, completed_at)
values (
  '00000000-0000-4000-8000-000000000100',
  '00000000-0000-4000-8000-000000000003',
  now()
);
insert into public.lab_attempts (user_id, lab_id, question_id, answer_digest, correct)
values (
  '00000000-0000-4000-8000-000000000100',
  '00000000-0000-4000-8000-000000000010',
  '00000000-0000-4000-8000-000000000020',
  decode(repeat('00', 32), 'hex'),
  false
);
insert into public.lab_solves (user_id, lab_id, points_awarded)
select
  '00000000-0000-4000-8000-000000000100',
  labs.id,
  labs.points
from public.labs
where labs.module_id = '00000000-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000100', true);

select is(
  (select count(*)::integer from public.user_badges award join public.badges badge on badge.id = award.badge_id
   where award.user_id = auth.uid() and badge.slug = 'first-solve'),
  1,
  'first solve badge is awarded once'
);
select is(
  (select count(*)::integer from public.user_badges award join public.badges badge on badge.id = award.badge_id
   where award.user_id = auth.uid() and badge.slug = 'five-solves'),
  1,
  'five solves badge is awarded'
);
select is((select points from public.get_my_gamification()), 500, 'available points are summed');
select is((select rank_title from public.get_my_gamification()), 'Tier 1', 'rank follows point threshold');
select ok(
  exists(select 1 from public.user_streaks where user_id = auth.uid() and activity_date = (now() at time zone 'UTC')::date),
  'lesson and lab activity record a UTC streak day'
);
select is(
  (select count(*)::integer from public.issue_my_certificate('00000000-0000-4000-8000-000000000001')),
  1,
  'completed path issues a certificate'
);
select is(
  (select count(distinct verification_token)::integer
   from (
     select verification_token from public.issue_my_certificate('00000000-0000-4000-8000-000000000001')
     union all
     select verification_token from public.issue_my_certificate('00000000-0000-4000-8000-000000000001')
   ) issued),
  1,
  'certificate issuance is idempotent for a learner and path'
);
select is(
  (select points from public.get_leaderboard(null, 50)
   where username = 'gamification_test'),
  500,
  'global leaderboard returns available points'
);
select is(
  (select path_title from public.verify_certificate(
    (select verification_token from public.certificates
     where user_id = auth.uid() and path_id = '00000000-0000-4000-8000-000000000001')
  )),
  'Gamification Test Path',
  'certificate verification exposes published path title'
);

select * from finish();
rollback;
