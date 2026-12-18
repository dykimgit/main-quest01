// 배포 환경 점수·레벨 점검 (4_FINAL_CHECKLIST.md A-07 점수 대조표, C-48 서버 시간 기준, C-13 다른 레벨 접근)
// 계정 A, B는 같은 레벨(중1 등), 오늘 훈련 0개. 계정 C(선택)는 **다른 레벨**. 각 계정의 오늘 한도(3개) 안에서 쓴다:
//   A: 3개(케이스 1~3), B: 2개(케이스 4~5), C: 1개. 점검 뒤 계정을 삭제한다.
// 정답표(ANSWER_KEY_FILE)는 정답 테이블에서 뽑은 {question_id: correct_index} JSON 파일이며 저장소에 넣지 않는다. 점검 뒤 지운다.
// 환경변수: API_BASE, SUPABASE_URL, SUPABASE_ANON_KEY(공개 키), EMAIL_A/PASSWORD_A, EMAIL_B/PASSWORD_B,
//           (선택) EMAIL_C/PASSWORD_C, ANSWER_KEY_FILE. 비밀번호·토큰·정답은 출력하지 않는다.
// 걸리는 시간: 제한 시간을 꽉 채우는 케이스 2개 때문에 1~5분.
import { readFileSync } from 'node:fs';

const BASE = (process.env.API_BASE || '').replace(/\/$/, '');
const need = ['API_BASE', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'EMAIL_A', 'PASSWORD_A', 'EMAIL_B', 'PASSWORD_B', 'ANSWER_KEY_FILE'];
const missing = need.filter((k) => !process.env[k]);
if (missing.length) { console.error(`환경변수가 필요합니다: ${missing.join(', ')}`); process.exit(2); }
const KEY = JSON.parse(readFileSync(process.env.ANSWER_KEY_FILE, 'utf8'));

let fails = 0;
const log = (ok, id, msg) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(email, password) {
  const r = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: process.env.SUPABASE_ANON_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(`로그인 실패 (${r.status} ${j.error_code || ''})`); return null; }
  return j.access_token;
}
async function call(method, path, token, body) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* 본문이 JSON이 아님 */ }
  return { status: r.status, json, text };
}

const TA = await login(process.env.EMAIL_A, process.env.PASSWORD_A);
const TB = await login(process.env.EMAIL_B, process.env.PASSWORD_B);
const TC = process.env.EMAIL_C ? await login(process.env.EMAIL_C, process.env.PASSWORD_C) : null;
if (!TA || !TB || TA === TB) { console.error('A, B 로그인에 실패했거나 같은 계정입니다.'); process.exit(2); }
await call('GET', '/me', TA); // 콜드 스타트 대비

const startedIds = { A: [], B: [], C: [] };
const passages = { A: [], B: [], C: [] };

/** 케이스 하나: 시작 → (대기) → 읽기 종료 → (재열람 n회) → 제출 → 점수 대조. */
async function runCase(who, token, c) {
  const tag = `${c.id}[${who}:${c.name}]`;
  const st = await call('POST', '/attempts', token, {});
  if (st.status !== 201) { log(false, tag, `훈련 시작 실패 ${st.status} ${st.json?.error?.code || ''}`); return; }
  const a = st.json.attempt; const L = a.time_limit_sec;
  startedIds[who].push(a.id); passages[who].push(a.passage?.id);
  // 읽기: fast는 제한 시간의 60% 이하(wait초) 뒤 종료, full은 제한 시간을 넘겨서 종료
  const waitSec = c.mode === 'full' ? L + 2 : (c.waitSec ?? 1);
  if (c.mode === 'fast' && waitSec > L * 0.6 - 2) { log(false, tag, `대기 ${waitSec}초가 제한 ${L}초의 60%에 가까워 케이스가 성립하지 않음`); return; }
  await sleep(waitSec * 1000);
  // C-48: 클라이언트가 읽은 시간·사유를 지어서 보내도 서버가 자기 시계로 정한다
  const fin = await call('POST', `/attempts/${a.id}/finish-reading`, token, c.forge ? { reading_sec: 1, finish_reason: 'early', remaining_sec: 999 } : {});
  if (fin.status !== 200) { log(false, tag, `finish-reading ${fin.status} ${fin.json?.error?.code || ''}`); return; }
  for (let i = 0; i < c.rereads; i++) {
    const rr = await call('POST', `/attempts/${a.id}/reread`, token, {});
    if (rr.status !== 200) { log(false, tag, `재열람 ${i + 1}회째 ${rr.status}`); return; }
    const f2 = await call('POST', `/attempts/${a.id}/finish-reading`, token, {});
    if (f2.status !== 200) { log(false, tag, `재열람 뒤 finish-reading ${f2.status}`); return; }
  }
  const q = await call('GET', `/attempts/${a.id}/questions`, token);
  const qs = q.json?.questions || [];
  if (q.status !== 200 || qs.length !== 3 || qs.some((x) => !(x.id in KEY))) { log(false, tag, `문제 조회 이상 (${q.status}, 정답표에 없는 문제 id 포함 가능)`); return; }
  const answers = qs.map((x, i) => ({ question_id: x.id, selected_index: i < c.correct ? KEY[x.id] : (KEY[x.id] + 1) % 4 }));
  const sub = await call('POST', `/attempts/${a.id}/submit`, token, { answers });
  if (sub.status !== 200) { log(false, tag, `제출 ${sub.status} ${sub.json?.error?.code || ''}`); return; }
  const r = sub.json.result;
  log(r.score === c.expect, 'A-07', `${tag} 기대 ${c.expect}점, 실제 ${r.score}점 (정답 ${r.correct_count}/3, 재열람 ${r.reread_count}, 읽기 ${r.reading_sec}초/${r.time_limit_sec}초, 사유 ${r.finish_reason}, 속도계수 ${r.speed_factor}, 만점기준 ${r.max_score})`);
  if (c.mode === 'full') log(r.finish_reason === 'timeout' && r.speed_factor === 0, 'A-04/A-07', `${tag} 시간 종료는 timeout, 속도계수 0`);
  if (c.forge) {
    const real = r.reading_sec;
    log(real >= waitSec - 1 && r.finish_reason === 'early' && r.max_score === 100, 'C-48', `${tag} 보낸 값(1초)이 아니라 서버 시계로 확정: 읽기 ${real}초 (실제 대기 ${waitSec}초)`);
  }
}

