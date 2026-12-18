// 가짜 API. API_CONTRACT.md의 응답 모양을 따른다. M6은 /health, /me, /me/profile만 구현하고
// 나머지는 M7~M8에서 채운다(아래 not_implemented).
import { handleTraining } from './training.js';
import { handleStats } from './stats.js';

const PROFILES = 'mock_profiles';

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(PROFILES)) ?? {};
  } catch {
    return {};
  }
};

const err = (status, code, message, details) => ({
  status,
  body: { error: { code, message, ...(details ? { details } : {}) } },
});

export async function handleMock(method, path, body, session) {
  const route = `${method} ${path.split('?')[0]}`;
  if (route === 'GET /health') return { status: 200, body: { status: 'ok' } };

  // /health 밖은 모두 인증 필요
  if (!session) return err(401, 'unauthorized', '로그인이 필요해요.');
  const uid = session.user.id;
  const profiles = load();

  if (route === 'GET /me') {
    if (!profiles[uid]) return err(404, 'profile_required', '닉네임과 레벨을 먼저 정해 주세요.');
    return { status: 200, body: { profile: profiles[uid] } };
  }

  if (route === 'POST /me/profile') {
    const details = [];
    const nickname = typeof body?.nickname === 'string' ? body.nickname.trim() : '';
    if (nickname.length < 2 || nickname.length > 10) details.push('nickname: 2~10자로 입력해 주세요.');
    else if (nickname.includes('@')) details.push('nickname: @는 쓸 수 없어요.');
    if (![1, 2, 3].includes(body?.grade)) details.push('grade: 1~3 중 하나여야 해요.');
    if (details.length) return err(400, 'invalid_input', '입력값을 확인해 주세요.', details);
    if (profiles[uid]) return err(409, 'profile_exists', '이미 프로필이 있어요.');
    if (Object.values(profiles).some((p) => p.nickname === nickname)) {
      return err(409, 'nickname_taken', '이미 쓰고 있는 닉네임이에요.');
    }
    const profile = { nickname, grade: body.grade, created_at: new Date().toISOString() };
    localStorage.setItem(PROFILES, JSON.stringify({ ...profiles, [uid]: profile }));
    return { status: 201, body: { profile } };
  }

  // 오늘 진행·훈련·일시 중지 (M7)
  const training = handleTraining(route, uid, profiles[uid], body);
  if (training) return training;

  // 통계·순위 (M9)
  const stats = handleStats(route, path, uid, profiles[uid]);
  if (stats) return stats;

  return err(501, 'server_error', '목업에 아직 구현되지 않은 API예요.');
}
