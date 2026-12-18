# API 계약 — 중학생 독해력 훈련 웹 서비스 (MVP)

> 상태: **v0.3 (v0.2 + 닉네임 `@` 금지, M12 후속)**
> 기준: [2_TECH_SPEC.md](2_TECH_SPEC.md) 6절(API), [1_PRD.md](1_PRD.md) 4·6절(규칙). 프론트 목업(M6)과 백엔드 테스트(M3~M5)가 이 문서를 같이 기준으로 삼는다.
> 이 문서의 ```json 블록은 모두 파싱 가능한 완전한 JSON이다 (`npm run check:contract`로 검증). 생략·주석은 JSON 밖 문장으로 쓴다.

## 0. 공통 규칙

- 모든 경로는 `/api` 아래. `GET /api/health`를 뺀 모든 요청에 `Authorization: Bearer <Supabase JWT>` 필요.
- 요청·응답 본문은 JSON(`Content-Type: application/json`). 본문이 없는 요청은 `{}` 또는 본문 생략 가능.
- 필드 이름은 `snake_case`. 시각은 ISO 8601 UTC 문자열(`2026-03-10T01:02:03.000Z`), 날짜는 KST 기준 `YYYY-MM-DD`.
- 시간(초)·점수·횟수는 정수. 남은 시간 `remaining_sec`은 **서버 시각 기준** 정수(올림 아님, 내림), 0 이상.
- 서버가 점수·시간·상태를 결정한다. 요청 본문에 점수·시간·상태를 담지 않는다.
- **일시 중지 중(`paused: true`)에는 지문(`passage`)·문제(`questions`) 내용이 응답에 없다.** 해당 키 자체가 없다.
- **정답(`correct_index`)과 해설은 `submit` 응답 이전에는 어떤 응답에도 없다.**
- 이메일·사용자 id는 다른 사용자에게 보이는 응답(`ranking`)에 없다.

### 0.1 오류 응답 형식

모든 오류는 아래 형태이며 스택 트레이스·DB 오류·내부 경로를 담지 않는다. 프론트는 `error.code`로 분기한다.

```json
{
  "error": {
    "code": "attempt_paused",
    "message": "일시 중지 중이에요. 재시작한 뒤 다시 시도해 주세요."
  }
}
```

입력 검증 오류(`400 invalid_input`)에는 `details`(필드별 안내 문자열 배열)가 붙을 수 있다.

### 0.2 오류 코드 표

| HTTP | `error.code` | 언제 |
|---|---|---|
| 400 | `invalid_input` | zod 검증 실패 (형식·범위 오류) |
| 401 | `unauthorized` | 토큰 없음·만료·위조 |
| 404 | `profile_required` | 로그인했지만 프로필이 아직 없음 (`GET /me` 등 프로필이 필요한 모든 API) |
| 404 | `not_found` | attempt가 없거나 **내 것이 아님** (남의 attempt 존재 여부를 알리지 않는다) |
| 409 | `nickname_taken` | 닉네임 중복 |
| 409 | `profile_exists` | 프로필이 이미 있음 (1회만 저장) |
| 409 | `attempt_in_progress` | 진행 중인 attempt가 이미 있는데 `POST /attempts` |
| 409 | `quota_done` | 오늘 3개를 이미 끝냄 |
| 409 | `no_passages_left` | 내 레벨에 안 푼 지문이 없음 |
| 409 | `attempt_paused` | 일시 중지 중에는 허용되지 않는 요청 (`abandon` 제외) |
| 409 | `not_paused` | 일시 중지 중이 아닌데 `resume` |
| 409 | `already_paused` | 이미 일시 중지 중인데 `pause` |
| 409 | `invalid_state` | 현재 상태에서 허용되지 않는 요청 (예: `reading`인데 `questions`, 이미 `submitted`) |
| 409 | `reread_limit` | 재열람 4회를 이미 사용 |
| 500 | `server_error` | 그 밖의 서버 오류 (내용 비공개) |

### 0.3 공통 객체

**`attempt`** (진행 중 attempt 요약)

| 필드 | 타입 | 설명 |
|---|---|---|
| `id` | string(uuid) | |
| `status` | `"reading"` \| `"answering"` | 진행 중일 때만 이 두 값. 끝난 attempt는 `submit`/`abandon` 응답에 `submitted`/`abandoned` |
| `paused` | boolean | `paused_at`이 있으면 true |
| `reread_count` | integer 0~4 | |
| `pause_count` | integer | |
| `remaining_sec` | integer \| null | `reading` 상태일 때만 숫자(현재 읽기 구간의 남은 시간). `answering`이면 null |
| `reading_phase` | `"first"` \| `"reread"` \| null | `reading`이면 처음 읽기/재열람 구분. 처음 읽기가 끝난 뒤 다시 읽는 중이면 `reread`. 그 외 null |
| `time_limit_sec` | integer | 30 / 60 / 120 |

**`passage`** (읽는 중이고 일시 중지가 아닐 때만 포함)

| 필드 | 타입 |
|---|---|
| `id` | string(uuid) |
| `title` | string |
| `body` | string |
| `char_count` | integer |
| `time_limit_sec` | integer |

**`question`** (정답 없음)

| 필드 | 타입 |
|---|---|
| `id` | string(uuid) |
| `seq` | integer 1~3 |
| `type` | string (`"choice"`) |
| `prompt` | string |
| `choices` | string[4] |

---

## 1. 상태 확인

### `GET /api/health`

JWT 불필요. 비밀 정보 없음.

요청: 없음.

성공 `200`:
```json
{
  "status": "ok"
}
```

---

## 2. 내 정보

### `GET /api/me`

내 프로필. 프로필이 없으면 `404 profile_required` → 프론트가 프로필 입력 화면으로 이동한다.

요청: 없음.

성공 `200`:
```json
{
  "profile": {
    "nickname": "독서왕",
    "grade": 2,
    "created_at": "2026-03-10T01:02:03.000Z"
  }
}
```

오류 `404`:
```json
{
  "error": {
    "code": "profile_required",
    "message": "닉네임과 레벨을 먼저 정해 주세요."
  }
}
```

오류 `401`:
```json
{
  "error": {
    "code": "unauthorized",
    "message": "로그인이 필요해요."
  }
}
```

### `POST /api/me/profile`

가입 직후 닉네임·레벨을 **1회만** 저장한다. 닉네임은 2~10자, 중복 불가, `@`를 포함할 수 없다(`400 invalid_input`, `nickname: @는 쓸 수 없어요.`). 레벨은 1~3이며 이후 변경할 수 없다. 서버는 JWT의 사용자 id로 저장한다 (요청에 id 없음).

요청:
```json
{
  "nickname": "독서왕",
  "grade": 2
}
```

성공 `201`:
```json
{
  "profile": {
    "nickname": "독서왕",
    "grade": 2,
    "created_at": "2026-03-10T01:02:03.000Z"
  }
}
```

오류 `409` (닉네임 중복):
```json
{
  "error": {
    "code": "nickname_taken",
    "message": "이미 쓰고 있는 닉네임이에요."
  }
}
```

오류 `409` (프로필 이미 있음):
```json
{
  "error": {
    "code": "profile_exists",
    "message": "이미 프로필이 있어요."
  }
}
```

오류 `400`:
```json
{
  "error": {
    "code": "invalid_input",
    "message": "입력값을 확인해 주세요.",
    "details": [
      "nickname: 2~10자로 입력해 주세요.",
      "grade: 1~3 중 하나여야 해요."
    ]
  }
}
```

---

## 3. 오늘 진행 상황

### `GET /api/today`

오늘(KST) 진행률, 진행 중인 attempt(있으면), 지문 소진 여부. 자정이 지난 미완료 attempt는 이 호출에서 `abandoned`(0점)로 갱신된다.

- 읽는 중이고 일시 중지가 아니면 `passage`(본문 포함)와 `remaining_sec`을 준다. 이미 남은 시간이 0이면 서버가 읽기를 종료 처리하고 `answering` 상태로 응답한다.
- **일시 중지 중이면 `paused: true`만 알려 주고 `passage`·`questions`는 없다.**
- `answering`이면 문제 내용은 이 응답에 없다 (`GET /attempts/:id/questions`로 받는다).

요청: 없음.

성공 `200` (진행 중 attempt 없음):
```json
{
  "date": "2026-03-10",
  "completed_count": 1,
  "quota": 3,
  "quota_done": false,
  "passages_left": true,
  "today_score": 84,
  "attempt": null
}
```

성공 `200` (읽는 중, 일시 중지 아님):
```json
{
  "date": "2026-03-10",
  "completed_count": 1,
  "quota": 3,
  "quota_done": false,
  "passages_left": true,
  "today_score": 84,
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "reading",
    "paused": false,
    "reread_count": 0,
    "pause_count": 0,
    "remaining_sec": 41,
    "reading_phase": "first",
    "time_limit_sec": 60,
    "passage": {
      "id": "a3c1e8f0-6b2d-4f7a-8c31-9d5e2a4b7c60",
      "title": "꿀벌의 춤",
      "body": "꿀벌은 꽃밭을 발견하면 집으로 돌아와 8자 모양으로 춤을 춘다.",
      "char_count": 36,
      "time_limit_sec": 60
    }
  }
}
```

성공 `200` (읽는 중 **일시 중지** — 지문 내용 없음, `remaining_sec`은 멈춘 시점의 남은 시간):
```json
{
  "date": "2026-03-10",
  "completed_count": 1,
  "quota": 3,
  "quota_done": false,
  "passages_left": true,
  "today_score": 84,
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "reading",
    "paused": true,
    "reread_count": 0,
    "pause_count": 1,
    "remaining_sec": 41,
    "reading_phase": "first",
    "time_limit_sec": 60
  }
}
```

성공 `200` (문제 풀이 중, 문제 내용 없음):
```json
{
  "date": "2026-03-10",
  "completed_count": 1,
  "quota": 3,
  "quota_done": false,
  "passages_left": true,
  "today_score": 84,
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "answering",
    "paused": false,
    "reread_count": 1,
    "pause_count": 0,
    "remaining_sec": null,
    "reading_phase": null,
    "time_limit_sec": 60
  }
}
```

성공 `200` (오늘 3개 완료, 지문 소진):
```json
{
  "date": "2026-03-10",
  "completed_count": 3,
  "quota": 3,
  "quota_done": true,
  "passages_left": false,
  "today_score": 251,
  "attempt": null
}
```

`completed_count`는 오늘 `submitted`/`abandoned`된 attempt 수, `today_score`는 오늘 지문 점수의 합이다. `passages_left`는 내 레벨에 안 푼 지문이 남았는지다.

오류: `401 unauthorized`, `404 profile_required` (형식은 0.1절).

---

## 4. 훈련 시작과 읽기

### `POST /api/attempts`

내 레벨의 안 푼 지문 중 무작위 1개를 배정하고 attempt를 `reading`으로 시작한다. 진행 중인 attempt가 있으면 만들지 않고 `409`. 지문 본문과 제한 시간을 돌려준다.

요청: 없음 (`{}`).

성공 `201`:
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "reading",
    "paused": false,
    "reread_count": 0,
    "pause_count": 0,
    "remaining_sec": 60,
    "reading_phase": "first",
    "time_limit_sec": 60,
    "passage": {
      "id": "a3c1e8f0-6b2d-4f7a-8c31-9d5e2a4b7c60",
      "title": "꿀벌의 춤",
      "body": "꿀벌은 꽃밭을 발견하면 집으로 돌아와 8자 모양으로 춤을 춘다.",
      "char_count": 36,
      "time_limit_sec": 60
    }
  }
}
```

