# 2. 기술명세서 — 중학생 독해력 훈련 웹 서비스 (MVP)

> 상태: **v0.3 (D1~D9 확정 반영, 일별 속도 추가)**
> 관련 문서: [1_PRD.md](1_PRD.md) (점수·순위 규칙의 원문은 PRD가 기준)

## 1. 설계 원칙
1. **인증은 검증된 서비스(Supabase Auth)에 맡긴다.** 비밀번호 저장·해시·토큰 발급을 직접 구현하지 않는다.
2. **로컬에서 전부 돌리고, 이후 이식한다.** 로컬과 배포 환경의 차이는 **환경변수와 URL뿐**이어야 한다.
3. **서버가 최종 판단한다.** 타이머, 재열람 횟수, 채점, 점수는 모두 백엔드가 계산한다. 정답은 제출 전에 브라우저로 내려가지 않는다.
4. **MCP 우선, CLI는 불가피할 때만.** Render·Supabase 작업은 MCP 도구를 먼저 쓰고, MCP에 없는 기능(로컬 스택 실행, `config push` 등)만 CLI를 쓴다.
5. **비밀 키는 서버에만.** 브라우저 배포물에는 공개(publishable/anon) 키만 둔다.

## 2. 기술 스택
| 영역 | 선택 | 비고 |
|---|---|---|
| 프론트엔드 | React + Vite + React Router, **JavaScript(ESM)** | D5 |
| 백엔드 | Node.js + Express, **JavaScript(ESM)** | D5 |
| 인증 | Supabase Auth (이메일+비밀번호) | 프론트는 `supabase-js`로 로그인, 백엔드는 JWT 검증 |
| DB | PostgreSQL (Supabase) | 로컬도 Supabase 로컬 스택 사용 → 스키마·RLS·Auth 설정이 그대로 이식됨 |
| 로컬 DB 실행 | Supabase CLI(`package.json`에 설치됨) + **Docker Desktop** | D6: 사용자가 Docker Desktop을 설치한다. 설치 확인 후 시작 |
| 배포 | Render (백엔드=Web Service, 프론트=Static Site), Supabase (DB+Auth) | 무료 티어로 시작 |
| 입력 검증 | zod | 모든 API 요청 본문·파라미터 검증 |
| 보안 헤더/CORS | helmet, cors (허용 출처 고정) | |
| 테스트 | Node 내장 test runner(`node --test`) | 점수 계산·상태 전이·권한 중심의 최소 자동 테스트 (JS라 타입 검사가 없으므로 핵심 로직은 테스트로 보완) |

## 3. 폴더 구조 (D8)
```
main-quest01/
├─ CLAUDE.md              # 모든 세션이 먼저 읽을 지침
├─ package.json           # 루트: supabase CLI + 편의 스크립트
├─ docs/                  # 작업 전 계획 문서 5종
├─ front/                 # React(Vite) 앱
├─ back/                  # Express API 서버
├─ db/                    # Supabase 프로젝트 (소문자 db)
│  └─ supabase/
│     ├─ config.toml      # 로컬 스택·Auth 설정(비밀번호 정책 등)
│     ├─ migrations/      # 스키마 + RLS (모든 DB 변경은 마이그레이션 파일로)
│     └─ seed.sql         # 지문 15개 + 문제 45개 시드
├─ .mcp.json              # supabase / render MCP 설정
└─ .env.example           # 환경변수 목록(값은 비움)
```
- Supabase CLI는 `--workdir db`로 실행한다. 루트 `package.json`에 스크립트를 둔다.
  - `npm run db:start` → `supabase --workdir db start`
  - `npm run db:stop`, `npm run db:reset`(마이그레이션+시드 재적용), `npm run db:status`
- `front`, `back`은 각자 `package.json`을 가지며 `npm run dev`로 실행한다.
- `.env`, 키 파일은 커밋하지 않는다 (`.gitignore`에 이미 반영됨).

