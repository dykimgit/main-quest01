// 훈련 attempt 서비스 (M4) — 서버가 시간·점수·상태를 결정한다.
// 시계는 `now`(Date)를 인자로 받는다. 상태 전이는 모두 DB 조건부 갱신(where ...)으로 한 번만 반영한다.
import { z } from 'zod';
import { Errors } from '../errors.js';
import { parseInput } from '../validate.js';
import { computeScore, readingSpeedCpm, MAX_REREAD } from '../scoring.js';
import { kstDate } from '../kst.js';

export const QUOTA = 3;
const IN_PROGRESS = ['reading', 'answering'];
const ATTEMPT_COLS = '*, passage:passages(id, title, body, char_count, time_limit_sec, grade)';

/** supabase 결과를 확인한다. DB 오류는 로그에 코드만 남기고 500으로 숨긴다. */
function must({ data, error }) {
  if (error) {
    console.error('[db_error]', error.code);
    throw Errors.server();
  }
  return data;
}

/** 현재 읽기 구간의 활성 읽기 시간(초). 일시 중지 중에는 늘지 않는다. */
export function activeSec(a, now) {
  const used = Number(a.read_window_used_sec);
  if (a.paused_at) return used;
  return used + Math.max(0, (now.getTime() - Date.parse(a.read_window_started_at)) / 1000);
}

/** 계약 0.3절 attempt 객체. 지문은 읽는 중이고 일시 중지가 아닐 때만 포함한다. */
function view(a, now, { withPassage = false } = {}) {
  const L = a.passage.time_limit_sec;
  const reading = a.status === 'reading';
  const paused = a.paused_at != null;
  const out = {
    id: a.id,
    status: a.status,
    paused,
    reread_count: a.reread_count,
    pause_count: a.pause_count,
    remaining_sec: reading ? Math.max(0, Math.floor(L - activeSec(a, now))) : null,
    reading_phase: reading ? (a.reading_sec == null ? 'first' : 'reread') : null,
    time_limit_sec: L,
  };
  if (withPassage && reading && !paused) {
    const p = a.passage;
    out.passage = { id: p.id, title: p.title, body: p.body, char_count: p.char_count, time_limit_sec: p.time_limit_sec };
  }
  return out;
}

async function loadAttempt(supabase, id, userId) {
  const a = must(await supabase.from('attempts').select(ATTEMPT_COLS).eq('id', id).eq('user_id', userId).maybeSingle());
  if (!a) throw Errors.notFound(); // 없거나 내 것이 아님 — 구분하지 않는다
  return a;
}

/** 한국시간 자정이 지난 미완료 attempt는 포기(0점) 처리한다 (D9). 일시 중지 중이어도 같다. */
export async function sweepStale(supabase, userId, now) {
  must(
    await supabase
      .from('attempts')
      .update({ status: 'abandoned', score: 0, finished_at: now.toISOString() })
      .eq('user_id', userId)
      .in('status', IN_PROGRESS)
      .lt('kst_date', kstDate(now)),
  );
}

/** 읽기 시간이 이미 0이면 읽기를 종료 처리하고 answering으로 넘긴다. 갱신된 행을 돌려준다. */
async function autoFinishIfExpired(supabase, a, userId, now) {
  if (a.status !== 'reading' || a.paused_at) return a;
  const L = a.passage.time_limit_sec;
  if (activeSec(a, now) < L) return a;
  const patch = { status: 'answering' };
  if (a.reading_sec == null) {
    patch.reading_sec = L;
    patch.finish_reason = 'timeout';
  }
  must(await supabase.from('attempts').update(patch).eq('id', a.id).eq('status', 'reading').is('paused_at', null));
  return loadAttempt(supabase, a.id, userId);
}

const finished = (a) => !IN_PROGRESS.includes(a.status);

/** 요청한 status(reading/answering)에서만 허용되는 동작의 사전 검사. */
function assertState(a, status) {
  if (finished(a)) throw Errors.invalidState('이미 끝난 훈련이에요.');
  if (a.paused_at) throw Errors.attemptPaused();
  if (a.status !== status) throw Errors.invalidState();
}

