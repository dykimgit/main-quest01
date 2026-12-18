-- M1 검증: RLS·권한·제약. 실행 (로컬 스택 기동 후):
--   docker exec -i supabase_db_reading-trainer psql -U postgres -v ON_ERROR_STOP=1 < db/tests/rls_and_constraints.sql
-- 모든 변경은 마지막에 ROLLBACK 된다. 실패하면 예외로 멈춘다.
begin;

-- 1) 모든 public 테이블 RLS ON
do $$
declare r record; n int := 0;
begin
  for r in select c.relname, c.relrowsecurity from pg_class c
           join pg_namespace s on s.oid = c.relnamespace
           where s.nspname = 'public' and c.relkind = 'r' loop
    n := n + 1;
    if not r.relrowsecurity then raise exception 'RLS OFF: %', r.relname; end if;
  end loop;
  if n <> 6 then raise exception 'expected 6 tables, got %', n; end if;
  raise notice 'PASS 1: 6 tables, RLS ON';
end $$;

-- 2) 정책이 하나도 없다 (question_answers 포함 어떤 클라이언트 정책도 없음)
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public') then
    raise exception 'unexpected policy exists';
  end if;
  raise notice 'PASS 2: no policies';
end $$;

-- 3) anon/authenticated 에 테이블 권한이 없다
do $$
declare t text; p text; role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    foreach t in array array['profiles','passages','questions','question_answers','attempts','attempt_answers'] loop
      foreach p in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
        if has_table_privilege(role_name, 'public.' || t, p) then
          raise exception '% has % on %', role_name, p, t;
        end if;
      end loop;
    end loop;
  end loop;
  raise notice 'PASS 3: anon/authenticated have no table privileges';
end $$;

-- 4) 실제로 anon/authenticated 로 접근하면 거부된다 (특히 question_answers)
do $$
declare t text; role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    execute format('set local role %I', role_name);
    foreach t in array array['profiles','passages','questions','question_answers','attempts','attempt_answers'] loop
      begin
        execute format('select 1 from public.%I limit 1', t);
        raise exception 'SELECT allowed: % on %', role_name, t;
      exception when insufficient_privilege then null; end;
      begin
        execute format('delete from public.%I', t);
        raise exception 'DELETE allowed: % on %', role_name, t;
      exception when insufficient_privilege then null; end;
    end loop;
    begin
      insert into public.question_answers values (gen_random_uuid(), 0, 'x');
      raise exception 'INSERT allowed: % on question_answers', role_name;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  raise notice 'PASS 4: anon/authenticated denied';
end $$;

-- 5) 제약 조건 (postgres 역할로 직접 삽입)
insert into auth.users (id, instance_id, aud, role, email)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-test-a@example.com'),
         ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-test-b@example.com');

create or replace function pg_temp.expect_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when check_violation or unique_violation or foreign_key_violation or not_null_violation then
    raise notice 'PASS: % 거부됨', label; return;
  end;
  raise exception 'NOT REJECTED: %', label;
end $$;

insert into public.profiles (id, nickname, grade) values ('00000000-0000-0000-0000-0000000000a1', '테스터', 2);
select pg_temp.expect_fail($q$insert into public.profiles (id,nickname,grade) values ('00000000-0000-0000-0000-0000000000a2','테스터',1)$q$, '닉네임 중복');
select pg_temp.expect_fail($q$insert into public.profiles (id,nickname,grade) values ('00000000-0000-0000-0000-0000000000a2','가',1)$q$, '닉네임 1자');
select pg_temp.expect_fail($q$insert into public.profiles (id,nickname,grade) values ('00000000-0000-0000-0000-0000000000a2','열한글자닉네임입니다요요',1)$q$, '닉네임 11자 이상');
select pg_temp.expect_fail($q$insert into public.profiles (id,nickname,grade) values ('00000000-0000-0000-0000-0000000000a2','레벨오류',4)$q$, 'grade 4');
select pg_temp.expect_fail($q$insert into public.profiles (id,nickname,grade) values (gen_random_uuid(),'고아프로필',1)$q$, 'auth.users 없는 프로필');

insert into public.passages (id, title, body, grade, char_count, time_limit_sec)
  values ('00000000-0000-0000-0000-0000000000b1', 't', 'body', 2, 4, 30);
select pg_temp.expect_fail($q$insert into public.passages (title,body,grade,char_count,time_limit_sec) values ('t','b',2,1,45)$q$, '제한 시간 45초');
select pg_temp.expect_fail($q$insert into public.passages (title,body,grade,char_count,time_limit_sec) values ('t','b',0,1,30)$q$, '지문 grade 0');

insert into public.questions (id, passage_id, seq, prompt, choices)
  values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 1, 'q', '["a","b","c","d"]');
select pg_temp.expect_fail($q$insert into public.questions (passage_id,seq,prompt,choices) values ('00000000-0000-0000-0000-0000000000b1',2,'q','["a","b","c"]')$q$, '선택지 3개');
select pg_temp.expect_fail($q$insert into public.questions (passage_id,seq,prompt,choices) values ('00000000-0000-0000-0000-0000000000b1',1,'q','["a","b","c","d"]')$q$, '같은 seq 중복');
select pg_temp.expect_fail($q$insert into public.questions (passage_id,seq,prompt,choices) values ('00000000-0000-0000-0000-0000000000b1',4,'q','["a","b","c","d"]')$q$, 'seq 4');
select pg_temp.expect_fail($q$insert into public.question_answers values ('00000000-0000-0000-0000-0000000000c1',4,'e')$q$, 'correct_index 4');

insert into public.attempts (id, user_id, passage_id, kst_date)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', current_date);
select pg_temp.expect_fail($q$insert into public.attempts (user_id,passage_id,kst_date) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',current_date)$q$, '같은 지문 재출제(unique)');
select pg_temp.expect_fail($q$update public.attempts set reread_count = 5$q$, 'reread_count 5');
select pg_temp.expect_fail($q$update public.attempts set reread_count = -1$q$, 'reread_count -1');
select pg_temp.expect_fail($q$update public.attempts set status = 'paused'$q$, 'status=paused (일시 중지는 paused_at 으로)');
select pg_temp.expect_fail($q$update public.attempts set finish_reason = 'x'$q$, 'finish_reason 오류');
select pg_temp.expect_fail($q$update public.attempts set score = 101$q$, 'score 101');
update public.attempts set reread_count = 4, paused_at = now(), pause_count = 1, read_window_used_sec = 12.5 where id = '00000000-0000-0000-0000-0000000000d1';

select pg_temp.expect_fail($q$insert into public.attempt_answers values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000c1',4,true)$q$, 'selected_index 4');
insert into public.attempt_answers values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000c1',2,false);
select pg_temp.expect_fail($q$insert into public.attempt_answers values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000c1',1,false)$q$, '같은 문제 중복 답');

-- 6) service_role 은 접근 가능 (백엔드 경로)
set local role service_role;
do $$ begin perform 1 from public.question_answers limit 1; raise notice 'PASS 6: service_role can read question_answers'; end $$;
reset role;

rollback;
