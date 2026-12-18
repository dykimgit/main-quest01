# M4 인수인계 — 백엔드 훈련 API (일시 중지 포함)

## 1. 완료 상태 (모두 실제 실행)
| 항목 | 결과 |
|---|---|
| `cd back && node --test` | **47개 중 47개 통과** (M3 31 + M4 16). `attempts.test.js`만 3회 연속 실행도 통과 |
| 프로필 | 통과 — 검증 400(닉네임 2~10자·레벨 1~3·정수), 201, `profile_exists`, `nickname_taken`, 본문의 id 무시, 무인증 401 |
| 배정·할당량 | 통과 — 같은 지문 재배정 없음, 내 레벨만, 3개 후 `quota_done`, 소진 `no_passages_left`, 프로필 없으면 `profile_required` |
| 시간 | 통과 — 새로고침 후 남은 시간 유지, 만료 시 `t=L`(점수 90), `GET /today`에서 만료 시 자동 `answering` |
| 재열람·채점 | 통과 — 5번째 `reread_limit`, 재열람 구간 종료는 `reading_sec` 유지, 점수가 계약 예시(53)·공식과 일치 |
| 비노출·무결성 | 통과 — 제출 전 응답에 정답·해설 없음, 중복 제출 `invalid_state`, 입력 검증 400, 요청 본문의 점수·상태 무시 |
| 접근 제어 | 통과 — 남의·없는·형식 틀린 id는 모든 엔드포인트에서 404 `not_found` |
| 자정 | 통과 — 날짜 경과 시 포기(0점), 일시 중지 중이어도 동일 |
| 일시 중지 | 통과 — 시간 정지, 중지 중 지문·문제 없음, 재시작 후 이어짐, 반복해도 이득 없음, 중지 중 `finish-reading`·`reread`·`questions`·`submit` 409 `attempt_paused`, 중지 중 포기, `t`에서 중지 시간 제외, 재열람 횟수·점수 무영향, 연타·동시 호출 한 번만 반영 |
| 테스트 정리 | 테스트 후 `m4-` 사용자·지문 0건 |

## 2. 만들거나 바꾼 파일
- 새로: `back/src/routes/{profile,today,attempts}.js`, `back/src/services/attempts.js`, `back/test/attempts.test.js`, 이 파일
- 수정: `back/src/app.js`(라우터 3개 연결, `createApp`에 `now` 주입 추가), `back/src/errors.js`(M4 오류 코드 `Errors.*` 추가), `docs/3_WORK_UNITS.md` M4 체크박스 한 줄
- 루트 `package.json`·`.env.example`·`db/`·`front/`는 건드리지 않음. 문서 변경 없음.

## 3. 실행 방법
- 테스트: `cd back && node --test` (로컬 스택 `npm run db:start` + 루트 `.env` 필요)
- 서버: `cd back && npm start`

## 4. 결정과 가정
- **조건부 갱신**: supabase-js에 트랜잭션이 없어 상태 전이를 `update … where status=… and paused_at is null …`로 처리, 바뀐 행이 없으면 현재 상태를 다시 읽어 알맞은 409. 제출은 `attempt_answers`를 먼저 넣고(기본키로 동시 중복 차단) 상태 갱신이 실패하면 답을 지운다.
- **`finish-reading` 유예**: 읽은 시간 = `min(활성 시간, L)`, 활성 시간 ≥ L이면 `timeout`. 늦게 도착한 요청도 거부 없이 `L`로 잘려 2초 유예가 자연히 적용된다(별도 상수 없음).
- **`quota_done`**: 오늘(KST) `submitted`/`abandoned`가 3개 이상. 완료 날짜는 attempt 시작일(`kst_date`) 기준.
- **`reading_phase`**: `reading_sec`이 비어 있으면 `first`, 있으면 `reread`.
- **검사 순서**: 404(소유권) → 400(본문, submit만) → 409(상태). 일시 중지와 상태 불일치가 겹치면 `attempt_paused`가 먼저.
- **자정 처리**: `GET /today`·`POST /attempts`가 해당 사용자의 낡은 미완료를 포기 처리. 읽기 만료 자동 종료는 `GET /today`와 `pause`에서도 적용.
- **동시 `POST /attempts`**: DB에 "진행 중 1개" 유일 제약이 없어(마이그레이션은 범위 밖) 삽입 후 진행 중이 둘 이상이면 먼저 만든 것만 남기고 나머지를 지운다. 거의 동시에 커밋되는 극단적 경우엔 둘이 남을 수 있음(테스트는 4개 동시 호출에서 1개만 통과).
- 테스트 격리: 같은 레벨의 시드 지문은 사용자별로 "이미 푼 것"(2000-01-01 abandoned)으로 막는다. 다른 테스트 파일이 같은 레벨에 지문을 동시에 만들어도 영향 없음(막는 대상은 setup 시점의 지문).

## 5. 다음 모듈이 알아야 할 것
- M5: `createApp({config, supabase, now})`의 `now`로 시계 주입. `services/attempts.js`가 `todaySummary`, `sweepStale`, `QUOTA`를 export(통계·순위에서 재사용 가능). 순위·통계에서 포기(0점)는 `status='abandoned'`, `score=0`.
- `attempts.score`는 numeric이라 JSON 숫자로 나온다. `reading_sec`는 소수 가능(결과 응답은 반올림 정수).
- 프로필이 필요한 라우터는 `requireProfile(supabase)`(`routes/profile.js`)를 쓰면 `req.profile`(`nickname, grade, created_at`)이 채워진다.

## 6. 미해결 사항
- 진행 중 attempt 1개를 DB 제약(부분 유일 인덱스)으로 막으면 더 견고함 → 필요하면 M10/M11에서 마이그레이션 추가 검토.
- 로컬 스택은 이미 켜져 있던 것을 그대로 썼고 끄지 않았다.
