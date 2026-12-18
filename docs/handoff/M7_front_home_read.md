# M7 인수인계 — 프론트 홈·읽기(타이머·모래시계·일시 중지)

## 1. 완료 상태 (목업 모드, 브라우저 실행)
| 완료 기준 | 결과 |
|---|---|
| 훈련 시작 → 카운트다운 → 0이 되면 지문 숨김 → `/quiz` 이동 | 통과 (10배속, 자리표시 퀴즈 화면 확인) |
| 조기 종료("다 읽었어요") | 통과 (`finish_reason=early`, `reading_sec` 기록 확인) |
| 새로고침 후 남은 시간 유지 | 통과 (118초 → 새로고침 후 114초, 경과 시간만큼만 감소) |
| 포기 | 통과 (홈으로 이동, 진행률 증가) |
| 지문 소진 안내 / 오늘 3개 완료 안내 | 통과 (`no_passages_left`, `quota_done` 문구). 완료 3개는 localStorage에 기록을 넣어 확인 |
| 일시 중지: 지문 사라짐·카운트다운 정지(10배속에서도) | 통과 (3초 대기 후에도 22초 유지, `article` 없음, 본문 텍스트가 DOM에 없음) |
| 재시작 → 남은 시간부터 이어짐 | 통과 (22초에서 이어 감소) |
| 일시 중지 상태로 새로고침 → 중지 유지 | 통과 |
| 중지 중 포기 | 통과 |
| `npm run build` | 통과 |
| 콘솔 오류 | 없음 |
- 실제 모드(백엔드 연동)는 켜지 않아 미검증. 시간 로직은 서버(목업)가 준 `remaining_sec`에서 출발하는 표시용 카운트다운이며, 시간 판단·확정은 서버(`finish-reading`)가 한다.

## 2. 만들거나 바꾼 파일
- 신규: `front/src/mock/training.js`, `front/src/lib/useCountdown.js`, `front/src/components/Hourglass.jsx`, `front/src/pages/Read.jsx`, 이 파일
- 수정: `front/src/mock/api.js`(훈련 라우트 연결), `front/src/pages/Home.jsx`, `front/src/App.jsx`(읽기 라우트), `front/src/styles.css`(추가만), `docs/3_WORK_UNITS.md`(M7 체크박스 한 줄)

## 3. 실행 방법
- `cd front; npm run dev:mock` → http://localhost:5173 (가입 → 프로필 → 홈). 배속은 `?timescale=10`.
- 목업 훈련 데이터 초기화: 브라우저 콘솔에서 `localStorage.removeItem('mock_train')`.
- 목업 지문은 레벨 1·2가 4개씩, **레벨 3은 2개**뿐(소진 안내를 빨리 보려는 용도).

## 4. 결정과 가정
- 목업의 읽기 시간은 `mockNow()`가 아니라 `Date.now()` + `timescale` 곱으로 계산한다. `mockNow()`는 새로고침 때마다 기준점이 초기화돼 저장된 시각과 어긋나기 때문이다. 문서 변경 없음.
- 만료 유예: 남은 시간이 2초 이하일 때 `finish-reading`이 오면 `timeout`(`reading_sec = L`)으로 기록(기술명세서 6절 "소폭 유예").
- 홈의 연속 달성일은 `/stats/me` 소관이라 M9로 미룸. 일시 중지 중인 attempt는 홈에서 "일시 중지됨 · 이어서 하기"로 표시.
- 읽기 화면은 `reading_phase`가 `reread`여도 같은 화면을 쓴다(M8의 재열람이 `/read`로 보내면 동작). 문제 풀이 중 상태(`answering`)는 `/quiz`로 보낸다.
- 포기는 `window.confirm`으로 한 번 확인한다.

## 5. 다음 모듈(M8)이 알아야 할 것
- `mock/training.js`의 `handleTraining`에 `GET /attempts/:id/questions`, `POST reread/submit` 라우트를 추가하면 된다. attempt 필드: `status, paused_at, pause_count, reread_count, read_window_started_at, read_window_used_sec, reading_sec, finish_reason, score, kst_date`.
- 일시 중지·재시작·포기 목업은 `answering` 상태에서도 이미 동작한다(문제 내용만 없음).
- `useCountdown(base, running, onExpire)`는 서버 응답마다 `{sec, key}`를 새로 넘겨 기준을 다시 잡는다. 재열람 읽기에도 재사용 가능.
- `/quiz`, `/result`는 아직 자리표시.

## 6. 미해결 사항
- 실제 모드 연동·시간 만료 유예 동작은 M10에서 백엔드(M4)와 맞춰 검증.
- 사용자 확인·커밋 대기.
