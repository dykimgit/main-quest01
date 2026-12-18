import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speedFactor, maxScore, computeScore, readingSpeedCpm } from '../src/scoring.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

test('속도 계수: 60% 이하 1, 100% 이상 0, 사이는 직선', () => {
  near(speedFactor(60, 0), 1);
  near(speedFactor(60, 36), 1); // 정확히 60%
  near(speedFactor(60, 20), 1);
  near(speedFactor(60, 42), 0.75); // (60-42)/24
  near(speedFactor(60, 48), 0.5);
  near(speedFactor(60, 60), 0); // 꽉 채움
  near(speedFactor(60, 75), 0); // 초과
  near(speedFactor(30, 18), 1);
  near(speedFactor(120, 120), 0);
});

test('만점 기준: 재열람 0~4회 → 100/80/60/40/20, 범위 밖은 거부', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(maxScore), [100, 80, 60, 40, 20]);
  assert.throws(() => maxScore(5), RangeError);
  assert.throws(() => maxScore(-1), RangeError);
  assert.throws(() => maxScore(1.5), RangeError);
});

test('예시값: 만점 100, 꽉 채움 90, 2/3 정답+재열람 1+꽉 채움 48', () => {
  assert.equal(computeScore({ limitSec: 60, readingSec: 30, rereadCount: 0, correctCount: 3 }).score, 100);
  assert.equal(computeScore({ limitSec: 60, readingSec: 36, rereadCount: 0, correctCount: 3 }).score, 100);
  assert.equal(computeScore({ limitSec: 60, readingSec: 60, rereadCount: 0, correctCount: 3 }).score, 90);
  assert.equal(computeScore({ limitSec: 60, readingSec: 60, rereadCount: 1, correctCount: 2 }).score, 48);
});

test('정답률 0·1/3·2/3·1 (재열람 0, s=1)', () => {
  const sc = (c) => computeScore({ limitSec: 30, readingSec: 1, rereadCount: 0, correctCount: c }).score;
  assert.deepEqual([0, 1, 2, 3].map(sc), [0, 33, 67, 100]);
});

test('재열람 0~4회 × 전부 정답 × 꽉 채움 = 90/72/54/36/18', () => {
  const sc = (n) => computeScore({ limitSec: 120, readingSec: 120, rereadCount: n, correctCount: 3 }).score;
  assert.deepEqual([0, 1, 2, 3, 4].map(sc), [90, 72, 54, 36, 18]);
});

test('중간 속도 계수가 반올림에 반영된다', () => {
  // s=0.5 → 0.95, 100 × 1 × 0.95 = 95
  assert.equal(computeScore({ limitSec: 60, readingSec: 48, rereadCount: 0, correctCount: 3 }).score, 95);
  const r = computeScore({ limitSec: 60, readingSec: 48, rereadCount: 2, correctCount: 2 });
  assert.equal(r.maxScore, 60);
  near(r.speedFactor, 0.5);
  near(r.accuracy, 2 / 3);
  assert.equal(r.score, Math.round(60 * (2 / 3) * 0.95)); // 38
});

test('잘못된 입력은 거부', () => {
  assert.throws(() => computeScore({ limitSec: 60, readingSec: 10, rereadCount: 0, correctCount: 4 }), RangeError);
  assert.throws(() => computeScore({ limitSec: 60, readingSec: 10, rereadCount: 0, correctCount: -1 }), RangeError);
  assert.throws(() => computeScore({ limitSec: 0, readingSec: 10, rereadCount: 0, correctCount: 1 }), RangeError);
  assert.throws(() => computeScore({ limitSec: 60, readingSec: NaN, rereadCount: 0, correctCount: 1 }), RangeError);
});

test('읽기 속도(분당 글자 수): t는 최소 1초', () => {
  near(readingSpeedCpm(300, 60), 300);
  near(readingSpeedCpm(200, 30), 400);
  near(readingSpeedCpm(100, 0), 6000);
  near(readingSpeedCpm(100, 0.2), 6000);
});
