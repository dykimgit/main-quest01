// 점수 계산 — 부수 효과 없는 순수 함수 (PRD 4절, 기술명세서 6절 "점수 계산").
// 서버만 호출한다. 클라이언트 값으로 점수를 정하지 않는다.

export const QUESTIONS_PER_PASSAGE = 3;
export const MAX_REREAD = 4;
export const REREAD_PENALTY = 20;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function assertNumber(v, name) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new RangeError(`${name}는 유한한 숫자여야 합니다`);
}

/** 읽기 속도 계수 s = clamp((L − t) / (0.4 × L), 0, 1). 60% 이하 → 1, 꽉 채움·초과 → 0. */
export function speedFactor(limitSec, readingSec) {
  assertNumber(limitSec, 'limitSec');
  assertNumber(readingSec, 'readingSec');
  if (limitSec <= 0) throw new RangeError('limitSec는 0보다 커야 합니다');
  return clamp((limitSec - readingSec) / (0.4 * limitSec), 0, 1);
}

/** 만점 기준 100 − 20 × n (n = 재열람 횟수 0~4). */
export function maxScore(rereadCount) {
  if (!Number.isInteger(rereadCount) || rereadCount < 0 || rereadCount > MAX_REREAD) {
    throw new RangeError('rereadCount는 0~4 정수여야 합니다');
  }
  return 100 - REREAD_PENALTY * rereadCount;
}

/**
 * 지문 점수 = round(max × 정답률 × (0.9 + 0.1 × s)).
 * @param {{limitSec:number, readingSec:number, rereadCount:number, correctCount:number, questionCount?:number}} p
 *   readingSec: 처음 읽을 때의 활성 읽기 시간(일시 중지 제외). 자동 숨김이면 limitSec를 넣는다.
 * @returns {{score:number, maxScore:number, speedFactor:number, accuracy:number}}
 */
export function computeScore({ limitSec, readingSec, rereadCount, correctCount, questionCount = QUESTIONS_PER_PASSAGE }) {
  if (!Number.isInteger(questionCount) || questionCount < 1) throw new RangeError('questionCount가 올바르지 않습니다');
  if (!Number.isInteger(correctCount) || correctCount < 0 || correctCount > questionCount) {
    throw new RangeError('correctCount가 올바르지 않습니다');
  }
  const max = maxScore(rereadCount);
  const s = speedFactor(limitSec, readingSec);
  const accuracy = correctCount / questionCount;
  const score = Math.round(max * accuracy * (0.9 + 0.1 * s));
  return { score, maxScore: max, speedFactor: s, accuracy };
}

/** 읽기 속도(분당 글자 수) = 글자 수 ÷ t × 60, t는 최소 1초. */
export function readingSpeedCpm(charCount, readingSec) {
  assertNumber(charCount, 'charCount');
  assertNumber(readingSec, 'readingSec');
  return (charCount / Math.max(1, readingSec)) * 60;
}
