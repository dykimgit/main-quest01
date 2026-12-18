// 순위 계산 — 부수 효과 없는 순수 함수 (PRD 6절, 기술명세서 6절 "순위 계산").
import { addDays } from './kst.js';
import { QUESTIONS_PER_PASSAGE, readingSpeedCpm } from './scoring.js';

export const PERIOD_DAYS = { today: 1, week: 7 };
export const TOP_N = 10;

/** 소수 첫째 자리 반올림. */
export const round1 = (x) => Math.round((x + Number.EPSILON) * 10) / 10;

/**
 * 순위 점수의 분모에 쓰는 일수.
 * today → 1. week → 최근 7일(오늘 포함) 중 가입일(KST) 이후(가입일 포함)인 날짜 수 (최소 1).
 */
export function countRankingDays(period, todayKst, signupKst) {
  if (period === 'today') return 1;
  if (period !== 'week') throw new RangeError('period는 today 또는 week여야 합니다');
  let n = 0;
  for (let i = 0; i < PERIOD_DAYS.week; i++) {
    if (addDays(todayKst, -i) >= signupKst) n++;
  }
  return Math.max(1, n);
}

/** 기간의 시작·끝 날짜(포함). */
export function periodRange(period, todayKst) {
  return { from: addDays(todayKst, -(PERIOD_DAYS[period] - 1)), to: todayKst };
}

/**
 * 같은 레벨 순위를 만든다.
 * @param {object} p
 * @param {'today'|'week'} p.period
 * @param {string} p.todayKst 'YYYY-MM-DD'
 * @param {1|2|3} p.grade 비교 범위(내 레벨)
 * @param {{id:string, nickname:string, grade:number, signupKst:string}[]} p.profiles
 * @param {{user_id:string, kst_date:string, status:string, score:number|null, char_count:number, reading_sec:number|null}[]} p.attempts
 *   char_count는 지문 글자 수. submitted/abandoned만 센다(진행 중은 무시).
 * @param {string} p.viewerId
 * @returns {{period, grade, top: object[], me: object|null}} 응답에는 닉네임·점수·속도·등수·is_me만 담는다(이메일·id 없음).
 */
export function buildRanking({ period, todayKst, grade, profiles, attempts, viewerId, topN = TOP_N }) {
  const { from, to } = periodRange(period, todayKst);
  const byUser = new Map();
  for (const p of profiles) if (p.grade === grade) byUser.set(p.id, { profile: p, sum: 0, speeds: [], n: 0 });

  for (const a of attempts) {
    const u = byUser.get(a.user_id);
    if (!u) continue;
    if (a.status !== 'submitted' && a.status !== 'abandoned') continue;
    if (a.kst_date < from || a.kst_date > to) continue;
    u.n++;
    u.sum += a.score ?? 0;
    if (a.status === 'submitted' && a.reading_sec != null) {
      u.speeds.push(readingSpeedCpm(a.char_count, a.reading_sec));
    }
  }

  const rows = [];
  for (const [id, u] of byUser) {
    if (u.n === 0) continue; // 기록 1건 이상만 대상 (점수 0도 기록으로 인정)
    const days = countRankingDays(period, todayKst, u.profile.signupKst);
    rows.push({
      id,
      nickname: u.profile.nickname,
      avg_score: round1(u.sum / (QUESTIONS_PER_PASSAGE * days)),
      avg_speed_cpm: u.speeds.length ? round1(u.speeds.reduce((a, b) => a + b, 0) / u.speeds.length) : null,
    });
  }

  const speedKey = (r) => (r.avg_speed_cpm == null ? -Infinity : r.avg_speed_cpm);
  rows.sort((a, b) => b.avg_score - a.avg_score || speedKey(b) - speedKey(a) || a.nickname.localeCompare(b.nickname, 'ko'));

  let prev = null;
  rows.forEach((r, i) => {
    r.rank = prev && prev.avg_score === r.avg_score && speedKey(prev) === speedKey(r) ? prev.rank : i + 1;
    prev = r;
  });

  const view = (r) => ({ rank: r.rank, nickname: r.nickname, avg_score: r.avg_score, avg_speed_cpm: r.avg_speed_cpm });
  const meRow = rows.find((r) => r.id === viewerId);
  return {
    period,
    grade,
    top: rows.slice(0, topN).map((r) => ({ ...view(r), is_me: r.id === viewerId })),
    me: meRow ? view(meRow) : null,
  };
}
