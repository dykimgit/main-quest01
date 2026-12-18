// M5 보안 테스트 — 시드에 의존하지 않는다. 시계는 고정(한국시간 2026-03-10 12:00)하고 at(초)로 움직인다.
// 인증(없음·만료·위조) / 타인 데이터 접근 / 정답 비노출 / 잘못된 입력 / 상태 전이 위반 / 일시 중지 중 내용 비노출
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createApp } from '../src/app.js';
import { harness, code, ok } from './m5_helpers.js';

const BASE_MS = Date.parse('2026-03-10T03:00:00Z');
const h = harness('m5x', BASE_MS);
const at = (sec) => h.setNow(BASE_MS + sec * 1000);
const FORBIDDEN = /correct_index|explanation|해설/;
const BODY = /꿀벌은 춤으로/; // 지문 본문
const PROMPT = /문제 [123] m5x/; // 문제 본문

before(() => h.start());
after(() => h.stop());

/** 지문 limits.length 개 + 그 지문만 풀 수 있는 사용자(같은 레벨의 다른 지문은 "이미 푼 것"으로 막는다). */
// 레벨 3 전용: 다른 테스트 파일(레벨 1·2)의 지문 배정과 섞이지 않게 한다.
async function player(limits = [60], grade = 3) {
  const ids = [];
  for (const L of limits) ids.push(await h.mkPassage({ limit: L, grade }));
  const u = await h.mkUser({ grade });
  const { data: all } = await h.admin.from('passages').select('id').eq('grade', grade);
  const blocked = all.filter((p) => !ids.includes(p.id)).map((p) => ({ user_id: u.id, passage_id: p.id, kst_date: '2000-01-01', status: 'abandoned', score: 0 }));
  if (blocked.length) assert.ifError((await h.admin.from('attempts').insert(blocked)).error);
  at(0);
  return { u, ids };
}
const start = async (u) => ok(await h.call(u, 'POST', '/api/attempts'), 201).attempt;
const att = (id, op) => `/api/attempts/${id}/${op}`;
const dbAttempt = async (id) => (await h.admin.from('attempts').select('*').eq('id', id).single()).data;

