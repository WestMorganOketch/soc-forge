alter table public.labs
  add column submission_required boolean not null default false;

create table public.artifact_submissions (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.profiles(id) on delete cascade,
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  file_path text,
  file_name text,
  media_type text,
  content_text text,
  status text not null default 'submitted'
    check (status in ('submitted', 'reviewed', 'revision_requested')),
  score smallint check (score between 0 and 100),
  feedback text check (feedback is null or length(feedback) <= 2000),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  check (
    (content_text is not null and length(content_text) between 1 and 20000
      and file_path is null and file_name is null and media_type is null)
    or
    (content_text is null and file_path is not null and file_name is not null and media_type is not null)
  ),
  check (
    (status = 'submitted' and score is null and feedback is null and reviewed_by is null and reviewed_at is null)
    or
    (status in ('reviewed', 'revision_requested') and score is not null
      and feedback is not null and length(feedback) > 0 and reviewed_by is not null and reviewed_at is not null)
  )
);

alter table public.artifact_submissions enable row level security;

create index artifact_submissions_cohort_queue_idx
  on public.artifact_submissions(cohort_id, status, submitted_at desc);
create index artifact_submissions_learner_lab_idx
  on public.artifact_submissions(learner_id, lab_id, submitted_at desc);
create unique index artifact_submissions_one_open_per_lab_idx
  on public.artifact_submissions(learner_id, cohort_id, lab_id)
  where status = 'submitted';

create or replace function public.is_active_learner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'learner'::public.member_role
      and p.suspended_at is null
  );
$$;
revoke all on function public.is_active_learner() from public, anon;
grant execute on function public.is_active_learner() to authenticated;

