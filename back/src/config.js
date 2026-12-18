import { z } from 'zod';

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  CORS_ORIGIN: z.string().url(),
  PORT: z.coerce.number().int().min(1).max(65535),
});

/**
 * 환경변수를 검증해 설정 객체를 만든다. 하나라도 없으면 Error(변수 이름만 담음)를 던진다.
 * 값은 오류 메시지에 넣지 않는다.
 */
export function loadConfig(env = process.env) {
  const result = schema.safeParse(env);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((i) => i.path.join('.')))];
    throw new Error(`환경변수가 없거나 올바르지 않습니다: ${names.join(', ')}`);
  }
  const e = result.data;
  return {
    supabaseUrl: e.SUPABASE_URL,
    serviceRoleKey: e.SUPABASE_SERVICE_ROLE_KEY,
    corsOrigin: e.CORS_ORIGIN,
    port: e.PORT,
  };
}
