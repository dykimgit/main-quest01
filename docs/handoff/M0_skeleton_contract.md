# M0 인수인계 — 골격과 API 계약

## 1. 완료 상태
| 완료 기준 | 결과 |
|---|---|
| 계약 문서 JSON 예시 전부 파싱 | 통과 — `npm run check:contract`: 40개 블록 중 40개 성공 |
| 기술명세서 6절 엔드포인트 대조 | 통과 — 14개 모두 계약 문서에 있고 반대 방향도 일치 |
| 필수 오류 코드 예시 존재 | 통과 (`unauthorized`, `profile_required`, `no_passages_left`, `quota_done`, `attempt_paused` 등) |
| pause 응답에 지문·문제 없음, 정답은 submit에만 | 통과 (스크립트가 검사) |
| `npm run db:status` 실행 | **CLI는 실행됨, 결과는 오류.** `supabase_db_db` 컨테이너 없음 = 로컬 스택 미기동·`config.toml` 없음(M1에서 생성). 예상된 결과 |
| `.env.example`에 실제 값 없음 | 통과 (7개 변수 이름만) |
| 계약 문서 사용자 확인 | **대기 중** |

## 2. 만들거나 바꾼 파일
- 새로: `front/.gitkeep`, `back/.gitkeep`, `db/.gitkeep`, `docs/handoff/.gitkeep`, `.env.example`, `docs/API_CONTRACT.md`, `docs/tools/check_contract.mjs`, 이 파일
- 수정: 루트 `package.json`(스크립트 5개 추가만), `docs/3_WORK_UNITS.md`(M0 체크박스 한 줄)

## 3. 실행 방법
- `npm run check:contract` — 계약 문서 검증
- `npm run db:start|stop|reset|status` — `supabase --workdir db ...` (M1 이후 Docker Desktop 필요)

## 4. 결정과 가정 (문서에 없던 판단)
- 오류 본문은 `{ "error": { "code", "message", "details"? } }`. 프론트는 `code`로 분기.
- 기술명세서에 없던 오류 코드 추가: `nickname_taken`, `profile_exists`, `attempt_in_progress`, `not_found`(남의 attempt도 동일), `already_paused`, `not_paused`, `invalid_state`, `reread_limit`, `invalid_input`(400), `server_error`.
- 공통 `attempt` 객체(`status`, `paused`, `reread_count`, `pause_count`, `remaining_sec`, `reading_phase`, `time_limit_sec`)를 모든 응답이 공유. 읽는 중·일시 중지 아님일 때만 `passage` 포함.
- `submit` 응답: `result`(점수 산식 구성요소 `max_score`, `speed_factor` 포함, 문항별 정답·해설) + `today`. `abandon`도 `today` 포함.
- `stats/me`는 쿼리 `days`(기본 7, 1~30), `ranking`은 `period` 필수. 연속 달성일은 "하루 3개 완료"를 기준으로 가정(PRD에 정의 없음 — M5에서 확인 필요).
- 검증 스크립트 위치는 `docs/tools/`로 정했고 루트에 `check:contract` 스크립트를 추가함.
- 계약 예시의 지문·문제는 형식 확인용 가짜 데이터.
- 규칙 변경 없음. PRD·기술명세서는 수정하지 않았다.

## 5. 다음 모듈이 알아야 할 것
- 프론트 목업(M6)과 백엔드 테스트(M3~M5)는 `docs/API_CONTRACT.md`를 기준으로 삼는다. 필드 변경이 필요하면 문서를 먼저 고치고 사용자 확인을 받는다.
- `.env.example` 변수: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`(back, 비밀), `CORS_ORIGIN`, `PORT`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`.
- M1은 `db/supabase/` 안에서 시작한다(`db/.gitkeep`는 지워도 된다). 폴더 `front/`, `back/`는 아직 비어 있다.

## 6. 미해결 사항
- 계약 문서 v0.1에 대한 사용자 확인 대기.
- 루트 `package.json`이 `"type": "commonjs"`라 검증 스크립트는 `.mjs`로 만들었다.
