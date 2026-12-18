import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const config = loadConfig();
const admin = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(config.supabaseUrl, process.env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const email = `m3-auth-${Date.now()}@example.test`;
const password = `Aa1-${Math.random().toString(36).slice(2)}xyZ9`;
let userId, token, server, base;

before(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(error);
  userId = data.user.id;
  const s = await anon.auth.signInWithPassword({ email, password });
  assert.ifError(s.error);
  token = s.data.session.access_token;
  server = createApp({ config, supabase: admin }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  if (userId) await admin.auth.admin.deleteUser(userId); // 프로필은 cascade 삭제
});

const get = (path, headers = {}) => fetch(base + path, { headers });
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

test('/health 는 무인증 200, 비밀 정보 없음', async () => {
  const r = await get('/api/health');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { status: 'ok' });
});

test('토큰 없음 → 401 unauthorized', async () => {
  const r = await get('/api/me');
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error.code, 'unauthorized');
});

test('Bearer 형식이 아니거나 쓰레기·위조 토큰 → 401', async () => {
  const [h, p, sig] = token.split('.');
  const forgedSig = `${h}.${p}.${sig.slice(0, -4)}AAAA`;
  const forgedPayload = (() => {
    const o = JSON.parse(Buffer.from(p, 'base64url').toString());
    o.sub = '00000000-0000-0000-0000-000000000000';
    return `${h}.${Buffer.from(JSON.stringify(o)).toString('base64url')}.${sig}`;
  })();
  for (const headers of [
    { Authorization: token }, // Bearer 없음
    bearer('not-a-jwt'),
    bearer(forgedSig),
    bearer(forgedPayload),
    bearer(`${h}.${p}.`),
  ]) {
    const r = await get('/api/me', headers);
    assert.equal(r.status, 401);
    const body = await r.json();
    assert.equal(body.error.code, 'unauthorized');
  }
});

test('anon 키(사용자 아님)로는 통과하지 못한다', async () => {
  const r = await get('/api/me', bearer(process.env.VITE_SUPABASE_ANON_KEY));
  assert.equal(r.status, 401);
});

test('유효한 토큰 통과: 프로필 없으면 404 profile_required, 있으면 200', async () => {
  let r = await get('/api/me', bearer(token));
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error.code, 'profile_required');

  const ins = await admin.from('profiles').insert({ id: userId, nickname: `m3t${Date.now() % 1e6}`, grade: 2 });
  assert.ifError(ins.error);
  r = await get('/api/me', bearer(token));
  assert.equal(r.status, 200);
  const { profile } = await r.json();
  assert.deepEqual(Object.keys(profile).sort(), ['created_at', 'grade', 'nickname']);
  assert.equal(profile.grade, 2);
});

test('없는 경로는 404 not_found 형식, 오류 응답에 스택·내부 경로 없음', async () => {
  const r = await get('/api/nope', bearer(token));
  const text = await r.text();
  assert.equal(r.status, 404);
  assert.equal(JSON.parse(text).error.code, 'not_found');
  assert.ok(!/stack|node_modules|\.js:/.test(text));
});

test('깨진 JSON 본문은 400 invalid_input (JSON 오류 노출 없음)', async () => {
  const r = await fetch(`${base}/api/health`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, 'invalid_input');
});

test('보안 헤더(helmet)와 CORS 고정 출처', async () => {
  const r = await fetch(`${base}/api/health`, { headers: { Origin: config.corsOrigin } });
  assert.ok(r.headers.get('x-content-type-options'));
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal(r.headers.get('access-control-allow-origin'), config.corsOrigin);
  const other = await fetch(`${base}/api/health`, { headers: { Origin: 'https://evil.example' } });
  // 허용 출처는 고정값만 응답한다 → 다른 출처(evil)는 브라우저가 거부
  assert.notEqual(other.headers.get('access-control-allow-origin'), 'https://evil.example');
  assert.equal(other.headers.get('access-control-allow-origin'), config.corsOrigin);
});

test('환경변수가 없으면 loadConfig 가 거부 (값은 메시지에 없음)', () => {
  assert.throws(() => loadConfig({}), /SUPABASE_URL/);
  assert.throws(() => loadConfig({ ...process.env, SUPABASE_SERVICE_ROLE_KEY: '' }), /SUPABASE_SERVICE_ROLE_KEY/);
  assert.throws(() => loadConfig({ ...process.env, PORT: 'abc' }), /PORT/);
  try { loadConfig({ ...process.env, CORS_ORIGIN: 'nope' }); } catch (e) {
    assert.ok(!e.message.includes(process.env.SUPABASE_SERVICE_ROLE_KEY));
  }
});

test('서버 프로세스는 필수 환경변수가 없으면 시작을 거부 (exit 1)', () => {
  const r = spawnSync(process.execPath, ['src/server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, CORS_ORIGIN: '' },
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /CORS_ORIGIN/);
});