오류 `409` (오늘 3개 완료):
```json
{
  "error": {
    "code": "quota_done",
    "message": "오늘 훈련을 모두 마쳤어요."
  }
}
```

오류 `409` (안 푼 지문 없음):
```json
{
  "error": {
    "code": "no_passages_left",
    "message": "풀 수 있는 지문이 없어요."
  }
}
```

오류 `409` (진행 중 attempt 있음):
```json
{
  "error": {
    "code": "attempt_in_progress",
    "message": "진행 중인 훈련이 있어요. 이어서 해 주세요."
  }
}
```

### `POST /api/attempts/:id/finish-reading`

읽기를 끝낸다 (일찍 끝내기 또는 시간 만료). 서버가 시간을 확정한다. 처음 읽기에서만 `reading_sec`·`finish_reason`을 기록하고, 재열람 구간의 종료는 `reading_sec`을 바꾸지 않는다. 지문이 숨겨지고 `answering`이 된다. 일시 중지 중이면 `409 attempt_paused`.

요청: 없음 (`{}`). 읽은 시간·종료 사유는 서버가 정한다.

성공 `200`:
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "answering",
    "paused": false,
    "reread_count": 0,
    "pause_count": 0,
    "remaining_sec": null,
    "reading_phase": null,
    "time_limit_sec": 60
  },
  "finish_reason": "early"
}
```

`finish_reason`은 `"early"` 또는 `"timeout"`. 재열람 구간을 끝낸 경우에는 이 attempt의 처음 읽기 때 기록된 값을 그대로 돌려준다.

오류 `409` (일시 중지 중):
```json
{
  "error": {
    "code": "attempt_paused",
    "message": "일시 중지 중이에요. 재시작한 뒤 다시 시도해 주세요."
  }
}
```

오류 `409` (읽기 중이 아님):
```json
{
  "error": {
    "code": "invalid_state",
    "message": "지금은 할 수 없는 동작이에요."
  }
}
```

---

## 5. 문제 풀이

### `GET /api/attempts/:id/questions`

문제와 선택지(**정답 제외**). `answering` 상태에서만. 일시 중지 중이면 `409 attempt_paused`.

요청: 없음.

성공 `200`:
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "answering",
    "paused": false,
    "reread_count": 0,
    "pause_count": 0,
    "remaining_sec": null,
    "reading_phase": null,
    "time_limit_sec": 60
  },
  "questions": [
    {
      "id": "c0a1d2e3-0001-4aaa-8bbb-000000000001",
      "seq": 1,
      "type": "choice",
      "prompt": "꿀벌이 꽃밭을 발견한 뒤 하는 행동은?",
      "choices": ["춤을 춘다", "집을 짓는다", "꿀을 먹는다", "잠을 잔다"]
    },
    {
      "id": "c0a1d2e3-0002-4aaa-8bbb-000000000002",
      "seq": 2,
      "type": "choice",
      "prompt": "춤의 역할로 알맞은 것은?",
      "choices": ["동료에게 위치를 알림", "적을 쫓아냄", "집을 식힘", "알을 낳음"]
    },
    {
      "id": "c0a1d2e3-0003-4aaa-8bbb-000000000003",
      "seq": 3,
      "type": "choice",
      "prompt": "이 글의 핵심 내용은?",
      "choices": ["꿀벌의 의사소통 방식", "꽃의 종류", "꿀의 맛", "벌집의 구조"]
    }
  ]
}
```

