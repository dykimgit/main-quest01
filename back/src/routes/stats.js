import express from 'express';
import { z } from 'zod';
import { requireProfile } from './profile.js';
import { parseInput } from '../validate.js';
import { myStats } from '../services/stats.js';

const querySchema = z.object({
  days: z
    .string()
    .regex(/^\d+$/, '1~30 사이의 정수여야 해요.')
    .transform(Number)
    .refine((n) => n >= 1 && n <= 30, '1~30 사이의 정수여야 해요.')
    .optional(),
});

/** `/api/stats` — GET /stats/me?days=7 */
export function statsRouter({ supabase, now }) {
  const r = express.Router();
  r.use(requireProfile(supabase));
  r.get('/me', async (req, res, next) => {
    try {
      const { days = 7 } = parseInput(querySchema, { days: typeof req.query.days === 'string' ? req.query.days : req.query.days === undefined ? undefined : '?' });
      res.json(await myStats(supabase, req.user.id, days, now()));
    } catch (e) {
      next(e);
    }
  });
  return r;
}
