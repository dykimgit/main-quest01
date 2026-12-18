# M1 인수인계 — 로컬 DB: 스택·Auth·스키마·RLS

## 1. 완료 상태 (모두 실제 실행)
| 항목 | 결과 |
|---|---|
| `npm run db:start` / `db:reset` | 통과 (마이그레이션 적용, seed.sql 없음 경고는 M2 전이라 정상) |
| `db/tests/rls_and_constraints.sql` | 통과 — reset 후에도 PASS 24건, 예외 없음 (끝에 ROLLBACK) |
| 약한 비밀번호 가입 | 거부 422 `weak_password` (5자, 소문자+숫자, 대문자+숫자, 숫자 없음) |
| 정책에 맞는 가입 | 성공 200 (테스트 계정은 삭제함) |
| anon 키로 6개 테이블 GET/POST | 전부 거부(401) |
| 로그인한 authenticated 토큰으로 `question_answers`·`profiles` GET | 거부(403, permission denied) |
| service_role 로 `question_answers` GET | 200 (백엔드 경로) |

## 2. 만들거나 바꾼 파일
- 새로: `db/supabase/config.jsonc`(+CLI가 만든 `db/supabase/.gitignore`, `README.md`), `db/supabase/migrations/20261218000000_init.sql`, `db/tests/rls_and_constraints.sql`, 이 파일
- 삭제: `db/.gitkeep`. 수정: `docs/3_WORK_UNITS.md` M1 체크박스 한 줄. 로컬 `.env` 생성(gitignore, 커밋 안 함)

## 3. 실행 방법
- `npm run db:start` → `npm run db:reset`
- 검증: `docker exec -i supabase_db_reading-trainer psql -U postgres -v ON_ERROR_STOP=1 < db/tests/rls_and_constraints.sql`
- 로컬 포트: API 54321, DB 54322, Studio 54323, 메일함(Mailpit) 54324. 키는 `npm run db:status`로 확인(값은 `.env`에만).
- `.env`에 7개 변수를 채워 두었다(back 비밀 키 포함). 필요하면 `db:status`로 다시 확인.

## 4. 결정과 가정
- **`config.toml` 대신 `config.jsonc`**: 설치된 Supabase CLI 3.7이 `init`에서 `config.jsonc`를 만든다. 문서(기술명세서 8절, 작업단위 M1)의 `config.toml`은 이 형식으로 읽는다. 문서는 수정하지 않았다(M11에서 `config push` 시 확인 필요).
- `project_id`를 `reading-trainer`로 정함 → DB 컨테이너 이름은 `supabase_db_reading-trainer`(M0 인수인계의 `supabase_db_db`는 옛 이름).
- 비밀번호: `minimum_password_length` 8, `password_requirements` `lower_upper_letters_digits`. 이메일 확인 끔(기본값 확인). Site URL `http://localhost:5173`.
- `auto_expose_new_tables = false`, 그리고 마이그레이션에서 anon/authenticated 권한 전부 회수·기본 권한 회수. **정책은 하나도 만들지 않음**(클라이언트 직접 접근 없음, 전부 백엔드 service_role). `service_role`에는 기존 테이블 전체 grant를 줌.
- 추가 제약(문서 기준 해석): `questions unique(passage_id, seq)`, `attempt_answers pk(attempt_id, question_id)`, `status` 4값 CHECK, `finish_reason` CHECK, `score` 0~100, `attempts.passage_id`는 `profiles`/`passages` FK. 초 단위 컬럼은 `numeric`(소수 초 허용), 새 테이블에서 service_role grant가 필요하면 마이그레이션에서 추가.
- 프로필 `on delete cascade`: auth 사용자를 지우면 프로필·attempt가 함께 지워짐.

## 5. 다음 모듈이 알아야 할 것
- **컬럼 최종본**은 `db/supabase/migrations/20261218000000_init.sql`이 원본. 기술명세서 5절과 같고 위 추가 제약만 더해졌다.
- M2: `db/supabase/seed.sql`(config의 `sql_paths`가 이미 가리킴)은 postgres 역할로 실행되므로 RLS 영향 없음. 새 마이그레이션을 추가하면 service_role grant를 직접 넣어야 한다(자동 노출 꺼짐).
- M3: 백엔드는 service_role 키로만 DB 접근. 프론트의 anon 키는 Auth 전용이며 테이블 접근은 모두 거부됨.

## 6. 미해결 사항
- 문서의 `config.toml` 표기와 실제 `config.jsonc`의 차이(필요 시 문서 정정 제안).
