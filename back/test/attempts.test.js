// M4 훈련 API 단독 테스트 — 시드에 의존하지 않는다.
// 테스트마다 사용자·지문·문제를 직접 만들고, 같은 레벨의 다른 지문(시드 포함)은 "이미 푼 것"으로 막아 배정을 결정적으로 만든다.
// 시계는 createApp 의 now 주입으로 제어한다 (실제로 기다리지 않는다).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { computeScore, readingSpeedCpm } from '../src/scoring.js';

const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const config = loadConfig();
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(config.supabaseUrl, config.serviceRoleKey, opts);
const anon = createClient(config.supabaseUrl, process.env.VITE_SUPABASE_ANON_KEY, opts);

const BASE_MS = Date.parse('2026-03-10T03:00:00Z'); // 한국시간 2026-03-10 12:00
const DAY_MS = 24 * 3600 * 1000;
let nowMs = BASE_MS;
const at = (sec) => { nowMs = BASE_MS + sec * 1000; };
let server, base;
const userIds = [];
const passageIds = [];
const RUN = Date.now().toString(36);
let seq = 0;

before(() => {
  server = createApp({ config, supabase: admin, now: () => new Date(nowMs) }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  for (const id of userIds) await admin.auth.admin.deleteUser(id); // 프로필·attempt·답 cascade
  if (passageIds.length) await admin.from('passages').delete().in('id', passageIds); // 문제·정답 cascade
});

/** 지문 1개 + 문제 3개(정답은 모두 0번) 생성. */
async function mkPassage(limit = 60, grade = 1) {
  const { data: p, error } = await admin
    .from('passages')
    .insert({ title: `m4-${RUN}-${++seq}`, body: '꿀벌은 춤으로 소통한다. '.repeat(5), grade, char_count: 120, time_limit_sec: limit })
    .select('id')
    .single();
  assert.ifError(error);
  passageIds.push(p.id);
  const qs = [1, 2, 3].map((n) => ({ passage_id: p.id, seq: n, prompt: `문제 ${n}`, choices: ['가', '나', '다', '라'] }));
  const { data: q, error: e2 } = await admin.from('questions').insert(qs).select('id, seq');
  assert.ifError(e2);
  const { error: e3 } = await admin
    .from('question_answers')
    .insert(q.map((x) => ({ question_id: x.id, correct_index: 0, explanation: `해설 ${x.seq}` })));
  assert.ifError(e3);
  return p.id;
}

/** 사용자 생성(+토큰). profile:true면 API로 프로필까지 만들고, 같은 레벨의 다른 지문을 막는다. */
async function mkUser({ grade = 1, allow = [], profile = true } = {}) {
  const email = `m4-${RUN}-${++seq}@example.test`;
  const password = `Aa1-${Math.random().toString(36).slice(2)}xyZ9`;
  const c = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(c.error);
  userIds.push(c.data.user.id);
  const s = await anon.auth.signInWithPassword({ email, password });
  assert.ifError(s.error);
  const u = { id: c.data.user.id, token: s.data.session.access_token };
  if (profile) {
    at(0);
    const r = await call(u, 'POST', '/api/me/profile', { nickname: `m4${(Date.now() % 1e5).toString(36)}${seq}`.slice(0, 10), grade });
    assert.equal(r.status, 201);
    const { data: all } = await admin.from('passages').select('id').eq('grade', grade);
    const blocked = all.filter((p) => !allow.includes(p.id)).map((p) => ({ user_id: u.id, passage_id: p.id, kst_date: '2000-01-01', status: 'abandoned', score: 0 }));
    if (blocked.length) assert.ifError((await admin.from('attempts').insert(blocked)).error);
  }
  return u;
}

async function call(u, method, path, body) {
  const r = await fetch(base + path, {
    method,
    headers: { ...(u ? { Authorization: `Bearer ${u.token}` } : {}), 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  return { status: r.status, text, json: JSON.parse(text) };
}
const code = (r) => r.json.error?.code;
const ok = (r, status = 200) => { assert.equal(r.status, status, r.text); return r.json; };
const dbAttempt = async (id) => (await admin.from('attempts').select('*').eq('id', id).single()).data;

/** 새 시나리오: 지문 limits.length 개 + 그 지문만 풀 수 있는 사용자. */
async function scenario(limits = [60], grade = 1) {
  const ids = [];
  for (const L of limits) ids.push(await mkPassage(L, grade));
  const user = await mkUser({ grade, allow: ids });
  at(0);
  return { user, ids };
}
const answersFor = (qs, picks) => ({ answers: qs.map((q, i) => ({ question_id: q.id, selected_index: picks[i] })) });
const FORBIDDEN = /correct_index|explanation|해설/;

test('POST /me/profile: 검증·생성·중복·인증', async () => {
  const u = await mkUser({ profile: false });
  assert.equal((await call(null, 'POST', '/api/me/profile', { nickname: '가나다', grade: 1 })).status, 401);

  let r = await call(u, 'POST', '/api/me/profile', { nickname: '가', grade: 4 });
  assert.equal(r.status, 400);
  assert.equal(code(r), 'invalid_input');
  assert.ok(r.json.error.details.some((d) => d.startsWith('nickname:')) && r.json.error.details.some((d) => d.startsWith('grade:')));
  assert.equal((await call(u, 'POST', '/api/me/profile', { nickname: '열한글자열한글자열한글', grade: 1 })).status, 400);
  r = await call(u, 'POST', '/api/me/profile', { nickname: 'a@b.com', grade: 1 });
  assert.equal(r.status, 400); // B-09: @ 포함 닉네임 거부
  assert.ok(r.json.error.details.some((d) => d.startsWith('nickname:')));
  assert.equal((await call(u, 'POST', '/api/me/profile', { nickname: '가나다', grade: '2' })).status, 400);
  assert.equal((await call(u, 'POST', '/api/me/profile', { nickname: '가나다', grade: 1.5 })).status, 400);

  const nick = `닉${RUN}`.slice(0, 10);
  r = await call(u, 'POST', '/api/me/profile', { nickname: nick, grade: 2, id: '00000000-0000-0000-0000-000000000000' });
  const { profile } = ok(r, 201);
  assert.deepEqual(Object.keys(profile).sort(), ['created_at', 'grade', 'nickname']);
  assert.equal((await admin.from('profiles').select('id').eq('id', u.id)).data.length, 1); // 본문의 id는 무시, JWT 사용자로 저장

  assert.equal(code(await call(u, 'POST', '/api/me/profile', { nickname: '다른닉네임', grade: 2 })), 'profile_exists');
  const u2 = await mkUser({ profile: false });
  r = await call(u2, 'POST', '/api/me/profile', { nickname: nick, grade: 3 });
  assert.equal(r.status, 409);
  assert.equal(code(r), 'nickname_taken');
});

test('프로필이 없으면 today·attempts 는 404 profile_required', async () => {
  const u = await mkUser({ profile: false });
  assert.equal(code(await call(u, 'GET', '/api/today')), 'profile_required');
  assert.equal(code(await call(u, 'POST', '/api/attempts')), 'profile_required');
  assert.equal((await call(null, 'GET', '/api/today')).status, 401);
  assert.equal((await call(null, 'POST', '/api/attempts')).status, 401);
});

test('정상 흐름: 배정→새로고침 유지→재열람→제출 (계약·공식 일치, 제출 전 정답 비노출)', async () => {
  const { user, ids } = await scenario([60]);
  let r = await call(user, 'GET', '/api/today');
  let t = ok(r);
  assert.deepEqual(t, { date: '2026-03-10', completed_count: 0, quota: 3, quota_done: false, passages_left: true, today_score: 0, attempt: null });

  r = await call(user, 'POST', '/api/attempts');
  const { attempt } = ok(r, 201);
  assert.equal(attempt.passage.id, ids[0]);
  assert.deepEqual(Object.keys(attempt.passage).sort(), ['body', 'char_count', 'id', 'time_limit_sec', 'title']);
  assert.deepEqual({ ...attempt, passage: undefined, id: undefined }, {
    status: 'reading', paused: false, reread_count: 0, pause_count: 0, remaining_sec: 60, reading_phase: 'first', time_limit_sec: 60,
    passage: undefined, id: undefined,
  });
  assert.ok(!FORBIDDEN.test(r.text));
  const id = attempt.id;

  // 진행 중 + 새로고침: 남은 시간이 서버 시각 기준으로 줄어 있다
  at(10);
  t = ok(await call(user, 'GET', '/api/today'));
  assert.equal(t.attempt.remaining_sec, 50);
  assert.equal(t.attempt.passage.id, ids[0]);
  assert.equal(code(await call(user, 'POST', '/api/attempts')), 'attempt_in_progress');
  assert.equal(code(await call(user, 'GET', `/api/attempts/${id}/questions`)), 'invalid_state'); // reading 중

  // 36초에 조기 종료 → t=36 (s=1)
  at(36);
  r = await call(user, 'POST', `/api/attempts/${id}/finish-reading`);
  let f = ok(r);
  assert.equal(f.finish_reason, 'early');
  assert.equal(f.attempt.status, 'answering');
  assert.equal(f.attempt.remaining_sec, null);
  assert.ok(!('passage' in f.attempt));
  const row = await dbAttempt(id);
  assert.equal(Number(row.reading_sec), 36);
  assert.equal(row.finish_reason, 'early');
  assert.equal(code(await call(user, 'POST', `/api/attempts/${id}/finish-reading`)), 'invalid_state');

  r = await call(user, 'GET', `/api/attempts/${id}/questions`);
  const { questions } = ok(r);
  assert.equal(questions.length, 3);
  assert.deepEqual(Object.keys(questions[0]).sort(), ['choices', 'id', 'prompt', 'seq', 'type']);
  assert.ok(!FORBIDDEN.test(r.text));
  t = ok(await call(user, 'GET', '/api/today'));
  assert.equal(t.attempt.status, 'answering');
  assert.ok(!('passage' in t.attempt));
  assert.ok(!FORBIDDEN.test(JSON.stringify(t)));

  // 재열람 1회 (10초 뒤 종료) — reading_sec 은 바뀌지 않는다
  at(40);
  r = await call(user, 'POST', `/api/attempts/${id}/reread`);
  const rr = ok(r);
  assert.equal(rr.attempt.reread_count, 1);
  assert.equal(rr.attempt.reading_phase, 'reread');
  assert.equal(rr.attempt.remaining_sec, 60);
  assert.equal(rr.attempt.passage.id, ids[0]);
  at(50);
  f = ok(await call(user, 'POST', `/api/attempts/${id}/finish-reading`));
  assert.equal(f.finish_reason, 'early');
  assert.equal(Number((await dbAttempt(id)).reading_sec), 36);

  // 제출: 정답 0번. 3문제 중 2개 정답
  r = await call(user, 'POST', `/api/attempts/${id}/submit`, answersFor(questions, [0, 0, 2]));
  const { result, today } = ok(r);
  assert.equal(result.score, 53); // 계약 예시: round(80 × 2/3 × 1.0)
  assert.equal(result.max_score, 80);
  assert.equal(result.speed_factor, 1);
  assert.equal(result.correct_count, 2);
  assert.equal(result.total_count, 3);
  assert.equal(result.reread_count, 1);
  assert.equal(result.reading_sec, 36);
  assert.equal(result.finish_reason, 'early');
  assert.equal(result.reading_speed_cpm, Math.round(readingSpeedCpm(120, 36)));
  assert.equal(result.score, computeScore({ limitSec: 60, readingSec: 36, rereadCount: 1, correctCount: 2 }).score);
  assert.deepEqual(result.answers.map((a) => [a.selected_index, a.correct_index, a.is_correct]), [[0, 0, true], [0, 0, true], [2, 0, false]]);
  assert.ok(result.answers.every((a) => typeof a.explanation === 'string' && a.explanation));
  assert.deepEqual(today, { completed_count: 1, quota: 3, quota_done: false, today_score: 53 });
  const done = await dbAttempt(id);
  assert.equal(done.status, 'submitted');
  assert.equal(Number(done.score), 53);
  assert.equal((await admin.from('attempt_answers').select('question_id').eq('attempt_id', id)).data.length, 3);

  // 중복 제출·종료 후 동작 거부
  assert.equal(code(await call(user, 'POST', `/api/attempts/${id}/submit`, answersFor(questions, [0, 0, 0]))), 'invalid_state');
  for (const p of ['finish-reading', 'reread', 'abandon', 'pause', 'resume']) {
    assert.equal(code(await call(user, 'POST', `/api/attempts/${id}/${p}`)), 'invalid_state', p);
  }
  assert.equal(Number((await dbAttempt(id)).score), 53);
  t = ok(await call(user, 'GET', '/api/today'));
  assert.equal(t.completed_count, 1);
  assert.equal(t.today_score, 53);
  assert.equal(t.passages_left, false);
});

test('시간 만료: finish-reading 은 t=L, 점수 90 (s=0)', async () => {
  const { user } = await scenario([60]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  at(100); // 제한 시간 초과, 클라이언트가 숨김을 늦게 호출해도 t 는 L 로 잘린다
  const f = ok(await call(user, 'POST', `/api/attempts/${attempt.id}/finish-reading`));
  assert.equal(f.finish_reason, 'timeout');
  const row = await dbAttempt(attempt.id);
  assert.equal(Number(row.reading_sec), 60);
  const { questions } = ok(await call(user, 'GET', `/api/attempts/${attempt.id}/questions`));
  const { result } = ok(await call(user, 'POST', `/api/attempts/${attempt.id}/submit`, answersFor(questions, [0, 0, 0])));
  assert.equal(result.score, 90);
  assert.equal(result.speed_factor, 0);
  assert.equal(result.reading_sec, 60);
});

test('새로고침(GET /today)에서 시간이 이미 0이면 읽기를 종료하고 answering 으로 넘긴다', async () => {
  const { user } = await scenario([30]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  at(31);
  const t = ok(await call(user, 'GET', '/api/today'));
  assert.equal(t.attempt.status, 'answering');
  assert.equal(t.attempt.remaining_sec, null);
  assert.ok(!('passage' in t.attempt));
  const row = await dbAttempt(attempt.id);
  assert.equal(Number(row.reading_sec), 30);
  assert.equal(row.finish_reason, 'timeout');
  // 사용자가 재열람하면 점수에서 감점된다 — 숨김 우회는 reread 를 거쳐야만 가능
  ok(await call(user, 'POST', `/api/attempts/${attempt.id}/reread`));
  assert.equal((await dbAttempt(attempt.id)).reread_count, 1);
});

test('재열람 4회 상한: 5번째는 reread_limit, 점수는 최소 만점 20 기준', async () => {
  const { user } = await scenario([60]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  const id = attempt.id;
  at(70);
  ok(await call(user, 'POST', `/api/attempts/${id}/finish-reading`)); // timeout, t=60
  for (let n = 1; n <= 4; n++) {
    at(70 + n * 10);
    const rr = ok(await call(user, 'POST', `/api/attempts/${id}/reread`));
    assert.equal(rr.attempt.reread_count, n);
    ok(await call(user, 'POST', `/api/attempts/${id}/finish-reading`));
  }
  const r = await call(user, 'POST', `/api/attempts/${id}/reread`);
  assert.equal(r.status, 409);
  assert.equal(code(r), 'reread_limit');
  assert.equal((await dbAttempt(id)).reread_count, 4);
  const { questions } = ok(await call(user, 'GET', `/api/attempts/${id}/questions`));
  const { result } = ok(await call(user, 'POST', `/api/attempts/${id}/submit`, answersFor(questions, [0, 0, 0])));
  assert.equal(result.max_score, 20);
  assert.equal(result.score, 18); // round(20 × 1 × 0.9)
});

test('남의 attempt 는 404 not_found (모든 엔드포인트), 잘못된 id 도 404', async () => {
  const { user: owner } = await scenario([60]);
  const other = await mkUser({ grade: 1 });
  const { attempt } = ok(await call(owner, 'POST', '/api/attempts'), 201);
  const id = attempt.id;
  const calls = [['GET', 'questions'], ['POST', 'finish-reading'], ['POST', 'reread'], ['POST', 'abandon'], ['POST', 'pause'], ['POST', 'resume'], ['POST', 'submit']];
  for (const [m, p] of calls) {
    for (const tid of [id, '00000000-0000-4000-8000-000000000000', 'not-a-uuid']) {
      const r = await call(other, m, `/api/attempts/${tid}/${p}`, { answers: [] });
      assert.equal(r.status, 404, `${p} ${tid}`);
      assert.equal(code(r), 'not_found');
    }
  }
  // 소유자의 attempt 는 그대로
  const row = await dbAttempt(id);
  assert.equal(row.status, 'reading');
  assert.equal(row.pause_count, 0);
});

test('같은 지문 재배정 없음, 3개 완료 후 quota_done, 지문 소진 no_passages_left', async () => {
  const { user, ids } = await scenario([30, 30, 30, 30]);
  const seen = new Set();
  for (let i = 0; i < 3; i++) {
    const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
    assert.ok(!seen.has(attempt.passage.id));
    assert.ok(ids.includes(attempt.passage.id));
    seen.add(attempt.passage.id);
    ok(await call(user, 'POST', `/api/attempts/${attempt.id}/abandon`));
  }
  let r = await call(user, 'POST', '/api/attempts');
  assert.equal(r.status, 409);
  assert.equal(code(r), 'quota_done');
  const t = ok(await call(user, 'GET', '/api/today'));
  assert.equal(t.completed_count, 3);
  assert.equal(t.quota_done, true);
  assert.equal(t.passages_left, true); // 한 개 남음 (내일 풀 수 있다)

  // 다음 날: 남은 한 개를 받고, 그 뒤에는 지문이 없다
  nowMs += DAY_MS;
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  assert.ok(!seen.has(attempt.passage.id));
  ok(await call(user, 'POST', `/api/attempts/${attempt.id}/abandon`));
  r = await call(user, 'POST', '/api/attempts');
  assert.equal(r.status, 409);
  assert.equal(code(r), 'no_passages_left');
  assert.equal(ok(await call(user, 'GET', '/api/today')).passages_left, false);
});

test('내 레벨의 지문만 배정된다', async () => {
  const mine = await mkPassage(30, 2);
  const otherGrade = await mkPassage(30, 3);
  const user = await mkUser({ grade: 2, allow: [mine] });
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  assert.equal(attempt.passage.id, mine);
  assert.notEqual(attempt.passage.id, otherGrade);
});

test('자정(KST)이 지나면 미완료 attempt 는 포기(0점), 일시 중지 중이어도 같다', async () => {
  const { user: a } = await scenario([60]);
  const { attempt } = ok(await call(a, 'POST', '/api/attempts'), 201);
  nowMs = Date.parse('2026-03-10T15:00:00Z'); // 한국시간 03-11 00:00
  const t = ok(await call(a, 'GET', '/api/today'));
  assert.equal(t.date, '2026-03-11');
  assert.equal(t.attempt, null);
  assert.equal(t.completed_count, 0); // 어제 시작한 것은 어제 기록
  const row = await dbAttempt(attempt.id);
  assert.equal(row.status, 'abandoned');
  assert.equal(Number(row.score), 0);
  assert.equal(code(await call(a, 'POST', `/api/attempts/${attempt.id}/submit`, {})), 'invalid_input'); // 본문 검증이 먼저

  const { user: b } = await scenario([60]);
  at(0);
  const { attempt: ab } = ok(await call(b, 'POST', '/api/attempts'), 201);
  ok(await call(b, 'POST', `/api/attempts/${ab.id}/pause`));
  nowMs += DAY_MS;
  ok(await call(b, 'GET', '/api/today'));
  assert.equal((await dbAttempt(ab.id)).status, 'abandoned');
  assert.equal(code(await call(b, 'POST', `/api/attempts/${ab.id}/resume`)), 'invalid_state');
});

test('일시 중지(읽는 중): 시간 정지·지문 비노출·재시작 후 이어짐·반복해도 이득 없음', async () => {
  const { user } = await scenario([60]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  const id = attempt.id;
  assert.equal(code(await call(user, 'POST', `/api/attempts/${id}/resume`)), 'not_paused');

  at(10);
  let r = await call(user, 'POST', `/api/attempts/${id}/pause`);
  let p = ok(r);
  assert.equal(p.attempt.paused, true);
  assert.equal(p.attempt.pause_count, 1);
  assert.equal(p.attempt.remaining_sec, 50);
  assert.deepEqual(Object.keys(p), ['attempt']);
  assert.ok(!('passage' in p.attempt));
  assert.ok(!/body|꿀벌/.test(r.text));
  assert.equal(code(await call(user, 'POST', `/api/attempts/${id}/pause`)), 'already_paused');

  at(500); // 오래 중지해도 남은 시간은 그대로, 지문 없음 (새로고침·다른 기기와 같다)
  r = await call(user, 'GET', '/api/today');
  const t = ok(r);
  assert.equal(t.attempt.paused, true);
  assert.equal(t.attempt.remaining_sec, 50);
  assert.ok(!('passage' in t.attempt));
  assert.ok(!/꿀벌/.test(r.text));

  for (const [m, p2] of [['POST', 'finish-reading'], ['POST', 'reread'], ['GET', 'questions'], ['POST', 'submit']]) {
    r = await call(user, m, `/api/attempts/${id}/${p2}`, { answers: [] });
    if (p2 === 'submit') assert.equal(r.status, 400); // 본문이 틀리면 400 (아래에서 올바른 본문으로 다시 확인)
    else {
      assert.equal(r.status, 409, p2);
      assert.equal(code(r), 'attempt_paused', p2);
    }
  }
  const qs = ['c', 'c', 'c'].map((_, i) => ({ question_id: `00000000-0000-4000-8000-00000000000${i + 1}`, selected_index: 0 }));
  assert.equal(code(await call(user, 'POST', `/api/attempts/${id}/submit`, { answers: qs })), 'attempt_paused');
  assert.equal(Number((await dbAttempt(id)).reading_sec ?? 0), 0);

  // 재시작: 남은 시간 50부터 이어서
  r = await call(user, 'POST', `/api/attempts/${id}/resume`);
  p = ok(r);
  assert.equal(p.attempt.paused, false);
  assert.equal(p.attempt.remaining_sec, 50);
  assert.ok(p.attempt.passage.body);
  at(505);
  assert.equal(ok(await call(user, 'GET', '/api/today')).attempt.remaining_sec, 45);

  // 중지·재시작 반복(각 구간 사이 100초 쉼) — 허용 시간은 늘지 않고, 줄어든 만큼만 흐른다
  for (let i = 0; i < 3; i++) {
    ok(await call(user, 'POST', `/api/attempts/${id}/pause`));
    nowMs += 100_000;
    ok(await call(user, 'POST', `/api/attempts/${id}/resume`));
    nowMs += 1000;
  }
  const rem = ok(await call(user, 'GET', '/api/today')).attempt.remaining_sec;
  assert.equal(rem, 45 - 3);

  // 읽은 시간 t 는 활성 읽기 시간 (중지 제외): 10 + 5 + 3 = 18
  const f = ok(await call(user, 'POST', `/api/attempts/${id}/finish-reading`));
  assert.equal(f.finish_reason, 'early');
  const row = await dbAttempt(id);
  assert.equal(Number(row.reading_sec), 18);
  assert.equal(row.pause_count, 4);
  assert.equal(row.reread_count, 0);
});

test('일시 중지(문제 풀이 중): 문제 비노출, 포기 가능, 점수·재열람 횟수에 영향 없음', async () => {
  const { user } = await scenario([60, 60]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  const id = attempt.id;
  at(20);
  ok(await call(user, 'POST', `/api/attempts/${id}/finish-reading`)); // t=20 → s=1
  const { questions } = ok(await call(user, 'GET', `/api/attempts/${id}/questions`));

  at(30);
  const r = await call(user, 'POST', `/api/attempts/${id}/pause`);
  const p = ok(r);
  assert.equal(p.attempt.status, 'answering');
  assert.equal(p.attempt.paused, true);
  assert.equal(p.attempt.remaining_sec, null);
  assert.ok(!/questions|choices|prompt/.test(r.text));
  nowMs += 3600_000;
  assert.equal(code(await call(user, 'GET', `/api/attempts/${id}/questions`)), 'attempt_paused');
  assert.equal(code(await call(user, 'POST', `/api/attempts/${id}/reread`)), 'attempt_paused');
  const t = ok(await call(user, 'GET', '/api/today'));
  assert.equal(t.attempt.paused, true);
  assert.ok(!('passage' in t.attempt));

  const rs = ok(await call(user, 'POST', `/api/attempts/${id}/resume`));
  assert.equal(rs.attempt.status, 'answering');
  assert.ok(!('passage' in rs.attempt));
  const again = ok(await call(user, 'GET', `/api/attempts/${id}/questions`));
  assert.equal(again.questions.length, 3);

  const { result } = ok(await call(user, 'POST', `/api/attempts/${id}/submit`, answersFor(questions, [0, 0, 0])));
  assert.equal(result.score, 100); // 중지는 감점·속도에 영향 없음
  assert.equal(result.reread_count, 0);

  // 중지 중 포기
  const { attempt: a2 } = ok(await call(user, 'POST', '/api/attempts'), 201);
  ok(await call(user, 'POST', `/api/attempts/${a2.id}/pause`));
  const ab = ok(await call(user, 'POST', `/api/attempts/${a2.id}/abandon`));
  assert.equal(ab.result.status, 'abandoned');
  assert.equal(ab.result.score, 0);
  assert.deepEqual(ab.today, { completed_count: 2, quota: 3, quota_done: false, today_score: 100 });
});

test('재열람 중 일시 중지도 같은 방식 (재열람 구간 시간만 정지)', async () => {
  const { user } = await scenario([60]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  const id = attempt.id;
  at(10);
  ok(await call(user, 'POST', `/api/attempts/${id}/finish-reading`));
  ok(await call(user, 'POST', `/api/attempts/${id}/reread`));
  at(25);
  const p = ok(await call(user, 'POST', `/api/attempts/${id}/pause`));
  assert.equal(p.attempt.reading_phase, 'reread');
  assert.equal(p.attempt.remaining_sec, 45); // 재열람 시작(10초)부터 15초 읽음
  assert.ok(!('passage' in p.attempt));
  at(1000);
  const rs = ok(await call(user, 'POST', `/api/attempts/${id}/resume`));
  assert.equal(rs.attempt.remaining_sec, 45);
  assert.equal(rs.attempt.reread_count, 1); // 일시 중지는 재열람이 아니다
  assert.ok(rs.attempt.passage.body);
});

test('제출 입력 검증: 개수·id·범위·중복 오류는 400 이고 상태는 그대로', async () => {
  const { user } = await scenario([60]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  const id = attempt.id;
  ok(await call(user, 'POST', `/api/attempts/${id}/finish-reading`));
  const { questions } = ok(await call(user, 'GET', `/api/attempts/${id}/questions`));
  const good = answersFor(questions, [0, 0, 0]);
  const bad = [
    {},
    { answers: [] },
    { answers: good.answers.slice(0, 2) },
    { answers: [...good.answers, good.answers[0]] },
    { answers: good.answers.map((a, i) => (i === 0 ? { ...a, selected_index: 4 } : a)) },
    { answers: good.answers.map((a, i) => (i === 0 ? { ...a, selected_index: '0' } : a)) },
    { answers: good.answers.map((a, i) => (i === 0 ? { ...a, question_id: 'x' } : a)) },
    { answers: [good.answers[0], good.answers[0], good.answers[1]] }, // 중복
    { answers: good.answers.map((a, i) => (i === 0 ? { ...a, question_id: '00000000-0000-4000-8000-000000000009' } : a)) }, // 남의 문제
  ];
  for (const b of bad) {
    const r = await call(user, 'POST', `/api/attempts/${id}/submit`, b);
    assert.equal(r.status, 400, JSON.stringify(b));
    assert.equal(code(r), 'invalid_input');
  }
  assert.equal((await dbAttempt(id)).status, 'answering');
  // 요청 본문의 점수·상태는 무시된다
  const { result } = ok(await call(user, 'POST', `/api/attempts/${id}/submit`, { ...answersFor(questions, [1, 1, 1]), score: 100, status: 'x' }));
  assert.equal(result.score, 0);
  assert.equal(result.correct_count, 0);
});

test('동시·연타 호출은 한 번만 반영된다 (pause / resume / submit / finish-reading / 배정)', async () => {
  const { user } = await scenario([60, 60, 60]);
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  const id = attempt.id;
  at(5);

  let rs = await Promise.all(Array.from({ length: 6 }, () => call(user, 'POST', `/api/attempts/${id}/pause`)));
  assert.equal(rs.filter((r) => r.status === 200).length, 1);
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.status === 409 && code(r) === 'already_paused'));
  assert.equal((await dbAttempt(id)).pause_count, 1);

  rs = await Promise.all(Array.from({ length: 6 }, () => call(user, 'POST', `/api/attempts/${id}/resume`)));
  assert.equal(rs.filter((r) => r.status === 200).length, 1);
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.status === 409 && code(r) === 'not_paused'));

  at(15);
  rs = await Promise.all(Array.from({ length: 5 }, () => call(user, 'POST', `/api/attempts/${id}/finish-reading`)));
  assert.equal(rs.filter((r) => r.status === 200).length, 1);
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.status === 409));
  assert.equal(Number((await dbAttempt(id)).reading_sec), 15);

  const { questions } = ok(await call(user, 'GET', `/api/attempts/${id}/questions`));
  rs = await Promise.all(Array.from({ length: 5 }, () => call(user, 'POST', `/api/attempts/${id}/submit`, answersFor(questions, [0, 0, 0]))));
  assert.equal(rs.filter((r) => r.status === 200).length, 1);
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.status === 409 && code(r) === 'invalid_state'));
  assert.equal((await admin.from('attempt_answers').select('question_id').eq('attempt_id', id)).data.length, 3);

  rs = await Promise.all(Array.from({ length: 4 }, () => call(user, 'POST', '/api/attempts')));
  assert.equal(rs.filter((r) => r.status === 201).length, 1);
  assert.ok(rs.filter((r) => r.status !== 201).every((r) => r.status === 409 && code(r) === 'attempt_in_progress'));
  const open = await admin.from('attempts').select('id').eq('user_id', user.id).in('status', ['reading', 'answering']);
  assert.equal(open.data.length, 1);
});

test('오류 응답에 내부 정보가 없고, 정답 테이블은 응답 어디에도 나오지 않는다', async () => {
  const { user } = await scenario([60]);
  const r = await call(user, 'POST', '/api/attempts/not-a-uuid/pause');
  assert.ok(!/stack|node_modules|\.js:|pgrst|relation/i.test(r.text));
  const { attempt } = ok(await call(user, 'POST', '/api/attempts'), 201);
  at(5);
  ok(await call(user, 'POST', `/api/attempts/${attempt.id}/finish-reading`));
  const q = await call(user, 'GET', `/api/attempts/${attempt.id}/questions`);
  assert.ok(!FORBIDDEN.test(q.text));
});
