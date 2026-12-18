// 목업 훈련 API (M7): today / attempts / finish-reading / pause / resume / abandon.
// 계약(API_CONTRACT.md 3~4, 6절)의 응답 모양과 서버 측 시간 규칙을 단순하게 흉내 낸다.
// 점수·시간·상태는 여기(가짜 서버)가 정하고, 화면은 응답만 쓴다.
// M8: questions / reread / submit 추가. 정답·해설은 mock/questions.js에만 있고 submit 응답에서만 내보낸다.
import { timescale } from './time.js';
import { QUESTIONS } from './questions.js';

const KEY = 'mock_train';
const QUOTA = 3;
const GRACE_SEC = 2; // 만료 직전 호출을 시간 만료로 보는 유예 (기술명세서 6절)

// 목업 지문 15개(레벨별 5개, db 시드와 같은 규모). 5개를 다 풀면 "풀 수 있는 지문이 없어요"를 볼 수 있다.
const P = (id, grade, limit, title, body) => ({ id: `mock-passage-${id}`, grade, time_limit_sec: limit, title, body });
export const PASSAGES = [
  P(1, 1, 30, '꿀벌의 춤', '꿀벌은 꽃밭을 발견하면 집으로 돌아와 8자 모양으로 춤을 춥니다. 춤의 방향은 꿀이 있는 방향을, 춤의 빠르기는 꿀까지의 거리를 알려 줍니다. 덕분에 동료 벌들은 헤매지 않고 꽃밭을 찾아갑니다.'),
  P(2, 1, 60, '무지개는 왜 생길까', '무지개는 햇빛이 공기 중의 작은 물방울을 지날 때 생깁니다. 햇빛은 여러 색의 빛이 섞여 있는데, 물방울 속에서 꺾이는 정도가 색마다 달라 빛이 갈라져 보입니다. 그래서 비가 그친 뒤 해를 등지고 서면 빨강부터 보라까지 띠 모양의 무지개를 볼 수 있습니다.'),
  P(3, 1, 60, '종이의 탄생', '종이는 약 2000년 전 중국에서 만들어졌다고 전해집니다. 처음에는 나무껍질과 낡은 천을 잘게 부수어 물에 풀고, 얇게 떠서 말려 만들었습니다. 종이가 널리 퍼지면서 책을 만들기 쉬워졌고, 지식이 더 많은 사람에게 전해졌습니다.'),
  P(4, 1, 120, '갯벌이 소중한 까닭', '갯벌은 밀물 때는 바닷물에 잠기고 썰물 때는 모습을 드러내는 평평한 땅입니다. 갯벌에는 조개, 게, 갯지렁이 같은 많은 생물이 살고, 이들을 먹이로 삼는 철새들이 먼 곳에서 찾아옵니다. 또한 갯벌은 오염 물질을 걸러 내 바다를 깨끗하게 해 주고, 큰 파도의 힘을 줄여 해안을 지켜 줍니다. 이처럼 갯벌은 생물의 보금자리이자 자연의 정수기 역할을 하므로, 함부로 메우거나 개발하지 않도록 우리 모두가 관심을 가져야 합니다.'),
  P(5, 2, 30, '번개와 천둥', '번개가 칠 때 공기는 순식간에 뜨거워지며 부풀어 오릅니다. 이때 생기는 큰 소리가 천둥입니다. 빛이 소리보다 훨씬 빨라서 번쩍임을 먼저 보고 소리를 나중에 듣게 됩니다.'),
  P(6, 2, 60, '탄소 발자국', '탄소 발자국은 물건을 만들고 쓰고 버리는 모든 과정에서 나오는 이산화탄소의 양을 말합니다. 같은 옷이라도 멀리서 운반해 오거나 자주 버리면 탄소 발자국이 커집니다. 가까운 곳의 물건을 오래 쓰는 습관이 지구의 온도가 오르는 속도를 늦추는 데 도움이 됩니다.'),
  P(7, 2, 60, '훈민정음 만들기', '세종 대왕은 백성이 쉽게 읽고 쓸 수 있도록 훈민정음을 만들었습니다. 자음은 소리를 낼 때 입과 혀의 모양을 본떠 만들었고, 모음은 하늘, 땅, 사람의 모습을 본떠 만들었습니다. 그래서 적은 수의 글자로 많은 소리를 나타낼 수 있습니다.'),
  P(8, 2, 120, '인공지능과 일자리', '인공지능은 반복적이고 규칙이 분명한 일을 빠르게 처리하기 때문에, 일부 직업은 하는 일이 크게 달라질 것이라고 합니다. 그러나 역사를 보면 새로운 기술은 사라지는 일자리만큼 새로운 일자리를 만들어 왔습니다. 증기 기관이 나왔을 때도, 컴퓨터가 나왔을 때도 그랬습니다. 중요한 것은 기술을 두려워하기보다 기술이 할 수 없는 일, 예를 들어 공감하고 협력하고 새로운 문제를 찾아내는 능력을 기르는 것입니다. 변화에 맞추어 계속 배우는 태도가 앞으로 더욱 필요합니다.'),
  P(9, 3, 60, '속담 속의 과학', '"가는 날이 장날이다"처럼 속담에는 생활 경험에서 얻은 지혜가 담겨 있습니다. "제비가 낮게 날면 비가 온다"는 속담은 습도가 높아지면 곤충이 낮게 날고, 그 곤충을 잡으려는 제비도 낮게 난다는 관찰에서 나왔습니다. 이처럼 속담은 오랜 관찰의 기록이기도 합니다.'),
  P(10, 3, 120, '미디어를 읽는 눈', '우리는 하루에도 수많은 뉴스와 영상을 접합니다. 그런데 모든 정보가 사실인 것은 아닙니다. 같은 사건도 누가 어떤 목적으로 전하느냐에 따라 강조하는 부분이 달라지고, 때로는 일부러 틀린 내용이 퍼지기도 합니다. 그래서 정보를 받아들일 때는 출처가 믿을 만한지, 근거가 제시되었는지, 다른 자료와 비교해도 같은 내용인지 확인하는 습관이 필요합니다. 이렇게 비판적으로 읽는 능력은 정보가 넘치는 시대를 살아가는 데 꼭 필요한 힘입니다.'),
  P(11, 1, 30, '개미의 길 찾기', '개미는 먹이를 발견하면 땅에 냄새 물질을 남기며 집으로 돌아옵니다. 다른 개미들은 이 냄새를 따라 먹이가 있는 곳까지 줄지어 갑니다. 그래서 작은 개미들도 먼 길을 헤매지 않고 먹이를 나를 수 있습니다.'),
  P(12, 2, 60, '소금의 쓰임', '소금은 음식의 간을 맞출 뿐 아니라 음식이 상하는 것을 막는 데에도 쓰입니다. 소금에 절이면 세균이 살기 어려워져서 음식을 오래 보관할 수 있습니다. 생선이나 채소를 절이는 방법이 그 예입니다. 다만 너무 많이 먹으면 건강에 해로우므로 알맞게 먹어야 합니다.'),
  P(13, 3, 30, '시차 피로', '비행기로 멀리 여행하면 몸의 시계와 그곳의 시간이 맞지 않아 시차 피로를 겪습니다. 낮에는 졸리고 밤에는 잠이 오지 않습니다. 햇빛을 쬐며 그곳의 시간에 맞춰 생활하면 며칠 안에 적응할 수 있습니다.'),
  P(14, 3, 60, '플라스틱과 바다', '플라스틱은 가볍고 튼튼해서 생활 곳곳에 쓰이지만 자연에서 거의 썩지 않습니다. 바다로 흘러든 플라스틱은 햇빛과 파도에 잘게 부서져 작은 알갱이가 되고, 이를 먹이로 착각한 물고기와 바닷새의 몸속에 쌓입니다. 이 문제를 줄이려면 일회용품을 덜 쓰고, 쓴 플라스틱은 분리하여 배출하는 작은 실천이 필요합니다.'),
  P(15, 3, 120, '도서관의 변화', '예전의 도서관은 책을 빌리고 조용히 읽는 곳이었습니다. 그러나 정보를 얻는 방법이 다양해지면서 도서관의 모습도 달라지고 있습니다. 요즘 도서관에는 전자책과 오디오북이 있고, 영상을 편집하거나 3D 프린터를 써 볼 수 있는 공간도 생겼습니다. 또 주민들이 모여 토론하고 강연을 듣는 문화 공간의 역할도 합니다. 이런 변화는 도서관이 단순히 책을 보관하는 곳을 넘어 사람들이 함께 배우고 만드는 공간으로 바뀌고 있음을 보여 줍니다. 앞으로도 도서관은 사회가 필요로 하는 모습에 맞추어 계속 달라질 것입니다.'),
];
const passageOf = (a) => PASSAGES.find((p) => p.id === a.passage_id);

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
};
const save = (all) => localStorage.setItem(KEY, JSON.stringify(all));

