alter table public.lab_solutions
  add column if not exists id uuid not null default gen_random_uuid();

create unique index if not exists lab_solutions_id_unique
  on public.lab_solutions(id);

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
    and coalesce((to_jsonb(new) ->> 'published')::boolean, false)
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
      txid_current(), owner_id, p_table, p_content_id, 'published',
      p_table in ('learning_paths', 'modules', 'lessons', 'labs')
    );
  end if;

  if p_table in ('learning_paths', 'modules', 'lessons', 'labs') then
    execute format('update public.%I set review_status = $1, published = $2 where id = $3 and author_id = $4 and review_status in (''draft'', ''rejected'')', p_table)
      using next_status, auto_publish, p_content_id, owner_id;
  elsif p_table = 'lab_solutions' then
    execute 'update public.lab_solutions set review_status = $1 where id = $2 and author_id = $3 and review_status in (''draft'', ''rejected'')'
      using next_status, p_content_id, owner_id;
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
