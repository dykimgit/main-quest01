# M11 인수인계 — Supabase 클라우드 이식

## 1. 완료 상태 (모두 실제 실행, 대상: 클라우드 프로젝트 `reading-training-seoul`, ref `waqafjdftlindhsauemi`, **ap-northeast-2 서울**)
| 항목 | 결과 |
|---|---|
| 마이그레이션 `20261218000000_init.sql` 적용 | 통과 (MCP `apply_migration`, 이름 `init`) |
| 시드 `seed.sql` 적용 | 통과 — 지문 15 / 문제 45 / 정답 45. **지문 본문 15개의 md5를 로컬 `seed.sql`과 대조해 전부 일치** |
| `db/tests/seed_check.sql` | 통과 (모든 검사, 정답 위치 분포 0:13 1:10 2:12 3:10) |
| `db/tests/rls_and_constraints.sql` | 통과 (끝에 ROLLBACK, 사용자 0·프로필 0 확인) |
| 보안 advisor | 경고 없음. INFO 6건뿐: `rls_enabled_no_policy` ×6 (의도한 설계: 정책 없음 = 클라이언트 접근 없음) |
| Auth 비밀번호 정책 | 최소 8자 + 대·소문자·숫자 (대시보드에서 사용자가 설정) (서울 프로젝트에서 사용자가 다시 설정, 아래 가입 시험으로 확인) |
| 약한 비밀번호 가입 | 거부 422 `weak_password`: `Ab1x`, `Abc1234`(7자), `abcdefg1`, `ABCDEFG1`, `Abcdefgh`, `12345678` |
| 정책에 맞는 가입 | 200 (이메일 확인 끔, 즉시 토큰). 테스트 계정은 삭제함 |

## 2. 만들거나 바꾼 파일
- 새로: 이 파일. 수정: `docs/3_WORK_UNITS.md` M11 체크박스 한 줄. 코드·마이그레이션·설정 파일 변경 없음.
- 클라우드: 위 마이그레이션·시드 적용, Auth 정책(대시보드). 아래 4절의 초기화 작업.

## 3. 확보한 값 (비밀 아님)
- URL: `https://waqafjdftlindhsauemi.supabase.co` → 프론트 `VITE_SUPABASE_URL`, 백엔드 `SUPABASE_URL`
- 공개 키(publishable `sb_publishable_…` 또는 legacy anon JWT 중 하나) → 프론트 `VITE_SUPABASE_ANON_KEY`. 값은 문서에 적지 않음: MCP `get_publishable_keys` 또는 대시보드 API Keys에서 확인.
- **service role 키 → 백엔드 `SUPABASE_SERVICE_ROLE_KEY`**: 이 세션에서 보지도 쓰지도 않음. M12에서 사용자가 Render 환경변수에 직접 입력.

## 4. 결정과 가정
- **리전 이전 (eu-west-1 → 서울)**: 프로젝트 리전은 변경 불가라 새 프로젝트 `reading-training-seoul`을 만들어 다시 이식했다. 무료 활성 프로젝트 2개 한도 때문에 옛 `reading-training`(ref `flsaqqbvdsvpiiymcbbn`, eu-west-1)은 **일시 중지**했다(삭제 아님, 필요 없으면 사용자가 대시보드에서 삭제). `todo-app Project`는 건드리지 않았다.
- **기존 프로젝트 초기화**(옛 eu-west-1 프로젝트에서 한 일): `reading-training`에 옛 설계의 `profiles`(4)·`attempts`(8), 함수 5개, `auth.users`의 `on_auth_user_created` 트리거, 로그인 계정 4개가 있었다. 사용자가 "계정 포함 삭제"를 명시 승인해 모두 삭제한 뒤 이식했다. (이 프로젝트는 Supabase 대시보드에서 이전에 만들어진 것)
- **Auth는 MCP로 설정 불가** → 대시보드에서 사용자가 설정(CLI `config push`는 쓰지 않음, 로컬 Site URL이 덮어써지는 부작용 때문). 이메일 확인은 처음부터 꺼져 있었음.
- **시드는 파일을 직접 전달할 수 없어 SQL 본문을 옮겨 실행**했다. 구조 검사(`seed_check`)와 함께 지문 본문의 md5 집합을 로컬 파일(파이썬으로 추출)과 대조해 15개 모두 일치함을 확인했다. (문제·선택지·해설 문장의 일치는 해시로 대조하지 않음)
- 검증 SQL은 `psql` 대신 MCP `execute_sql`로 실행(`raise notice`는 보이지 않고 예외·최종 select로 확인). `delete`가 있어 MCP 승인 확인창이 한 번 뜬다.

## 5. 다음 모듈이 알아야 할 것 (M12)
- **Auth Site URL / Redirect 허용 목록은 아직 기본값**: 배포 프론트 URL로 사용자가 갱신해야 한다(대시보드 Authentication → URL Configuration).
- 백엔드 `CORS_ORIGIN` = 배포 프론트 URL, 프론트 `VITE_*`는 빌드 시점에 박힘.
- 클라우드 Auth 오류 코드가 로컬과 같은지(M10 가정: `fail()` 변환)는 `weak_password` 코드로 일부 확인됨. 로그인 실패 문구는 배포 후 확인.
- 클라우드는 요청 제한(rate limit)이 로컬과 다르다 (D-06 확인).

## 6. 미해결 사항
- 진행 중 attempt 1개 DB 유일 제약 없음(M10 미해결에서 이어짐). 새 마이그레이션이 필요하므로 이번 범위 밖 — 필요하면 부분 유니크 인덱스(`status in ('reading','answering')`) 추가를 별도 결정.
- 비밀번호 유출 검사(HIBP) 등 운영 전 항목은 최종 체크리스트 D절.
