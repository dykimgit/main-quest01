// 목업 통계·순위 (M9). API_CONTRACT.md 7절 모양. 점수·순위는 여기(가짜 서버)가 계산하고 화면은 응답만 쓴다.
// 같은 레벨의 가짜 사용자(닉네임만)를 날짜 기반으로 만들어 순위 화면을 확인할 수 있게 한다.
import { PASSAGES } from './training.js';

const KEY = 'mock_train';
const QUOTA = 3;
const DAY = 86400e3;
const kstDate = (offset = 0) => new Date(Date.now() + 9 * 3600e3 - offset * DAY).toISOString().slice(0, 10);
const err = (status, code, message, details) => ({ status, body: { error: { code, message, ...(details ? { details } : {}) } } });
const r1 = (n) => Math.round(n * 10) / 10;

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
};
const charCount = (a) => PASSAGES.find((p) => p.id === a.passage_id)?.body.length ?? 0;
const speedOf = (a) => (charCount(a) / Math.max(a.reading_sec ?? 1, 1)) * 60;

// 오류 주입: 주소에 ?mockerror=401|404|409|500|network (끄기: ?mockerror=off). 통계·순위 API에만 적용된다.
function injected() {
  const q = new URLSearchParams(window.location.search).get('mockerror');
  if (q !== null) sessionStorage.setItem('mock_error', q);
  const v = sessionStorage.getItem('mock_error');
  if (v === 'network') return { status: 0, body: null };
  if (v === '401') return err(401, 'unauthorized', '로그인이 필요해요.');
  if (v === '404') return err(404, 'not_found', '찾을 수 없어요.');
  if (v === '409') return err(409, 'invalid_state', '지금은 할 수 없는 동작이에요.');
  if (v === '500') return err(500, 'server_error', '서버 오류');
  return null;
}

// ----- 가짜 사용자 (레벨별 12명). 날짜·닉네임으로 값이 정해져 새로고침해도 같다. -----
const NAMES = ['독서왕', '책벌레', '별빛', '구름', '새싹', '바다', '단풍', '하늘', '햇살', '달토끼', '파랑새', '소나무'];
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function fakeUsers(grade) {
  return NAMES.map((n, i) => ({ id: `fake-${grade}-${i}`, nickname: `${n}${grade}`, signupOffset: 30 }));
}
// offset일 전 기록: { sum, speeds[] } 또는 null
function fakeDay(u, offset) {
  const h = hash(`${u.id}:${kstDate(offset)}`);
  if (h % 5 === 0) return null;
  const n = 1 + (h % 3);
  return { sum: n * (40 + (h % 55)), speeds: Array.from({ length: n }, (_, k) => 300 + ((h >> (k + 1)) % 220)) };
}

function periodDays(period, myJoin) {
  const n = period === 'today' ? 1 : 7;
  const offsets = [];
  for (let o = n - 1; o >= 0; o--) offsets.push(o);
  return { n, offsets, countable: (signupOffset) => offsets.filter((o) => o <= signupOffset).length };
}

