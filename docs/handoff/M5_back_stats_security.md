# M5 인수인계 — 백엔드 통계·순위·보안 테스트

## 1. 완료 상태 (모두 실제 실행)
| 항목 | 결과 |
|---|---|
| `cd back && node --test` | **75개 중 75개 통과** (M3 31 + M4 16 + M5 28). 3회 연속 통과 |
| `GET /stats/me` | 통과 — 기록 없는 날 0점·`completed_count` 0, 오래된 날→오늘 순서, 일별 점수 합(포기 0점 포함), 평균 속도(없으면 `null`), 연속 달성일(오늘 미달이면 어제부터, 미달에서 끊김, 조회 기간보다 길어도 계산), `days` 기본 7·1~30·범위/형식 오류 400, 타인 기록 비혼입, 자정 지난 미완료는 포기로 집계 |
| `GET /ranking` | 통과 — 평균 점수 순·동점 시 속도·공동 순위 1,2,2,4·0점 기록 포함, 필드는 닉네임·점수·속도·등수(+`is_me`)뿐(이메일·id 없음), 다른 레벨 비혼입, 7일 분모(가입 당일 3×1 / 3일차 3×3 / 오래된 가입 3×7, 7일 밖 기록 제외), 상위 10명 + 10위 밖 `me`, 기록 없으면 `me:null`·`top:[]`, `period` 누락·오류 400 |
| 보안 | 통과 — 토큰 없음(전 엔드포인트 401, `/health`만 열림), 위조(alg none·서명 제거·변조·payload 변조·임의 비밀키·anon/service 키) 401, 만료·인증 서버 오류 처리, 타인 attempt 전 엔드포인트 404(`pause`·`resume` 포함, DB 상태 불변), 본문 `user_id`·점수 무시, 제출 전 정답·해설 비노출 + 클라이언트 역할로 `question_answers` 읽기·쓰기 거부, 잘못된 입력 400/404(오류 본문에 스택·DB·경로 없음), 상태 전이 위반 409, 일시 중지 중 지문·문제 비노출 |
| 테스트 정리 | 통과 — 실행 후 `m5` 사용자·지문 0건 |

## 2. 만들거나 바꾼 파일
- 새로: `back/src/routes/{stats,ranking}.js`, `back/src/services/stats.js`(집계·순위 조회), `back/test/{stats,ranking_api,security}.test.js`, `back/test/m5_helpers.js`(공용 장치, 테스트 없음), 이 파일
- 수정: `back/src/app.js`(라우터 2개 연결), `docs/3_WORK_UNITS.md` M5 체크박스 한 줄
- 루트 `package.json`·`.env.example`·`db/`·`front/`는 건드리지 않음. 계약·규칙 문서 변경 없음.

## 3. 실행 방법
- `cd back && node --test` (로컬 스택 `npm run db:start` + 루트 `.env` 필요)

## 4. 결정과 가정
- **평균 읽기 속도(`avg_reading_speed_cpm`)는 조회 기간(`days`) 안의 `submitted`만** 평균(계약은 기간을 명시하지 않음). 소수 첫째 자리 반올림.
- **(v0.2 계약 반영, M9 요청) `daily[].avg_speed_cpm`**: 그날 `submitted` attempt의 `readingSpeedCpm` 평균을 소수 첫째 자리로 반올림, `submitted`가 없으면(기록 없는 날·포기만 한 날) `null`. 기간 평균 `avg_reading_speed_cpm`의 의미는 그대로. 수정: `back/src/services/stats.js`, `back/test/stats.test.js`(deepEqual 갱신 + 일별 평균·반올림·null 테스트 추가). `node --test` 76개 통과.
- **통계의 완료 수**는 `submitted`+`abandoned`(M4 `todaySummary`와 같은 기준), 연속 달성일은 완료 ≥ `QUOTA`(3)인 날이 오늘(미달이면 어제)부터 이어진 일수. 연속일은 `days`와 무관하게 전체 기록 기준.
- 통계·순위 조회도 `sweepStale`로 **조회한 본인**의 낡은 미완료를 먼저 포기 처리한다(다른 사용자 것은 건드리지 않음).
- 순위의 레벨 범위는 `attempts → profiles(grade)` 조인으로 거른다(`buildRanking`도 한 번 더 거름). 집계는 서버(JS). Supabase 기본 조회 한도(1000행)가 있어 사용자가 수백 명을 넘으면 페이지 처리 필요(MVP 범위 밖).
- **만료 토큰 테스트**: 로컬 Auth는 만료 토큰을 발급하지 않고 서명 키도 알 수 없어, Auth의 만료 응답(HTTP 401)을 흉내 낸 서버로 "401 + 만료 사유 비노출"을 검증했다. 실제 만료 토큰 종단 검증은 아님.
- **테스트 격리**: 테스트 파일은 병렬로 돈다. M4 테스트의 `passages_left`가 다른 파일이 같은 레벨에 지문을 만들면 깨지므로(첫 실행에서 실제로 발생), M5 테스트는 **지문을 레벨 2(stats·ranking, 배정을 쓰지 않음)와 레벨 3(security)에서만** 만든다. 레벨 1은 M4 전용으로 남겨 둔다. 새 테스트 파일이 레벨 1에 지문을 만들면 M4가 간헐 실패할 수 있다.
- `m5_helpers.js`의 정리는 다른 파일의 "막기용" attempt가 M5 지문을 참조(FK)해 지문 삭제가 조용히 실패하던 문제를 막으려고 지문을 지우기 전에 해당 attempt를 먼저 지운다. (이 과정에서 이전 실행이 남긴 `m4`·`m5` 시험용 지문 81개도 정리함)

## 5. 다음 모듈이 알아야 할 것
- M9(프론트): 응답은 `docs/API_CONTRACT.md` 7절과 일치한다. `daily[].score`·`avg_score`는 JSON 숫자. 순위 `top[].is_me`·`me`는 계약대로.
- M10: 통합 점검 시 `GET /stats/me`·`/ranking` 호출이 프로필 없는 사용자에게 404 `profile_required`를 준다.

## 6. 미해결 사항
- 진행 중 attempt 1개를 DB 유일 제약으로 막는 일은 M4에서 넘어온 그대로(M10/M11 검토).
- 요청마다 Auth를 호출하는 JWT 검증(M3 결정)은 그대로. 성능이 문제면 JWKS로 교체.
- 로컬 스택은 이미 켜져 있던 것을 그대로 썼고 끄지 않았다.
