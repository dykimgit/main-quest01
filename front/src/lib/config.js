// 목업/실제 모드 전환은 이 한 곳에서만 판단한다.
// VITE_USE_MOCK=true 이거나 `vite --mode mock`(npm run dev:mock)이면 목업 모드.
export const USE_MOCK =
  import.meta.env.VITE_USE_MOCK === 'true' || import.meta.env.MODE === 'mock';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