/** 오류 응답은 계약 형식이고 내부 정보(스택·DB·경로)가 없어야 한다. */
function assertCleanError(r, label = '') {
  assert.ok(r.json?.error, `${label} 오류 본문: ${r.text}`);
  assert.deepEqual(Object.keys(r.json), ['error'], label);
  for (const k of Object.keys(r.json.error)) assert.ok(['code', 'message', 'details'].includes(k), `${label} 예기치 않은 필드 ${k}`);
  assert.ok(!/stack|node_modules|\.js:\d|\bat \S+ \(|postgres|supabase|PGRST|select .* from|E:\\|\/home\//i.test(r.text), `${label} 내부 정보 노출: ${r.text}`);
}

// ---------------------------------------------------------------- 인증
test('토큰 없음: /health 만 열려 있고 나머지는 모두 401', async () => {
  const { u } = await player();
  const a = await start(u);
  assert.equal((await h.call(null, 'GET', '/api/health')).status, 200);
  const endpoints = [
    ['GET', '/api/me'], ['POST', '/api/me/profile'], ['GET', '/api/today'], ['POST', '/api/attempts'],
    ...['finish-reading', 'reread', 'submit', 'abandon', 'pause', 'resume'].map((op) => ['POST', att(a.id, op)]),
    ['GET', att(a.id, 'questions')], ['GET', '/api/stats/me'], ['GET', '/api/ranking?period=today'], ['GET', '/api/없는경로'],
  ];
  for (const [m, p] of endpoints) {
    const r = await h.call(null, m, p, {});
    assert.equal(r.status, 401, `${m} ${p}`);
    assert.equal(code(r), 'unauthorized');
    assertCleanError(r, `${m} ${p}`);
  }
  // Bearer 형식이 아닌 헤더
  for (const header of ['', 'Basic abc', 'Bearer', `Token ${u.token}`]) {
    const r = await fetch(h.base + '/api/today', { headers: header ? { Authorization: header } : {} });
    assert.equal(r.status, 401, header);
  }
  assert.equal((await h.call(null, 'GET', att(a.id, 'questions'))).status, 401); // 존재하는 id여도 401 (404와 구분되지 않게 인증이 먼저)
});

test('위조 토큰은 모두 401 (alg none·서명 제거·서명 변조·payload 변조·임의 비밀키·anon/service 키)', async () => {
  const { u } = await player();
  const victim = await h.mkUser();
  const [hd, pl, sig] = u.token.split('.');
  const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
  const payload = JSON.parse(Buffer.from(pl, 'base64url').toString());
  const hs256 = (claims, secret) => {
    const head = b64({ alg: 'HS256', typ: 'JWT' });
    const body = b64(claims);
    return `${head}.${body}.${createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
  };
  const tokens = {
    'alg none': `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...payload, sub: victim.id })}.`,
    '서명 제거': `${hd}.${pl}.`,
    '서명 변조': `${hd}.${pl}.${sig.slice(0, -4)}AAAA`,
    'payload 변조(남의 id)': `${hd}.${b64({ ...payload, sub: victim.id })}.${sig}`,
    'payload 변조(role)': `${hd}.${b64({ ...payload, role: 'service_role' })}.${sig}`,
    '임의 비밀키 HS256': hs256({ ...payload, sub: victim.id }, 'not-the-real-secret'),
    '임의 비밀키 + 만료 없음': hs256({ sub: victim.id, role: 'authenticated', aud: 'authenticated' }, 'x'),
    '쓰레기': 'abc.def.ghi',
    '빈 조각': '..',
    'anon 키': h.anonKey,
    'service 키': h.config.serviceRoleKey,
  };
  for (const [name, t] of Object.entries(tokens)) {
    for (const path of ['/api/today', '/api/stats/me', '/api/ranking?period=today']) {
      const r = await h.call({ token: t }, 'GET', path);
      assert.equal(r.status, 401, `${name} ${path}`);
      assert.equal(code(r), 'unauthorized', name);
      assertCleanError(r, name);
    }
  }
  // 정상 토큰은 여전히 통과
  assert.equal((await h.call(u, 'GET', '/api/today')).status, 200);
});

test('만료된 토큰은 401, 인증 서버 자체 오류는 내부 정보 없이 500 (Auth 응답을 흉내 낸 서버로 검증)', async () => {
  // 로컬 Auth 는 만료 토큰을 발급하지 않으므로 Auth 의 만료 응답(HTTP 401)을 주입한다.
  const fake = (error) => createApp({ config: h.config, supabase: { auth: { getUser: async () => ({ data: { user: null }, error }) } } }).listen(0);
  const hit = async (srv) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/today`, { headers: { Authorization: 'Bearer a.b.c' } });
    const text = await r.text();
    return { status: r.status, text, json: JSON.parse(text) };
  };
  const expired = fake({ name: 'AuthApiError', status: 401, code: 'bad_jwt', message: 'invalid JWT: token has invalid claims: token is expired' });
  const down = fake({ name: 'AuthRetryableFetchError', status: 502, message: 'connect ECONNREFUSED 10.0.0.1:9999 secret-detail' });
  try {
    const r1 = await hit(expired);
    assert.equal(r1.status, 401);
    assert.equal(r1.json.error.code, 'unauthorized');
    assert.ok(!/expired|claims|bad_jwt/.test(r1.text), '만료 사유 같은 내부 메시지는 노출하지 않는다');
    const r2 = await hit(down);
    assert.equal(r2.status, 500);
    assert.equal(r2.json.error.code, 'server_error');
    assert.ok(!/ECONNREFUSED|10\.0\.0\.1|secret-detail/.test(r2.text));
  } finally {
    expired.close();
    down.close();
  }
});

