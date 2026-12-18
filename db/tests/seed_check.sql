-- M2 시드 검사: npm run db:reset 후 실행
--   docker exec -i supabase_db_reading-trainer psql -U postgres -v ON_ERROR_STOP=1 < db/tests/seed_check.sql
-- 읽기 전용 검사이며, 하나라도 어긋나면 예외로 멈춘다.

do $$
declare
  n int;
  bad int;
  r record;
  max_ratio numeric;
begin
  -- 1. 레벨별 지문 5개 (총 15)
  for r in select g from generate_series(1, 3) g loop
    select count(*) into n from public.passages where grade = r.g;
    if n <> 5 then raise exception 'FAIL: grade % passages = % (expected 5)', r.g, n; end if;
  end loop;
  select count(*) into n from public.passages;
  if n <> 15 then raise exception 'FAIL: total passages = %', n; end if;
  raise notice 'PASS: 레벨별 지문 5개, 총 15개';

  -- 2. 레벨별 시간 구성: 30초 2개, 60초 2개, 120초 1개
  for r in select g from generate_series(1, 3) g loop
    select count(*) into n from public.passages where grade = r.g and time_limit_sec = 30;
    if n <> 2 then raise exception 'FAIL: grade % 30s passages = %', r.g, n; end if;
    select count(*) into n from public.passages where grade = r.g and time_limit_sec = 60;
    if n <> 2 then raise exception 'FAIL: grade % 60s passages = %', r.g, n; end if;
    select count(*) into n from public.passages where grade = r.g and time_limit_sec = 120;
    if n <> 1 then raise exception 'FAIL: grade % 120s passages = %', r.g, n; end if;
  end loop;
  raise notice 'PASS: 레벨마다 30초 2개·60초 2개·120초 1개';

  -- 3. 시간 값은 30/60/120만 (스키마 CHECK 외에 한 번 더 확인)
  select count(*) into bad from public.passages where time_limit_sec not in (30, 60, 120);
  if bad <> 0 then raise exception 'FAIL: invalid time_limit_sec rows = %', bad; end if;
  raise notice 'PASS: time_limit_sec 은 30/60/120만';

  -- 4. char_count = 본문 길이
  select count(*) into bad from public.passages where char_count <> char_length(body);
  if bad <> 0 then raise exception 'FAIL: char_count mismatch rows = %', bad; end if;
  raise notice 'PASS: char_count = 본문 길이';

  -- 5. 글자 수 범위 (30초 150~250, 60초 300~500, 120초 600~900)
  select count(*) into bad from public.passages
   where (time_limit_sec = 30  and char_count not between 150 and 250)
      or (time_limit_sec = 60  and char_count not between 300 and 500)
      or (time_limit_sec = 120 and char_count not between 600 and 900);
  if bad <> 0 then raise exception 'FAIL: char_count out of range rows = %', bad; end if;
  raise notice 'PASS: 글자 수가 시간별 범위 안';

  -- 6. 출처 메모, 제목 중복 없음
  select count(*) into bad from public.passages where source_note is null or source_note = '';
  if bad <> 0 then raise exception 'FAIL: source_note empty rows = %', bad; end if;
  select count(*) - count(distinct title) into bad from public.passages;
  if bad <> 0 then raise exception 'FAIL: duplicate titles = %', bad; end if;
  raise notice 'PASS: source_note 있음, 제목 중복 없음';

  -- 7. 문제 45개, 지문마다 seq 1~3 하나씩
  select count(*) into n from public.questions;
  if n <> 45 then raise exception 'FAIL: questions = % (expected 45)', n; end if;
  select count(*) into bad from public.passages p
   where (select array_agg(seq order by seq) from public.questions q where q.passage_id = p.id) is distinct from array[1, 2, 3]::smallint[];
  if bad <> 0 then raise exception 'FAIL: passages without seq 1,2,3 = %', bad; end if;
  raise notice 'PASS: 문제 45개, 지문마다 seq 1~3';

  -- 8. 정답 45개 (문제와 1:1)
  select count(*) into n from public.question_answers;
  if n <> 45 then raise exception 'FAIL: answers = % (expected 45)', n; end if;
  select count(*) into bad from public.questions q
   where not exists (select 1 from public.question_answers a where a.question_id = q.id);
  if bad <> 0 then raise exception 'FAIL: questions without answer = %', bad; end if;
  raise notice 'PASS: 정답 45개, 모든 문제에 정답 있음';

  -- 9. 모든 문제에 선택지 4개(서로 다른 문자열), 유효한 correct_index, 해설 있음
  select count(*) into bad from public.questions
   where jsonb_array_length(choices) <> 4
      or (select count(distinct c) from jsonb_array_elements_text(choices) c) <> 4;
  if bad <> 0 then raise exception 'FAIL: questions without 4 distinct choices = %', bad; end if;
  select count(*) into bad from public.question_answers
   where correct_index not between 0 and 3 or explanation is null or explanation = '';
  if bad <> 0 then raise exception 'FAIL: invalid correct_index/explanation rows = %', bad; end if;
  raise notice 'PASS: 선택지 4개, correct_index 0~3, 해설 있음';

  -- 10. 정답 위치 분포: 한 번호가 40%(18개)를 넘지 않음
  select max(cnt)::numeric / 45 into max_ratio
    from (select count(*) cnt from public.question_answers group by correct_index) s;
  if max_ratio > 0.40 then raise exception 'FAIL: answer position ratio = %', max_ratio; end if;
  raise notice 'PASS: 정답 위치 최대 비율 = %', round(max_ratio, 3);
end $$;

-- 눈으로 보는 요약: 정답 위치 분포, 지문 목록
select correct_index, count(*) as cnt from public.question_answers group by 1 order by 1;
select grade, time_limit_sec, char_count, title from public.passages order by grade, time_limit_sec, title;