오류 `409` (일시 중지 중): `attempt_paused` (4절 `finish-reading`의 예와 같은 형식).

오류 `409` (`answering`이 아님):
```json
{
  "error": {
    "code": "invalid_state",
    "message": "지금은 문제를 볼 수 없어요."
  }
}
```

### `POST /api/attempts/:id/reread`

지문을 다시 읽는다. `answering`에서만, `reread_count`가 4 미만일 때만 허용. `reread_count`를 1 올리고 읽기 구간을 새로 시작(`read_window_used_sec`=0)하며 지문 본문을 다시 돌려준다. 일시 중지 중이면 `409 attempt_paused`. 이미 끝난 attempt는 `409 invalid_state`.

요청: 없음 (`{}`).

성공 `200`:
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "reading",
    "paused": false,
    "reread_count": 1,
    "pause_count": 0,
    "remaining_sec": 60,
    "reading_phase": "reread",
    "time_limit_sec": 60,
    "passage": {
      "id": "a3c1e8f0-6b2d-4f7a-8c31-9d5e2a4b7c60",
      "title": "꿀벌의 춤",
      "body": "꿀벌은 꽃밭을 발견하면 집으로 돌아와 8자 모양으로 춤을 춘다.",
      "char_count": 36,
      "time_limit_sec": 60
    }
  }
}
```

오류 `409` (4회 모두 사용):
```json
{
  "error": {
    "code": "reread_limit",
    "message": "다시 읽기는 최대 4번까지 할 수 있어요."
  }
}
```

재열람 후 읽기를 끝낼 때도 `finish-reading`을 쓴다 (다시 `answering`으로 돌아간다).

### `POST /api/attempts/:id/submit`

답을 제출하면 서버가 채점·점수 계산을 하고 결과와 해설을 돌려준다. 3문제 모두 `selected_index`(0~3)가 있어야 한다. `answering`에서만. 일시 중지 중이면 `409 attempt_paused`. 이미 제출·포기한 attempt는 `409 invalid_state`.

요청:
```json
{
  "answers": [
    { "question_id": "c0a1d2e3-0001-4aaa-8bbb-000000000001", "selected_index": 0 },
    { "question_id": "c0a1d2e3-0002-4aaa-8bbb-000000000002", "selected_index": 0 },
    { "question_id": "c0a1d2e3-0003-4aaa-8bbb-000000000003", "selected_index": 2 }
  ]
}
```

성공 `200`:
```json
{
  "result": {
    "attempt_id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "submitted",
    "correct_count": 2,
    "total_count": 3,
    "reread_count": 1,
    "reading_sec": 38,
    "finish_reason": "early",
    "time_limit_sec": 60,
    "max_score": 80,
    "speed_factor": 1,
    "score": 53,
    "reading_speed_cpm": 57,
    "answers": [
      {
        "question_id": "c0a1d2e3-0001-4aaa-8bbb-000000000001",
        "selected_index": 0,
        "correct_index": 0,
        "is_correct": true,
        "explanation": "글 첫 문장에서 꽃밭을 발견하면 춤을 춘다고 했어요."
      },
      {
        "question_id": "c0a1d2e3-0002-4aaa-8bbb-000000000002",
        "selected_index": 0,
        "correct_index": 0,
        "is_correct": true,
        "explanation": "춤은 꽃밭의 위치를 동료에게 알리는 신호예요."
      },
      {
        "question_id": "c0a1d2e3-0003-4aaa-8bbb-000000000003",
        "selected_index": 2,
        "correct_index": 0,
        "is_correct": false,
        "explanation": "글 전체는 꿀벌이 춤으로 소통하는 방식을 설명해요."
      }
    ]
  },
  "today": {
    "completed_count": 2,
    "quota": 3,
    "quota_done": false,
    "today_score": 137
  }
}
```

`max_score = 100 − 20 × reread_count`, `speed_factor`는 속도 계수 `s`(0~1, 소수 가능), `score = round(max_score × 정답률 × (0.9 + 0.1 × s))`. 위 예시는 정답 2/3, 재열람 1회, `s=1`이므로 `round(80 × 2/3 × 1.0) = 53`. `reading_speed_cpm`은 분당 글자 수(정수 반올림).

오류 `400` (답 누락·범위 오류): `invalid_input`.

오류 `409` (일시 중지 중): `attempt_paused`.

오류 `409` (이미 끝남):
```json
{
  "error": {
    "code": "invalid_state",
    "message": "이미 끝난 훈련이에요."
  }
}
```

### `POST /api/attempts/:id/abandon`

포기한다. `abandoned`, 0점. **일시 중지 중에도 허용**된다. 읽는 중·문제 풀이 중 모두 가능. 이미 끝난 attempt는 `409 invalid_state`.

요청: 없음 (`{}`).

성공 `200`:
```json
{
  "result": {
    "attempt_id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "abandoned",
    "score": 0
  },
  "today": {
    "completed_count": 2,
    "quota": 3,
    "quota_done": false,
    "today_score": 84
  }
}
```

---

## 6. 일시 중지·재시작

### `POST /api/attempts/:id/pause`

일시 중지. `reading`/`answering`이고 일시 중지 중이 아닐 때만. 읽는 중이면 읽기 시간이 멈춘다. DB 조건부 갱신이라 연타해도 한 번만 반영되고 나머지는 `409 already_paused`. **응답에 지문·문제 내용이 없다.**

요청: 없음 (`{}`).

성공 `200` (읽는 중이던 경우, `remaining_sec`은 멈춘 시점의 남은 시간):
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "reading",
    "paused": true,
    "reread_count": 0,
    "pause_count": 1,
    "remaining_sec": 41,
    "reading_phase": "first",
    "time_limit_sec": 60
  }
}
```

