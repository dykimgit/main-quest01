import { Errors } from '../errors.js';

/** 내 프로필 조회. 없으면 null. (M4에서도 재사용) */
export async function getProfile(supabase, userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('nickname, grade, created_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    console.error('[db_error]', error.code);
    throw Errors.server();
  }
  return data;
}
