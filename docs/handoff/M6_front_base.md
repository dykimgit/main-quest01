# M6 인수인계 — 프론트 골격·인증·목업 모드

## 1. 완료 상태
| 완료 기준 | 결과 |
|---|---|
| 가입 → 프로필 → 홈 (목업, 브라우저) | 통과. 약한 비밀번호는 정책 안내로 거절, 유효 비밀번호는 `/profile-setup`으로 이동, 프로필 저장 후 홈 "안녕, 독서왕!" |
| 새로고침 후 세션 유지 | 통과 (localStorage 세션) |
| 로그아웃 후 보호 경로(`/stats`, `/ranking`) → `/login` | 통과 |
| 닉네임 중복·입력 오류·미인증·중복 이메일·로그인 실패 | 통과 (목업 모듈을 직접 호출해 `nickname_taken`, `invalid_input`+details, 401, 오류 문구 확인) |
| `npm run build` | 통과 |
| 빌드 결과물에 `service_role`/키 검색 | `service_role` 0건, JWT(`eyJ…`) 없음. "SECRET" 대소문자 무시 검색은 supabase-js 라이브러리 내부의 메서드명(`regenerateClientSecret`, `sb_secret_` 접두사 검사)만 걸림 — 실제 키 아님 |
| 목업/실제 모드를 환경변수 하나로 전환 | 코드로 구현(`lib/config.js`). 실제 모드는 빌드·코드 경로만 확인, 백엔드·DB는 켜지 않음(미검증) |

## 2. 만들거나 바꾼 파일 (모두 `front/`)
`package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `vite.config.js`, `index.html`, `src/{main.jsx,App.jsx,styles.css}`, `src/lib/{config,supabase,auth,password,api}.js`, `src/mock/{auth,api,time}.js`, `src/components/{AuthProvider,Guards,Layout}.jsx`, `src/pages/{Login,Signup,ProfileSetup,Home,Placeholder}.jsx` (`.gitkeep` 삭제). 그 밖: 이 파일, `docs/3_WORK_UNITS.md` M6 체크박스. 루트 `package.json`·`.env.example`은 건드리지 않음.

## 3. 실행 방법
- 목업: `cd front; npm run dev:mock` (→ http://localhost:5173). 또는 `VITE_USE_MOCK=true`를 `front/.env`에 두고 `npm run dev`. (Windows PowerShell에서는 `VITE_USE_MOCK=true npm run dev`가 안 되므로 `dev:mock` 사용)
- **시간 배속**: 주소에 `?timescale=10` (1~1000). 값은 sessionStorage에 유지. 목업 시간은 `mock/time.js`의 `mockNow()`로 읽는다(M7이 사용). 배속 중에는 화면 위 배너에 표시.
- **실제 모드**: `VITE_USE_MOCK`을 비우고 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`(공개 키), `VITE_API_BASE_URL`(예: `http://localhost:3000/api`)을 `front/.env`에 설정. 변수는 빌드 시점에 박힌다.
- 빌드: `npm run build` (`dist/`는 `.gitignore`).

## 4. 결정과 가정
- 모드 판단은 `VITE_USE_MOCK==='true'` 또는 vite `--mode mock`.
- 인증 어댑터(`lib/auth.js`)는 목업/실제가 같은 모양. 상태는 `AuthProvider`의 `status`(loading/out/needs_profile/ready/error)로 가드가 분기. 로그인 후 `GET /me`가 `profile_required`면 `/profile-setup`.
- 오류는 `ApiError(status, code, message, details)`. 화면은 `code`로 분기.
- 목업 계정·프로필은 localStorage에 저장(목업 전용, 비밀번호 평문 — 실제 계정 아님).
- 목업 API는 `/health`, `/me`, `/me/profile`만 구현. 그 외는 501 `server_error`. 계약 문서·규칙 변경 없음.
- 홈·훈련·기록·순위 라우트는 자리표시. `/train/...` 라우트 경로는 기술명세서 7절 그대로.
- 가입은 이메일 확인이 꺼진 설정을 전제로 세션이 바로 오면 프로필 화면으로 이동. 세션이 안 오면 안내 문구만 표시.

## 5. 다음 모듈(M7)이 알아야 할 것
- API 호출은 `import { api } from '../lib/api.js'` (`api.get/post('/today')` 등, `/api` 접두사 없음). 목업 확장은 `mock/api.js`의 `handleMock`에 라우트 추가, 시간은 `mockNow()` 사용.
- 인증 정보는 `useAuth()`(`session`, `profile`, `status`, `signOut`).
- 보호 라우트는 `App.jsx`의 `RequireProfile` 아래 `Layout` 안에 추가.

## 6. 미해결 사항
- 실제 모드(Supabase 로컬 스택 + 백엔드) 연동은 M10에서 검증.
- 사용자 확인·커밋 대기.