/** 조건부 갱신이 한 건도 바뀌지 않았을 때: 현재 상태를 다시 읽어 알맞은 409를 던진다. */
async function failAfterRace(supabase, id, userId, status) {
  const a = await loadAttempt(supabase, id, userId);
  assertState(a, status);
  throw Errors.invalidState();
}

export async function todaySummary(supabase, userId, now) {
  const rows = must(
    await supabase
      .from('attempts')
      .select('score')
      .eq('user_id', userId)
      .eq('kst_date', kstDate(now))
      .in('status', ['submitted', 'abandoned']),
  );
  const completed = rows.length;
  return {
    completed_count: completed,
    quota: QUOTA,
    quota_done: completed >= QUOTA,
    today_score: rows.reduce((s, r) => s + Number(r.score ?? 0), 0),
  };
}

async function unassignedPassageIds(supabase, grade, userId) {
  const all = must(await supabase.from('passages').select('id').eq('grade', grade)).map((p) => p.id);
  const used = new Set(must(await supabase.from('attempts').select('passage_id').eq('user_id', userId)).map((r) => r.passage_id));
  return all.filter((id) => !used.has(id));
}

export async function getToday(supabase, profile, userId, now) {
  await sweepStale(supabase, userId, now);
  const summary = await todaySummary(supabase, userId, now);
  let row = must(
    await supabase.from('attempts').select(ATTEMPT_COLS).eq('user_id', userId).in('status', IN_PROGRESS).limit(1).maybeSingle(),
  );
  if (row) row = await autoFinishIfExpired(supabase, row, userId, now);
  const left = (await unassignedPassageIds(supabase, profile.grade, userId)).length > 0;
  return {
    date: kstDate(now),
    completed_count: summary.completed_count,
    quota: QUOTA,
    quota_done: summary.quota_done,
    passages_left: left,
    today_score: summary.today_score,
    attempt: row ? view(row, now, { withPassage: true }) : null,
  };
}

export async function startAttempt(supabase, profile, userId, now, random = Math.random) {
  await sweepStale(supabase, userId, now);
  const open = must(await supabase.from('attempts').select('id').eq('user_id', userId).in('status', IN_PROGRESS).limit(1));
  if (open.length) throw Errors.attemptInProgress();
  const summary = await todaySummary(supabase, userId, now);
  if (summary.quota_done) throw Errors.quotaDone();
  const ids = await unassignedPassageIds(supabase, profile.grade, userId);
  if (!ids.length) throw Errors.noPassagesLeft();
  const passageId = ids[Math.floor(random() * ids.length)];

  const { data, error } = await supabase
    .from('attempts')
    .insert({
      user_id: userId,
      passage_id: passageId,
      kst_date: kstDate(now),
      status: 'reading',
      read_window_started_at: now.toISOString(),
      read_window_used_sec: 0,
    })
    .select(ATTEMPT_COLS)
    .single();
  if (error?.code === '23505') throw Errors.attemptInProgress(); // 같은 지문을 동시에 배정받은 요청
  const mine = must({ data, error });

  // 동시 요청으로 진행 중 attempt가 둘 생겼다면 가장 먼저 만든 것만 남긴다.
  const open2 = must(
    await supabase.from('attempts').select('id').eq('user_id', userId).in('status', IN_PROGRESS).order('created_at').order('id'),
  );
  if (open2.length > 1 && open2[0].id !== mine.id) {
    must(await supabase.from('attempts').delete().eq('id', mine.id).in('status', IN_PROGRESS));
    throw Errors.attemptInProgress();
  }
  return view(mine, now, { withPassage: true });
}

