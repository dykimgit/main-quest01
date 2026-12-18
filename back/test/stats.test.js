// M5 GET /api/stats/me 단독 테스트 — 시드에 의존하지 않는다. 시계는 고정(한국시간 2026-03-10 12:00).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { harness, code, ok } from './m5_helpers.js';

const h = harness('m5s', Date.parse('2026-03-10T03:00:00Z'));
let ps; // 공용 지문 풀(사용자마다 같은 지문을 한 번씩만 쓴다)
before(async () => {
  h.start();
  ps = [];
  for (let i = 0; i < 14; i++) ps.push(await h.mkPassage({ grade: 2, chars: 120 }));
});
after(() => h.stop());

const stats = (u, q = '') => h.call(u, 'GET', `/api/stats/me${q}`);

test('기록이 없으면 7일 모두 0점, 속도 null, 연속 0', async () => {
  const u = await h.mkUser();
  const s = ok(await stats(u));
  assert.deepEqual(Object.keys(s).sort(), ['avg_reading_speed_cpm', 'daily', 'days', 'streak_days']);
  assert.equal(s.days, 7);
  assert.deepEqual(s.daily.map((d) => d.date), ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']);
  assert.ok(s.daily.every((d) => d.score === 0 && d.completed_count === 0));
  assert.equal(s.avg_reading_speed_cpm, null);
  assert.equal(s.streak_days, 0);
});

test('일별 점수 합·완료 수, 없는 날 0점, 평균 속도, 연속 달성일(2일에서 끊김)', async () => {
  const u = await h.mkUser();
  // 오늘 3개(제출 3): 80+90+70 / 어제 3개(제출 2 + 포기 1) / 3-08 은 2개뿐(미달) / 3-07 3개
  const plan = [
    ['2026-03-10', 'submitted', 80, 30], ['2026-03-10', 'submitted', 90, 30], ['2026-03-10', 'submitted', 70, 60],
    ['2026-03-09', 'submitted', 50, 30], ['2026-03-09', 'submitted', 60, 30], ['2026-03-09', 'abandoned', 0, null],
    ['2026-03-08', 'submitted', 100, 30], ['2026-03-08', 'submitted', 100, 30],
    ['2026-03-07', 'submitted', 10, 30], ['2026-03-07', 'submitted', 10, 30], ['2026-03-07', 'submitted', 10, 30],
  ];
  for (const [i, [date, status, score, sec]] of plan.entries()) await h.mkAttempt(u, ps[i], { date, status, score, readingSec: sec });

  const s = ok(await stats(u));
  const by = Object.fromEntries(s.daily.map((d) => [d.date, d]));
  // 일별 속도: 3-10 → (240+240+120)/3 = 200, 3-09 → 포기 제외 submitted 2건 = 240
  assert.deepEqual(by['2026-03-10'], { date: '2026-03-10', score: 240, completed_count: 3, avg_speed_cpm: 200 });
  assert.deepEqual(by['2026-03-09'], { date: '2026-03-09', score: 110, completed_count: 3, avg_speed_cpm: 240 });
  assert.deepEqual(by['2026-03-08'], { date: '2026-03-08', score: 200, completed_count: 2, avg_speed_cpm: 240 });
  assert.deepEqual(by['2026-03-06'], { date: '2026-03-06', score: 0, completed_count: 0, avg_speed_cpm: null }); // 기록 없는 날
  assert.equal(s.streak_days, 2); // 3-10, 3-09 달성 → 3-08 미달에서 끊김
  // 속도: 120자 ÷ 30초·60 = 240 (6건), 120자 ÷ 60초·60 = 120 (1건) → 포기 제외 평균
  const speeds = [240, 240, 120, 240, 240, 240, 240, 240, 240, 240]; // 제출 10건: 60초 1건 + 30초 9건
  const expected = Math.round((speeds.reduce((a, b) => a + b, 0) / speeds.length) * 10) / 10;
  assert.equal(s.avg_reading_speed_cpm, expected);
  assert.equal(typeof s.daily[0].score, 'number');
});

test('오늘이 아직 미달이면 어제까지의 연속을 센다 / 기간보다 긴 연속도 센다', async () => {
  const u = await h.mkUser();
  // 어제·그제·3일 전·4일 전 달성(4일 연속), 오늘은 1개뿐
  const days = ['2026-03-09', '2026-03-08', '2026-03-07', '2026-03-06'];
  let k = 0;
  for (const d of days) for (let j = 0; j < 3; j++) await h.mkAttempt(u, ps[k++], { date: d, score: 30 });
  await h.mkAttempt(u, ps[k++], { date: '2026-03-10', score: 30 });
  assert.equal(ok(await stats(u)).streak_days, 4);
  const s1 = ok(await stats(u, '?days=1')); // 조회 기간이 1일이어도 연속일은 전체 기록 기준
  assert.equal(s1.streak_days, 4);
  assert.deepEqual(s1.daily, [{ date: '2026-03-10', score: 30, completed_count: 1, avg_speed_cpm: 240 }]);
});

test('daily[].avg_speed_cpm: 일별 평균·소수 첫째 자리 반올림·포기만 한 날/기록 없는 날 null', async () => {
  const u = await h.mkUser();
  // 3-10: 120자를 7초(1028.571…)·30초(240)에 읽음 → 평균 634.2857… → 634.3
  await h.mkAttempt(u, ps[0], { date: '2026-03-10', score: 50, readingSec: 7 });
  await h.mkAttempt(u, ps[1], { date: '2026-03-10', score: 50, readingSec: 30 });
  // 3-09: 30초(240)·40초(180) 평균 210, 포기 1건은 속도에서 제외
  await h.mkAttempt(u, ps[2], { date: '2026-03-09', score: 50, readingSec: 30 });
  await h.mkAttempt(u, ps[3], { date: '2026-03-09', score: 50, readingSec: 40 });
  await h.mkAttempt(u, ps[4], { date: '2026-03-09', status: 'abandoned' });
  // 3-08: 포기만 → null (completed_count 는 1)
  await h.mkAttempt(u, ps[5], { date: '2026-03-08', status: 'abandoned' });

  const by = Object.fromEntries(ok(await stats(u)).daily.map((d) => [d.date, d]));
  assert.equal(by['2026-03-10'].avg_speed_cpm, 634.3);
  assert.equal(by['2026-03-09'].avg_speed_cpm, 210);
  assert.equal(by['2026-03-08'].avg_speed_cpm, null);
  assert.equal(by['2026-03-08'].completed_count, 1);
  assert.equal(by['2026-03-07'].avg_speed_cpm, null); // 기록 없는 날
});

test('어제도 미달이면 연속 0', async () => {
  const u = await h.mkUser();
  for (let j = 0; j < 3; j++) await h.mkAttempt(u, ps[j], { date: '2026-03-08', score: 30 });
  assert.equal(ok(await stats(u)).streak_days, 0);
});

test('days: 기본 7, 1~30 허용, 범위 밖·형식 오류는 400', async () => {
  const u = await h.mkUser();
  assert.equal(ok(await stats(u, '?days=30')).daily.length, 30);
  assert.equal(ok(await stats(u, '?days=1')).daily.length, 1);
  for (const bad of ['0', '31', '-1', 'abc', '1.5', '', '7;drop']) {
    const r = await stats(u, `?days=${encodeURIComponent(bad)}`);
    assert.equal(r.status, 400, `days=${bad}`);
    assert.equal(code(r), 'invalid_input');
    assert.ok(r.json.error.details.some((d) => d.startsWith('days:')));
  }
  assert.equal((await stats(u, '?days=1&days=2')).status, 400); // 배열
});

test('다른 사용자의 기록은 섞이지 않는다 / 인증·프로필', async () => {
  const a = await h.mkUser();
  const b = await h.mkUser();
  await h.mkAttempt(a, ps[0], { date: '2026-03-10', score: 77 });
  assert.equal(ok(await stats(b)).daily.at(-1).score, 0);
  assert.equal(ok(await stats(a)).daily.at(-1).score, 77);
  assert.equal((await stats(null)).status, 401);
  const noProfile = await h.mkUser({ profile: false });
  assert.equal(code(await stats(noProfile)), 'profile_required');
});

test('자정이 지난 미완료 attempt는 포기(0점)로 세어진다', async () => {
  const u = await h.mkUser();
  const { error } = await h.admin.from('attempts').insert({ user_id: u.id, passage_id: ps[0], kst_date: '2026-03-09', status: 'reading' });
  assert.ifError(error);
  const s = ok(await stats(u));
  const d = s.daily.find((x) => x.date === '2026-03-09');
  assert.deepEqual(d, { date: '2026-03-09', score: 0, completed_count: 1, avg_speed_cpm: null });
});
