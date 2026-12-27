-- Run as postgres in one session. No files or persistent records are created.
begin;
set local plpgsql.check_asserts = on;
do $test$
declare
  alice uuid := gen_random_uuid();
  bob uuid := gen_random_uuid();
  project uuid;
  path text;
begin
  assert exists (select 1 from storage.buckets where id='manuscripts' and not public and file_size_limit=10485760);
  insert into auth.users(id) values (alice),(bob);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',alice::text,true);
  insert into public.projects(title) values ('Fixture') returning id into project;
  path := project::text || '/' || gen_random_uuid()::text || '-Draft.docx';
  insert into storage.objects(bucket_id,name) values ('manuscripts',path);
  assert exists(select from storage.objects where bucket_id='manuscripts' and name=path);
  perform set_config('request.jwt.claim.sub',bob::text,true);
  assert not exists(select from storage.objects where bucket_id='manuscripts' and name=path);
  begin
    insert into storage.objects(bucket_id,name) values ('manuscripts',replace(path,'Draft','Other'));
    raise exception 'cross-project upload allowed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',alice::text,true);
  update public.projects set status='archived' where id=project;
  begin
    insert into storage.objects(bucket_id,name) values ('manuscripts',replace(path,'Draft','Archived'));
    raise exception 'archived upload allowed';
  exception when insufficient_privilege then null;
  end;
end
$test$;
rollback;
