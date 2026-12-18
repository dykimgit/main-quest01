import { USE_MOCK } from './config.js';
import { supabase } from './supabase.js';
import * as mockAuth from '../mock/auth.js';

// 인증 어댑터: 목업이든 실제든 같은 모양으로 쓴다.
// 반환: { error: { message } | null, ... }. 세션은 { access_token, user: { id, email } }.

// 실제 모드의 Supabase 오류는 영어 원문이므로 코드별 한국어 문구로 바꾼다.
// 로그인 실패는 계정이 있는지 알려 주지 않도록 한 가지 문구만 쓴다. 원문은 화면에 내보내지 않는다.
function fail(error) {
  const code = error?.code;
  const status = error?.status;
  let message = '요청에 실패했어요. 잠시 뒤에 다시 시도해 주세요.';
  if (code === 'invalid_credentials') message = '이메일 또는 비밀번호가 올바르지 않아요.';
  else if (code === 'user_already_exists') message = '가입할 수 없는 이메일이에요. 이미 가입했다면 로그인해 주세요.';
  else if (code === 'weak_password') message = '비밀번호가 정책에 맞지 않아요. 8자 이상, 영문 대문자·소문자·숫자를 모두 포함해 주세요.';
  else if (status === 429 || /rate_limit/.test(code || '')) message = '시도가 너무 많아요. 잠시 뒤에 다시 시도해 주세요.';
  else if (!status || status === 0 || error?.name === 'AuthRetryableFetchError') message = '서버에 연결할 수 없어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
  return { error: { message } };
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
