import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { getProfile } from './services/profile.js';
import { Errors } from './errors.js';
import { profileRouter } from './routes/profile.js';
import { todayRouter } from './routes/today.js';
import { attemptsRouter } from './routes/attempts.js';
import { statsRouter } from './routes/stats.js';
import { rankingRouter } from './routes/ranking.js';

/**
 * @param {{ config: { corsOrigin: string }, supabase: any, now?: () => Date }} deps  now: 시계 주입(테스트용)
 */
export function createApp({ config, supabase, now = () => new Date() }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, methods: ['GET', 'POST'], allowedHeaders: ['Authorization', 'Content-Type'] }));
  app.use(express.json({ limit: '16kb' }));

  const api = express.Router();

  // 무인증은 /health 뿐
  api.get('/health', (_req, res) => res.json({ status: 'ok' }));

  api.use(requireAuth(supabase));

  api.get('/me', async (req, res, next) => {
    try {
      const profile = await getProfile(supabase, req.user.id);
      if (!profile) throw Errors.profileRequired();
      res.json({ profile });
    } catch (e) {
      next(e);
    }
  });

  api.use('/me', profileRouter({ supabase }));
  api.use('/today', todayRouter({ supabase, now }));
  api.use('/attempts', attemptsRouter({ supabase, now }));
  api.use('/stats', statsRouter({ supabase, now }));
  api.use('/ranking', rankingRouter({ supabase, now }));

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