export async function finishReading(supabase, userId, id, now) {
  const a = await loadAttempt(supabase, id, userId);
  assertState(a, 'reading');
  const L = a.passage.time_limit_sec;
  const patch = { status: 'answering' };
  let reason = a.finish_reason;
  let q = supabase.from('attempts').update(patch).eq('id', id).eq('user_id', userId).eq('status', 'reading').is('paused_at', null);
  if (a.reading_sec == null) {
    // 처음 읽기: 읽은 시간 = min(활성 읽기 시간, L). 늦게 도착한 요청도 L로 잘려 유예가 자연히 적용된다.
    const active = activeSec(a, now);
    reason = active >= L ? 'timeout' : 'early';
    patch.reading_sec = Math.min(active, L);
    patch.finish_reason = reason;
    q = q.is('reading_sec', null);
  } // 재열람 구간의 종료는 reading_sec·finish_reason을 바꾸지 않는다
  const upd = must(await q.select('id'));
  if (!upd.length) await failAfterRace(supabase, id, userId, 'reading');
  return { attempt: view({ ...a, status: 'answering' }, now), finish_reason: reason };
}

export async function getQuestions(supabase, userId, id, now) {
  const a = await loadAttempt(supabase, id, userId);
  assertState(a, 'answering');
  const questions = must(
    await supabase.from('questions').select('id, seq, type, prompt, choices').eq('passage_id', a.passage_id).order('seq'),
  );
  return { attempt: view(a, now), questions };
}

export async function reread(supabase, userId, id, now) {
  const a = await loadAttempt(supabase, id, userId);
  assertState(a, 'answering');
  if (a.reread_count >= MAX_REREAD) throw Errors.rereadLimit();
  const upd = must(
    await supabase
      .from('attempts')
      .update({
        status: 'reading',
        reread_count: a.reread_count + 1,
        read_window_used_sec: 0,
        read_window_started_at: now.toISOString(),
      })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('status', 'answering')
      .eq('reread_count', a.reread_count)
      .is('paused_at', null)
      .select(ATTEMPT_COLS),
  );
  if (!upd.length) await failAfterRace(supabase, id, userId, 'answering');
  return { attempt: view(upd[0], now, { withPassage: true }) };
}

export const submitSchema = z.object({
  answers: z
    .array(
      z.object({
        question_id: z.string({ message: '문제 id가 필요해요.' }).uuid('문제 id 형식이 올바르지 않아요.'),
        selected_index: z.number({ message: '0~3 중 하나여야 해요.' }).int('0~3 중 하나여야 해요.').min(0, '0~3 중 하나여야 해요.').max(3, '0~3 중 하나여야 해요.'),
      }),
      { message: '3문제의 답이 필요해요.' },
    )
    .length(3, '3문제의 답이 모두 필요해요.'),
});