성공 `200` (문제 풀이 중이던 경우):
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "answering",
    "paused": true,
    "reread_count": 0,
    "pause_count": 1,
    "remaining_sec": null,
    "reading_phase": null,
    "time_limit_sec": 60
  }
}
```

오류 `409` (이미 일시 중지 중):
```json
{
  "error": {
    "code": "already_paused",
    "message": "이미 일시 중지 중이에요."
  }
}
```

오류 `409` (끝난 attempt): `invalid_state`.

### `POST /api/attempts/:id/resume`

재시작. 일시 중지 중일 때만. 읽는 중이면 **지문 본문과 남은 시간**을 돌려주고, 문제 풀이 중이면 `answering` 상태만 돌려준다 (문제는 `GET /questions`로 다시 받는다). 일시 중지 중이 아니면 `409 not_paused`.

요청: 없음 (`{}`).

성공 `200` (읽는 중 재시작 — 지문 포함):
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "reading",
    "paused": false,
    "reread_count": 0,
    "pause_count": 1,
    "remaining_sec": 41,
    "reading_phase": "first",
    "time_limit_sec": 60,
    "passage": {
      "id": "a3c1e8f0-6b2d-4f7a-8c31-9d5e2a4b7c60",
      "title": "꿀벌의 춤",
      "body": "꿀벌은 꽃밭을 발견하면 집으로 돌아와 8자 모양으로 춤을 춘다.",
      "char_count": 36,
      "time_limit_sec": 60
    }
  }
}
```