const err = (status, code, message) => ({ status, body: { error: { code, message } } });
const ok = (body, status = 200) => ({ status, body });
const kstDate = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `mock-${Date.now()}-${Math.random().toString(16).slice(2)}`);

const isActive = (a) => a.status === 'reading' || a.status === 'answering';

// 활성 읽기 시간(초): 저장된 누적 + (일시 중지가 아니면 지금까지 흐른 시간). 배속을 곱한다.
// 실제 시각(Date.now) 기반이라 새로고침해도 이어진다.
function activeSec(a) {
  const L = passageOf(a).time_limit_sec;
  const running = a.paused_at || a.read_window_started_at == null ? 0 : ((Date.now() - a.read_window_started_at) / 1000) * timescale;
  return Math.min(L, a.read_window_used_sec + running);
}
const remainingSec = (a) => Math.max(0, Math.floor(passageOf(a).time_limit_sec - activeSec(a)));

function view(a, withPassage) {
  const p = passageOf(a);
  const reading = a.status === 'reading';
  const out = {
    id: a.id,
    status: a.status,
    paused: !!a.paused_at,
    reread_count: a.reread_count,
    pause_count: a.pause_count,
    remaining_sec: reading ? remainingSec(a) : null,
    reading_phase: reading ? (a.reading_sec != null ? 'reread' : 'first') : null,
    time_limit_sec: p.time_limit_sec,
  };
  // 일시 중지 중에는 passage 키 자체를 넣지 않는다.
  if (withPassage && reading && !a.paused_at) {
    out.passage = { id: p.id, title: p.title, body: p.body, char_count: p.body.length, time_limit_sec: p.time_limit_sec };
  }
  return out;
}

