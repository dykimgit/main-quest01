import express from 'express';
import { z } from 'zod';
import { requireProfile } from './profile.js';
import { parseInput } from '../validate.js';
import { rankingFor } from '../services/stats.js';

const querySchema = z.object({
  period: z.enum(['today', 'week'], { message: 'today 또는 week' }),
});

/** `/api/ranking` — GET /ranking?period=today|week (내 레벨) */
export function rankingRouter({ supabase, now }) {
  const r = express.Router();
  r.use(requireProfile(supabase));
  r.get('/', async (req, res, next) => {
    try {
      const { period } = parseInput(querySchema, { period: typeof req.query.period === 'string' ? req.query.period : undefined });
      res.json(await rankingFor(supabase, req.profile, req.user.id, period, now()));
    } catch (e) {
      next(e);
    }
  });
  return r;
}