## 4. 아키텍처
```
[브라우저 React]
   │  ① 로그인/가입: supabase-js ──────────────▶ [Supabase Auth]  (JWT 발급)
   │  ② API 호출: Authorization: Bearer <JWT>
   ▼
[Express API]  ── JWT 검증 ──▶ 사용자 id 확인
   │  ③ DB 접근 (서버 전용 service role 키)
   ▼
[Supabase Postgres]  (모든 테이블 RLS ON)
```
- 브라우저는 **DB에 직접 접근하지 않는다.** 인증(Auth)만 supabase-js로 하고, 학습 데이터는 전부 백엔드 API를 거친다.
- 백엔드는 service role 키로 DB에 접근한다. 따라서 이 키는 서버 환경변수에만 둔다.
- 그래도 RLS는 모든 테이블에 켜 둔다(방어 심층화). 클라이언트(anon/authenticated)용 정책은 **꼭 필요한 것만** 만든다 (MVP에서는 없어도 동작하며, 정책이 없으면 모두 거부).
- JWT 검증은 Supabase 공개 키(JWKS) 방식을 우선하고, 불가하면 `auth.getUser(token)`을 쓴다.

## 5. 데이터 모델
| 테이블 | 주요 컬럼 | 설명 |
|---|---|---|
| `profiles` | `id`(= auth.users.id), `nickname`(unique, 2~10자, `@` 불가 — API에서 검증), `grade`(1~3, **가입 시 선택한 레벨**, 변경 없음), `created_at` | 가입 직후 `POST /api/me/profile`로 생성. 순위에는 nickname만 사용 |
| `passages` | `id`, `title`, `body`, `grade`(1~3), `char_count`, `time_limit_sec`, `source_note` | 지문. 제한 시간(30/60/120)은 지문마다 지정. 출처/저작권 메모 포함 |
| `questions` | `id`, `passage_id`, `seq`(1~3), `type`(기본 `choice`), `prompt`, `choices`(jsonb, 4개) | 지문당 3문제 (사실 확인 / 추론 / 핵심 내용). **정답 없음** |
| `question_answers` | `question_id`(pk), `correct_index`, `explanation` | **정답·해설은 별도 테이블**, 어떤 클라이언트 역할에도 정책을 주지 않음 |
| `attempts` | 아래 참고 | 지문 1회 훈련 기록 |
| `attempt_answers` | `attempt_id`, `question_id`, `selected_index`, `is_correct` | 제출한 답 |

### `attempts` 컬럼
| 컬럼 | 설명 |
|---|---|
| `id`, `user_id`, `passage_id` | `unique(user_id, passage_id)` → **재출제 방지** |
| `kst_date` | 시작한 날짜(한국시간 기준) |
| `status` | `reading` → `answering` → `submitted` / `abandoned` |
| `read_window_started_at` | 현재 읽기 구간(처음 읽기 또는 재열람)이 **마지막으로 시작·재개된 시각**. 서버가 남은 시간을 계산하는 기준 |
| `read_window_used_sec` | 현재 읽기 구간에서 **일시 중지하기 전까지 누적된 읽은 시간(초)**. 재열람을 시작하면 0으로 초기화 |
| `paused_at` | **일시 중지 중이면 중지한 시각, 아니면 null.** 일시 중지는 `status`가 아니라 이 값으로 표현한다 |
| `pause_count` | 일시 중지한 횟수 (통계·점검용, 점수에는 영향 없음) |
| `reading_sec` | **처음 읽기**에서 확정된 읽은 시간(초). 재열람은 합산하지 않음 |
| `finish_reason` | 처음 읽기의 종료 사유: `early`(조기 종료) / `timeout`(시간 만료) |
| `reread_count` | 재열람 횟수 (0~4, CHECK 제약) |
| `correct_count`, `score` | 채점 결과(제출 시 확정). 포기·미제출은 `score = 0` |
| `created_at`, `finished_at` | |

- **하루 점수·0점 처리**: 날짜별 행을 미리 만들지 않는다. 통계 조회 시 `attempts`를 날짜로 집계하고, 기록이 없는 날은 0점으로 채워서 반환한다. (스케줄러 불필요)
- **지문 배정**: `passages` 중 `grade = 내 레벨`이면서 내 `attempts`에 없는 것을 무작위(`order by random() limit 1`)로 고른다. 없으면 `409 no_passages_left`.
- 인덱스: `attempts(user_id, kst_date)`, `attempts(kst_date, user_id)`, `passages(grade)`, `profiles(grade)`