// 읽기 종료를 서버가 확정한다. 처음 읽기에서만 reading_sec·finish_reason을 기록한다.
function finishReading(a) {
  const L = passageOf(a).time_limit_sec;
  const active = activeSec(a);
  if (a.reading_sec == null) {
    const timeout = active >= L - GRACE_SEC;
    a.reading_sec = timeout ? L : Math.min(Math.round(active), L);
    a.finish_reason = timeout ? 'timeout' : 'early';
  }
  a.status = 'answering';
  a.read_window_started_at = null;
}

function todaySummary(list, date) {
  const done = list.filter((a) => a.kst_date === date && (a.status === 'submitted' || a.status === 'abandoned'));
  return {
    completed_count: done.length,
    quota: QUOTA,
    quota_done: done.length >= QUOTA,
    today_score: done.reduce((s, a) => s + (a.score ?? 0), 0),
  };
}

// 조회·요청 시점 정리: 자정이 지난 미완료는 포기(0점), 시간이 다 된 읽기는 서버가 종료 처리.
function sweep(list, date) {
  for (const a of list) {
    if (!isActive(a)) continue;
    if (a.kst_date < date) {
      a.status = 'abandoned';
      a.score = 0;
      a.paused_at = null;
    } else if (a.status === 'reading' && !a.paused_at && remainingSec(a) <= 0) {
      finishReading(a);
    }
  }
}

