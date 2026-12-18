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
};
