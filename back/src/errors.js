/** 계약 0.1절 오류 형식으로 내려가는 오류. */
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  unauthorized: () => new AppError(401, 'unauthorized', '로그인이 필요해요.'),
  profileRequired: () => new AppError(404, 'profile_required', '닉네임과 레벨을 먼저 정해 주세요.'),
  notFound: () => new AppError(404, 'not_found', '찾을 수 없어요.'),
  invalidInput: (message = '입력값을 확인해 주세요.', details) =>
    new AppError(400, 'invalid_input', message, details),
  server: () => new AppError(500, 'server_error', '잠시 후 다시 시도해 주세요.'),
  // M4: 훈련 API (계약 0.2절)
  nicknameTaken: () => new AppError(409, 'nickname_taken', '이미 쓰고 있는 닉네임이에요.'),
  profileExists: () => new AppError(409, 'profile_exists', '이미 프로필이 있어요.'),
  attemptInProgress: () => new AppError(409, 'attempt_in_progress', '진행 중인 훈련이 있어요. 이어서 해 주세요.'),
  quotaDone: () => new AppError(409, 'quota_done', '오늘 훈련을 모두 마쳤어요.'),
  noPassagesLeft: () => new AppError(409, 'no_passages_left', '풀 수 있는 지문이 없어요.'),
  attemptPaused: () => new AppError(409, 'attempt_paused', '일시 중지 중이에요. 재시작한 뒤 다시 시도해 주세요.'),
  notPaused: () => new AppError(409, 'not_paused', '일시 중지 중이 아니에요.'),
  alreadyPaused: () => new AppError(409, 'already_paused', '이미 일시 중지 중이에요.'),
  invalidState: (message = '지금은 할 수 없는 동작이에요.') => new AppError(409, 'invalid_state', message),
  rereadLimit: () => new AppError(409, 'reread_limit', '다시 읽기는 최대 4번까지 할 수 있어요.'),
};
