import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { getProfile } from './services/profile.js';
import { Errors } from './errors.js';

/**
 * @param {{ config: { corsOrigin: string }, supabase: any }} deps
 */
export function createApp({ config, supabase }) {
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

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