export async function submit(supabase, userId, id, body, now) {
  const a = await loadAttempt(supabase, id, userId); // 소유권 확인(404)이 입력 검증(400)보다 먼저
  const input = parseInput(submitSchema, body);
  assertState(a, 'answering');

  const qs = must(await supabase.from('questions').select('id').eq('passage_id', a.passage_id));
  const qIds = new Set(qs.map((q) => q.id));
  const given = new Set(input.answers.map((x) => x.question_id));
  if (given.size !== input.answers.length || given.size !== qIds.size || [...given].some((q) => !qIds.has(q))) {
    throw Errors.invalidInput('입력값을 확인해 주세요.', ['answers: 이 훈련의 문제에 한 번씩 모두 답해 주세요.']);
  }
  const key = new Map(
    must(await supabase.from('question_answers').select('question_id, correct_index, explanation').in('question_id', [...qIds])).map((r) => [
      r.question_id,
      r,
    ]),
  );
  const graded = input.answers.map((x) => {
    const k = key.get(x.question_id);
    return {
      question_id: x.question_id,
      selected_index: x.selected_index,
      correct_index: k.correct_index,
      is_correct: x.selected_index === k.correct_index,
      explanation: k.explanation,
    };
  });
  const correct = graded.filter((g) => g.is_correct).length;
  const L = a.passage.time_limit_sec;
  const readingSec = Number(a.reading_sec);
  const sc = computeScore({ limitSec: L, readingSec, rereadCount: a.reread_count, correctCount: correct, questionCount: graded.length });

  // 답을 먼저 넣는다: (attempt_id, question_id) 기본키 덕분에 동시 중복 제출은 한쪽만 성공한다.
  const ins = await supabase.from('attempt_answers').insert(
    graded.map((g) => ({ attempt_id: id, question_id: g.question_id, selected_index: g.selected_index, is_correct: g.is_correct })),
  );
  if (ins.error?.code === '23505') throw Errors.invalidState('이미 끝난 훈련이에요.');
  must(ins);

  const upd = must(
    await supabase
      .from('attempts')
      .update({ status: 'submitted', correct_count: correct, score: sc.score, finished_at: now.toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('status', 'answering')
      .is('paused_at', null)
      .select('id'),
  );
  if (!upd.length) {
    must(await supabase.from('attempt_answers').delete().eq('attempt_id', id)); // 상태가 바뀌었으므로 되돌린다
    await failAfterRace(supabase, id, userId, 'answering');
  }

  return {
    result: {
      attempt_id: id,
      status: 'submitted',
      correct_count: correct,
      total_count: graded.length,
      reread_count: a.reread_count,
      reading_sec: Math.round(readingSec),
      finish_reason: a.finish_reason,
      time_limit_sec: L,
      max_score: sc.maxScore,
      speed_factor: sc.speedFactor,
      score: sc.score,
      reading_speed_cpm: Math.round(readingSpeedCpm(a.passage.char_count, readingSec)),
      answers: graded,
    },
    today: await todaySummary(supabase, userId, now),
  };
}

export async function abandon(supabase, userId, id, now) {
  const a = await loadAttempt(supabase, id, userId);
  if (finished(a)) throw Errors.invalidState('이미 끝난 훈련이에요.');
  const upd = must(
    await supabase
      .from('attempts')
      .update({ status: 'abandoned', score: 0, finished_at: now.toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .in('status', IN_PROGRESS)
      .select('id'),
  );
  if (!upd.length) throw Errors.invalidState('이미 끝난 훈련이에요.');
  return { result: { attempt_id: id, status: 'abandoned', score: 0 }, today: await todaySummary(supabase, userId, now) };
}

export async function pause(supabase, userId, id, now) {
  let a = await loadAttempt(supabase, id, userId);
  a = await autoFinishIfExpired(supabase, a, userId, now);
  if (finished(a)) throw Errors.invalidState('이미 끝난 훈련이에요.');
  if (a.paused_at) throw Errors.alreadyPaused();
  const L = a.passage.time_limit_sec;
  const patch = { paused_at: now.toISOString(), pause_count: a.pause_count + 1 };
  if (a.status === 'reading') patch.read_window_used_sec = Math.min(activeSec(a, now), L);
  // 조건부 갱신: 아직 일시 중지 중이 아니고, 읽기 구간이 그대로일 때만 (연타·동시 호출은 한 번만 반영)
  const upd = must(
    await supabase
      .from('attempts')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .in('status', IN_PROGRESS)
      .is('paused_at', null)
      .eq('status', a.status)
      .eq('pause_count', a.pause_count)
      .select(ATTEMPT_COLS),
  );
  if (!upd.length) {
    const cur = await loadAttempt(supabase, id, userId);
    if (finished(cur)) throw Errors.invalidState('이미 끝난 훈련이에요.');
    throw cur.paused_at ? Errors.alreadyPaused() : Errors.invalidState();
  }
  return { attempt: view(upd[0], now) }; // 지문·문제 없음
}

export async function resume(supabase, userId, id, now) {
  const a = await loadAttempt(supabase, id, userId);
  if (finished(a)) throw Errors.invalidState('이미 끝난 훈련이에요.');
  if (!a.paused_at) throw Errors.notPaused();
  const upd = must(
    await supabase
      .from('attempts')
      .update({ paused_at: null, read_window_started_at: now.toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .in('status', IN_PROGRESS)
      .not('paused_at', 'is', null)
      .select(ATTEMPT_COLS),
  );
  if (!upd.length) {
    const cur = await loadAttempt(supabase, id, userId);
    if (finished(cur)) throw Errors.invalidState('이미 끝난 훈련이에요.');
    throw Errors.notPaused();
  }
  return { attempt: view(upd[0], now, { withPassage: true }) };
}
