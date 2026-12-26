create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  school text,
  program text,
  year_level smallint check (year_level > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (title ~ '[^[:space:]]'),
  description text,
  status text not null default 'idea'
    check (status in ('idea', 'planning', 'in_progress', 'completed', 'archived')),
  start_date date,
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (target_date >= start_date)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (title ~ '[^[:space:]]'),
  description text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'done') = (completed_at is not null))
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (title ~ '[^[:space:]]'),
  content text not null default '',
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.research_references (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (title ~ '[^[:space:]]'),
  authors text,
  publication_year smallint check (publication_year between 1 and 9999),
  url text check (url ~* '^https?://[^[:space:]/]+[^[:space:]]*$'),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_owner_idx on public.projects (owner_id);
create index tasks_project_due_idx on public.tasks (project_id, due_date);
create index notes_project_idx on public.notes (project_id);
create index research_references_project_idx on public.research_references (project_id);

-- Keep signup independent of optional, user-supplied profile fields.
create function private.create_student_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger create_student_profile after insert on auth.users
for each row execute function private.create_student_profile();

insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create function private.sync_task_completion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status <> 'done' then
    new.completed_at := null;
  elsif tg_op = 'INSERT' or old.status <> 'done' then
    new.completed_at := clock_timestamp();
  else
    new.completed_at := old.completed_at;
  end if;
  return new;
end;
$$;

create trigger sync_task_completion before insert or update on public.tasks
for each row execute function private.sync_task_completion();

revoke execute on function private.create_student_profile(), private.touch_updated_at(),
  private.sync_task_completion() from public, anon, authenticated;

create trigger touch_updated_at before update on public.profiles
for each row execute function private.touch_updated_at();
alter table public.profiles enable row level security;

create trigger touch_updated_at before update on public.projects
for each row execute function private.touch_updated_at();
alter table public.projects enable row level security;

create trigger touch_updated_at before update on public.tasks
for each row execute function private.touch_updated_at();
alter table public.tasks enable row level security;

create trigger touch_updated_at before update on public.notes
for each row execute function private.touch_updated_at();
alter table public.notes enable row level security;

create trigger touch_updated_at before update on public.research_references
for each row execute function private.touch_updated_at();
alter table public.research_references enable row level security;

-- Explicit column grants keep primary keys and lifecycle timestamps server-managed.
revoke all on public.profiles, public.projects, public.tasks, public.notes,
  public.research_references from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, school, program, year_level) on public.profiles to authenticated;
grant select, delete on public.projects, public.tasks, public.notes,
  public.research_references to authenticated;

grant insert (owner_id, title, description, status, start_date, target_date),
  update (title, description, status, start_date, target_date) on public.projects to authenticated;
grant insert (project_id, title, description, status, priority, due_date),
  update (project_id, title, description, status, priority, due_date) on public.tasks to authenticated;
grant insert (project_id, title, content, is_pinned),
  update (project_id, title, content, is_pinned) on public.notes to authenticated;
grant insert (project_id, title, authors, publication_year, url, notes),
  update (project_id, title, authors, publication_year, url, notes) on public.research_references to authenticated;

create policy read_self on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy edit_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy own_projects on public.projects for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Check both the original and destination project when moving a record.
create policy own_tasks on public.tasks for all to authenticated
  using (project_id in (select id from public.projects where owner_id = (select auth.uid())))
  with check (project_id in (select id from public.projects where owner_id = (select auth.uid())));

create policy own_notes on public.notes for all to authenticated
  using (project_id in (select id from public.projects where owner_id = (select auth.uid())))
  with check (project_id in (select id from public.projects where owner_id = (select auth.uid())));

create policy own_research_references on public.research_references for all to authenticated
  using (project_id in (select id from public.projects where owner_id = (select auth.uid())))
  with check (project_id in (select id from public.projects where owner_id = (select auth.uid())));
