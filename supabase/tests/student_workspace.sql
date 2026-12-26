-- Run as postgres in one session. No accounts or test rows survive.
begin;
set local plpgsql.check_asserts = on;

do $test$
declare
  alice uuid := gen_random_uuid();
  bob uuid := gen_random_uuid();
  a uuid;
  b uuid;
  other uuid;
  item uuid;
  t text;
  stamp timestamptz;
  affected int;
begin
  insert into auth.users (id) values (alice), (bob);
  assert (select count(*) = 2 from public.profiles where id in (alice, bob)), 'signup';

  foreach t in array array['profiles','projects','tasks','notes','research_references'] loop
    assert (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert not has_table_privilege('anon', 'public.' || t, 'select,insert,update,delete'), t;
    assert not has_any_column_privilege('anon', 'public.' || t, 'select,insert,update'), t;
  end loop;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', bob::text, true);
  insert into public.projects(title) values ('Bob') returning id into b;
  insert into public.tasks(project_id,title) values (b,'B');
  insert into public.notes(project_id,title) values (b,'B');
  insert into public.research_references(project_id,title) values (b,'B');

  perform set_config('request.jwt.claim.sub', alice::text, true);
  assert (select count(*) = 1 from public.profiles), 'profile visibility';
  update public.profiles set full_name = 'Alice', year_level = 3 where id = alice;
  assert found;
  update public.profiles set school = 'bad' where id = bob;
  assert not found;
  begin
    delete from public.profiles where id = alice;
    raise exception 'direct profile deletion permitted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.profiles(id) values (gen_random_uuid());
    raise exception 'direct profile creation permitted';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set year_level = 0;
    raise exception 'invalid year level';
  exception when check_violation then null;
  end;

  assert not exists (select from public.projects), 'project leak';
  update public.projects set title = 'bad' where id = b;
  assert not found;
  delete from public.projects where id = b;
  assert not found;
  insert into public.projects(title) values ('Alice') returning id into a;
  insert into public.projects(title) values ('Move target') returning id into other;
  assert (select owner_id = alice and status = 'idea' from public.projects where id = a);
  begin
    insert into public.projects(owner_id,title) values (bob,'bad');
    raise exception 'spoofed owner';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.projects set owner_id = bob where id = a;
    raise exception 'owner transfer';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.projects set start_date = '2026-05-02', target_date = '2026-05-01' where id = a;
    raise exception 'inverted dates';
  exception when check_violation then null;
  end;
  begin
    update public.projects set status = 'invalid' where id = a;
    raise exception 'invalid project status';
  exception when check_violation then null;
  end;
  begin
    insert into public.projects(title) values ('  ');
    raise exception 'blank project title';
  exception when check_violation then null;
  end;

  foreach t in array array['tasks','notes','research_references'] loop
    execute format('select count(*) from public.%I', t) into affected;
    assert affected = 0, t || ' leak';
    execute format('update public.%I set title = ''bad'' where project_id = $1',t) using b;
    get diagnostics affected = row_count;
    assert affected = 0, t || ' foreign update';
    execute format('delete from public.%I where project_id = $1',t) using b;
    get diagnostics affected = row_count;
    assert affected = 0, t || ' foreign delete';
    begin
      execute format('insert into public.%I(project_id,title) values ($1,''bad'')',t) using b;
      raise exception 'foreign insert into %', t;
    exception when insufficient_privilege then null;
    end;
    begin
      execute format('insert into public.%I(project_id,title) values ($1,'' '')',t) using a;
      raise exception 'blank title in %', t;
    exception when check_violation then null;
    end;
    execute format('insert into public.%I(project_id,title) values ($1,''A'') returning id',t)
      into item using a;
    begin
      execute format('update public.%I set project_id = $1 where id = $2',t) using b,item;
      raise exception 'foreign move in %', t;
    exception when insufficient_privilege then null;
    end;
    execute format('update public.%I set project_id = $1 where id = $2 returning updated_at',t)
      into stamp using other,item;
    assert stamp > now(), t || ' timestamp';
    execute format('delete from public.%I where project_id = $1',t) using other;
    get diagnostics affected = row_count;
    assert affected = 1, t || ' owner delete';
    execute format('insert into public.%I(project_id,title) values ($1,''A'')',t) using a;
  end loop;

  assert (select priority = 'medium' and status = 'todo' and completed_at is null from public.tasks);
  update public.tasks set status = 'done' returning completed_at into stamp;
  assert stamp is not null;
  update public.tasks set priority = 'high';
  assert (select completed_at = stamp from public.tasks);
  update public.tasks set status = 'in_progress';
  assert (select completed_at is null from public.tasks);
  begin
    update public.tasks set status = 'invalid';
    raise exception 'invalid task status';
  exception when check_violation then null;
  end;
  begin
    update public.tasks set priority = 'invalid';
    raise exception 'invalid task priority';
  exception when check_violation then null;
  end;
  begin
    update public.research_references set publication_year = 0;
    raise exception 'invalid year';
  exception when check_violation then null;
  end;
  begin
    update public.research_references set url = 'invalid';
    raise exception 'invalid URL';
  exception when check_violation then null;
  end;
  update public.projects set status = 'archived' where id = a;
  assert exists (select from public.tasks where project_id = a);
  delete from public.projects where id = a;
  assert found;
  reset role;
  foreach t in array array['tasks','notes','research_references'] loop
    execute format('select count(*) from public.%I where project_id = $1',t) into affected using a;
    assert affected = 0, t || ' cascade';
    execute format('select count(*) from public.%I where project_id = $1 and title = ''B''',t)
      into affected using b;
    assert affected = 1, t || ' Bob data changed';
  end loop;
  delete from auth.users where id = bob;
  assert not exists (select from public.profiles where id = bob);
  assert not exists (select from public.projects where id = b);
end;
$test$;

rollback;