성공 `200` (문제 풀이 중 재시작 — 상태만, 문제 내용 없음):
```json
{
  "attempt": {
    "id": "5b1f2c7e-1d3a-4c8e-9a52-0f6a3b7d1e10",
    "status": "answering",
    "paused": false,
    "reread_count": 0,
    "pause_count": 1,
    "remaining_sec": null,
    "reading_phase": null,
    "time_limit_sec": 60
  }
}
```

오류 `409` (일시 중지 중이 아님):
```json
{
  "error": {
    "code": "not_paused",
    "message": "일시 중지 중이 아니에요."
  }
}
```

---

## 7. 통계와 순위

### `GET /api/stats/me`

최근 N일 일별 점수(기록 없는 날은 0점으로 채움), 평균 읽기 속도, 연속 달성일. 쿼리 `days`(기본 7, 1~30).

요청: `GET /api/stats/me?days=7`

성공 `200`:
```json
{
  "days": 7,
  "daily": [
    { "date": "2026-03-04", "score": 0, "completed_count": 0, "avg_speed_cpm": null },
    { "date": "2026-03-05", "score": 240, "completed_count": 3, "avg_speed_cpm": 405.1 },
    { "date": "2026-03-06", "score": 0, "completed_count": 0, "avg_speed_cpm": null },
    { "date": "2026-03-07", "score": 180, "completed_count": 3, "avg_speed_cpm": 398.6 },
    { "date": "2026-03-08", "score": 266, "completed_count": 3, "avg_speed_cpm": 421.0 },
    { "date": "2026-03-09", "score": 251, "completed_count": 3, "avg_speed_cpm": 430.4 },
    { "date": "2026-03-10", "score": 84, "completed_count": 1, "avg_speed_cpm": 412.3 }
  ],
  "avg_reading_speed_cpm": 412.3,
  "streak_days": 3
}
```

