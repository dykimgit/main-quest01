# M3 인수인계 — 백엔드 코어: 서버·JWT·점수/순위 로직

## 1. 완료 상태 (모두 실제 실행)
| 항목 | 결과 |
|---|---|
| `cd back && node --test` | **31개 중 31개 통과** (scoring 8, ranking 13, auth 10) |
| 점수 경계값·예시값 | 통과 — s의 60%·100%·초과, 재열람 0~4회(100/80/60/40/20), 정답률 0·1/3·2/3·1, 예시 100 / 90 / 48 |
| 순위 | 통과 — 가입 3일차 분모(3×3), 공동 순위 1·2·2·4, 동점 시 속도, 소수 첫째 자리 비교, 레벨 분리, 상위 10 + 내 등수, 필드는 닉네임·점수·속도·등수(·is_me)뿐 |
| 인증(로컬 Auth의 실제 토큰) | 통과 — 토큰 없음·Bearer 아님·쓰레기·서명 위조·payload 위조·anon 키 → 401, 유효 토큰 통과, `/health`만 무인증, 프로필 없음 404 `profile_required`/있음 200 |
| 환경변수 없을 때 시작 거부 | 통과 — `loadConfig` 거부, `node src/server.js`가 exit 1 |
| 테스트 사용자 정리 | 통과 — 테스트 후 `auth.users`에 `m3-auth-%` 계정 0건 |

## 2. 만들거나 바꾼 파일
- `back/package.json`(ESM, 의존성: express, helmet, cors, zod, @supabase/supabase-js), `back/package-lock.json`
- `back/src/{app,server,config,errors,validate,kst,scoring,ranking}.js`, `back/src/middleware/{auth,error}.js`, `back/src/services/profile.js`
- `back/test/{scoring,ranking,auth}.test.js`. 삭제: `back/.gitkeep`
- 수정: `docs/3_WORK_UNITS.md` M3 체크박스 한 줄. 루트 `package.json`·`.env.example`은 건드리지 않음.

## 3. 실행 방법
- 테스트: `cd back && node --test` (auth 테스트에는 로컬 스택 `npm run db:start`와 루트 `.env` 필요. 점수·순위 테스트는 DB 없이도 통과)
- 서버: `cd back && npm start` (루트 `.env`가 있으면 읽고, 이미 설정된 환경변수는 덮어쓰지 않음)
- 환경변수(이름만): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CORS_ORIGIN`, `PORT`. 테스트는 추가로 `VITE_SUPABASE_ANON_KEY`(로그인용)를 씀.

## 4. 결정과 가정
- **JWT 검증은 `supabase.auth.getUser(token)`** (기술명세서 4절의 차선책). 로컬 JWKS를 확인하지 못했고(이 환경에서 이름 해석 실패), 서명·만료 검증을 Auth가 맡아 단순하다. 요청마다 Auth를 한 번 호출한다 → 성능이 문제면 M10 이후 JWKS로 교체.
- 인증 서버 자체 오류(5xx·네트워크)는 401이 아니라 500 `server_error`로 응답한다.
- CORS는 `cors({origin: 고정 문자열})`: 다른 출처에도 허용 출처 값만 응답하므로 브라우저가 차단한다. 허용 메서드는 GET·POST, JSON 본문 한도 16kb.
- 프로필 조회 `services/profile.js`의 `getProfile(supabase, userId)`는 M4가 재사용한다(프로필 PK 컬럼은 `profiles.id`).
- 순위의 `avg_speed_cpm`이 없는(submitted 없는) 사용자는 동점 비교에서 **가장 뒤**, 표시는 `null`. 속도·동점이 모두 같으면 공동 순위이며 표시 순서는 닉네임 가나다순. (PRD에 명시 없는 판단)
- 순위 `top`은 정렬 상위 10행을 자른다(10위 경계의 공동 순위는 자르지 않고 11번째부터 제외됨 — 경계 동점 처리는 MVP 범위 밖).
- 문서 변경 없음.

## 5. 다음 모듈이 알아야 할 것 (순수 함수 시그니처)
- `scoring.js`: `speedFactor(limitSec, readingSec)`, `maxScore(rereadCount)`, `computeScore({limitSec, readingSec, rereadCount, correctCount, questionCount=3}) → {score, maxScore, speedFactor, accuracy}`(`maxScore`·`speedFactor`는 `submit` 응답 `result`용), `readingSpeedCpm(charCount, readingSec)`. 범위 밖 입력은 `RangeError`. `readingSec`에는 일시 중지 시간을 뺀 값(자동 숨김이면 `L`)을 넣는다.
- `ranking.js`: `buildRanking({period:'today'|'week', todayKst, grade, profiles:[{id,nickname,grade,signupKst}], attempts:[{user_id,kst_date,status,score,char_count,reading_sec}], viewerId, topN=10}) → {period, grade, top[], me}`, `countRankingDays`, `periodRange`, `round1`. DB 조회·KST 변환은 M5가 붙인다(`signupKst = kstDate(new Date(profile.created_at))`, `char_count`는 passages에서 join).
- `kst.js`: `kstDate(Date)`, `addDays('YYYY-MM-DD', n)` — 시계는 `Date`를 인자로 받는다(시계 주입).
- `createApp({config, supabase})`에 라우터를 추가하려면 `api.use(requireAuth(...))` 아래에 붙인다. 오류는 `throw new AppError(status, code, message)`/`Errors.*`, 입력 검증은 `parseInput(zodSchema, value)`(400 `invalid_input`, `details: ["필드: 안내"]`). `req.user.id`가 JWT 사용자 id.
- `/api/me`는 계약대로 `{profile:{nickname, grade, created_at}}` 또는 404 `profile_required`.

## 6. 미해결 사항
- 없음(범위 밖 수정 필요 없음). 참고: 로컬 스택은 이 세션에서 `npm run db:start`로 켰고, 끄지 않았다.
