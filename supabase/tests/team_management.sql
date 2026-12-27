-- Hosted regression check, one transaction. All test data rolls back.
begin;
set local plpgsql.check_asserts = on;
do $test$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  p uuid; other uuid; token text; rec uuid; tid uuid; before_log jsonb; result jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at)
    select u,u::text||'@example.invalid',now() from unnest(array[a,b,c]) u;
  assert not has_function_privilege('anon','public.group_action(text,uuid,jsonb)','execute');
  assert not has_table_privilege('authenticated','private.peer_reviews','select');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.projects(title) values('Test') returning id into p;
  insert into public.projects(title) values('Other') returning id into other;
  perform public.group_action('generate',p);
  token:=public.group_action('read',p)->>'code';
  assert length(token)=12;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.group_action('request',details=>jsonb_build_object('code',token));
  assert not exists(select from public.projects where id=p);
  begin
    perform public.consultation_action('read',p);
    raise exception 'Unapproved access';
  exception when raise_exception then if sqlerrm<>'Project unavailable' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.group_action('request',details=>jsonb_build_object('code',token));
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert jsonb_array_length(public.group_action('read',p)->'requests')=2;
  perform public.group_action('approve',p,jsonb_build_object('person',b));
  perform public.group_action('approve',p,jsonb_build_object('person',c));
  perform public.group_action('role',p,jsonb_build_object('person',b,'role','Lead','duties','Research'));
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.group_action('read',p)->>'code' is null;
  assert public.group_action('read',p)->'roles'->0->>'role'='Lead';
  begin
    perform public.group_action('generate',p);
    raise exception 'Privilege escalation';
  exception when raise_exception then if sqlerrm<>'Owner required' then raise; end if; end;
  perform public.consultation_action('record',p,'{"adviser":"Adviser","date":"2026-12-01","items":["Revise objectives","Improve design"]}');
  rec:=(public.consultation_action('read',p)->0->'items'->0->>'id')::uuid;
  assert rec is not null;
  begin
    perform public.consultation_action('convert',p,jsonb_build_object('id',rec,'title','Revision','assignee',b));
    raise exception 'Assigned as member';
  exception when raise_exception then if sqlerrm<>'Action unavailable' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  tid:=(public.consultation_action('convert',p,jsonb_build_object('id',rec,'title','Revision','assignee',b,'due','2027-01-02'))->>'id')::uuid;
  assert exists(select from public.tasks where id=tid and description='Revise objectives' and assignee_id=b);
  begin
    perform public.consultation_action('convert',p,jsonb_build_object('id',rec,'title','Duplicate','assignee',c));
    raise exception 'Duplicate allowed';
  exception when raise_exception then if sqlerrm<>'Recommendation unavailable' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.team_action('status',p,tid,null,'done');
  assert public.consultation_action('read',p)->0->'items'->0->>'status'='done';
  before_log:=public.group_action('read',p)->'history';
  assert before_log->0->>'event'='Completed';
  perform public.group_action('review',p,jsonb_build_object('person',c,'score',4,'feedback','Clear work'));
  perform public.group_action('review',p,jsonb_build_object('person',c,'score',5,'feedback','Clear work'));
  assert jsonb_array_length(public.group_action('read',p)->'reviews')=1;
  begin
    perform public.group_action('review',p,jsonb_build_object('person',b,'score',5,'feedback','Self'));
    raise exception 'Self evaluation';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.group_action('read',p)->'reviews'='[]'::jsonb;
  perform set_config('request.jwt.claim.sub',a::text,true);
  result:=public.group_action('read',p);
  assert result->'history'=before_log;
  assert result->'reviews'=jsonb_build_array(jsonb_build_object('subject',c,'score',5,'feedback','Clear work'));
  update public.tasks set project_id=other where id=tid;
  assert public.consultation_action('read',p)->0->'items'->0->>'task' is null;
  perform public.team_action('remove',p,null,b);
  assert public.group_action('read',p)->>'code' is null;
  perform set_config('request.jwt.claim.sub',b::text,true);
  begin
    perform public.group_action('read',p);
    raise exception 'Removed member had access';
  exception when raise_exception then if sqlerrm<>'Membership required' then raise; end if; end;
end
$test$;
rollback;
