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
grant select on public.admin_audit_log to authenticated;

create or replace function public.audit_content_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
  entity_id uuid;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  entity_id := coalesce(
    nullif(row_data ->> 'id', '')::uuid,
    nullif(row_data ->> 'lab_id', '')::uuid
  );
  insert into public.admin_audit_log(actor_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    'content_' || lower(tg_op),
    tg_table_name,
    entity_id,
    jsonb_build_object(
      'published', row_data -> 'published',
      'review_status', row_data -> 'review_status'
    )
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger audit_learning_paths_mutations after insert or update or delete on public.learning_paths
for each row execute function public.audit_content_mutation();
create trigger audit_modules_mutations after insert or update or delete on public.modules
for each row execute function public.audit_content_mutation();
create trigger audit_lessons_mutations after insert or update or delete on public.lessons
for each row execute function public.audit_content_mutation();
create trigger audit_labs_mutations after insert or update or delete on public.labs
for each row execute function public.audit_content_mutation();
create trigger audit_questions_mutations after insert or update or delete on public.lab_questions
for each row execute function public.audit_content_mutation();
create trigger audit_hints_mutations after insert or update or delete on public.lab_hints
for each row execute function public.audit_content_mutation();
create trigger audit_solutions_mutations after insert or update or delete on public.lab_solutions
for each row execute function public.audit_content_mutation();
