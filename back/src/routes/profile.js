import express from 'express';
import { z } from 'zod';
import { Errors } from '../errors.js';
import { parseInput } from '../validate.js';
import { getProfile } from '../services/profile.js';

/** 프로필이 없으면 404 profile_required. 있으면 req.profile 에 담는다. */
export function requireProfile(supabase) {
  return async (req, _res, next) => {
    try {
      const profile = await getProfile(supabase, req.user.id);
      if (!profile) throw Errors.profileRequired();
      req.profile = profile;
      next();
    } catch (e) {
      next(e);
    }
  };
}

const NICK_MSG = '2~10자로 입력해 주세요.';
const profileSchema = z.object({
  nickname: z
    .string({ message: NICK_MSG })
    .trim()
    .refine((s) => [...s].length >= 2 && [...s].length <= 10, NICK_MSG)
    .refine((s) => !s.includes('@'), '@는 쓸 수 없어요.'),
  grade: z.number({ message: '1~3 중 하나여야 해요.' }).int('1~3 중 하나여야 해요.').min(1, '1~3 중 하나여야 해요.').max(3, '1~3 중 하나여야 해요.'),
});

/** `/api/me` 아래에 붙는다: POST /me/profile (가입 직후 1회). id는 JWT에서만 가져온다. */
export function profileRouter({ supabase }) {
  const r = express.Router();
  r.post('/profile', async (req, res, next) => {
    try {
      const input = parseInput(profileSchema, req.body ?? {});
      if (await getProfile(supabase, req.user.id)) throw Errors.profileExists();
      const { data, error } = await supabase
        .from('profiles')
        .insert({ id: req.user.id, nickname: input.nickname, grade: input.grade })
        .select('nickname, grade, created_at')
        .single();
      if (error) {
        if (error.code === '23505') {
          throw /nickname/.test(`${error.message} ${error.details ?? ''}`) ? Errors.nicknameTaken() : Errors.profileExists();
        }
        console.error('[db_error]', error.code);
        throw Errors.server();
      }
      res.status(201).json({ profile: data });
    } catch (e) {
      next(e);
    }
  });
  return r;
}
