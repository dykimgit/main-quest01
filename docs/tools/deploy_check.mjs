// 배포 환경 API 점검 스크립트 (4_FINAL_CHECKLIST.md B-22~B-31, C-03·C-09~C-13·C-34·C-36·C-46·C-47·C-53·C-57·C-58 일부)
// 사용: 점검용 계정 2개(같은 레벨, 프로필 설정 완료, 오늘 훈련 0~1개)로 로그인해 얻은 액세스 토큰을
//       환경변수 TOKEN_A, TOKEN_B로 넘긴다. 토큰·비밀번호는 출력하지 않는다.
//   $env:API_BASE="https://reading-training-api.onrender.com/api"; $env:TOKEN_A="..."; $env:TOKEN_B="..."
//   node docs/tools/deploy_check.mjs
// 각 계정은 attempt를 1개만 만들고 끝에 포기(A) / 제출(B)한다. 점검 뒤 두 계정과 데이터를 삭제한다.
const BASE = (process.env.API_BASE || '').replace(/\/$/, '');
// 토큰을 직접 주거나(TOKEN_A/TOKEN_B), 이메일·비밀번호로 로그인해서 받는다(EMAIL_A·PASSWORD_A·EMAIL_B·PASSWORD_B,
// 그리고 SUPABASE_URL·SUPABASE_ANON_KEY(공개 키)). 로그인 요청은 이 PC에서 Supabase로 바로 가며 값은 출력하지 않는다.
async function login(email, password) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key || !email || !password) return null;
  const r = await fetch(`${url.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) console.error(`로그인 실패 (${r.status} ${j.error_code || j.error || ''})`);
  return j.access_token || null;
}
const TA = process.env.TOKEN_A || (await login(process.env.EMAIL_A, process.env.PASSWORD_A));
const TB = process.env.TOKEN_B || (await login(process.env.EMAIL_B, process.env.PASSWORD_B));
if (!BASE || !TA || !TB) { console.error('API_BASE와, TOKEN_A·TOKEN_B 또는 (EMAIL_x, PASSWORD_x, SUPABASE_URL, SUPABASE_ANON_KEY)가 필요합니다.'); process.exit(2); }
if (TA === TB) { console.error('TOKEN_A와 TOKEN_B가 같습니다. 서로 다른 계정의 토큰이어야 합니다.'); process.exit(2); }

let fails = 0;
const log = (ok, id, msg) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${msg}`); };
async function call(method, path, token, body, rawBody) {
  const headers = {};
  if (token !== null && token !== undefined) headers.Authorization = `Bearer ${token}`;
  let data;
  if (rawBody !== undefined) { headers['content-type'] = 'application/json'; data = rawBody; }
  else if (body !== undefined) { headers['content-type'] = 'application/json'; data = JSON.stringify(body); }
  const r = await fetch(BASE + path, { method, headers, body: data });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* 본문이 JSON이 아님 */ }
  return { status: r.status, text, json };
}
const code = (r) => r.json?.error?.code;
const UUID0 = '00000000-0000-4000-8000-000000000000';
// 형식은 맞지만 존재하지 않는 문제 id의 답안: 상태 검사(409)가 입력 검사보다 먼저인지 보기 위함
const FAKE_ANSWERS = { answers: [0, 1, 2].map((i) => ({ question_id: `00000000-0000-4000-8000-00000000000${i + 1}`, selected_index: 0 })) };
const LEAK = /stack|node_modules|\/opt\/render|postgres|supabase\.co|service_role|SQLSTATE|at \S+ \(/i;

// 0. 콜드 스타트 대비
await call('GET', '/health', null);

// ---- B-22 / C-03: 잘못된 토큰 ----
{
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const noneTok = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: UUID0, role: 'authenticated', exp: 4102444800 })}.`;
  const tampered = TA.slice(0, -4) + (TA.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  const cases = { 'alg:none': noneTok, '서명 변조': tampered, '형식 오류': 'abc.def.ghi', '빈 토큰': '' };
  for (const [name, tok] of Object.entries(cases)) {
    const r = await call('GET', '/me', tok);
    log(r.status === 401 && !LEAK.test(r.text), 'B-22/C-03', `${name} → ${r.status}, 내부 정보 없음`);
  }
}

// ---- 내 정보 ----
const meA = await call('GET', '/me', TA);
const meB = await call('GET', '/me', TB);
log(meA.status === 200 && meB.status === 200, 'SETUP', `두 토큰 모두 유효 (/me ${meA.status}, ${meB.status})`);
if (meA.status !== 200 || meB.status !== 200) {
  // 진단: 토큰 값은 출력하지 않고 모양과 공개 클레임(만료·발급자)만 보여 준다.
  for (const [name, tok] of [['TOKEN_A', TA], ['TOKEN_B', TB]]) {
    const parts = tok.split('.');
    let info = `길이 ${tok.length}, 조각 ${parts.length}, 앞뒤 공백 ${tok !== tok.trim() ? '있음' : '없음'}`;
    try {
      const c = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      const left = c.exp ? Math.round(c.exp - Date.now() / 1000) : null;
      info += `, role=${c.role}, 발급자 호스트=${c.iss ? new URL(c.iss).host : '?'}, 만료까지 ${left}초`;
    } catch { info += ', 페이로드를 해석할 수 없음(JWT 형식이 아님)'; }
    console.log(`  ${name}: ${info}`);
  }
  console.log(`  /me 응답: A ${meA.status} ${code(meA) || ''}, B ${meB.status} ${code(meB) || ''}`);
  console.log('토큰이 유효하지 않아 중단합니다. (만료 1시간, 계정 다시 로그인 후 복사)');
  process.exit(1);
}
const gradeA = JSON.stringify(meA.json);

// ---- C-12 / C-11: 프로필 재설정·mass assignment ----
{
  const r = await call('POST', '/me/profile', TA, { nickname: 'hack1', grade: 3 });
  const after = await call('GET', '/me', TA);
  log(r.status >= 400 && r.status < 500 && JSON.stringify(after.json) === gradeA, 'C-12', `프로필 재설정 거부 (${r.status}), 값 불변`);
}

// ---- A: attempt 시작 (mass assignment 포함) ----
let start = await call('POST', '/attempts', TA, { user_id: UUID0, grade: 3, score: 100, status: 'submitted', reread_count: 3, paused: true });
if (start.status === 400) { log(true, 'C-11', '알 수 없는 필드를 가진 시작 요청 거부 (400)'); start = await call('POST', '/attempts', TA, {}); }
else if (start.status === 201) {
  const a = start.json.attempt;
  log(a.status === 'reading' && a.reread_count === 0 && a.paused === false && a.pause_count === 0, 'C-11/C-50', '끼워 넣은 user_id·score·status·reread_count 무시');
}
if (start.status !== 201) { log(false, 'SETUP', `A의 훈련 시작 실패 (${start.status} ${code(start)})`); process.exit(1); }
const idA = start.json.attempt.id;

// ---- B-29: 읽기 중 순서 위반 ----
{
  const q = await call('GET', `/attempts/${idA}/questions`, TA);
  log(q.status === 409 && !/"prompt"|"choices"/.test(q.text), 'B-29/B-15', `읽기 중 문제 조회 거부 (${q.status}), 문제 비노출`);
  const s = await call('POST', `/attempts/${idA}/submit`, TA, { answers: [] });
  log(s.status === 400 || s.status === 409, 'B-29', `읽기 중 제출 거부 (${s.status})`);
  const rr = await call('POST', `/attempts/${idA}/reread`, TA, {});
  log(rr.status === 409, 'B-29', `읽기 중 재열람 거부 (${rr.status})`);
}

// ---- B-31 / C-57 / C-58: 일시 중지 ----
{
  const p = await call('POST', `/attempts/${idA}/pause`, TA, {});
  log(p.status === 200 && !/"body"/.test(p.text), 'B-31/C-57', `pause 200, 응답에 지문 본문 없음 (${p.status})`);
  const today = await call('GET', '/today', TA);
  log(today.status === 200 && !/"body"|"choices"|"prompt"/.test(today.text), 'C-57', '중지 중 /today에 지문·문제 없음');
  for (const [m, path, body] of [['GET', 'questions'], ['POST', 'reread', {}], ['POST', 'finish-reading', {}], ['POST', 'submit', FAKE_ANSWERS]]) {
    const r = await call(m, `/attempts/${idA}/${path}`, TA, body);
    log(r.status === 409 && !/"body"|"choices"|"prompt"/.test(r.text), 'B-31', `중지 중 ${path} → ${r.status}${code(r) ? ' ' + code(r) : ''}`);
  }
  const p2 = await call('POST', `/attempts/${idA}/pause`, TA, {});
  log(p2.status === 409, 'B-31', `이미 중지 중인데 또 pause → ${p2.status}`);
  const [r1, r2] = await Promise.all([call('POST', `/attempts/${idA}/resume`, TA, {}), call('POST', `/attempts/${idA}/resume`, TA, {})]);
  log([r1.status, r2.status].sort().join() === '200,409', 'B-31', `resume 동시 2회 → ${r1.status},${r2.status} (한 번만 반영)`);
  const r3 = await call('POST', `/attempts/${idA}/resume`, TA, {});
  log(r3.status === 409, 'B-31', `중지 중이 아닌데 resume → ${r3.status}`);
  // C-58: 수십 번 반복해도 남은 시간이 늘지 않는다
  const before = (await call('GET', '/today', TA)).json;
  let maxRem = Infinity;
  for (let i = 0; i < 20; i++) { await call('POST', `/attempts/${idA}/pause`, TA, {}); const r = await call('POST', `/attempts/${idA}/resume`, TA, {}); const rem = r.json?.attempt?.remaining_sec; if (typeof rem === 'number') { if (rem > maxRem) maxRem = -1; else maxRem = rem; } }
  log(maxRem !== -1 && Number.isFinite(maxRem), 'C-58', `pause/resume 20회 반복 중 남은 시간이 늘지 않음 (마지막 ${maxRem}초)`);
  void before;
}

// ---- IDOR 준비: B가 A의 attempt에 접근 (C-09) ----
{
  const eps = [['GET', 'questions'], ['POST', 'finish-reading', {}], ['POST', 'reread', {}], ['POST', 'submit', { answers: [] }], ['POST', 'abandon', {}], ['POST', 'pause', {}], ['POST', 'resume', {}]];
  for (const [m, path, body] of eps) {
    const r = await call(m, `/attempts/${idA}/${path}`, TB, body);
    log(r.status === 404, 'C-09', `B가 A의 attempt ${path} → ${r.status}`);
  }
  // B-24 / C-36
  for (const [m, path, body] of [['GET', 'questions'], ['POST', 'finish-reading', {}], ['POST', 'reread', {}], ['POST', 'submit', { answers: [] }], ['POST', 'abandon', {}], ['POST', 'pause', {}], ['POST', 'resume', {}]]) {
    const r = await call(m, `/attempts/${UUID0}/${path}`, TA, body);
    log(r.status === 404, 'B-24', `없는 id ${path} → ${r.status}`);
  }
  for (const bad of ['abc', '1;drop', '%27%20OR%201%3D1--']) {
    const r = await call('GET', `/attempts/${bad}/questions`, TA);
    // SQL 인젝션 모양의 경로는 앞단(Cloudflare)이 403 차단 페이지로 막기도 한다. 앱 응답이 아니므로 내부 정보 노출은 없다.
    const edgeBlock = r.status === 403 && /cloudflare|Blocked/i.test(r.text);
    log(((r.status === 400 || r.status === 404) && !LEAK.test(r.text)) || edgeBlock, 'C-36', `/attempts/${decodeURIComponent(bad)}/questions → ${r.status}${edgeBlock ? ' (엣지 차단)' : ''}`);
  }
}

// ---- 읽기 종료 → 문제 (A) : C-46, B-28 ----
{
  const f = await call('POST', `/attempts/${idA}/finish-reading`, TA, {});
  log(f.status === 200, 'SETUP', `A finish-reading ${f.status}`);
  const q = await call('GET', `/attempts/${idA}/questions`, TA);
  const qs = q.json?.questions || [];
  log(q.status === 200 && qs.length === 3 && !/correct_index|explanation|"answer"/.test(q.text), 'C-46', '제출 전 문제 응답에 정답·해설 없음');
  const ids = qs.map((x) => x.id);
  const mk = (arr) => ({ answers: arr });
  const bads = {
    '선택지 -1': mk(ids.map((id, i) => ({ question_id: id, selected_index: i === 0 ? -1 : 0 }))),
    '선택지 4': mk(ids.map((id, i) => ({ question_id: id, selected_index: i === 0 ? 4 : 0 }))),
    '선택지 99': mk(ids.map((id, i) => ({ question_id: id, selected_index: i === 0 ? 99 : 0 }))),
    '답 누락': mk(ids.slice(0, 2).map((id) => ({ question_id: id, selected_index: 0 }))),
    '문제 id 중복': mk([{ question_id: ids[0], selected_index: 0 }, { question_id: ids[0], selected_index: 0 }, { question_id: ids[1], selected_index: 0 }]),
    '다른 문제 id': mk(ids.map((id, i) => ({ question_id: i === 0 ? UUID0 : id, selected_index: 0 }))),
    '문자열 선택지': mk(ids.map((id) => ({ question_id: id, selected_index: '0' }))),
  };
  for (const [name, body] of Object.entries(bads)) {
    const r = await call('POST', `/attempts/${idA}/submit`, TA, body);
    log(r.status === 400 && !LEAK.test(r.text), 'B-28', `${name} → ${r.status}`);
  }
  for (const [name, body, raw] of [['본문 없음', undefined, undefined], ['깨진 JSON', undefined, '{bad'], ['배열', [1, 2], undefined]]) {
    const r = await call('POST', `/attempts/${idA}/submit`, TA, body, raw);
    log(r.status === 400 && !LEAK.test(r.text), 'B-23', `submit ${name} → ${r.status}`);
  }
  // 풀이 중 일시 중지 (A-21, C-57)
  const p = await call('POST', `/attempts/${idA}/pause`, TA, {});
  const qp = await call('GET', `/attempts/${idA}/questions`, TA);
  log(p.status === 200 && qp.status === 409 && !/"prompt"|"choices"/.test(qp.text), 'C-57', `풀이 중 중지: 문제 조회 ${qp.status}, 문제 비노출`);
  await call('POST', `/attempts/${idA}/resume`, TA, {});
  // B-30: 재열람 동시 6회 → 4회 이하
  const rr = await Promise.all(Array.from({ length: 6 }, () => call('POST', `/attempts/${idA}/reread`, TA, {})));
  const ok = rr.filter((r) => r.status === 200).length;
  log(ok <= 4 && ok >= 1, 'B-30', `재열람 동시 6회 중 성공 ${ok}회 (≤4)`);
  // 재열람 후 읽기 상태 → 다시 종료하고 한도 확인
  let more = 0;
  for (let i = 0; i < 6; i++) { await call('POST', `/attempts/${idA}/finish-reading`, TA, {}); const r = await call('POST', `/attempts/${idA}/reread`, TA, {}); if (r.status === 200) more++; }
  log(ok + more <= 4, 'A-06/B-29', `재열람 누적 성공 ${ok + more}회 (상한 4회)`);
}

// ---- B: 동시 시작 (B-30), 제출, 제출 후 순서 위반 ----
{
  const sr = await Promise.all([call('POST', '/attempts', TB, {}), call('POST', '/attempts', TB, {})]);
  const created = sr.filter((r) => r.status === 201);
  log(created.length === 1, 'B-30/B-20', `훈련 시작 동시 2회 → ${sr.map((r) => r.status).join(',')} (1개만 생성)`);
  const idB = created[0]?.json?.attempt?.id;
  if (idB) {
    await call('POST', `/attempts/${idB}/finish-reading`, TB, {});
    const q = await call('GET', `/attempts/${idB}/questions`, TB);
    const ids = (q.json?.questions || []).map((x) => x.id);
    const body = { answers: ids.map((id) => ({ question_id: id, selected_index: 0 })) };
    const [s1, s2] = await Promise.all([call('POST', `/attempts/${idB}/submit`, TB, body), call('POST', `/attempts/${idB}/submit`, TB, body)]);
    log([s1.status, s2.status].sort().join() === '200,409', 'B-30/C-51', `제출 동시 2회 → ${s1.status},${s2.status} (1번만 채점)`);
    const sub = s1.status === 200 ? s1 : s2;
    log(/correct_index/.test(sub.text) && /explanation/.test(sub.text), 'A-03', '제출 후에는 정답·해설이 응답에 있음');
    for (const [m, path, b] of [['POST', 'reread', {}], ['POST', 'abandon', {}], ['POST', 'pause', {}], ['POST', 'finish-reading', {}], ['GET', 'questions']]) {
      const r = await call(m, `/attempts/${idB}/${path}`, TB, b);
      log(r.status === 409, 'B-29/B-31', `제출 후 ${path} → ${r.status}`);
    }
    const idor = await call('GET', `/attempts/${idB}/questions`, TA);
    log(idor.status === 404, 'C-09', `A가 B의 attempt 조회 → ${idor.status}`);
  }
}

// ---- 통계·순위 응답 (C-10, C-47, C-53, B-26) ----
{
  const st = await call('GET', '/stats/me', TA);
  log(st.status === 200 && !/"body"|"email"|user_id/.test(st.text), 'C-47/C-10', '/stats/me에 지문 본문·이메일·user_id 없음');
  for (const period of ['today', 'week']) {
    const r = await call('GET', `/ranking?period=${period}`, TA);
    log(r.status === 200 && !/"email"|user_id|"id"|"body"/.test(r.text), 'C-10/C-53', `/ranking?period=${period}: 닉네임·점수·등수만`);
  }
  for (const q of ['?period=abc', '?period=', '']) {
    const r = await call('GET', `/ranking${q}`, TA);
    log(r.status === 400 && !LEAK.test(r.text), 'B-26', `/ranking${q || '(없음)'} → ${r.status}`);
  }
}

// ---- 입력 크기·형식 (B-07, B-27, C-35) ----
{
  const big = await call('POST', '/me/profile', TA, undefined, JSON.stringify({ nickname: 'a'.repeat(300000), grade: 1 }));
  log(big.status === 400 || big.status === 413, 'B-27', `30만 자 본문 → ${big.status}`);
  const long = await call('POST', '/me/profile', TA, { nickname: 'a'.repeat(10000), grade: 1 });
  log(long.status >= 400 && long.status < 500 && !LEAK.test(long.text), 'B-07', `닉네임 1만 자 → ${long.status}`);
  const types = await call('POST', '/me/profile', TA, { nickname: 123, grade: 'x' });
  log(types.status >= 400 && types.status < 500, 'B-23', `타입 틀림 → ${types.status}`);
  const meth = await call('DELETE', `/attempts/${idA}`, TA);
  log([404, 405].includes(meth.status) && !LEAK.test(meth.text), 'B-25', `지원하지 않는 메서드 → ${meth.status}`);
  const unk = await call('GET', '/no-such-route', TA);
  log(unk.status === 404 && !LEAK.test(unk.text), 'B-25', `없는 경로 → ${unk.status}`);
}

// ---- 마무리: A의 attempt 포기 (A-10, B-29) ----
{
  await call('POST', `/attempts/${idA}/finish-reading`, TA, {});
  const ab = await call('POST', `/attempts/${idA}/abandon`, TA, {});
  log(ab.status === 200, 'A-10', `A 포기 → ${ab.status}`);
  const again = await call('POST', `/attempts/${idA}/abandon`, TA, {});
  const sub = await call('POST', `/attempts/${idA}/submit`, TA, { answers: [] });
  log(again.status === 409 && (sub.status === 409 || sub.status === 400), 'B-29', `포기 후 재포기 ${again.status}, 제출 ${sub.status}`);
}

console.log(fails === 0 ? '\n모든 점검 통과' : `\n실패 ${fails}건`);
process.exit(fails === 0 ? 0 : 1);
