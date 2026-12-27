create table private.project_codes (
  project_id uuid primary key references public.projects on delete cascade,
  code text unique not null,
  expires_at timestamptz not null
);
create table private.code_requests (
  project_id uuid references private.project_codes on delete cascade,
  student uuid references public.profiles on delete cascade,
  primary key(project_id,student)
);
create table private.team_roles (
  project_id uuid references public.projects on delete cascade,
  student uuid references public.profiles on delete cascade,
  role_name text not null check(char_length(role_name) between 1 and 80),
  responsibilities text not null check(char_length(responsibilities)<=1000),
  primary key(project_id,student)
);
create table private.contributions (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects on delete cascade,
  actor uuid references public.profiles on delete set null,
  actor_name text not null,
  event text not null,
  subject text not null,
  happened_at timestamptz not null default clock_timestamp()
);
create index contributions_project on private.contributions(project_id,id desc);
alter table private.project_codes enable row level security;
alter table private.code_requests enable row level security;
alter table private.team_roles enable row level security;
alter table private.contributions enable row level security;
revoke all on private.project_codes,private.code_requests,private.team_roles,private.contributions from public,anon,authenticated;

create function private.log_contribution() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  row_data jsonb;
  pid uuid;
  label text;
  activity text;
begin
  if tg_op='DELETE' then row_data:=to_jsonb(old); else row_data:=to_jsonb(new); end if;
  pid:=(row_data->>'project_id')::uuid;
  if not exists(select from public.projects where id=pid) then return null; end if;
  label:=coalesce(row_data->>'title',row_data->>'adviser','');
  if tg_table_name='consultations' then activity:='Recorded consultation with';
  elsif tg_table_name='notes' then
    activity:=case tg_op when 'INSERT' then 'Added note' when 'DELETE' then 'Deleted note' else 'Updated note' end;
  elsif tg_op='INSERT' then activity:='Created task';
  elsif tg_op='DELETE' then activity:='Deleted task';
  elsif new.status<>old.status then
    activity:=case new.status when 'done' then 'Completed' when 'in_progress' then 'Started' else 'Reopened' end;
  elsif new.assignee_id is distinct from old.assignee_id then
    activity:=case when new.assignee_id is null then 'Unassigned task' else 'Assigned to '||
      coalesce((select full_name from public.profiles where id=new.assignee_id),'student') end;
  elsif new.due_date is distinct from old.due_date then activity:='Rescheduled';
  elsif (new.title,new.description,new.priority) is distinct from (old.title,old.description,old.priority) then activity:='Edited task';
  else return null;
  end if;
  insert into private.contributions(project_id,actor,actor_name,event,subject)
    select pid,f.id,coalesce(f.full_name,'Student'),activity,left(label,150)
    from public.profiles f where f.id=auth.uid();
  return null;
end $$;
revoke all on function private.log_contribution() from public,anon,authenticated;
create trigger task_history after insert or update or delete on public.tasks for each row execute function private.log_contribution();
create trigger note_history after insert or update or delete on public.notes for each row execute function private.log_contribution();
create trigger meeting_history after insert on private.consultations for each row execute function private.log_contribution();

create function private.reset_team_access() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    delete from private.team_roles where project_id=old.project_id and student=old.member_id;
    delete from private.project_codes where project_id=old.project_id;
  else
    delete from private.code_requests where project_id=new.project_id and student=new.member_id;
    delete from private.team_invites where project_id=new.project_id and email=(select lower(email) from auth.users where id=new.member_id);
  end if;
  return null;
end $$;
revoke all on function private.reset_team_access() from public,anon,authenticated;
create trigger membership_cleanup after insert or delete on private.team_members for each row execute function private.reset_team_access();

create table private.peer_reviews (
  project_id uuid references public.projects on delete cascade,
  reviewer uuid references public.profiles on delete cascade,
  subject uuid references public.profiles on delete cascade,
  score smallint not null check(score between 1 and 5),
  feedback text not null check(char_length(feedback)<=2000),
  check(reviewer<>subject),
  primary key(project_id,reviewer,subject)
);
alter table private.peer_reviews enable row level security;
revoke all on private.peer_reviews from public,anon,authenticated;

