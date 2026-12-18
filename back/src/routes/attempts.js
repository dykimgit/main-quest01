import express from 'express';
import { z } from 'zod';
import { Errors } from '../errors.js';
import { requireProfile } from './profile.js';
import * as svc from '../services/attempts.js';

const idSchema = z.string().uuid();

/** `/api/attempts` — 모든 attempt 접근은 JWT 사용자 기준으로 걸러진다(남의 것은 404). */
export function attemptsRouter({ supabase, now }) {
  const r = express.Router();
  r.use(requireProfile(supabase));

  // 경로 id 형식이 틀려도 404 (존재 여부를 알리지 않는다)
  r.param('id', (req, _res, next, id) => (idSchema.safeParse(id).success ? next() : next(Errors.notFound())));

  const h = (fn, status = 200) => async (req, res, next) => {
    try {
      res.status(status).json(await fn(req));
    } catch (e) {
      next(e);
    }
  };
  const uid = (req) => req.user.id;

  r.post('/', h(async (req) => ({ attempt: await svc.startAttempt(supabase, req.profile, uid(req), now()) }), 201));
  r.post('/:id/finish-reading', h((req) => svc.finishReading(supabase, uid(req), req.params.id, now())));
  r.get('/:id/questions', h((req) => svc.getQuestions(supabase, uid(req), req.params.id, now())));
  r.post('/:id/reread', h((req) => svc.reread(supabase, uid(req), req.params.id, now())));
  r.post('/:id/submit', h((req) => svc.submit(supabase, uid(req), req.params.id, req.body ?? {}, now())));
  r.post('/:id/abandon', h((req) => svc.abandon(supabase, uid(req), req.params.id, now())));
  r.post('/:id/pause', h((req) => svc.pause(supabase, uid(req), req.params.id, now())));
  r.post('/:id/resume', h((req) => svc.resume(supabase, uid(req), req.params.id, now())));
  return r;
}