function ranking(uid, profile, period) {
  const grade = profile.grade;
  const joinOffset = Math.max(0, Math.round((Date.parse(kstDate(0)) - Date.parse(new Date(new Date(profile.created_at).getTime() + 9 * 3600e3).toISOString().slice(0, 10))) / DAY));
  const { offsets, countable } = periodDays(period);
  const entries = [];

  const mine = (load()[uid] ?? []).filter((a) => ['submitted', 'abandoned'].includes(a.status) && offsets.some((o) => kstDate(o) === a.kst_date));
  if (mine.length) {
    const sp = mine.filter((a) => a.status === 'submitted' && a.reading_sec != null).map(speedOf);
    entries.push({
      nickname: profile.nickname,
      is_me: true,
      avg_score: r1(mine.reduce((s, a) => s + (a.score ?? 0), 0) / (QUOTA * Math.max(1, countable(joinOffset)))),
      avg_speed_cpm: sp.length ? r1(sp.reduce((a, b) => a + b, 0) / sp.length) : null,
    });
  }
  for (const u of fakeUsers(grade)) {
    const days = offsets.map((o) => fakeDay(u, o)).filter(Boolean);
    if (!days.length) continue;
    const sp = days.flatMap((d) => d.speeds);
    entries.push({
      nickname: u.nickname,
      is_me: false,
      avg_score: r1(days.reduce((s, d) => s + d.sum, 0) / (QUOTA * countable(u.signupOffset))),
      avg_speed_cpm: r1(sp.reduce((a, b) => a + b, 0) / sp.length),
    });
  }
  // 평균 점수 → 평균 속도(둘 다 소수 첫째 자리 값). 같으면 공동 순위(1,2,2,4).
  entries.sort((a, b) => b.avg_score - a.avg_score || (b.avg_speed_cpm ?? -1) - (a.avg_speed_cpm ?? -1));
  const ranked = entries.map((e) => ({
    ...e,
    rank: 1 + entries.filter((x) => x.avg_score > e.avg_score || (x.avg_score === e.avg_score && (x.avg_speed_cpm ?? -1) > (e.avg_speed_cpm ?? -1))).length,
  }));
  const me = ranked.find((e) => e.is_me);
  return {
    period,
    grade,
    top: ranked.slice(0, 10).map(({ rank, nickname, avg_score, avg_speed_cpm, is_me }) => ({ rank, nickname, avg_score, avg_speed_cpm, is_me })),
    me: me ? { rank: me.rank, nickname: me.nickname, avg_score: me.avg_score, avg_speed_cpm: me.avg_speed_cpm } : null,
  };
}

function myStats(uid, days) {
  const done = (load()[uid] ?? []).filter((a) => ['submitted', 'abandoned'].includes(a.status));
  const by = (date) => done.filter((a) => a.kst_date === date);
  const daily = [];
  for (let o = days - 1; o >= 0; o--) {
    const date = kstDate(o);
    const list = by(date);
    const sp = list.filter((a) => a.status === 'submitted' && a.reading_sec != null).map(speedOf);
    daily.push({
      date,
      score: list.reduce((s, a) => s + (a.score ?? 0), 0),
      completed_count: list.length,
      avg_speed_cpm: sp.length ? r1(sp.reduce((a, b) => a + b, 0) / sp.length) : null,
    });
  }
  const inRange = done.filter((a) => a.status === 'submitted' && a.reading_sec != null && a.kst_date >= daily[0].date);
  const avg = inRange.length ? r1(inRange.map(speedOf).reduce((a, b) => a + b, 0) / inRange.length) : null;
  let o = by(kstDate(0)).length >= QUOTA ? 0 : 1;
  let streak = 0;
  while (by(kstDate(o)).length >= QUOTA) {
    streak++;
    o++;
  }
  return { days, daily, avg_reading_speed_cpm: avg, streak_days: streak };
}

export function handleStats(route, path, uid, profile) {
  if (route !== 'GET /stats/me' && route !== 'GET /ranking') return null;
  if (!profile) return err(404, 'profile_required', '닉네임과 레벨을 먼저 정해 주세요.');
  const bad = injected();
  if (bad) return bad;
  const q = new URLSearchParams(path.split('?')[1] ?? '');
  if (route === 'GET /stats/me') {
    const raw = q.get('days') ?? '7';
    const days = Number(raw);
    if (!/^\d+$/.test(raw) || days < 1 || days > 30) return err(400, 'invalid_input', 'days는 1~30이어야 해요.', ['days: 1~30']);
    return { status: 200, body: myStats(uid, days) };
  }
  const period = q.get('period');
  if (period !== 'today' && period !== 'week') return err(400, 'invalid_input', 'period는 today 또는 week여야 해요.', ['period: today 또는 week']);
  return { status: 200, body: ranking(uid, profile, period) };
}
