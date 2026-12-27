-- No project is shared until its owner invites a verified account and the recipient accepts.
create table private.team_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects on delete cascade,
  email text not null check (length(email) between 3 and 254),
  expires_at timestamptz not null default now() + interval '7 days',
  unique(project_id,email)
);
create index team_invites_address on private.team_invites(email);
create table private.team_members (
  project_id uuid not null references public.projects on delete cascade,
  member_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key(project_id,member_id)
);
create index team_members_student on private.team_members(member_id);
alter table private.team_invites enable row level security;
alter table private.team_members enable row level security;
revoke all on private.team_invites,private.team_members from public,anon,authenticated;

-- Existing column grants intentionally exclude assignment. Only the owner RPC can set it.
alter table public.tasks add column assignee_id uuid references public.profiles on delete set null;
create index tasks_assignee on public.tasks(assignee_id);
create function private.clear_moved_assignment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.project_id <> old.project_id then new.assignee_id := null; end if;
  return new;
end $$;
revoke all on function private.clear_moved_assignment() from public,anon,authenticated;
create trigger clear_moved_assignment before update of project_id on public.tasks
for each row execute function private.clear_moved_assignment();

create function private.shared_projects() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.project_id from private.team_members m join public.projects p on p.id=m.project_id
  where m.member_id=(select auth.uid()) and p.status <> 'archived'
$$;
revoke all on function private.shared_projects() from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.shared_projects() to authenticated;

create policy shared_projects_read on public.projects for select to authenticated
  using (id in (select private.shared_projects()));
create policy shared_tasks_read on public.tasks for select to authenticated
  using (project_id in (select private.shared_projects()));
create policy shared_notes_read on public.notes for select to authenticated
  using (project_id in (select private.shared_projects()));
create policy shared_manuscripts_read on storage.objects for select to authenticated
  using (bucket_id='manuscripts' and (storage.foldername(name))[1] in
    (select x::text from private.shared_projects() as x));

-- Bind every operation to the caller. Never expose other profiles, addresses or account lookup.
create function private.team_action(op text, project uuid, item uuid, person uuid, detail text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  address text;
  leader uuid;
  recipient text := lower(btrim(detail));
  active uuid[];
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select lower(email) into address from auth.users where id=actor and email_confirmed_at is not null;
  if op='read' then
    select array(select id from public.projects where owner_id=actor and status <> 'archived'
      union select private.shared_projects()) into active;
    return jsonb_build_object(
      'people',coalesce((select jsonb_agg(jsonb_build_object('project',r.pid,'id',r.uid,'name',coalesce(nullif(f.full_name,''),'Student')) order by r.rank,f.full_name,r.uid)
        from (select id pid,owner_id uid,0 rank from public.projects where id=any(active)
          union all select project_id,member_id,1 from private.team_members where project_id=any(active)) r
        join public.profiles f on f.id=r.uid),'[]'::jsonb),
      'incoming',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'project',p.id,'title',p.title,'name',f.full_name))
        from private.team_invites i join public.projects p on p.id=i.project_id join public.profiles f on f.id=p.owner_id
        where i.email=address and i.expires_at>now() and p.status <> 'archived'),'[]'::jsonb),
      'pending',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'project',p.id,'email',i.email))
        from private.team_invites i join public.projects p on p.id=i.project_id
        where p.owner_id=actor and i.expires_at>now() and p.status <> 'archived'),'[]'::jsonb)
    );
  end if;

  select owner_id into leader from public.projects where id=project and status <> 'archived' for update;
  if leader is null then raise exception 'Project unavailable'; end if;
  if op in ('accept','decline') then
    delete from private.team_invites where id=item and project_id=project and email=address and expires_at>now();
    if not found or leader=actor then raise exception 'Invitation unavailable'; end if;
    if op='accept' then
      insert into private.team_members(project_id,member_id) values(project,actor);
    end if;
  elsif op='leave' or (leader=actor and op='remove') then
    if op='leave' then person:=actor; end if;
    delete from private.team_members where project_id=project and member_id=person;
    if not found then raise exception 'Member unavailable'; end if;
    update public.tasks set assignee_id=null where project_id=project and assignee_id=person;
  elsif op='status' and detail in ('todo','in_progress','done') then
    if leader<>actor and not exists(select from private.team_members where project_id=project and member_id=actor)
      then raise exception 'Membership required'; end if;
    update public.tasks set status=detail where project_id=project and id=item and (leader=actor or assignee_id=actor);
    if not found then raise exception 'Task unavailable'; end if;
  elsif leader <> actor then raise exception 'Owner required';
  elsif op='invite' then
    if recipient=address or recipient !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
      or exists(select from private.team_members m join auth.users u on m.member_id=u.id
        where m.project_id=project and lower(u.email)=recipient) then raise exception 'Invalid recipient'; end if;
    insert into private.team_invites(project_id,email) values(project,recipient)
      on conflict(project_id,email) do update set id=gen_random_uuid(),expires_at=excluded.expires_at;
  elsif op='cancel' then
    delete from private.team_invites where project_id=project and id=item;
    if not found then raise exception 'Invitation unavailable'; end if;
  elsif op='assign' then
    if person is not null and person<>actor and not exists(select from private.team_members where project_id=project and member_id=person)
      then raise exception 'Member unavailable'; end if;
    update public.tasks set assignee_id=person where project_id=project and id=item;
    if not found then raise exception 'Task unavailable'; end if;
  else raise exception 'Unknown action';
  end if;
  return '{}'::jsonb;
end $$;
revoke all on function private.team_action(text,uuid,uuid,uuid,text) from public,anon;
grant execute on function private.team_action(text,uuid,uuid,uuid,text) to authenticated;

create function public.team_action(op text, project uuid default null, item uuid default null,
  person uuid default null, detail text default null) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.team_action(op,project,item,person,detail)
$$;
revoke all on function public.team_action(text,uuid,uuid,uuid,text) from public,anon;
grant execute on function public.team_action(text,uuid,uuid,uuid,text) to authenticated;
