import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { errorMessage } from '../lib/errors.js';

const MAX_REREAD = 4;
const PENALTY = 20;
const ansKey = (id) => `quiz_answers:${id}`;
const resultKey = (id) => `quiz_result:${id}`;

// 선택해 둔 답은 화면 상태 + sessionStorage에만 둔다(일시 중지·재열람·새로고침 후에도 유지).
// 점수·정답·상태 판단에는 쓰지 않고, 제출 때 서버에 그대로 보낼 뿐이다.
function loadAnswers(id) {
  try {
    return JSON.parse(sessionStorage.getItem(ansKey(id))) ?? {};
  } catch {
    return {};
  }
}

// 문제 풀이 화면. 문제·선택지는 서버가 준 questions가 있을 때만 그린다.
// 일시 중지 중에는 questions를 비우므로(서버도 409) DOM에 문제가 남지 않는다.
export default function Quiz() {
  const { attemptId } = useParams();
  const nav = useNavigate();
  const [state, setState] = useState({ status: 'loading' }); // loading | ready | error
  const [attempt, setAttempt] = useState(null);
  const [questions, setQuestions] = useState(null);
  const [answers, setAnswers] = useState(() => loadAnswers(attemptId));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const today = await api.get('/today');
      const a = today.attempt;
      if (!a) return nav('/', { replace: true });
      if (a.id !== attemptId) return nav(`/train/${a.id}/${a.status === 'reading' ? 'read' : 'quiz'}`, { replace: true });
      if (a.status === 'reading') return nav(`/train/${a.id}/read`, { replace: true });
      setAttempt(a);
      if (a.paused) {
        setQuestions(null);
      } else {
        const res = await api.get(`/attempts/${attemptId}/questions`);
        setAttempt(res.attempt);
        setQuestions(res.questions);
      }
      setState({ status: 'ready' });
    } catch (e) {
      setState({ status: 'error', message: errorMessage(e) });
    }
  }, [attemptId, nav]);

  useEffect(() => {
    load();
  }, [load]);

  const select = (qid, idx) => {
    const next = { ...answers, [qid]: idx };
    setAnswers(next);
    sessionStorage.setItem(ansKey(attemptId), JSON.stringify(next));
  };

  async function act(path, body, onOk) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      onOk(await api.post(`/attempts/${attemptId}/${path}`, body));
    } catch (e) {
      setMessage(errorMessage(e));
      if (['already_paused', 'not_paused', 'invalid_state', 'attempt_paused', 'reread_limit'].includes(e.code)) await load();
    } finally {
      setBusy(false);
    }
  }

  const pause = () =>
    act('pause', {}, (r) => {
      setQuestions(null); // 문제·선택지를 화면에서 즉시 제거
      setAttempt(r.attempt);
    });
  const resume = () => act('resume', {}, () => load());
  const reread = () => act('reread', {}, (r) => nav(`/train/${r.attempt.id}/read`));
  const abandon = () => {
    if (!window.confirm('정말 포기할까요? 이 지문은 0점이 되고 다시 풀 수 없어요.')) return;
    act('abandon', {}, () => {
      sessionStorage.removeItem(ansKey(attemptId));
      nav('/', { replace: true });
    });
  };
  const submit = () =>
    act(
      'submit',
      { answers: questions.map((q) => ({ question_id: q.id, selected_index: answers[q.id] })) },
      (r) => {
        // 결과 화면용으로 서버 응답과 (정답 없는) 문제 본문을 보관한다.
        sessionStorage.setItem(resultKey(attemptId), JSON.stringify({ ...r, questions }));
        sessionStorage.removeItem(ansKey(attemptId));
        nav(`/train/${attemptId}/result`, { replace: true });
      },
    );

  if (state.status === 'loading') return <p className="center">불러오는 중…</p>;
  if (state.status === 'error') {
    return (
      <section className="card">
        <p className="error" role="alert">{state.message}</p>
        <button onClick={load}>다시 시도</button>
        <Link to="/">홈으로</Link>
      </section>
    );
  }

  const paused = !!attempt.paused;
  const used = attempt.reread_count;
  const left = MAX_REREAD - used;
  const maxNow = 100 - PENALTY * used;
  const allAnswered = questions && questions.every((q) => Number.isInteger(answers[q.id]));

  return (
    <section className="quiz">
      <div className="card score-cap" role="status">
        지금 만점 기준 <strong>{maxNow}점</strong>
        {used > 0 && <span className="hint"> · 다시 읽기 {used}회 사용</span>}
      </div>

      {paused ? (
        <div className="card paused-box" role="status">
          <h2>일시 중지됨</h2>
          <p>문제가 가려졌어요. 선택해 둔 답은 그대로 있어요. 준비되면 재시작을 눌러 주세요.</p>
          <button onClick={resume} disabled={busy}>재시작</button>
        </div>
      ) : (
        questions &&
        questions.map((q) => (
          <fieldset key={q.id} className="question">
            <legend>{q.seq}. {q.prompt}</legend>
            {q.choices.map((c, i) => (
              <label key={i} className="choice">
                <input type="radio" name={q.id} checked={answers[q.id] === i} onChange={() => select(q.id, i)} />
                <span>{c}</span>
              </label>
            ))}
          </fieldset>
        ))
      )}

      {message && <p className="error">{message}</p>}

      <div className="actions">
        {!paused && <button onClick={submit} disabled={busy || !allAnswered}>제출</button>}
        {!paused && (
          <button className="secondary" onClick={reread} disabled={busy || left <= 0}>
            {left > 0 ? `지문 다시 읽기 (남은 ${left}회, −${PENALTY}점)` : '다시 읽기를 모두 썼어요'}
          </button>
        )}
        {!paused && <button className="secondary" onClick={pause} disabled={busy}>일시 중지</button>}
        <button className="danger" onClick={abandon} disabled={busy}>포기</button>
      </div>
      {!paused && !allAnswered && <p className="hint">3문제 모두 답을 고르면 제출할 수 있어요.</p>}
    </section>
  );
}
