import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

// 로컬 개발: 루트 .env를 읽는다 (이미 설정된 환경변수는 덮어쓰지 않음). 배포에서는 파일이 없다.
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

let config;
try {
  config = loadConfig();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const supabase = createClient(config.supabaseUrl, config.serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

createApp({ config, supabase }).listen(config.port, () => {
  console.log(`API listening on :${config.port}`);
});