## 6. API 설계 (모두 `/api` 아래, JWT 필수)
| 메서드·경로 | 설명 |
|---|---|
| `GET /health` | 상태 확인 (JWT 불필요, 비밀 정보 없음) |
| `GET /me` | 내 프로필. 없으면 `404 profile_required` → 프론트가 프로필 입력 화면으로 이동 |
| `POST /me/profile` | 가입 직후 닉네임·레벨 저장 (1회만, 닉네임 중복 시 `409`) |
| `GET /today` | 오늘 진행률(완료 N / 3), 진행 중인 attempt(있으면 상태·남은 읽기 시간·**일시 중지 여부**), 지문 소진 여부. 일시 중지 중이면 지문·문제 내용은 포함하지 않는다 |
| `POST /attempts` | 내 레벨의 안 푼 지문 배정, attempt 생성(`reading` 시작). 진행 중인 attempt가 있으면 새로 만들지 않고 `409`. 하루 3개를 이미 끝냈으면 `409 quota_done`. 지문 본문·제한 시간 반환 |
| `POST /attempts/:id/finish-reading` | 읽기 종료(조기 종료 또는 시간 만료). 서버가 시간을 확정(최초 1회만 `reading_sec`·`finish_reason` 기록), 지문 숨김 → `answering` |
| `GET /attempts/:id/questions` | 문제와 선택지 (정답 제외). `answering` 상태에서만 |
| `POST /attempts/:id/reread` | 다시 읽기. `answering`에서만, `reread_count`가 4 미만일 때만 허용. `reread_count` +1, 읽기 구간 재시작, 지문 본문 재반환 |
| `POST /attempts/:id/submit` | 답 제출 → 서버 채점·점수 계산 → 결과·해설 반환 |
| `POST /attempts/:id/abandon` | 포기 → `abandoned`, 0점 (일시 중지 중에도 가능) |
| `POST /attempts/:id/pause` | **일시 중지.** `reading`/`answering`이고 일시 중지 중이 아닐 때만. 읽기 시간을 정지하고 내용을 숨긴다. 응답에 지문·문제 내용 없음 |
| `POST /attempts/:id/resume` | **재시작.** 일시 중지 중일 때만. 읽기 중이면 지문 본문과 남은 시간, 문제 풀이 중이면 `answering` 상태를 반환(문제는 `GET /questions`로 다시 받음) |
| `GET /stats/me` | 최근 N일 일별 점수(없는 날 0점)·일별 평균 읽기 속도, 기간 평균 읽기 속도, 연속 달성일 |
| `GET /ranking?period=today\|week` | **내 레벨** 순위(닉네임·평균 점수·평균 속도·등수, 상위 10명) + 내 등수 |

### 서버 측 시간 검증 (D3, D9)
- 지문 본문은 `POST /attempts`, `POST /reread`, 읽기 중 `GET /today` 이어하기 응답으로만 전달된다.
- 서버는 `read_window_started_at`과 `read_window_used_sec`을 저장하고, **활성 읽기 시간** = `read_window_used_sec` + (일시 중지 중이 아니면 `now − read_window_started_at`), **남은 시간** = `time_limit_sec − 활성 읽기 시간`으로 **항상 서버 시각 기준**으로 계산한다. 새로고침·이탈 후 돌아와도 줄어든 시간 그대로 이어지고, 이미 0이면 바로 문제 풀이로 넘어간다. 일시 중지 중에는 활성 읽기 시간이 늘지 않는다.
- `finish-reading`의 읽은 시간 = `min(활성 읽기 시간, time_limit_sec)` (일시 중지한 시간은 제외). 네트워크 지연을 위해 소폭의 유예(예: 2초)를 둔다. 시간 만료로 끝난 경우 `t = L`로 기록한다.
- 시간이 지난 뒤 클라이언트가 숨김을 우회해도 점수에는 영향이 없다. 재열람은 반드시 `reread` 호출을 거치며 감점된다.
- 재열람 구간(`reread` 이후)의 종료는 `reading_sec`을 바꾸지 않는다 (`reading_sec`이 이미 있으면 유지).
- 이미 `submitted`/`abandoned`인 attempt의 재제출·재열람은 거부한다 (무결성).
- **자정 처리(D9)**: 조회·요청 시점에 `kst_date`가 오늘보다 이전이면서 `reading`/`answering`인 attempt는 `abandoned`(`score=0`)로 갱신한다. 별도 스케줄러는 없다.
- 같은 날 진행 중인 attempt는 이어서 진행할 수 있다 (`GET /today`로 복구).

### 일시 중지·재시작 (D10)
- `POST /attempts/:id/pause`: `reading`/`answering` 상태이고 `paused_at`이 null일 때만 허용한다.
  - 읽기 중이면 `read_window_used_sec += now − read_window_started_at` (상한 `time_limit_sec`)
  - `paused_at = now`, `pause_count += 1`
  - 응답에는 지문·문제 내용을 담지 않는다.
