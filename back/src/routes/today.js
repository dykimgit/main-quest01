import express from 'express';
import { requireProfile } from './profile.js';
import { getToday } from '../services/attempts.js';

/** `/api/today` */
export function todayRouter({ supabase, now }) {
  const r = express.Router();
  r.use(requireProfile(supabase));
  r.get('/', async (req, res, next) => {
    try {
      res.json(await getToday(supabase, req.profile, req.user.id, now()));
    } catch (e) {
      next(e);
    }
  });
  return r;
}
