begin;
set local plpgsql.check_asserts = on;
do $test$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  p uuid; t uuid; n uuid; invite uuid; other uuid;
  email text:=b::text||'@example.invalid';
  path text;
begin
  insert into auth.users(id,email,email_confirmed_at) values (a,a::text||'@example.invalid',now()),(b,email,now()),(c,c::text||'@example.invalid',now());
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.projects(title) values('Shared') returning id into p;
  insert into public.projects(title) values('Private') returning id into other;
  insert into public.tasks(project_id,title) values(p,'Assigned') returning id into t;
  insert into public.tasks(project_id,title) values(p,'Other task');
  insert into public.notes(project_id,title) values(p,'Notes') returning id into n;
  path:=p::text||'/'||gen_random_uuid()::text||'-Draft.docx';
  insert into storage.objects(bucket_id,name) values ('manuscripts',path);
  perform public.team_action('invite',p,detail=>email);
  invite:=(public.team_action('read')->'pending'->0->>'id')::uuid;
  assert invite is not null;
  perform set_config('request.jwt.claim.sub',c::text,true);
  begin
    perform public.team_action('accept',p,invite);
    raise exception 'unexpected acceptance';
  exception when raise_exception then if sqlerrm <> 'Invitation unavailable' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert not exists(select from public.projects where id=p);
  assert not exists(select from public.notes where id=n);
  assert not exists(select from storage.objects where name=path);
  assert jsonb_array_length(public.team_action('read')->'incoming')=1;
  perform public.team_action('accept',p,invite);
  assert exists(select from public.projects where id=p);
  assert not exists(select from public.projects where id=other);
  assert exists(select from public.notes where id=n);
  assert exists(select from storage.objects where name=path);
  assert not exists(select from public.profiles where id=a);
  assert jsonb_array_length(public.team_action('read')->'people')=2;
  update public.notes set content='No' where id=n;
  assert not found;
  update public.projects set title='No' where id=p;
  assert not found;
  begin
    insert into storage.objects(bucket_id,name) values ('manuscripts',replace(path,'Draft','New'));
    raise exception 'unexpected upload';
  exception when insufficient_privilege then null; end;
  begin
    perform public.team_action('assign',p,t,b);
    raise exception 'unexpected self assignment';
  exception when raise_exception then if sqlerrm <> 'Owner required' then raise; end if; end;
  begin
    perform public.team_action('status',p,t,detail=>'done');
    raise exception 'unexpected update';
  exception when raise_exception then if sqlerrm <> 'Task unavailable' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.team_action('assign',p,t,b);
  perform set_config('request.jwt.claim.sub',b::text,true);
  update public.tasks set title='No' where id=t;
  assert not found;
  perform public.team_action('status',p,t,detail=>'done');
  assert exists(select from public.tasks where id=t and status='done' and completed_at is not null);
  perform set_config('request.jwt.claim.sub',a::text,true);
  update public.projects set status='archived' where id=p;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert not exists(select from public.projects where id=p);
  perform set_config('request.jwt.claim.sub',a::text,true);
  update public.projects set status='planning' where id=p;
  perform public.team_action('remove',p,person=>b);
  assert exists(select from public.tasks where id=t and status='done' and assignee_id is null);
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert not exists(select from public.tasks where project_id=p);
  assert not exists(select from public.notes where id=n);
  assert not exists(select from storage.objects where name=path);
end
$test$;
rollback;
