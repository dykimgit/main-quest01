// M5 GET /api/ranking 단독 테스트 — 시드에 의존하지 않는다.
// 시계는 실제 현재 시각으로 고정한다(가입일=오늘이라 "가입 직후" 분모를 그대로 검증). 기록은 이 테스트가 만든 사용자만 가진다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { harness, code, ok } from './m5_helpers.js';
import { kstDate, addDays } from '../src/kst.js';

const NOW = Date.now();
const h = harness('m5r', NOW);
const TODAY = kstDate(new Date(NOW));
const D = (n) => addDays(TODAY, -n);
// 지문은 모두 레벨 2로 만든다(다른 테스트 파일이 쓰는 레벨 1·3 의 지문 배정을 건드리지 않기 위해). 순위는 사용자 레벨로 거른다.
const pool = [];
before(async () => {
  h.start();
  for (let i = 0; i < 9; i++) pool.push(await h.mkPassage({ grade: 2, chars: 120 }));
});
after(() => h.stop());

const ranking = (u, q) => h.call(u, 'GET', `/api/ranking?${q}`);
/** 사용자에게 오늘 기록을 넣는다: scores 배열의 점수들을 지문 풀에서 하나씩. */
async function give(u, scores, { date = TODAY, readingSec = 30, from = 0 } = {}) {
  for (const [i, sc] of scores.entries()) await h.mkAttempt(u, pool[from + i], { date, score: sc, readingSec });
}

test('오늘 순위: 평균 점수 내림차순, 동점이면 속도, 그래도 같으면 공동 순위(1,2,2,4), 기록 있는 포기는 0점으로 포함', async () => {
  const A = await h.mkUser({ grade: 2 });
  const B = await h.mkUser({ grade: 2 });
  const C = await h.mkUser({ grade: 2 });
  const D2 = await h.mkUser({ grade: 2 });
  const E = await h.mkUser({ grade: 2 });
  const viewer = await h.mkUser({ grade: 2 }); // 기록 없음
  await give(A, [90, 90, 90]); // 평균 90.0, 속도 240
  await give(B, [60, 60, 60], { readingSec: 30 }); // 60.0 / 240
  await give(C, [60, 60, 60], { readingSec: 24 }); // 60.0 / 300 → B 보다 앞
  await give(D2, [60, 60, 60], { readingSec: 24 }); // C 와 완전 동점
  await h.mkAttempt(E, pool[0], { date: TODAY, status: 'abandoned', score: 0 }); // 0점 기록 1건

  const r = ok(await ranking(viewer, 'period=today'));
  assert.deepEqual(Object.keys(r).sort(), ['grade', 'me', 'period', 'top']);
  assert.equal(r.period, 'today');
  assert.equal(r.grade, 2);
  assert.equal(r.me, null); // 내 기록 없음
  const byNick = Object.fromEntries(r.top.map((x) => [x.nickname, x]));
  assert.deepEqual(r.top.map((x) => x.rank), [1, 2, 2, 4, 5]);
  assert.equal(byNick[A.nickname].rank, 1);
  assert.equal(byNick[C.nickname].rank, 2);
  assert.equal(byNick[D2.nickname].rank, 2);
  assert.equal(byNick[B.nickname].rank, 4);
  assert.equal(byNick[E.nickname].rank, 5);
  assert.deepEqual([byNick[A.nickname].avg_score, byNick[A.nickname].avg_speed_cpm], [90, 240]);
  assert.deepEqual([byNick[C.nickname].avg_score, byNick[C.nickname].avg_speed_cpm], [60, 300]);
  assert.deepEqual([byNick[E.nickname].avg_score, byNick[E.nickname].avg_speed_cpm], [0, null]); // 속도 기록 없음
  assert.ok(r.top.every((x) => x.is_me === false));
});

test('응답 필드는 닉네임·평균 점수·평균 속도·등수(+is_me)뿐, 이메일·id 비노출', async () => {
  const me = await h.mkUser({ grade: 3 });
  const other = await h.mkUser({ grade: 3 });
  await give(me, [100, 100, 100]);
  await give(other, [30, 30, 30]);
  const res = await ranking(me, 'period=today');
  const r = ok(res);
  for (const row of r.top) assert.deepEqual(Object.keys(row).sort(), ['avg_score', 'avg_speed_cpm', 'is_me', 'nickname', 'rank']);
  assert.deepEqual(Object.keys(r.me).sort(), ['avg_score', 'avg_speed_cpm', 'nickname', 'rank']);
  for (const u of [me, other]) {
    assert.ok(!res.text.includes(u.id), 'user id 노출');
    assert.ok(!res.text.includes(u.email), '이메일 노출');
  }
  assert.ok(!/@|user_id|email/.test(res.text));
  assert.equal(r.top.filter((x) => x.is_me).length, 1);
  assert.deepEqual(r.me, { rank: 1, nickname: me.nickname, avg_score: 100, avg_speed_cpm: 240 });
});

