// 가짜 인증. localStorage만 쓴다(목업 전용, 실제 계정 아님).
import { checkPassword } from '../lib/password.js';

const USERS = 'mock_users';
const SESSION = 'mock_session';
const listeners = new Set();

const load = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};

function emit(session) {
  listeners.forEach((cb) => cb(session));
}

export async function signUp(email, password) {
  const problems = checkPassword(password);
  if (problems.length) return { error: { message: `비밀번호 정책: ${problems.join(' ')}` } };
  const users = load(USERS, []);
  const e = email.trim().toLowerCase();
  if (users.some((u) => u.email === e)) return { error: { message: '이미 가입된 이메일이에요.' } };
  const user = { id: crypto.randomUUID(), email: e, password };
  localStorage.setItem(USERS, JSON.stringify([...users, user]));
  const session = makeSession(user);
  localStorage.setItem(SESSION, JSON.stringify(session));
  emit(session);
  return { error: null, session };
}

export async function signIn(email, password) {
  const u = load(USERS, []).find((x) => x.email === email.trim().toLowerCase());
  if (!u || u.password !== password) {
    return { error: { message: '이메일 또는 비밀번호가 맞지 않아요.' } };
  }
  const session = makeSession(u);
  localStorage.setItem(SESSION, JSON.stringify(session));
  emit(session);
  return { error: null, session };
}

export async function signOut() {
  localStorage.removeItem(SESSION);
  emit(null);
}

export async function getSession() {
  return load(SESSION, null);
}

export function onAuthChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function makeSession(u) {
  return { access_token: `mock-token:${u.id}`, user: { id: u.id, email: u.email } };
}