- `POST /attempts/:id/resume`: `paused_at`이 null이 아닐 때만 허용한다.
  - `paused_at = null`, `read_window_started_at = now`
  - 읽기 중이면 지문 본문과 남은 시간을 반환한다. 문제 풀이 중이면 상태만 반환하고, 문제는 `GET /questions`로 다시 받는다.
- 일시 중지 중에는 `finish-reading`, `reread`, `GET /questions`, `submit`이 `409 attempt_paused`로 거부된다. `abandon`은 허용된다. `GET /today`는 일시 중지 여부만 알려 준다.
- 일시 중지·재시작은 **DB 조건부 갱신**(`where paused_at is null` / `is not null`)으로 처리한다. 연타·동시 요청에도 한 번만 반영되고, 나머지는 `409`로 거부된다.
- 일시 중지 중에는 시간이 흐르지 않으므로 pause/resume을 반복해도 허용 시간이 늘지 않는다. 읽은 시간 `t`는 활성 읽기 시간의 합이다.
- 재열람(`reread`)을 시작하면 `read_window_used_sec`을 0으로 초기화하고 `read_window_started_at = now`로 한다. 일시 중지는 재열람 횟수와 점수에 영향을 주지 않는다.
- 문제 풀이 중에는 시간 제한이 없으므로 `paused_at`만 기록한다.
- 자정 규칙(D9)은 일시 중지 중인 attempt에도 같이 적용된다 (자정이 지나면 `abandoned`, 0점).
- 일시 중지 횟수·시간 상한은 두지 않는다 (확정).

### 점수 계산 (서버 전용, PRD 4절과 동일)
```
s       = clamp( (L − t) / (0.4 × L), 0, 1 )
max     = 100 − 20 × reread_count            // reread_count ≤ 4 이므로 최소 20
score   = round( max × (correct_count / 3) × (0.9 + 0.1 × s) )
```
- `L = passages.time_limit_sec`, `t = attempts.reading_sec` (자동 숨김이면 `L`). `reading_sec`은 **일시 중지한 시간을 제외한 실제 읽은 시간**이다.
- 반올림은 `Math.round`로 정수. 하루 점수는 지문 점수의 합.
- 점수 계산은 `back/src/scoring.js` 한 곳에 순수 함수로 두고 단위 테스트한다.

### 순위 계산 (PRD 6절과 동일)
- 대상: `profiles.grade = 내 레벨`이면서 해당 기간에 `submitted`/`abandoned` attempt가 1건 이상인 사용자 (`score`가 0이어도 기록으로 인정)
- 오늘: `평균 점수 = 합계 ÷ 3`
- 최근 7일: `평균 점수 = 합계 ÷ (3 × 일수)`, 일수 = 오늘 기준 최근 7일 중 **가입일(KST) 이후** 날짜 수
- 평균 속도 = 기간 내 `submitted` attempt의 `(char_count ÷ reading_sec × 60)` 평균 (`reading_sec`은 최소 1)
- 정렬: 평균 점수(소수 첫째 자리 반올림) 내림차순 → 평균 속도(소수 첫째 자리 반올림) 내림차순. 둘 다 같으면 **공동 순위**(1, 2, 2, 4).
- MVP는 사용자 수가 적으므로 attempts를 읽어 서버(JS)에서 집계해도 된다. 응답에는 닉네임·점수·속도·등수만 담는다.

## 7. 프론트엔드 설계
- 라우팅: `/login`, `/signup`, `/profile-setup`, `/`(홈), `/train/:attemptId/read`, `/train/:attemptId/quiz`, `/train/:attemptId/result`, `/stats`, `/ranking`
- 인증 가드: 세션 없으면 `/login`으로 이동. (화면 가드는 편의 기능이고, **진짜 방어는 백엔드 JWT 검증**)
- 타이머: 서버가 준 **남은 시간**으로 카운트다운. 모래시계는 CSS 애니메이션(모래 비율 = 남은 시간 비율)으로 단순 구현. 0초가 되면 `finish-reading` 호출 후 퀴즈 화면으로 이동.
- 새로고침/이탈: 진행 중 attempt를 `GET /today`로 복구. 읽기 중이면 서버가 알려 주는 남은 시간으로 이어서 진행.
- 재열람 버튼: "다시 읽기(남은 N회, −20점)". 0회 남으면 비활성화.
- 일시 중지/재시작 버튼: 읽기 화면과 문제 풀이 화면에 둔다. 일시 중지를 누르면 서버에 `pause`를 호출하고, 성공하면 지문·문제 영역을 **렌더링하지 않고** "일시 중지됨" 안내와 재시작 버튼만 보여 준다. 재시작은 `resume` 응답(읽기) 또는 `GET /questions`(문제 풀이)로 내용을 다시 받아 표시한다. 카운트다운은 일시 중지 동안 멈춘다. 새로고침 후에도 `GET /today`의 일시 중지 여부로 같은 상태를 복구한다.
- 지문이 없으면(`no_passages_left`) 안내 문구만 표시.
- 디자인: 기본 CSS만, 가독성 우선 (큰 글자, 충분한 줄 간격)