test('다른 레벨은 섞이지 않는다', async () => {
  const g1 = await h.mkUser({ grade: 1 });
  const g3 = await h.mkUser({ grade: 3 });
  await give(g1, [100, 100, 100]);
  const r3 = ok(await ranking(g3, 'period=today'));
  assert.equal(r3.grade, 3);
  assert.ok(!r3.top.some((x) => x.nickname === g1.nickname));
  const r1 = ok(await ranking(g1, 'period=today'));
  assert.equal(r1.grade, 1);
  assert.ok(!r1.top.some((x) => x.nickname === g3.nickname));
  assert.equal(r1.me.rank, 1);
});

test('최근 7일 분모: 가입 직후는 3×1일, 3일 전 가입은 3×3일, 오래된 가입자는 3×7일, 7일 밖 기록 제외', async () => {
  const fresh = await h.mkUser({ grade: 1 }); // 가입 오늘 → 분모 3
  const mid = await h.mkUser({ grade: 1, createdAt: new Date(NOW - 2 * 24 * 3600 * 1000).toISOString() }); // 오늘 포함 3일 → 분모 9
  const old = await h.mkUser({ grade: 1, createdAt: new Date(NOW - 30 * 24 * 3600 * 1000).toISOString() }); // 분모 21
  const viewer = fresh;
  await give(fresh, [90, 90, 90], { from: 3 });
  await give(mid, [90, 90, 90], { from: 3 });
  await give(old, [90, 90, 90], { from: 3 }); // 오늘 270
  await give(old, [60, 60, 60], { date: D(3), from: 0 }); // 3일 전 180 (포함)
  await give(old, [100, 100, 100], { date: D(7), from: 6 }); // 7일 전 = 최근 7일 밖 (제외)

  const wk = ok(await ranking(viewer, 'period=week'));
  const by = Object.fromEntries(wk.top.map((x) => [x.nickname, x]));
  assert.equal(by[fresh.nickname].avg_score, 90); // 270 ÷ 3
  assert.equal(by[mid.nickname].avg_score, 30); // 270 ÷ 9
  assert.equal(by[old.nickname].avg_score, 21.4); // (270+180) ÷ 21 = 21.43 → 21.4
  assert.equal(wk.me.avg_score, 90);

  const td = ok(await ranking(viewer, 'period=today'));
  const byT = Object.fromEntries(td.top.map((x) => [x.nickname, x]));
  assert.equal(byT[old.nickname].avg_score, 90); // 오늘은 ÷3, 3일 전 기록 제외
  assert.equal(byT[mid.nickname].avg_score, 90);
});

test('상위 10명만 보이고 10위 밖의 나는 me 로 내 등수를 받는다', async () => {
  // 레벨 1의 다른 테스트 사용자와 섞이지 않도록, 이 테스트의 사용자는 모두 이 날의 하루 기록을 가진다.
  // 점수가 다른 12명 (다른 사용자는 최고 100/3=33.3 이하가 되도록 한 건 점수 100 으로 맞춘다)
  const users = [];
  for (let i = 0; i < 12; i++) users.push(await h.mkUser({ grade: 2 }));
  for (const [i, u] of users.entries()) await h.mkAttempt(u, pool[8], { date: D(1), score: 100 - i * 2 });
  // 어제 기록: 오늘 순위에는 영향 없고, 이 테스트는 week 로 본다
  const viewer = users[11];
  const r = ok(await ranking(viewer, 'period=week'));
  assert.equal(r.top.length, 10);
  assert.ok(r.top.every((x) => x.is_me === false));
  assert.ok(r.me.rank >= 12); // 이 테스트의 12명 중 꼴찌 이하
  assert.equal(r.me.nickname, viewer.nickname);
  for (let i = 1; i < r.top.length; i++) assert.ok(r.top[i - 1].avg_score >= r.top[i].avg_score);
});

test('period 누락·잘못된 값은 400, 인증 없으면 401, 프로필 없으면 404', async () => {
  const u = await h.mkUser({ grade: 1 });
  for (const q of ['', 'period=', 'period=month', 'period=TODAY', 'period=today&period=week', 'period[]=today']) {
    const r = await ranking(u, q);
    assert.equal(r.status, 400, q);
    assert.equal(code(r), 'invalid_input');
    assert.ok(r.json.error.details.some((d) => d.startsWith('period:')));
  }
  assert.equal((await ranking(null, 'period=today')).status, 401);
  const np = await h.mkUser({ profile: false });
  assert.equal(code(await ranking(np, 'period=today')), 'profile_required');
});

test('내 기록이 없으면 me 는 null, 아무도 없으면 top 은 빈 배열', async () => {
  // 어떤 사용자도 기록하지 않는 날짜(먼 과거)로 시계를 옮겨 빈 순위를 만든다
  const u = await h.mkUser({ grade: 1 });
  h.setNow(Date.parse('2031-01-15T03:00:00Z'));
  try {
    const r = ok(await ranking(u, 'period=week'));
    assert.deepEqual(r, { period: 'week', grade: 1, top: [], me: null });
  } finally {
    h.setNow(NOW);
  }
});