`daily`는 오래된 날부터 오늘까지 오름차순. `daily[].avg_speed_cpm`은 그날 `submitted`된 attempt의 분당 글자 수 평균(소수 첫째 자리 반올림)이며, 그날 `submitted`가 없으면(기록 없는 날, 포기만 한 날) `null`. `avg_reading_speed_cpm`은 조회 기간 안의 `submitted` attempt 평균이며, 없으면 `null`. `streak_days`는 오늘 또는 어제까지 이어지는, 3개를 모두 끝낸(할당량 달성) 연속 일수.

오류 `400` (`days` 범위 오류): `invalid_input`.

### `GET /api/ranking`

**내 레벨** 순위. 쿼리 `period=today|week` (필수). 상위 10명과 내 등수. 이메일·사용자 id는 없다. 평균 점수·평균 속도는 소수 첫째 자리까지 반올림한 값이며 동점은 공동 순위(1, 2, 2, 4).

요청: `GET /api/ranking?period=today`

성공 `200`:
```json
{
  "period": "today",
  "grade": 2,
  "top": [
    { "rank": 1, "nickname": "독서왕", "avg_score": 88.3, "avg_speed_cpm": 420.5, "is_me": false },
    { "rank": 2, "nickname": "책벌레", "avg_score": 80.0, "avg_speed_cpm": 395.2, "is_me": true },
    { "rank": 2, "nickname": "별빛", "avg_score": 80.0, "avg_speed_cpm": 395.2, "is_me": false }
  ],
  "me": {
    "rank": 2,
    "nickname": "책벌레",
    "avg_score": 80.0,
    "avg_speed_cpm": 395.2
  }
}
```

해당 기간에 내 기록이 없으면 `me`는 `null` (순위 대상 아님). 속도 기록이 없는 사용자의 `avg_speed_cpm`은 `null`.

성공 `200` (내 기록 없음, 순위 비어 있음):
```json
{
  "period": "week",
  "grade": 2,
  "top": [],
  "me": null
}
```

오류 `400` (`period` 누락·잘못된 값):
```json
{
  "error": {
    "code": "invalid_input",
    "message": "period는 today 또는 week여야 해요.",
    "details": [
      "period: today 또는 week"
    ]
  }
}
```

---

## 8. 상태 전이 요약

```
POST /attempts            → reading (처음 읽기)
reading  --finish-reading → answering
answering --reread        → reading (재열람, reread_count +1, 최대 4)
answering --submit        → submitted
reading/answering --abandon (일시 중지 중에도 가능) → abandoned
reading/answering --pause  → 같은 status, paused=true  (--resume → paused=false)
자정(KST) 경과 + reading/answering → abandoned (0점, 일시 중지 중이어도)
```

일시 중지 중 `finish-reading`, `reread`, `questions`, `submit`은 `409 attempt_paused`. 일시 중지는 `status`가 아니라 `paused` 플래그다.