## 8. 보안 설계
| 영역 | 구현 |
|---|---|
| 비밀번호 | Supabase Auth가 해시·저장. 정책: 최소 길이 8 + 영문 대소문자·숫자 포함 (`config.toml`의 `minimum_password_length`, `password_requirements`). 프로덕션은 `supabase config push` 또는 대시보드로 동일 적용 |
| 인증 | 모든 API에서 JWT 검증, 만료·서명 확인. 로그인 없이 접근 가능한 API는 `/health` 뿐 |
| 접근 제어 | 모든 테이블 RLS ON. 백엔드 쿼리에는 항상 `user_id` 조건 적용(IDOR 방지: 다른 사용자의 attempt 접근 시 404) |
| 비밀 키 | service role 키·DB 비밀번호는 서버 환경변수만. 프론트에는 `VITE_`로 시작하는 공개 키(URL, anon/publishable)만. 키가 노출되면 즉시 재발급 |
| 입력 검증 | zod로 모든 입력 검증, 파라미터화된 쿼리(supabase-js) 사용 → SQL 인젝션 방지 |
| 정답 보호 | `question_answers`는 클라이언트 역할에 정책 없음, 제출 후에만 API로 해설 반환 |
| 시간·점수 조작 방지 | 시간·재열람·채점은 서버 계산, 상태 전이를 서버에서 강제 |
| 일시 중지 악용 방지 | 일시 중지 중에는 서버가 지문·문제 내용을 보내지 않고, 시간은 서버가 멈춤. pause/resume 반복으로 허용 시간이 늘지 않음. 조건부 갱신으로 연타·동시 요청 처리 |
| CORS/헤더 | 허용 출처를 프론트 URL 하나로 고정, helmet 적용 |
| 에러 처리 | 사용자에게 내부 정보·스택트레이스 노출 금지, 서버 로그에만 기록 |
| 개인정보 | 수집: 이메일·닉네임·레벨. 순위·통계 API는 타인의 이메일·id를 반환하지 않음 |
| 프론트 XSS | React 기본 이스케이프 사용, `dangerouslySetInnerHTML` 금지 |

### MVP에서 의도적으로 생략하는 항목 (운영 전 `4_FINAL_CHECKLIST.md`에서 재점검)
| 항목 | MVP 처리 | 운영 전 할 일 |
|---|---|---|
| 이메일 확인 | **끔** (남의 이메일로도 가입 가능) | 켜기 + 커스텀 SMTP(Resend 등) 연결 |
| 비밀번호 유출 검사(HIBP) | 생략 | 켜기 |
| CAPTCHA·rate limit | 생략 | 가입·로그인에 CAPTCHA, API 요청 제한 |
| 무료 티어 | 그대로 사용 | 콜드 스타트·용량·발송 한도 확인 후 유료 전환 검토 |
| 백업·모니터링·파기 정책 | 최소 | 백업 설정, 로그 확인 방법, 개인정보 보관·파기 기준 문서화 |

운영 전에도 반드시 점검할 항목: 비밀 키·토큰 서버 전용 보관(노출 시 재발급), 모든 표 RLS 재점검과 Supabase advisor 실행, 자체 도메인·HTTPS와 Site URL·Redirect 허용 목록을 배포 주소로 정확히 설정.

