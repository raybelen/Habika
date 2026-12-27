create table private.consultations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects on delete cascade,
  adviser text not null check (char_length(btrim(adviser)) between 1 and 150),
  held_on date not null,
  recorded_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index consultations_project_date on private.consultations(project_id,held_on desc);
create table private.recommendations (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references private.consultations on delete cascade,
  position integer not null,
  feedback text not null check (char_length(btrim(feedback)) between 1 and 2000),
  task_id uuid unique references public.tasks on delete set null,
  unique(consultation_id,position)
);
alter table private.consultations enable row level security;
alter table private.recommendations enable row level security;
revoke all on private.consultations,private.recommendations from public,anon,authenticated;

-- All access goes through the authenticated wrapper. Conversion takes a project lock,
-- shared with Team membership changes, and creates the task and link atomically.
create function private.consultation_action(op text,project uuid,details jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid();
  leader uuid;
  meeting uuid;
  recommendation uuid;
  entry text;
  assignee uuid;
  task uuid;
  task_title text;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  if op='read' then
    select owner_id into leader from public.projects where id=project and status <> 'archived';
  else
    select owner_id into leader from public.projects where id=project and status <> 'archived' for update;
  end if;
  if leader is null or (actor<>leader and not exists(
    select from private.team_members where project_id=project and member_id=actor
  )) then raise exception 'Project unavailable'; end if;

  if op='read' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'id',c.id,'adviser',c.adviser,'date',c.held_on,'author',c.recorded_by,
      'items',(select jsonb_agg(jsonb_build_object('id',r.id,'feedback',r.feedback,
        'task',t.id,'assignee',t.assignee_id,'due',t.due_date,'status',t.status) order by r.position)
        from private.recommendations r left join public.tasks t on t.id=r.task_id and t.project_id=project
        where r.consultation_id=c.id)
    ) order by c.held_on desc,c.created_at desc) from private.consultations c where c.project_id=project),'[]'::jsonb);
  elsif op='record' then
    if jsonb_typeof(details->'items') is distinct from 'array'
      or jsonb_array_length(details->'items') not between 1 and 30 then raise exception 'Invalid recommendations'; end if;
    insert into private.consultations(project_id,adviser,held_on)
      values(project,btrim(details->>'adviser'),(details->>'date')::date) returning id into meeting;
    insert into private.recommendations(consultation_id,position,feedback)
      select meeting,idx,btrim(value) from jsonb_array_elements_text(details->'items') with ordinality as rows(value,idx);
    return jsonb_build_object('id',meeting);
  elsif op='convert' and actor=leader then
    recommendation:=(details->>'id')::uuid;
    select r.feedback into entry from private.recommendations r join private.consultations c on c.id=r.consultation_id
      where r.id=recommendation and c.project_id=project and r.task_id is null for update of r;
    if not found then raise exception 'Recommendation unavailable'; end if;
    assignee:=(details->>'assignee')::uuid;
    if assignee is null or (assignee<>actor and not exists(
      select from private.team_members where project_id=project and member_id=assignee
    )) then raise exception 'Invalid assignee'; end if;
    task_title:=btrim(details->>'title');
    if char_length(task_title) not between 1 and 150 then raise exception 'Invalid title'; end if;
    insert into public.tasks(project_id,assignee_id,title,description,due_date)
      values(project,assignee,task_title,entry,(details->>'due')::date) returning id into task;
    update private.recommendations set task_id=task where id=recommendation;
    return jsonb_build_object('id',task);
  end if;
  raise exception 'Action unavailable';
end $$;
revoke all on function private.consultation_action(text,uuid,jsonb) from public,anon;
grant execute on function private.consultation_action(text,uuid,jsonb) to authenticated;
create function public.consultation_action(op text,project uuid,details jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.consultation_action(op,project,details)
$$;
revoke all on function public.consultation_action(text,uuid,jsonb) from public,anon;
grant execute on function public.consultation_action(text,uuid,jsonb) to authenticated;

create function private.detach_moved_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.recommendations set task_id=null where task_id=new.id;
  return new;
end $$;
revoke all on function private.detach_moved_revision() from public,anon,authenticated;
create trigger detach_moved_revision after update of project_id on public.tasks
for each row when (new.project_id <> old.project_id) execute function private.detach_moved_revision();
