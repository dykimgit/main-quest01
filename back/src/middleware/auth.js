import { AppError, Errors } from '../errors.js';

/**
 * Bearer JWT 검증. Supabase Auth(`auth.getUser`)가 서명·만료를 확인한다.
 * 통과하면 req.user = { id }.
 * @param {{ auth: { getUser: (token: string) => Promise<any> } }} supabase
 */
export function requireAuth(supabase) {
  return async (req, _res, next) => {
    try {
      const header = req.get('authorization') ?? '';
      const m = /^Bearer\s+(\S+)$/i.exec(header);
      if (!m) throw Errors.unauthorized();
      let data, error;
      try {
        ({ data, error } = await supabase.auth.getUser(m[1]));
      } catch (e) {
        console.error('[auth_error]', e?.name);
        throw Errors.server();
      }
      if (error) {
        const s = error.status;
        if (typeof s === 'number' && s >= 400 && s < 500) throw Errors.unauthorized();
        console.error('[auth_error]', error.name);
        throw Errors.server();
      }
      if (!data?.user?.id) throw Errors.unauthorized();
      req.user = { id: data.user.id };
      next();
    } catch (e) {
      next(e instanceof AppError ? e : Errors.server());
    }
  };
}