const meA = (await call('GET', '/me', TA)).json?.profile;

// ---- A-07 / C-48: 두 계정이 동시에 진행 ----
await Promise.all([
  (async () => {
    await runCase('A', TA, { id: '1', name: '3/3·재열람0·빠르게', correct: 3, rereads: 0, mode: 'fast', waitSec: 8, forge: true, expect: 100 });
    await runCase('A', TA, { id: '2', name: '3/3·재열람0·시간 꽉 채움', correct: 3, rereads: 0, mode: 'full', expect: 90 });
    await runCase('A', TA, { id: '3', name: '2/3·재열람1·시간 꽉 채움', correct: 2, rereads: 1, mode: 'full', expect: 48 });
  })(),
  (async () => {
    await runCase('B', TB, { id: '4', name: '0/3·재열람0·빠르게', correct: 0, rereads: 0, mode: 'fast', expect: 0 });
    await runCase('B', TB, { id: '5', name: '3/3·재열람4·빠르게', correct: 3, rereads: 4, mode: 'fast', expect: 20 });
  })(),
]);

// ---- 순위 규칙 (A-14 참고): A, B가 같은 레벨이면 서로 보인다 ----
{
  const r = await call('GET', '/ranking?period=today', TA);
  log(r.status === 200 && (r.json?.top || []).length >= 2, 'A-14', `같은 레벨 순위에 계정 2개 이상 표시 (${(r.json?.top || []).length}명, 평균 점수 순)`);
}

// ---- C-13: 다른 레벨 ----
if (TC) {
  const meC = (await call('GET', '/me', TC)).json?.profile;
  log(meC && meA && meC.grade !== meA.grade, 'C-13', `C의 레벨(${meC?.grade})이 A의 레벨(${meA?.grade})과 다름`);
  const ranks = await Promise.all(['today', 'week'].map((p) => call('GET', `/ranking?period=${p}`, TC)));
  const names = ranks.flatMap((r) => (r.json?.top || []).map((x) => x.nickname));
  log(ranks.every((r) => r.status === 200) && !names.includes(meA?.nickname), 'C-13', `C의 순위에 다른 레벨 사용자(A)가 보이지 않음 (표시된 ${names.length}명)`);
  const ids = [...startedIds.A, ...startedIds.B];
  for (const id of ids.slice(0, 2)) {
    const x = await call('GET', `/attempts/${id}/questions`, TC);
    const y = await call('POST', `/attempts/${id}/pause`, TC, {});
    log(x.status === 404 && y.status === 404, 'C-13/C-09', `C가 다른 레벨 사용자의 attempt에 접근 → ${x.status},${y.status}`);
  }
  const st = await call('POST', '/attempts', TC, {});
  if (st.status === 201) {
    startedIds.C.push(st.json.attempt.id); passages.C.push(st.json.attempt.passage?.id);
    const overlap = passages.C.some((p) => [...passages.A, ...passages.B].includes(p));
    log(!overlap, 'C-13', `C가 받은 지문이 A·B가 받은 지문과 겹치지 않음 (지문 id를 DB에서 레벨 대조 필요)`);
    await call('POST', `/attempts/${st.json.attempt.id}/abandon`, TC, {});
  } else log(false, 'C-13', `C의 훈련 시작 실패 ${st.status}`);
}

console.log('\n지문 id(레벨 대조용, 비밀 아님):');
for (const [who, list] of Object.entries(passages)) if (list.length) console.log(`  ${who}: ${list.join(', ')}`);
console.log(fails === 0 ? '\n모든 점검 통과' : `\n실패 ${fails}건`);
process.exit(fails === 0 ? 0 : 1);
