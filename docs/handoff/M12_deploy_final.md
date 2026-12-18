# M12 인수인계 — Render 배포와 최종 확인

## 1. 완료 상태 (배포 환경에서 실제 실행)
| 항목 | 결과 |
|---|---|
| 백엔드 `GET /api/health` | 200 `{"status":"ok"}` |
| 토큰 없이 `/api/me`·`today`·`stats`·`ranking`·`attempts/abc`, 없는 경로 | 전부 401 (위조 토큰도 401, 이유 비노출) |
| 프론트 직접 경로 `/ranking`·`/stats`·`/train/abc`·`/nope` | 전부 200 (SPA Rewrite). 처음엔 Redirect(301)로 설정돼 있어 Rewrite로 고침 |
| CORS | 허용 출처는 프론트 주소 하나, 다른 출처 요청에도 헤더는 그 값 고정 |
| 헤더 | API: HSTS·nosniff·CSP·frame 방지, `X-Powered-By` 없음 / 프론트: HSTS·nosniff만(CSP·프레임 방지 없음, C-40 미적용) |
| http → https | 두 서비스 모두 301 |
| 번들 | `service_role`·`sb_secret` 키·JWT 문자열 없음, 소스맵 없음, 로컬 주소 없음 |
| 공개 키로 `/rest/v1` | 5개 테이블 조회, profiles 추가 모두 `permission denied` |
| Supabase 보안 advisor | 경고 없음, INFO 6건(정책 없는 RLS, 의도) |
| 큰 본문 30만 자 | 400 |
| 서버 로그 | 이메일·토큰·키 없음 |
| 사용자 시나리오(사용자 직접 수행, 계정 2개) | 가입→프로필→훈련(시간 종료·조기 종료·재열람·일시 중지·포기)→결과→기록→순위, 오류·콘솔 이상 없음 보고 |
| 점검 데이터 정리 | 점검 계정 2개 삭제, 사용자·프로필·attempts 0건, 시드(지문 15·문제 45·정답 45) 유지 |

## 2. 주소 (비밀 아님)
- 프론트: https://reading-training-web.onrender.com (Static Site `reading-training-web`)
- 백엔드: https://reading-training-api.onrender.com (Web Service `reading-training-api`)
- Supabase: https://waqafjdftlindhsauemi.supabase.co (서울)
- Render 둘 다 싱가포르·무료, `main` 브랜치 push 시 자동 배포. 무료라 쉬었다가 첫 요청이 느림(콜드 스타트).

## 3. 환경변수 (이름만)
- 백엔드: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`(비밀, 사용자가 Render 대시보드에 직접 입력), `CORS_ORIGIN`. `PORT`는 Render가 지정.
- 프론트(빌드 시점): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`(공개 키), `VITE_API_BASE_URL`.

## 4. 만들거나 바꾼 파일
이 파일, `docs/3_WORK_UNITS.md`(M12 체크박스), `docs/4_FINAL_CHECKLIST.md`(체크박스·8절 기록). 코드 변경 없음.

## 5. 운영 메모 (체크리스트 C-27, C-55, E절)
- **키 재발급**: service role 키 — Supabase 대시보드 Project Settings → API Keys에서 재발급 → Render `reading-training-api` Environment의 `SUPABASE_SERVICE_ROLE_KEY` 교체(자동 재배포). DB 비밀번호 — Project Settings → Database에서 재설정(앱은 쓰지 않음). Render API 키 — Account Settings에서 재발급 후 로컬 `RENDER_API_KEY` 환경변수 교체. 키가 한 번이라도 노출되면 즉시 재발급.
- **계정·데이터 삭제**(관리자 수동): Supabase SQL에서 `delete from auth.users where email = '…'` (프로필·attempts는 연쇄 삭제됨을 점검 계정 삭제로 확인).
- **로그 위치**: 백엔드·빌드 — Render 서비스 Logs / DB·Auth — Supabase 대시보드 Logs / 장애 확인 순서 Render → Supabase → DNS.
- **백업**: 무료 티어의 백업 한계는 대시보드(Database → Backups)에서 확인 필요(미확인).
- 지문 추가는 SQL로 `passages`·`questions`·`question_answers`에 넣는다(서비스 역할·마이그레이션 경로, 클라이언트 키로는 불가). 절차 문서화는 미완.

