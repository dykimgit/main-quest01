// M5 테스트 공용 장치 — 시드에 의존하지 않는다. (이 파일 자체에는 테스트가 없다)
// harness(): 서버 기동, 사용자·지문 생성, 호출 도우미, 정리. 시계는 setNow(ms)로 제어한다.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export function harness(prefix, startMs) {
  const config = loadConfig();
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(config.supabaseUrl, config.serviceRoleKey, opts);
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const anon = createClient(config.supabaseUrl, anonKey, opts);
  const RUN = Date.now().toString(36);
  const userIds = [];
  const passageIds = [];
  let seq = 0;
  let nowMs = startMs;
  let server;
  const h = { admin, anon, anonKey, config, RUN, userIds, passageIds, base: '' };

  h.setNow = (ms) => { nowMs = ms; };
  h.getNow = () => nowMs;

  h.start = () => {
    server = createApp({ config, supabase: admin, now: () => new Date(nowMs) }).listen(0);
    h.base = `http://127.0.0.1:${server.address().port}`;
  };

  h.stop = async () => {
    server?.close();
    for (const id of userIds) await admin.auth.admin.deleteUser(id); // 프로필·attempt·답 cascade
    if (passageIds.length) {
      // 다른 테스트 파일의 "막기용" attempt 가 이 지문을 참조할 수 있어(FK), 먼저 그 행을 지운다.
      await admin.from('attempts').delete().in('passage_id', passageIds);
      await admin.from('passages').delete().in('id', passageIds); // 문제·정답 cascade
    }
  };

  /** 지문 1개 + 문제 3개(정답은 모두 0번). */
  h.mkPassage = async ({ limit = 60, grade = 1, chars = 120 } = {}) => {
    const { data: p, error } = await admin
      .from('passages')
      .insert({ title: `${prefix}-${RUN}-${++seq}`, body: `꿀벌은 춤으로 소통한다 ${prefix}${seq}. `.repeat(5), grade, char_count: chars, time_limit_sec: limit })
      .select('id')
      .single();
    assert.ifError(error);
    passageIds.push(p.id);
    const qs = [1, 2, 3].map((n) => ({ passage_id: p.id, seq: n, prompt: `문제 ${n} ${prefix}${seq}`, choices: ['가', '나', '다', '라'] }));
    const { data: q, error: e2 } = await admin.from('questions').insert(qs).select('id, seq');
    assert.ifError(e2);
    const { error: e3 } = await admin.from('question_answers').insert(q.map((x) => ({ question_id: x.id, correct_index: 0, explanation: `해설 ${x.seq}` })));
    assert.ifError(e3);
    return p.id;
  };

  /** 사용자 생성(+토큰). profile:true면 프로필 행까지 만든다(직접 삽입). */
  h.mkUser = async ({ grade = 1, profile = true, createdAt } = {}) => {
    const email = `${prefix}-${RUN}-${++seq}@example.test`;
    const password = `Aa1-${Math.random().toString(36).slice(2)}xyZ9`;
    const c = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.ifError(c.error);
    userIds.push(c.data.user.id);
    const s = await anon.auth.signInWithPassword({ email, password });
    assert.ifError(s.error);
    const u = { id: c.data.user.id, email, token: s.data.session.access_token, grade };
    if (profile) {
      u.nickname = `${prefix}${(Date.now() % 1e6).toString(36)}${seq}`.slice(0, 10);
      const row = { id: u.id, nickname: u.nickname, grade };
      if (createdAt) row.created_at = createdAt;
      assert.ifError((await admin.from('profiles').insert(row)).error);
    }
    return u;
  };

  /** attempt 행을 DB에 직접 넣는다(통계·순위용). */
  h.mkAttempt = async (u, passageId, { date, status = 'submitted', score = 0, readingSec = 30 }) => {
    const row = { user_id: u.id, passage_id: passageId, kst_date: date, status, score, finished_at: new Date().toISOString() };
    if (status === 'submitted') { row.reading_sec = readingSec; row.correct_count = 3; }
    assert.ifError((await admin.from('attempts').insert(row)).error);
  };

  h.call = async (u, method, path, body, extraHeaders = {}) => {
    const r = await fetch(h.base + path, {
      method,
      headers: { ...(u ? { Authorization: `Bearer ${u.token}` } : {}), 'content-type': 'application/json', ...extraHeaders },
      body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body ?? {}),
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* 본문이 JSON이 아님 */ }
    return { status: r.status, text, json };
  };

  return h;
}

export const code = (r) => r.json?.error?.code;
export const ok = (r, status = 200) => { assert.equal(r.status, status, r.text); return r.json; };