// ---------------------------------------------------------------- 타인 데이터
test('타인의 attempt 는 모든 엔드포인트에서 404 이고 상태가 바뀌지 않는다 (pause·resume 포함)', async () => {
  const { u: a } = await player();
  const b = await h.mkUser(); // 같은 레벨의 다른 사용자
  const mine = await start(a);
  const ops = [['POST', 'finish-reading'], ['GET', 'questions'], ['POST', 'reread'], ['POST', 'submit'], ['POST', 'abandon'], ['POST', 'pause'], ['POST', 'resume']];
  const submitBody = { answers: [0, 1, 2].map(() => ({ question_id: randomUUID(), selected_index: 0 })) };
  for (const [m, op] of ops) {
    const r = await h.call(b, m, att(mine.id, op), op === 'submit' ? submitBody : {});
    assert.equal(r.status, 404, op);
    assert.equal(code(r), 'not_found', op);
    assertCleanError(r, op);
    assert.ok(!BODY.test(r.text) && !PROMPT.test(r.text), `${op}: 남의 내용 노출`);
  }
  // 없는 id 와 응답이 같아서 존재 여부를 알 수 없다
  const none = await h.call(b, 'POST', att(randomUUID(), 'pause'));
  const other = await h.call(b, 'POST', att(mine.id, 'pause'));
  assert.deepEqual(none.json, other.json);

  const row = await dbAttempt(mine.id);
  assert.equal(row.status, 'reading');
  assert.equal(row.paused_at, null);
  assert.equal(row.pause_count, 0);
  assert.equal(row.reread_count, 0);

  // 남의 일시 중지 상태: a 가 중지한 뒤에도 b 는 resume 할 수 없고, a 의 상태는 그대로
  ok(await h.call(a, 'POST', att(mine.id, 'pause')));
  const r = await h.call(b, 'POST', att(mine.id, 'resume'));
  assert.equal(r.status, 404);
  assert.notEqual((await dbAttempt(mine.id)).paused_at, null);
  ok(await h.call(a, 'POST', att(mine.id, 'resume'))); // 주인은 정상
});

test('본문에 user_id·status·score 를 실어 보내도 무시된다 (JWT 사용자만 기준)', async () => {
  const { u: a, ids } = await player();
  const victim = await h.mkUser();
  const r = await h.call(a, 'POST', '/api/attempts', { user_id: victim.id, passage_id: randomUUID(), status: 'submitted', score: 100, reread_count: -1 });
  const { attempt } = ok(r, 201);
  const row = await dbAttempt(attempt.id);
  assert.equal(row.user_id, a.id);
  assert.equal(row.passage_id, ids[0]);
  assert.equal(row.status, 'reading');
  assert.equal(row.score, null);
  assert.equal((await h.admin.from('attempts').select('id').eq('user_id', victim.id)).data.length, 0);
});

test('통계·순위는 타인의 이메일·id 를 돌려주지 않는다', async () => {
  const a = await h.mkUser({ grade: 3 });
  const b = await h.mkUser({ grade: 3 });
  const p = await h.mkPassage({ grade: 3 });
  await h.mkAttempt(b, p, { date: '2026-03-10', score: 50 });
  for (const path of ['/api/ranking?period=today', '/api/ranking?period=week', '/api/stats/me']) {
    const r = await h.call(a, 'GET', path);
    assert.equal(r.status, 200);
    assert.ok(!r.text.includes(b.id) && !r.text.includes(b.email) && !r.text.includes(a.email), path);
  }
});

