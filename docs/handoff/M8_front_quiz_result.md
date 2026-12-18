# M8 인수인계 — 프론트 퀴즈·재열람·결과

## 1. 완료 상태 (목업 모드, 브라우저 실행, `?timescale=20`)
| 완료 기준 | 결과 |
|---|---|
| 재열람 1~4회 후 표시된 만점 기준 80→60→40→20, 4회 후 버튼 비활성화 | 통과 ("다시 읽기를 모두 썼어요", disabled) |
| 결과 화면 점수 = 목업 계산값 | 통과 (20×2/3×(0.9+0.1×0)=12, 100×1/3×1=33 등 표시식과 일치) |
| 제출 전 정답이 어디에도 없음 | 통과 (questions 응답에 `correct`/`explanation` 없음, 퀴즈 DOM에 정답 표시 없음) |
| 3개 훈련 후 홈 | 통과 (3/3, 시작 버튼은 비활성화가 아니라 "내일 또 만나요" 안내로 대체 — M7 동작 그대로) |
| 퀴즈 중 일시 중지 → 문제·선택지 사라짐, 재시작 후 선택한 답 유지 | 통과 (radio 0개, 문제 텍스트 없음, 일시 중지 상태로 새로고침 유지, 재시작 후 답 2개 유지) |
| 재열람 중 일시 중지 → 지문 숨김·시간 정지 | 통과 (19초→1.5초 후에도 19초, article·본문 없음) |
| 일시 중지가 재열람 횟수·만점 기준을 바꾸지 않음 | 통과 (100점/남은 4회 유지) |
| `npm run build`, 콘솔 오류 | 통과 / 오류 없음 |
- 실제 모드(백엔드 연동) 미검증. 목업 포기(`abandon`)는 M7에서 검증, 퀴즈 화면의 포기 버튼은 같은 API를 호출하나 이번에 별도로 누르진 않음.

## 2. 만들거나 바꾼 파일
- 신규: `front/src/mock/questions.js`(15지문×3문제=45문제, 목업 전용), `front/src/pages/Quiz.jsx`, `front/src/pages/Result.jsx`, 이 파일
- 수정: `front/src/mock/training.js`(지문 15개로 확대, questions/reread/submit), `front/src/App.jsx`, `front/src/styles.css`(추가만), `docs/3_WORK_UNITS.md`(M8 체크박스 한 줄)

## 3. 실행 방법
`cd front; npm run dev:mock` → http://localhost:5173, 배속 `?timescale=20`. 초기화: 콘솔에서 `localStorage.removeItem('mock_train'); sessionStorage.clear()`.

## 4. 결정과 가정
- 목업 지문은 레벨당 5개(총 15개)로 늘림(M7은 레벨3이 2개). 지문 5개를 다 풀면 소진 안내.
- 선택한 답은 화면 상태 + `sessionStorage`(`quiz_answers:<id>`)에만 둔다. 점수·상태 판단에 쓰지 않고 제출 때 서버(목업)에 보낼 뿐. 제출·포기 시 삭제.
- 결과 재조회 API가 계약에 없어, 제출 응답과 (정답 없는) 문제 본문을 `sessionStorage`(`quiz_result:<id>`)에 넣어 결과 화면이 읽는다. 새로고침은 되지만 새 탭에서는 홈으로 돌아간다. 실제 모드에서도 같은 방식으로 동작.
- 재열람은 확인창 없이 바로 진행한다(버튼에 −20점을 표시). 포기는 `confirm`.
- 목업 `submit`은 답 3개·id·0~3 범위를 검증해 어긋나면 400 `invalid_input`.
- 문서 변경 없음.

## 5. 다음 모듈(M9)이 알아야 할 것
- 목업 attempt에 `score`, `status=submitted`, `kst_date`가 저장된다. `GET /stats/me`, `/ranking` 목업은 아직 없음(M9에서 추가, `mock/training.js`의 localStorage `mock_train` 기록 사용 가능).
- 오류 문구 표준화(401·404·409·네트워크)는 M9 범위.

## 6. 미해결 사항
- 실제 모드 연동·재열람 구간 시간 만료 유예는 M10에서 백엔드(M4)와 확인.
- 사용자 확인·커밋 대기.