create function private.group_action(op text,project uuid,details jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  leader uuid;
  recipient uuid:=(details->>'person')::uuid;
  key_text text:=upper(btrim(details->>'code'));
  valid_code text;
  active_user boolean;
begin
  if actor is null then raise exception 'Login required'; end if;
  if op='request' then
    select project_id into project from private.project_codes where code=key_text and expires_at>now();
    if not exists(select from auth.users where id=actor and email_confirmed_at is not null)
      then raise exception 'Verified email required'; end if;
  end if;
  if op='read' then
    select owner_id into leader from public.projects where id=project and status<>'archived';
  else
    select owner_id into leader from public.projects where id=project and status<>'archived' for update;
  end if;
  if leader is null then raise exception 'Project unavailable'; end if;
  select code into valid_code from private.project_codes where project_id=project and expires_at>now();
  active_user:=actor=leader or exists(select from private.team_members where project_id=project and member_id=actor);
  if op='request' then
    if active_user or valid_code is distinct from key_text then raise exception 'Invalid code'; end if;
    insert into private.code_requests(project_id,student) values(project,actor) on conflict do nothing;
    return '{}'::jsonb;
  end if;
  if not active_user then raise exception 'Membership required'; end if;
  if op='read' then
    return jsonb_build_object(
      'code',case when actor=leader then valid_code end,
      'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.student,'name',f.full_name,'email',u.email))
        from private.code_requests r join public.profiles f on f.id=r.student join auth.users u on u.id=r.student
        where r.project_id=project and actor=leader and valid_code is not null),'[]'::jsonb),
      'roles',coalesce((select jsonb_agg(jsonb_build_object('id',student,'role',role_name,'duties',responsibilities))
        from private.team_roles where project_id=project),'[]'::jsonb),
      'history',coalesce((select jsonb_agg(jsonb_build_object('actor',h.actor,'name',h.actor_name,'event',h.event,'title',h.subject,'at',h.happened_at) order by h.id desc)
        from private.contributions h where h.project_id=project),'[]'::jsonb),
      'reviews',coalesce((select jsonb_agg(jsonb_build_object('subject',r.subject,'score',r.score,'feedback',r.feedback) order by r.subject,r.score,r.feedback)
        from private.peer_reviews r where r.project_id=project and (actor=leader or reviewer=actor)),'[]'::jsonb)
    );
  end if;
  if op in ('role','review') and (recipient is null or (recipient<>leader and not exists(
    select from private.team_members where project_id=project and member_id=recipient
  ))) then raise exception 'Invalid groupmate'; end if;
  if op='review' and actor<>leader then
    insert into private.peer_reviews(project_id,reviewer,subject,score,feedback)
    values(project,actor,recipient,(details->>'score')::smallint,btrim(details->>'feedback'))
    on conflict(project_id,reviewer,subject) do update set score=excluded.score,feedback=excluded.feedback;
  elsif actor<>leader then raise exception 'Owner required';
  elsif op in ('generate','disable') then
    delete from private.project_codes where project_id=project;
    if op='generate' then
      insert into private.project_codes(project_id,code,expires_at)
        values(project,upper(left(replace(gen_random_uuid()::text,'-',''),12)),now()+interval '7 days');
    end if;
  elsif op in ('approve','deny') and valid_code is not null then
    delete from private.code_requests where project_id=project and student=recipient;
    if not found then raise exception 'Request unavailable'; end if;
    if op='approve' then
      insert into private.team_members(project_id,member_id) values(project,recipient);
    end if;
  elsif op='role' then
    if btrim(details->>'role')='' then
      delete from private.team_roles where project_id=project and student=recipient;
    else
      insert into private.team_roles(project_id,student,role_name,responsibilities)
        values(project,recipient,btrim(details->>'role'),btrim(details->>'duties'))
        on conflict(project_id,student) do update set role_name=excluded.role_name,responsibilities=excluded.responsibilities;
    end if;
  else raise exception 'Unknown action';
  end if;
  return '{}'::jsonb;
end $$;
revoke all on function private.group_action(text,uuid,jsonb) from public,anon;
grant execute on function private.group_action(text,uuid,jsonb) to authenticated;
create function public.group_action(op text,project uuid default null,details jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.group_action(op,project,details)
$$;
revoke all on function public.group_action(text,uuid,jsonb) from public,anon;
grant execute on function public.group_action(text,uuid,jsonb) to authenticated;