// ---------------------------------------------------------------- 정답 비노출
test('제출 전에는 어떤 응답에도 정답·해설이 없고, 클라이언트 역할로 question_answers 를 읽을 수 없다', async () => {
  const { u } = await player();
  const texts = [];
  const keep = (r, status = 200) => { texts.push(r.text); return ok(r, status); };
  const { attempt } = keep(await h.call(u, 'POST', '/api/attempts'), 201);
  keep(await h.call(u, 'GET', '/api/today'));
  keep(await h.call(u, 'POST', att(attempt.id, 'pause')));
  keep(await h.call(u, 'POST', att(attempt.id, 'resume')));
  keep(await h.call(u, 'POST', att(attempt.id, 'finish-reading')));
  const q = keep(await h.call(u, 'GET', att(attempt.id, 'questions')));
  assert.equal(q.questions.length, 3);
  for (const x of q.questions) assert.deepEqual(Object.keys(x).sort(), ['choices', 'id', 'prompt', 'seq', 'type']);
  keep(await h.call(u, 'POST', att(attempt.id, 'pause')));
  keep(await h.call(u, 'POST', att(attempt.id, 'resume')));
  keep(await h.call(u, 'GET', '/api/today'));
  keep(await h.call(u, 'POST', att(attempt.id, 'reread')));
  keep(await h.call(u, 'POST', att(attempt.id, 'finish-reading')));
  keep(await h.call(u, 'GET', '/api/stats/me'));
  keep(await h.call(u, 'GET', '/api/ranking?period=week'));
  // 오류 응답에도 정답이 없다
  texts.push((await h.call(u, 'POST', att(attempt.id, 'submit'), { answers: [] })).text);
  texts.push((await h.call(u, 'POST', att(attempt.id, 'submit'), { answers: q.questions.map((x) => ({ question_id: x.id, selected_index: 9 })) })).text);
  for (const t of texts) assert.ok(!FORBIDDEN.test(t), `정답·해설 노출: ${t.slice(0, 120)}`);

  // 제출 뒤에는 채점 결과·해설이 나온다(그때부터만)
  const done = ok(await h.call(u, 'POST', att(attempt.id, 'submit'), { answers: q.questions.map((x) => ({ question_id: x.id, selected_index: 0 })) }));
  assert.ok(FORBIDDEN.test(JSON.stringify(done)));

  // DB 직접 접근(공개 키 + 사용자 JWT, 또는 키만): 정답 테이블은 정책이 없어 빈 결과/거부
  const asUser = createClient(h.config.supabaseUrl, h.anonKey, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${u.token}` } } });
  const anon = createClient(h.config.supabaseUrl, h.anonKey, { auth: { persistSession: false } });
  for (const c of [asUser, anon]) {
    const r = await c.from('question_answers').select('*');
    assert.ok(r.error || r.data.length === 0, 'question_answers 가 클라이언트에 열려 있다');
    const w = await c.from('question_answers').insert({ question_id: q.questions[0].id, correct_index: 1, explanation: 'x' });
    assert.ok(w.error, '클라이언트가 정답을 쓸 수 있다');
  }
});

// ---------------------------------------------------------------- 잘못된 입력
test('잘못된 입력은 400/404 이고 오류 본문에 내부 정보가 없다', async () => {
  const { u } = await player();
  const a = await start(u);
  ok(await h.call(u, 'POST', att(a.id, 'finish-reading')));
  const qs = ok(await h.call(u, 'GET', att(a.id, 'questions'))).questions;
  const good = qs.map((x) => ({ question_id: x.id, selected_index: 0 }));
  const bad = {
    '본문 없음': {},
    '배열 아님': { answers: 'x' },
    '빈 배열': { answers: [] },
    '2개뿐': { answers: good.slice(0, 2) },
    '4개': { answers: [...good, good[0]] },
    '번호 4': { answers: [{ ...good[0], selected_index: 4 }, good[1], good[2]] },
    '번호 -1': { answers: [{ ...good[0], selected_index: -1 }, good[1], good[2]] },
    '번호 문자열': { answers: [{ ...good[0], selected_index: '0' }, good[1], good[2]] },
    '번호 소수': { answers: [{ ...good[0], selected_index: 0.5 }, good[1], good[2]] },
    '번호 null': { answers: [{ ...good[0], selected_index: null }, good[1], good[2]] },
    'question_id 형식': { answers: [{ ...good[0], question_id: 'abc' }, good[1], good[2]] },
    'question_id 주입': { answers: [{ ...good[0], question_id: "' or 1=1 --" }, good[1], good[2]] },
    '같은 문제 3번': { answers: [good[0], good[0], good[0]] },
    '다른 지문의 문제': { answers: [{ ...good[0], question_id: randomUUID() }, good[1], good[2]] },
    '최상위가 배열': [],
  };
  for (const [name, body] of Object.entries(bad)) {
    const r = await h.call(u, 'POST', att(a.id, 'submit'), body);
    assert.equal(r.status, 400, name);
    assert.equal(code(r), 'invalid_input', name);
    assertCleanError(r, name);
  }
  // 깨진 JSON, 너무 큰 본문
  for (const [name, raw] of [['깨진 JSON', '{"answers": ['], ['너무 큼', JSON.stringify({ answers: 'x'.repeat(20000) })]]) {
    const r = await h.call(u, 'POST', att(a.id, 'submit'), raw);
    assert.equal(r.status, 400, name);
    assert.equal(code(r), 'invalid_input', name);
    assertCleanError(r, name);
  }
  // 경로 id 형식 오류·주입 → 404
  for (const id of ['abc', '123', "1' or '1'='1", '../../me', '%00', randomUUID().toUpperCase().slice(0, 30)]) {
    const r = await h.call(u, 'POST', `/api/attempts/${encodeURIComponent(id)}/pause`);
    assert.equal(r.status, 404, id);
    assertCleanError(r, id);
  }
  // 프로필 입력, 통계·순위 쿼리
  for (const body of [{ nickname: '가', grade: 1 }, { nickname: '가나다', grade: 9 }, { nickname: '<script>alert(1)</script>', grade: '1' }, { nickname: {}, grade: 1 }]) {
    const r = await h.call(await h.mkUser({ profile: false }), 'POST', '/api/me/profile', body);
    assert.equal(r.status, 400);
    assertCleanError(r, 'profile');
  }
  assert.equal((await h.call(u, 'GET', '/api/stats/me?days=abc')).status, 400);
  assert.equal((await h.call(u, 'GET', '/api/ranking?period=x')).status, 400);
  assertCleanError(await h.call(u, 'GET', '/api/없는경로'), '없는 경로');
  // 거부된 모든 입력 뒤에도 attempt 는 그대로(제출 안 됨)
  const row = await dbAttempt(a.id);
  assert.equal(row.status, 'answering');
  assert.equal((await h.admin.from('attempt_answers').select('question_id').eq('attempt_id', a.id)).data.length, 0);
});

test('제출 본문의 점수·시간·상태 필드는 무시되고 서버 계산만 반영된다', async () => {
  const { u } = await player([60]);
  const a = await start(u);
  at(50);
  ok(await h.call(u, 'POST', att(a.id, 'finish-reading')));
  const qs = ok(await h.call(u, 'GET', att(a.id, 'questions'))).questions;
  const r = ok(await h.call(u, 'POST', att(a.id, 'submit'), {
    answers: qs.map((x) => ({ question_id: x.id, selected_index: 3 })), // 모두 오답
    score: 100, reading_sec: 1, status: 'abandoned', reread_count: 0, correct_count: 3,
  }));
  assert.equal(r.result.score, 0);
  assert.equal(r.result.correct_count, 0);
  const row = await dbAttempt(a.id);
  assert.equal(row.status, 'submitted');
  assert.equal(Number(row.reading_sec), 50);
  assert.equal(Number(row.score), 0);
});

// ---------------------------------------------------------------- 상태 전이
test('상태 전이 위반은 409: 읽기 중·문제 풀이 중에 맞지 않는 동작, 중복 호출, 재열람 상한', async () => {
  const { u } = await player([60]);
  const a = await start(u);
  const ghost = { answers: [0, 1, 2].map(() => ({ question_id: randomUUID(), selected_index: 0 })) };
  const post = (op, body) => h.call(u, 'POST', att(a.id, op), body);
  const state = async (r, want) => { assert.equal(r.status, 409, r.text); assert.equal(code(r), want, r.text); assertCleanError(r); };

  // reading
  await state(await h.call(u, 'GET', att(a.id, 'questions')), 'invalid_state');
  await state(await post('reread'), 'invalid_state');
  await state(await post('submit', ghost), 'invalid_state');
  await state(await post('resume'), 'not_paused');
  ok(await post('finish-reading'));
  await state(await post('finish-reading'), 'invalid_state'); // 중복 종료

  // answering
  ok(await post('pause'));
  await state(await post('pause'), 'already_paused');
  ok(await post('resume'));
  await state(await post('resume'), 'not_paused');
  for (let i = 1; i <= 4; i++) {
    const r = ok(await post('reread'));
    assert.equal(r.attempt.reread_count, i);
    await state(await post('reread'), 'invalid_state'); // 읽는 중에 또 재열람
    ok(await post('finish-reading'));
  }
  await state(await post('reread'), 'reread_limit'); // 5번째
  assert.equal((await dbAttempt(a.id)).reread_count, 4);

  // 제출 후: 어떤 동작도 되지 않는다 (재제출·재열람·포기·일시 중지 모두 409)
  const qs = ok(await h.call(u, 'GET', att(a.id, 'questions'))).questions;
  const body = { answers: qs.map((x) => ({ question_id: x.id, selected_index: 0 })) };
  ok(await post('submit', body));
  const before = await dbAttempt(a.id);
  for (const [m, op, b] of [['POST', 'submit', body], ['POST', 'finish-reading'], ['POST', 'reread'], ['POST', 'abandon'], ['POST', 'pause'], ['POST', 'resume'], ['GET', 'questions']]) {
    await state(await h.call(u, m, att(a.id, op), b ?? {}), 'invalid_state');
  }
  const after = await dbAttempt(a.id);
  assert.deepEqual(after, before); // 점수·상태 불변
  assert.equal((await h.admin.from('attempt_answers').select('question_id').eq('attempt_id', a.id)).data.length, 3);
});

test('포기한 attempt 도 되살릴 수 없다', async () => {
  const { u } = await player([60]);
  const a = await start(u);
  ok(await h.call(u, 'POST', att(a.id, 'abandon')));
  for (const [m, op] of [['POST', 'abandon'], ['POST', 'finish-reading'], ['POST', 'reread'], ['POST', 'pause'], ['POST', 'resume'], ['GET', 'questions']]) {
    const r = await h.call(u, m, att(a.id, op), {});
    assert.equal(r.status, 409, op);
    assert.equal(code(r), 'invalid_state', op);
  }
  const row = await dbAttempt(a.id);
  assert.equal(row.status, 'abandoned');
  assert.equal(Number(row.score), 0);
});

// ---------------------------------------------------------------- 일시 중지 중 내용 비노출
test('읽기 중 일시 중지: 지문·문제가 어떤 응답에도 없고, 막힌 동작은 409 attempt_paused, 시간은 멈춘다', async () => {
  const { u } = await player([60, 60]);
  const a = await start(u);
  assert.match(JSON.stringify(a), BODY); // 시작 응답에는 지문이 있다
  at(10);
  const p = await h.call(u, 'POST', att(a.id, 'pause'));
  ok(p);
  assert.ok(!BODY.test(p.text) && !PROMPT.test(p.text));
  assert.equal(p.json.attempt.passage, undefined);
  assert.equal(p.json.attempt.paused, true);

  at(500); // 한참 지나도
  const t = await h.call(u, 'GET', '/api/today');
  ok(t);
  assert.ok(!BODY.test(t.text) && !PROMPT.test(t.text) && !FORBIDDEN.test(t.text));
  assert.equal(t.json.attempt.paused, true);
  assert.equal(t.json.attempt.passage, undefined);
  assert.equal(t.json.attempt.status, 'reading'); // 시간이 흘러도 만료 처리되지 않는다
  assert.equal(t.json.attempt.remaining_sec, 50); // 10초만 읽었다

  const ghost = { answers: [0, 1, 2].map(() => ({ question_id: randomUUID(), selected_index: 0 })) };
  for (const [m, op, b] of [['POST', 'finish-reading'], ['POST', 'reread'], ['GET', 'questions'], ['POST', 'submit', ghost]]) {
    const r = await h.call(u, m, att(a.id, op), b ?? {});
    assert.equal(r.status, 409, op);
    assert.equal(code(r), 'attempt_paused', op);
    assert.ok(!BODY.test(r.text) && !PROMPT.test(r.text), `${op}: 중지 중 내용 노출`);
    assertCleanError(r, op);
  }
  const row = await dbAttempt(a.id);
  assert.equal(row.status, 'reading'); // 거부된 동작은 아무것도 바꾸지 않았다
  assert.equal(row.reading_sec, null);

  at(520);
  const rs = ok(await h.call(u, 'POST', att(a.id, 'resume')));
  assert.equal(rs.attempt.remaining_sec, 50); // 중지한 만큼 시간을 잃거나 얻지 않는다
  assert.match(JSON.stringify(rs), BODY); // 재시작하면 지문이 다시 온다

  // 중지 중에도 포기는 된다
  ok(await h.call(u, 'POST', att(a.id, 'pause')));
  const ab = ok(await h.call(u, 'POST', att(a.id, 'abandon')));
  assert.equal(ab.result.status, 'abandoned');
});

test('문제 풀이 중 일시 중지: 문제·지문이 안 보이고, 제출·재열람이 막히며, 재시작 후 이어진다', async () => {
  const { u } = await player([60]);
  const a = await start(u);
  at(20);
  ok(await h.call(u, 'POST', att(a.id, 'finish-reading')));
  const qs = ok(await h.call(u, 'GET', att(a.id, 'questions'))).questions;
  const body = { answers: qs.map((x) => ({ question_id: x.id, selected_index: 0 })) };

  const p = await h.call(u, 'POST', att(a.id, 'pause'));
  ok(p);
  assert.ok(!BODY.test(p.text) && !PROMPT.test(p.text) && p.json.attempt.questions === undefined);
  const t = await h.call(u, 'GET', '/api/today');
  assert.equal(t.json.attempt.paused, true);
  assert.ok(!BODY.test(t.text) && !PROMPT.test(t.text));
  for (const [m, op, b] of [['GET', 'questions'], ['POST', 'reread'], ['POST', 'submit', body], ['POST', 'finish-reading']]) {
    const r = await h.call(u, m, att(a.id, op), b ?? {});
    assert.equal(r.status, 409, op);
    assert.equal(code(r), 'attempt_paused', op);
    assert.ok(!PROMPT.test(r.text) && !BODY.test(r.text) && !FORBIDDEN.test(r.text), op);
  }
  assert.equal((await h.admin.from('attempt_answers').select('question_id').eq('attempt_id', a.id)).data.length, 0); // 중지 중 제출은 저장되지 않았다
  assert.equal((await dbAttempt(a.id)).reread_count, 0);

  const rs = ok(await h.call(u, 'POST', att(a.id, 'resume')));
  assert.equal(rs.attempt.status, 'answering');
  assert.ok(!BODY.test(JSON.stringify(rs)) && !PROMPT.test(JSON.stringify(rs))); // 문제는 GET /questions 로 다시 받는다
  assert.equal(ok(await h.call(u, 'GET', att(a.id, 'questions'))).questions.length, 3);
  const done = ok(await h.call(u, 'POST', att(a.id, 'submit'), body));
  assert.equal(done.result.reading_sec, 20);
  assert.equal(done.result.reread_count, 0); // 일시 중지는 재열람·점수에 영향이 없다
});
