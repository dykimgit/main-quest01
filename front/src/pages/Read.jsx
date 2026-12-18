import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { errorMessage } from '../lib/errors.js';
import { useCountdown } from '../lib/useCountdown.js';
import Hourglass from '../components/Hourglass.jsx';

// 읽기 화면. 지문은 서버 응답(passage)이 있을 때만 그린다 — 일시 중지 중에는 응답에 없으므로 DOM에도 없다.
// 시간은 서버가 준 remaining_sec만 기준으로 하고, 0이 되면 지문을 즉시 지우고 finish-reading을 호출한다.
export default function Read() {
  const { attemptId } = useParams();
  const nav = useNavigate();
  const [state, setState] = useState({ status: 'loading' }); // loading | ready | error
  const [attempt, setAttempt] = useState(null);
  const [base, setBase] = useState({ sec: 0, key: 0 });
  const [hidden, setHidden] = useState(false); // 시간 만료·종료 처리 중에는 지문을 그리지 않는다
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const keyRef = useRef(0);

  const apply = useCallback((a) => {
    setAttempt(a);
    setBase({ sec: a.remaining_sec ?? 0, key: ++keyRef.current });
  }, []);

  // 진행 중 attempt를 서버에서 복구 (새로고침·이탈 후 복귀)
  const load = useCallback(async () => {
    try {
      const today = await api.get('/today');
      const a = today.attempt;
      if (!a) return nav('/', { replace: true });
      if (a.id !== attemptId) return nav(`/train/${a.id}/${a.status === 'reading' ? 'read' : 'quiz'}`, { replace: true });
      if (a.status === 'answering') return nav(`/train/${a.id}/quiz`, { replace: true });
      setHidden(false);
      apply(a);
      setState({ status: 'ready' });
    } catch (e) {
      setState({ status: 'error', message: errorMessage(e) });
    }
  }, [attemptId, apply, nav]);

  useEffect(() => {
    load();
  }, [load]);

  const finish = useCallback(async () => {
    setHidden(true);
    setBusy(true);
    try {
      await api.post(`/attempts/${attemptId}/finish-reading`, {});
      nav(`/train/${attemptId}/quiz`, { replace: true });
    } catch (e) {
      // 다른 곳에서 일시 중지했거나 상태가 바뀐 경우: 서버 상태를 다시 읽는다
      setMessage(errorMessage(e));
      await load();
      setBusy(false);
    }
  }, [attemptId, load, nav]);

  const paused = !!attempt?.paused;
  const reading = state.status === 'ready' && attempt?.status === 'reading';
  const left = useCountdown(base, reading && !paused && !hidden, finish);

  async function act(path, onOk) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const res = await api.post(`/attempts/${attemptId}/${path}`, {});
      onOk(res);
    } catch (e) {
      setMessage(errorMessage(e));
      if (['already_paused', 'not_paused', 'invalid_state', 'attempt_paused'].includes(e.code)) await load();
    } finally {
      setBusy(false);
    }
  }
  const pause = () => act('pause', (r) => apply(r.attempt));
  const resume = () => act('resume', (r) => { setHidden(false); apply(r.attempt); });
  const abandon = () => {
    if (!window.confirm('정말 포기할까요? 이 지문은 0점이 되고 다시 풀 수 없어요.')) return;
    act('abandon', () => nav('/', { replace: true }));
  };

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

  const passage = attempt.passage; // 일시 중지 중이면 응답에 없다
  const limit = attempt.time_limit_sec;
  const shown = Math.ceil(left);

  return (
    <section className="read">
      <div className="read-head">
        <Hourglass ratio={paused ? base.sec / limit : left / limit} running={!paused && !hidden} />
        <div>
          <div className="countdown" aria-live="off">{paused ? Math.ceil(base.sec) : shown}초</div>
          <div className="hint">
            {attempt.reading_phase === 'reread' ? '다시 읽는 중' : '읽기'} · 제한 시간 {limit}초
          </div>
        </div>
      </div>

      {paused ? (
        <div className="card paused-box" role="status">
          <h2>일시 중지됨</h2>
          <p>지문이 가려졌어요. 시간도 멈췄어요. 준비되면 재시작을 눌러 주세요.</p>
          <button onClick={resume} disabled={busy}>재시작</button>
        </div>
      ) : (
        !hidden && passage && (
          <article className="passage">
            <h2>{passage.title}</h2>
            <p>{passage.body}</p>
          </article>
        )
      )}

      {hidden && !paused && <p className="center">지문을 숨기고 문제로 넘어가는 중…</p>}
      {message && <p className="error">{message}</p>}

      <div className="actions">
        {!paused && <button onClick={finish} disabled={busy || hidden}>다 읽었어요</button>}
        {!paused && <button className="secondary" onClick={pause} disabled={busy || hidden}>일시 중지</button>}
        <button className="danger" onClick={abandon} disabled={busy}>포기</button>
      </div>
    </section>
  );
}
