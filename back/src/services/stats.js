// 통계·순위 조회 서비스 (M5) — 집계는 서버(JS)에서 한다. 점수·속도 계산은 scoring.js / ranking.js 를 쓴다.
import { Errors } from '../errors.js';
import { kstDate, addDays } from '../kst.js';
import { readingSpeedCpm } from '../scoring.js';
import { buildRanking, periodRange } from '../ranking.js';
import { QUOTA, sweepStale } from './attempts.js';

function must({ data, error }) {
  if (error) {
    console.error('[db_error]', error.code);
    throw Errors.server();
  }
  return data;
}

/** 내 최근 `days`일 일별 점수(없는 날 0점), 평균 읽기 속도, 연속 달성일. */
export async function myStats(supabase, userId, days, now) {
  await sweepStale(supabase, userId, now);
  const today = kstDate(now);
  const rows = must(
    await supabase
      .from('attempts')
      .select('kst_date, status, score, reading_sec, passage:passages(char_count)')
      .eq('user_id', userId)
      .in('status', ['submitted', 'abandoned']),
  );

  const byDate = new Map();
  for (const r of rows) {
    const d = byDate.get(r.kst_date) ?? { score: 0, completed_count: 0, speeds: [] };
    d.score += Number(r.score ?? 0);
    d.completed_count += 1;
    if (r.status === 'submitted' && r.reading_sec != null) {
      d.speeds.push(readingSpeedCpm(r.passage.char_count, Number(r.reading_sec)));
    }
    byDate.set(r.kst_date, d);
  }

  const from = addDays(today, -(days - 1));
  const daily = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const d = byDate.get(date);
    // 그날 submitted 속도 평균(소수 첫째 자리). submitted가 없으면 null
    const dayAvg = d?.speeds.length ? Math.round((d.speeds.reduce((a, b) => a + b, 0) / d.speeds.length) * 10) / 10 : null;
    daily.push({ date, score: d?.score ?? 0, completed_count: d?.completed_count ?? 0, avg_speed_cpm: dayAvg });
  }

  // 평균 읽기 속도: 조회 기간 안의 submitted attempt 평균 (없으면 null)
  const speeds = rows
    .filter((r) => r.status === 'submitted' && r.reading_sec != null && r.kst_date >= from && r.kst_date <= today)
    .map((r) => readingSpeedCpm(r.passage.char_count, Number(r.reading_sec)));
  const avg = speeds.length ? Math.round((speeds.reduce((a, b) => a + b, 0) / speeds.length) * 10) / 10 : null;

  // 연속 달성일: 3개를 모두 끝낸 날이 오늘(없으면 어제)부터 거꾸로 이어지는 일수
  const done = (date) => (byDate.get(date)?.completed_count ?? 0) >= QUOTA;
  let cursor = done(today) ? today : addDays(today, -1);
  let streak = 0;
  while (done(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }

  return { days, daily, avg_reading_speed_cpm: avg, streak_days: streak };
}

/** 내 레벨 순위. 응답에는 닉네임·점수·속도·등수만 담긴다. */
export async function rankingFor(supabase, profile, userId, period, now) {
  await sweepStale(supabase, userId, now);
  const todayKst = kstDate(now);
  const { from, to } = periodRange(period, todayKst);

  const profs = must(await supabase.from('profiles').select('id, nickname, grade, created_at').eq('grade', profile.grade));
  const atts = must(
    await supabase
      .from('attempts')
      .select('user_id, kst_date, status, score, reading_sec, passage:passages(char_count), owner:profiles!inner(grade)')
      .eq('owner.grade', profile.grade)
      .in('status', ['submitted', 'abandoned'])
      .gte('kst_date', from)
      .lte('kst_date', to),
  );

  return buildRanking({
    period,
    todayKst,
    grade: profile.grade,
    profiles: profs.map((p) => ({ id: p.id, nickname: p.nickname, grade: p.grade, signupKst: kstDate(new Date(p.created_at)) })),
    attempts: atts.map((a) => ({
      user_id: a.user_id,
      kst_date: a.kst_date,
      status: a.status,
      score: a.score == null ? null : Number(a.score),
      char_count: a.passage.char_count,
      reading_sec: a.reading_sec == null ? null : Number(a.reading_sec),
    })),
    viewerId: userId,
  });
}
