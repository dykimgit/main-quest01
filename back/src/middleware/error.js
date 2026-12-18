import { AppError, Errors } from '../errors.js';

export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'not_found', '찾을 수 없어요.'));
}

/** 중앙 에러 핸들러. 내부 정보(스택·DB 오류)는 응답에 담지 않고 서버 로그에만 남긴다. */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let e = err;
  if (!(e instanceof AppError)) {
    if (e?.type === 'entity.parse.failed' || e?.type === 'entity.too.large') {
      e = Errors.invalidInput(e.type === 'entity.too.large' ? '요청이 너무 커요.' : '입력값을 확인해 주세요.');
    } else {
      console.error('[server_error]', e?.name, e?.message);
      e = Errors.server();
    }
  }
  const body = { error: { code: e.code, message: e.message } };
  if (e.details) body.error.details = e.details;
  res.status(e.status).json(body);
}