const ID_ROUTE = /^(GET|POST) \/attempts\/([^/]+)\/(finish-reading|pause|resume|abandon|questions|reread|submit)$/;
const MAX_REREAD = 4;
const questionsOf = (a) => QUESTIONS[Number(a.passage_id.replace('mock-passage-', ''))].map((q, i) => ({ ...q, id: `mock-q-${a.passage_id}-${i + 1}`, seq: i + 1 }));

// 점수 공식 (PRD 4절): round((100 − 20n) × 정답률 × (0.9 + 0.1 × s)), s = clamp((L − t) / (0.4L), 0, 1)
function submitAnswers(a, answers) {
  const qs = questionsOf(a);
  const L = passageOf(a).time_limit_sec;
  const valid =
    Array.isArray(answers) &&
    answers.length === qs.length &&
    qs.every((q) => answers.filter((x) => x?.question_id === q.id && Number.isInteger(x.selected_index) && x.selected_index >= 0 && x.selected_index < q.choices.length).length === 1);
  if (!valid) return null;
  const detail = qs.map((q) => {
    const sel = answers.find((x) => x.question_id === q.id).selected_index;
    return { question_id: q.id, selected_index: sel, correct_index: q.correct, is_correct: sel === q.correct, explanation: q.explanation };
  });
  const correct = detail.filter((d) => d.is_correct).length;
  const t = a.reading_sec ?? L;
  const s = Math.min(1, Math.max(0, (L - t) / (0.4 * L)));
  const maxScore = 100 - 20 * a.reread_count;
  a.status = 'submitted';
  a.score = Math.round(maxScore * (correct / qs.length) * (0.9 + 0.1 * s));
  return {
    attempt_id: a.id,
    status: 'submitted',
    correct_count: correct,
    total_count: qs.length,
    reread_count: a.reread_count,
    reading_sec: t,
    finish_reason: a.finish_reason,
    time_limit_sec: L,
    max_score: maxScore,
    speed_factor: Math.round(s * 1000) / 1000,
    score: a.score,
    reading_speed_cpm: Math.round((passageOf(a).body.length / Math.max(t, 1)) * 60),
    answers: detail,
  };
}