## 6. 결정과 가정
- 가입·비밀번호 입력이 필요한 시나리오는 배포 호스트가 테스트 환경이 아니어서 **사용자가 직접 수행**했고, 저는 DB 상태와 로그로 대조했다.
- 계정 삭제는 `auth.users` 삭제(영구)였고 사용자 승인 후 실행.
- 프론트 공개 키는 신규 `sb_publishable_…` 키를 사용(백엔드 JWT 검증과 로컬 anon JWT 방식 차이는 사용자 시나리오 통과로 문제 없음 확인).

## 7. 미해결 사항 — 🔴 항목이 남아 있어 **공개 판정은 보류**
API·DB·코드·대부분의 화면 점검 완료(사용자 확인 포함). 남은 🔴: **A-07(점수 대조표), A-09(지문 소진), C-13(다른 레벨), C-48(타이머 조작)은 미수행**, A-08은 화면을 고쳐 배포 후 사용자 재확인 통과, F-05는 이에 따라 미완. 🟡: D-06·D-07·E-01~E-06, C-39·C-40(프론트 CSP). 체크리스트 X1에 따라 🔴 보류가 있으면 공개하지 않는다 — 배포에서 마저 점검하거나 사용자가 사유를 인정해 진행할지 결정한다. 그 밖: 프론트 CSP·프레임 방지 헤더 없음(C-40, 🟡), 진행 중 attempt 1개 DB 유일 제약 없음(M10·M11에서 이어짐), 이메일 확인·SMTP·유출 검사·CAPTCHA·rate limit 미구현(제한 공개 조건 내 허용).

**추가 발견 (사용자 수동 점검, 2026-12-18)**: 닉네임 XSS 문자열은 텍스트로만 표시(통과). `@` 포함 닉네임 허용(B-09 실패 🟡). 하루 3개 완료 시 시작 버튼이 비활성이 아니라 숨김(A-08, 문서와 다름 — 문서를 고칠지 화면을 고칠지 결정 필요). 로그아웃 뒤 로그인 입력창에 계정·비밀번호가 보임(앱 상태는 빈 값으로 시작하므로 브라우저 자동 채움으로 추정). 헤더 "독해력 훈련"이 홈 링크임을 알기 어려움. 모두 `front/`·백엔드 수정이 필요해 M12 범위 밖. API 점검 스크립트 `docs/tools/deploy_check.mjs`(점검용 계정 2개, 이메일·비밀번호 또는 토큰을 환경변수로 받음)를 실행해 모두 통과(사용자 보고; 첫 실행 74/76, 실패 2건은 점검 코드 수정과 Cloudflare 엣지 차단으로 해소). 이후 점검 계정 6개 모두 삭제(사용자·프로필·attempts 0건, 시드 15/45/45 유지). 로그아웃 뒤 입력창 값은 비밀번호 관리자 자동 채움으로 확인(앱 결함 아님). 같은 브라우저의 여러 창은 로그인 정보를 공유함(알려진 한계).

**후속 수정 (M12 점검에서 나온 것, 같은 세션에서 진행)**: A-08 — 하루 3개 완료 시 `Home.jsx`가 시작 버튼을 숨기지 않고 비활성 버튼 + 안내로 표시. B-09 — 닉네임에 `@` 금지(문서: PRD 6절 v0.3, API_CONTRACT v0.3, 기술명세서 5절 / 코드: `back/src/routes/profile.js` zod, `front/src/pages/ProfileSetup.jsx`, `front/src/mock/api.js`, 테스트 `back/test/attempts.test.js`). 헤더: `Layout.jsx`에 '홈' 링크 추가, 브랜드 링크에 aria-label. 실행 결과: `front npm run build` 통과, `back node --test` 76/76 통과(로컬 DB 재시작·reset 후). push(ba3117e)와 Render 배포 후 사용자가 배포 환경에서 A-08·B-09·헤더 확인 통과. 참고: push해도 Render 자동 배포가 시작되지 않아 MCP `trigger_deploy`로 수동 배포함 → Render의 GitHub 연결·Auto-Deploy 설정 확인 필요. 결정: `@`는 경고가 아니라 거부(체크리스트 B-09 '거부 또는 경고' 중 선택).

**최종 상태(2026-12-18)**: 사용자가 A-07·A-09·C-13·C-48을 수행하지 않고 보류로 마무리하기로 함. 체크리스트 최종 판정은 **보류**(공개 전 위 항목 점검 필요). M12 완료 기준의 '미충족은 사유와 함께 기록'은 8절에 기록함.