## 9. 환경 설정
| 변수 | 위치 | 로컬 | 배포 |
|---|---|---|---|
| `SUPABASE_URL` | back | 로컬 스택 URL (`http://127.0.0.1:54321`) | Supabase 프로젝트 URL |
| `SUPABASE_SERVICE_ROLE_KEY` | back **(비밀)** | 로컬 키 | Render 환경변수 (비밀) |
| `CORS_ORIGIN` | back | `http://localhost:5173` | Render 프론트 URL |
| `PORT` | back | 3000 | Render가 지정 |
| `VITE_SUPABASE_URL` | front | 로컬 스택 URL | Supabase URL |
| `VITE_SUPABASE_ANON_KEY` | front (공개) | 로컬 anon 키 | 공개(publishable) 키 |
| `VITE_API_BASE_URL` | front | `http://localhost:3000/api` | Render 백엔드 URL |

- 프론트 환경변수는 **빌드 시점**에 박힌다 → 배포 URL 변경 시 재빌드 필요.
- Supabase Auth의 **Site URL**과 **Redirect 허용 목록**을 배포 프론트 URL로 맞춘다.
- 로컬 키는 `supabase status`로 확인하며, `.env`에만 저장한다 (`.env.example`에는 변수 이름만).

## 10. 이식 계획 (로컬 → 배포)
1. **DB**: Supabase MCP로 프로젝트 생성/연결 → `db/supabase/migrations`를 적용(`apply_migration`) → 시드 적용 → `get_advisors`(보안)로 RLS 누락 점검
2. **Auth 설정**: 비밀번호 정책, 이메일 확인 끔(MVP), Site URL/Redirect 설정 (MCP로 불가하면 CLI `config push` 또는 대시보드)
3. **백엔드**: Render MCP `create_web_service` (루트 `back`, 빌드 `npm ci`, 시작 `npm start`), 환경변수 등록
4. **프론트**: Render MCP `create_static_site` (루트 `front`, 빌드 `npm ci && npm run build`, 출력 `dist`, SPA 라우팅용 rewrite `/* → /index.html`), 환경변수 등록
5. **연결 확인**: CORS 출처, Site URL, 가입→훈련→결과 시나리오를 배포 환경에서 재검증
6. MCP 인증이 필요한 경우(`RENDER_API_KEY` 등) 사용자가 직접 환경에 설정한다.

## 11. 테스트 전략 (시간 제약상 최소)
- 백엔드 자동 테스트(`node --test`): 점수 공식(속도 계수 경계값 포함), 재열람 상한 4회, 상태 전이, 다른 사용자의 attempt 접근 거부, 재출제 방지, 순위 동점 처리, 일시 중지(시간 정지, 중지 중 내용 비노출, 재시작 후 남은 시간 유지, 반복해도 시간 이득 없음, 중지 중 제출·재열람 거부)
- 프론트: 핵심 시나리오를 브라우저에서 수동 확인 (가입 → 훈련 → 결과 → 통계 → 순위)
- 보안: 로그아웃 상태 API 호출 거부, 타인 attempt 접근 거부, 정답이 제출 전 응답에 포함되지 않는지 확인, Supabase advisor 실행

## 12. 선행 조건과 남은 확인 사항
- **Docker Desktop 설치(사용자)**: 설치 후 `docker --version`으로 확인한 뒤 `npm run db:start`를 시도한다. (현재 이 PC에는 미설치)
- Node v26, Supabase CLI 3.7.0은 확인 완료.
- 지문 15개와 문제 45개는 직접 작성한다 (출처·저작권 문제를 피하기 위해 창작 지문 위주, 참고한 자료가 있으면 `source_note`에 기록). 제한 시간은 "평균적인 학생이 제한 시간의 70~90%에 끝나는" 수준으로 정한다.

## 13. 결정 기록
| ID | 결정 |
|---|---|
| D5 | 프론트·백엔드 JavaScript(ESM). 타입 검사가 없으므로 zod 검증과 핵심 로직 단위 테스트로 보완 |
| D6 | 로컬 DB는 Supabase 로컬 스택, Docker Desktop은 사용자가 설치 |
| D8 | DB 폴더는 소문자 `db`, Supabase 프로젝트는 `db/supabase/`, CLI는 `--workdir db` |
| D9 | 같은 날 미완료 attempt는 이어서 진행, 자정 이후 조회 시점에 0점 포기 처리, 별도 스케줄러 없음 |
| D10 | 일시 중지/재시작: `paused_at`, `read_window_used_sec`, `pause_count`로 서버가 상태·시간을 관리, 중지 중 내용 미전송, 조건부 갱신으로 동시성 처리 |
| (기능 결정 D1~D4, D7) | [1_PRD.md](1_PRD.md) 12절 참고 |
