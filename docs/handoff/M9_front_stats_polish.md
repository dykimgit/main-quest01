# M9 인수인계 — 프론트 기록·순위·UI 다듬기

## 1. 완료 상태 (목업 모드, 브라우저 실행, 콘솔 오류 없음)
| 완료 기준 | 결과 |
|---|---|
| 기록 없는 날 0점 | 통과 (7일 표에서 기록 없는 날 0점·0/3·속도 `-`) |
| 순위 탭 전환 | 통과 (오늘 ↔ 최근 7일 값 변경) |
| 내 등수 강조 | 통과 (상위 10 밖이면 `⋮` 뒤에 내 행을 따로, "나" 배지·노란 배경) |
| 오류 주입 시 화면 유지 | 통과 (`network`/401/404/409/500 모두 문구·버튼 표시, 다시 시도로 복구, 401은 "다시 로그인") |
| 모바일 375px | 통과 (홈·기록·순위 가로 넘침 없음. 표는 `.table-wrap` 안에서만 가로 스크롤) |
| `npm run build` | 통과 |
| `dangerouslySetInnerHTML` | 0건 |
- 미확인: 로그인·가입 폼 검증 문구는 코드와 빌드만 확인(화면 실행 안 함). 읽기·퀴즈·결과의 모바일 폭은 CSS 규칙만 추가, 화면 확인 안 함. 실제 모드 미검증.

## 2. 만들거나 바꾼 파일
- 신규(`front/src/`): `pages/Stats.jsx`, `pages/Ranking.jsx`, `mock/stats.js`, `lib/errors.js`, `components/Status.jsx`
- 수정: `App.jsx`(라우트), `lib/api.js`(status 0 → `network_error`), `lib/password.js`(`EMAIL`), `mock/api.js`, `mock/training.js`(`PASSAGES` export만), `pages/{Home,Read,Quiz,Result,Login,Signup,ProfileSetup}.jsx`, `styles.css`(추가만). 삭제: `pages/Placeholder.jsx`
- 문서(사용자 요청으로 수정): `docs/API_CONTRACT.md`(v0.2), `docs/2_TECH_SPEC.md`(v0.3, API 표의 `GET /stats/me` 설명 한 줄), 이 파일, `docs/3_WORK_UNITS.md` M9 체크박스

## 3. 실행 방법
`cd front; npm run dev:mock` → `/stats`, `/ranking`. 오류 주입: 주소에 `?mockerror=network|401|404|409|500` (끄기 `?mockerror=off`, 값은 sessionStorage 유지, 통계·순위 API에만 적용). 모바일은 브라우저 폭 375px.

## 4. 결정과 가정
- **계약 변경**: PRD의 "속도 추이"를 위해 `GET /stats/me`의 `daily[]`에 `avg_speed_cpm`(그날 `submitted` 평균, 없으면 `null`) 추가. 목업·화면은 이미 이 필드를 쓴다.
- 달성 달력은 `completed_count ≥ 3`을 달성으로 표시(별도 API 없음). 기간 탭은 7/14/30일.
- 목업 순위는 레벨당 가짜 12명을 날짜·이름 해시로 생성(닉네임 뒤에 레벨 숫자). 내 가입일 이전 날짜는 일수에서 제외.
- 홈 연속 달성일은 `/stats/me?days=1`로 가져오고 실패해도 홈은 그대로 둔다.
- 폼은 `noValidate`로 브라우저 기본(영어일 수 있는) 문구 대신 한국어 문구를 쓴다.

## 5. 다음 모듈이 알아야 할 것
- 백엔드의 `daily[].avg_speed_cpm` 추가는 별도 커밋 `f11e3f1`(M5 줄기)로 반영됨. M10 실연결에서 속도 그래프·표 속도가 실제 값으로 나오는지 확인.
- 오류 문구는 `lib/errors.js`의 `errorMessage(e)` 하나로 통일.

## 6. 미해결 사항
- 폼 검증·모바일 퀴즈 화면 실확인(M10에서).
