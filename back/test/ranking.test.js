import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRanking, countRankingDays, round1 } from '../src/ranking.js';
import { kstDate, addDays } from '../src/kst.js';

const TODAY = '2026-03-10';
const prof = (id, nickname, grade = 2, signupKst = '2026-01-01') => ({ id, nickname, grade, signupKst });
// 속도 = char_count / reading_sec × 60 → char_count=reading_sec×(cpm/60)
const att = (user_id, score, { kst_date = TODAY, status = 'submitted', cpm = 300 } = {}) => ({
  user_id, kst_date, status, score, char_count: cpm, reading_sec: 60,
});
const rank = (o) => buildRanking({ period: 'today', todayKst: TODAY, grade: 2, viewerId: 'a', ...o });

test('KST 날짜: UTC 15시 경계', () => {
  assert.equal(kstDate(new Date('2026-03-09T14:59:59Z')), '2026-03-09');
  assert.equal(kstDate(new Date('2026-03-09T15:00:00Z')), '2026-03-10');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('분모 일수: 오늘 1, 7일 중 가입일 이후만 (가입 3일차 = 3)', () => {
  assert.equal(countRankingDays('today', TODAY, '2026-03-10'), 1);
  assert.equal(countRankingDays('week', TODAY, '2026-01-01'), 7);
  assert.equal(countRankingDays('week', TODAY, '2026-03-04'), 7); // 7일 전(경계) 가입
  assert.equal(countRankingDays('week', TODAY, '2026-03-05'), 6);
  assert.equal(countRankingDays('week', TODAY, '2026-03-08'), 3); // 3일차
  assert.equal(countRankingDays('week', TODAY, '2026-03-10'), 1); // 가입 당일
  assert.throws(() => countRankingDays('month', TODAY, '2026-03-10'), RangeError);
});

test('오늘: 평균 점수 = 합 ÷ 3, 안 푼 지문은 0점', () => {
  const r = rank({ profiles: [prof('a', '가나')], attempts: [att('a', 90), att('a', 60)] });
  assert.equal(r.top[0].avg_score, 50);
  assert.equal(r.me.rank, 1);
});

test('최근 7일: 가입 3일차 분모 = 3 × 3', () => {
  const attempts = [att('a', 90, { kst_date: '2026-03-08' }), att('a', 90, { kst_date: '2026-03-09' }), att('a', 90)];
  const r = buildRanking({
    period: 'week', todayKst: TODAY, grade: 2, viewerId: 'a',
    profiles: [prof('a', '가나', 2, '2026-03-08')], attempts,
  });
  assert.equal(r.me.avg_score, 30); // 270 / 9
});

test('기간 밖 기록은 제외, 기록 없는 사용자는 순위 대상 아님, 진행 중은 무시', () => {
  const r = rank({
    profiles: [prof('a', '가나'), prof('b', '다라'), prof('c', '마바')],
    attempts: [
      att('a', 90),
      att('b', 100, { kst_date: '2026-03-09' }), // 어제 → 오늘 탭 제외
      att('c', 0, { status: 'reading' }),
    ],
  });
  assert.deepEqual(r.top.map((x) => x.nickname), ['가나']);
});

test('포기(0점)도 기록으로 인정', () => {
  const r = rank({ profiles: [prof('a', '가나')], attempts: [att('a', 0, { status: 'abandoned' })] });
  assert.equal(r.me.rank, 1);
  assert.equal(r.me.avg_score, 0);
  assert.equal(r.me.avg_speed_cpm, null); // submitted 없음
});

test('같은 레벨만: 다른 레벨은 섞이지 않는다', () => {
  const r = rank({
    profiles: [prof('a', '가나', 2), prof('b', '다라', 3)],
    attempts: [att('a', 30), att('b', 300)],
  });
  assert.deepEqual(r.top.map((x) => x.nickname), ['가나']);
  assert.equal(r.grade, 2);
});

test('동점은 평균 속도 높은 쪽이 앞, 둘 다 같으면 공동 순위(1,2,2,4)', () => {
  const r = rank({
    profiles: [prof('a', '가나'), prof('b', '나다'), prof('c', '다라'), prof('d', '라마'), prof('e', '마바')],
    attempts: [
      att('a', 270, { cpm: 300 }), // 90.0
      att('b', 240, { cpm: 400 }), // 80.0, 400
      att('c', 240, { cpm: 400 }), // 80.0, 400 → 공동 2
      att('d', 240, { cpm: 200 }), // 80.0, 200 → 4
      att('e', 300, { cpm: 100 }), // 100 → 1
    ],
  });
  assert.deepEqual(r.top.map((x) => x.nickname), ['마바', '가나', '나다', '다라', '라마']);
  assert.deepEqual(r.top.map((x) => x.rank), [1, 2, 3, 3, 5]);
});

test('공동 순위 (1, 2, 2, 4)', () => {
  const r = rank({
    profiles: [prof('a', '가나'), prof('b', '나다'), prof('c', '다라'), prof('d', '라마')],
    attempts: [att('a', 300), att('b', 240), att('c', 240), att('d', 150)],
  });
  assert.deepEqual(r.top.map((x) => x.rank), [1, 2, 2, 3 + 1]);
});

test('비교는 소수 첫째 자리 반올림 값: 80.04 와 80.0 은 동점', () => {
  assert.equal(round1(80.04), 80);
  const r = rank({
    profiles: [prof('a', '가나'), prof('b', '나다')],
    attempts: [att('a', 120), att('a', 120), att('b', 241)], // 240/3=80, 241/3=80.33
  });
  assert.equal(r.top[0].avg_score, 80.3);
  assert.deepEqual(r.top.map((x) => x.rank), [1, 2]);
});

test('속도 없음(null)은 동점에서 가장 뒤', () => {
  const r = rank({
    profiles: [prof('a', '가나'), prof('b', '나다')],
    attempts: [att('a', 0, { status: 'abandoned' }), att('b', 0, { cpm: 100 }), ],
  });
  assert.deepEqual(r.top.map((x) => x.nickname), ['나다', '가나']);
  assert.deepEqual(r.top.map((x) => x.rank), [1, 2]);
});

test('상위 10명 + 내 등수(10위 밖이어도 me에 포함), 필드는 닉네임·점수·속도·등수·is_me뿐', () => {
  const profiles = [], attempts = [];
  for (let i = 0; i < 12; i++) {
    profiles.push(prof(i === 11 ? 'a' : `u${i}`, `사용자${String(i).padStart(2, '0')}`));
    attempts.push(att(i === 11 ? 'a' : `u${i}`, 300 - i * 10));
  }
  const r = rank({ profiles, attempts });
  assert.equal(r.top.length, 10);
  assert.equal(r.me.rank, 12);
  assert.equal(r.top.some((x) => x.is_me), false);
  assert.deepEqual(Object.keys(r.top[0]).sort(), ['avg_score', 'avg_speed_cpm', 'is_me', 'nickname', 'rank']);
  assert.deepEqual(Object.keys(r.me).sort(), ['avg_score', 'avg_speed_cpm', 'nickname', 'rank']);
});

test('내 기록이 없으면 me = null', () => {
  const r = rank({ profiles: [prof('a', '가나'), prof('b', '나다')], attempts: [att('b', 90)] });
  assert.equal(r.me, null);
  assert.equal(rank({ profiles: [], attempts: [] }).top.length, 0);
});