create or replace function public.can_submit_lab_artifact(p_cohort_id uuid, p_lab_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_active_learner()
    and exists (
      select 1
      from public.cohort_members cm
      join public.cohorts c on c.id = cm.cohort_id
      join public.cohort_assignments ca on ca.cohort_id = c.id and ca.lab_id = p_lab_id
      join public.labs l on l.id = ca.lab_id
      join public.modules m on m.id = l.module_id
      join public.learning_paths p on p.id = m.path_id
      where cm.cohort_id = p_cohort_id and cm.user_id = (select auth.uid())
        and c.active and l.submission_required and l.published and m.published and p.published
    );
$$;
revoke all on function public.can_submit_lab_artifact(uuid, uuid) from public, anon;
grant execute on function public.can_submit_lab_artifact(uuid, uuid) to authenticated;

create or replace function public.get_my_lab_submission_cohorts(p_lab_id uuid)
returns table (cohort_id uuid, cohort_title text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.title
  from public.cohort_members cm
  join public.cohorts c on c.id = cm.cohort_id
  join public.cohort_assignments ca on ca.cohort_id = c.id and ca.lab_id = p_lab_id
  join public.labs l on l.id = ca.lab_id
  join public.modules m on m.id = l.module_id
  join public.learning_paths p on p.id = m.path_id
  join public.profiles profile on profile.id = cm.user_id
  where cm.user_id = (select auth.uid())
    and profile.role = 'learner'::public.member_role
    and profile.suspended_at is null
    and c.active and l.submission_required and l.published and m.published and p.published;
$$;
revoke all on function public.get_my_lab_submission_cohorts(uuid) from public, anon;
grant execute on function public.get_my_lab_submission_cohorts(uuid) to authenticated;

create policy "Participants read cohort artifact submissions"
on public.artifact_submissions for select to authenticated
using (
  learner_id = (select auth.uid())
  or exists (
    select 1 from public.cohorts c
    where c.id = artifact_submissions.cohort_id
      and c.owner_id = (select auth.uid())
      and (select public.has_role('facilitator'::public.member_role))
  )
  or (select public.has_role('admin'::public.member_role))
);

create policy "Learners submit assigned lab artifacts"
on public.artifact_submissions for insert to authenticated
with check (
  learner_id = (select auth.uid())
  and status = 'submitted'
  and score is null and feedback is null and reviewed_by is null and reviewed_at is null
  and (select public.is_active_learner())
  and (select public.can_submit_lab_artifact(cohort_id, lab_id))
);

create policy "Facilitators and admins grade cohort submissions"
on public.artifact_submissions for update to authenticated
using (
  status = 'submitted'
  and (
    exists (
      select 1 from public.cohorts c
      where c.id = artifact_submissions.cohort_id
        and c.owner_id = (select auth.uid())
        and (select public.has_role('facilitator'::public.member_role))
    )
    or (select public.has_role('admin'::public.member_role))
  )
)
with check (
  status in ('reviewed', 'revision_requested')
  and score is not null
  and feedback is not null
  and reviewed_by = (select auth.uid())
);

create or replace function public.guard_artifact_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.learner_id is distinct from auth.uid()
      or not public.is_active_learner()
      or new.status <> 'submitted'
      or new.score is not null or new.feedback is not null
      or new.reviewed_by is not null or new.reviewed_at is not null
      or not public.can_submit_lab_artifact(new.cohort_id, new.lab_id) then
      raise exception using errcode = '42501', message = 'Submission requires an active assigned cohort and a submission-enabled lab';
    end if;
    if new.file_path is not null
      and new.file_path not like auth.uid()::text || '/' || new.cohort_id::text || '/' || new.lab_id::text || '/%' then
      raise exception using errcode = '42501', message = 'Artifact file must be stored in the learner submission namespace';
    end if;
    return new;
  end if;

  if new.learner_id is distinct from old.learner_id
    or new.cohort_id is distinct from old.cohort_id
    or new.lab_id is distinct from old.lab_id
    or new.file_path is distinct from old.file_path
    or new.file_name is distinct from old.file_name
    or new.media_type is distinct from old.media_type
    or new.content_text is distinct from old.content_text
    or new.submitted_at is distinct from old.submitted_at
    or old.status <> 'submitted'
    or new.status not in ('reviewed', 'revision_requested')
    or new.score is null
    or new.feedback is null or length(new.feedback) not between 1 and 2000
    or new.reviewed_by is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'Only authorized reviewers can grade immutable artifact submissions';
  end if;
  new.reviewed_at := now();
  insert into public.admin_audit_log(actor_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    'artifact_submission_reviewed',
    'artifact_submission',
    new.id,
    jsonb_build_object('status', new.status, 'score', new.score, 'feedback', new.feedback)
  );
  return new;
end;
$$;

create trigger artifact_submission_guard
before insert or update on public.artifact_submissions
for each row execute function public.guard_artifact_submission();

grant select, insert, update on public.artifact_submissions to authenticated;
grant all on public.artifact_submissions to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'artifacts',
  'artifacts',
  false,
  10485760,
  array['text/plain', 'text/markdown', 'application/pdf', 'image/png', 'image/jpeg']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Artifact participants read submission files"
on storage.objects for select to authenticated
using (
  bucket_id = 'artifacts'
  and exists (
    select 1 from public.artifact_submissions s
    where s.file_path = storage.objects.name
      and (
        s.learner_id = (select auth.uid())
        or exists (
          select 1 from public.cohorts c
          where c.id = s.cohort_id and c.owner_id = (select auth.uid())
            and (select public.has_role('facilitator'::public.member_role))
        )
        or (select public.has_role('admin'::public.member_role))
      )
  )
);

create policy "Learners upload assigned lab artifacts"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'artifacts'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and (select public.is_active_learner())
  and split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and split_part(name, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and public.can_submit_lab_artifact(split_part(name, '/', 2)::uuid, split_part(name, '/', 3)::uuid)
);

create policy "Learners remove unregistered own artifact uploads"
on storage.objects for delete to authenticated
using (
  bucket_id = 'artifacts'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and not exists (
    select 1 from public.artifact_submissions s
    where s.file_path = storage.objects.name
  )
);
