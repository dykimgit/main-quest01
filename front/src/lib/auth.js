import { USE_MOCK } from './config.js';
import { supabase } from './supabase.js';
import * as mockAuth from '../mock/auth.js';

// 인증 어댑터: 목업이든 실제든 같은 모양으로 쓴다.
// 반환: { error: { message } | null, ... }. 세션은 { access_token, user: { id, email } }.

function fail(error) {
  return { error: { message: error?.message || '요청에 실패했어요.' } };
}

export async function signUp(email, password) {
  if (USE_MOCK) return mockAuth.signUp(email, password);
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return fail(error);
  // 이메일 확인이 꺼져 있으면 session이 바로 온다. (MVP 설정, 기술명세서 8절)
  return { error: null, session: data.session };
}

export async function signIn(email, password) {
  if (USE_MOCK) return mockAuth.signIn(email, password);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return fail(error);
  return { error: null, session: data.session };
}

export async function signOut() {
  if (USE_MOCK) return mockAuth.signOut();
  await supabase.auth.signOut();
}

export async function getSession() {
  if (USE_MOCK) return mockAuth.getSession();
  const { data } = await supabase.auth.getSession();
  return data.session;
}

// 구독 해제 함수를 돌려준다.
export function onAuthChange(callback) {
  if (USE_MOCK) return mockAuth.onAuthChange(callback);
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}
export { checkPassword } from './password.js';
