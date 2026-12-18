import { createClient } from '@supabase/supabase-js';
import { USE_MOCK, SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// 공개(anon/publishable) 키와 URL만 사용한다. 목업 모드에서는 만들지 않는다.
export const supabase = USE_MOCK
  ? null
  : createClient(SUPABASE_URL ?? '', SUPABASE_ANON_KEY ?? '', {
      auth: { persistSession: true, autoRefreshToken: true },
    });