// 처리하지 않는 경로는 null을 돌려준다.
export function handleTraining(route, uid, profile, body) {
  const m = ID_ROUTE.exec(route);
  const known = route === 'GET /today' || route === 'POST /attempts' || (m && (m[3] === 'questions') === (m[1] === 'GET'));
  if (!known) return null;
  if (!profile) return err(404, 'profile_required', '닉네임과 레벨을 먼저 정해 주세요.');

  const all = load();
  const list = (all[uid] ??= []);
  const date = kstDate();
  sweep(list, date);

  let res;
  if (route === 'GET /today') {
    const attempt = list.find(isActive);
    const solved = new Set(list.map((a) => a.passage_id));
    res = ok({
      date,
      ...todaySummary(list, date),
      passages_left: PASSAGES.some((p) => p.grade === profile.grade && !solved.has(p.id)),
      attempt: attempt ? view(attempt, true) : null,
    });
  } else if (route === 'POST /attempts') {
    const summary = todaySummary(list, date);
    const solved = new Set(list.map((a) => a.passage_id));
    const pool = PASSAGES.filter((p) => p.grade === profile.grade && !solved.has(p.id));
    if (list.some(isActive)) res = err(409, 'attempt_in_progress', '진행 중인 훈련이 있어요. 이어서 해 주세요.');
    else if (summary.quota_done) res = err(409, 'quota_done', '오늘 훈련을 모두 마쳤어요.');
    else if (pool.length === 0) res = err(409, 'no_passages_left', '풀 수 있는 지문이 없어요.');
    else {
      const p = pool[Math.floor(Math.random() * pool.length)];
      const a = {
        id: uuid(),
        passage_id: p.id,
        status: 'reading',
        kst_date: date,
        paused_at: null,
        pause_count: 0,
        reread_count: 0,
        read_window_started_at: Date.now(),
        read_window_used_sec: 0,
        reading_sec: null,
        finish_reason: null,
        score: null,
      };
      list.push(a);
      res = ok({ attempt: view(a, true) }, 201);
    }
  } else {
    const [, , id, action] = m;
    const a = list.find((x) => x.id === id);
    if (!a) res = err(404, 'not_found', '찾을 수 없어요.');
    else if (action === 'abandon') {
      if (!isActive(a)) res = err(409, 'invalid_state', '지금은 할 수 없는 동작이에요.');
      else {
        a.status = 'abandoned';
        a.score = 0;
        a.paused_at = null;
        const { completed_count, quota, quota_done, today_score } = todaySummary(list, date);
        res = ok({
          result: { attempt_id: a.id, status: 'abandoned', score: 0 },
          today: { completed_count, quota, quota_done, today_score },
        });
      }
    } else if (!isActive(a)) res = err(409, 'invalid_state', '지금은 할 수 없는 동작이에요.');
    else if (action === 'finish-reading') {
      if (a.paused_at) res = err(409, 'attempt_paused', '일시 중지 중이에요. 재시작한 뒤 다시 시도해 주세요.');
      else if (a.status !== 'reading') res = err(409, 'invalid_state', '지금은 할 수 없는 동작이에요.');
      else {
        finishReading(a);
        res = ok({ attempt: view(a, false), finish_reason: a.finish_reason });
      }
    } else if (action === 'questions' || action === 'reread' || action === 'submit') {
      if (a.paused_at) res = err(409, 'attempt_paused', '일시 중지 중이에요. 재시작한 뒤 다시 시도해 주세요.');
      else if (a.status !== 'answering') res = err(409, 'invalid_state', action === 'questions' ? '지금은 문제를 볼 수 없어요.' : '지금은 할 수 없는 동작이에요.');
      else if (action === 'questions') {
        // 정답·해설은 넣지 않는다.
        res = ok({ attempt: view(a, false), questions: questionsOf(a).map(({ id, seq, prompt, choices }) => ({ id, seq, type: 'choice', prompt, choices })) });
      } else if (action === 'reread') {
        if (a.reread_count >= MAX_REREAD) res = err(409, 'reread_limit', '다시 읽기는 최대 4번까지 할 수 있어요.');
        else {
          a.reread_count += 1;
          a.status = 'reading';
          a.read_window_used_sec = 0;
          a.read_window_started_at = Date.now();
          res = ok({ attempt: view(a, true) });
        }
      } else {
        const result = submitAnswers(a, body?.answers);
        if (!result) res = err(400, 'invalid_input', '입력값을 확인해 주세요.');
        else res = ok({ result, today: todaySummary(list, date) });
      }
    } else if (action === 'pause') {
      if (a.paused_at) res = err(409, 'already_paused', '이미 일시 중지 중이에요.');
      else {
        if (a.status === 'reading') {
          a.read_window_used_sec = activeSec(a); // 멈춘 시점까지 합산 (상한 L)
          a.read_window_started_at = null;
        }
        a.paused_at = Date.now();
        a.pause_count += 1;
        res = ok({ attempt: view(a, false) });
      }
    } else if (action === 'resume') {
      if (!a.paused_at) res = err(409, 'not_paused', '일시 중지 중이 아니에요.');
      else {
        a.paused_at = null;
        if (a.status === 'reading') a.read_window_started_at = Date.now();
        res = ok({ attempt: view(a, true) });
      }
    }
  }
  save(all);
  return res;
}
