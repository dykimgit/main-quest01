import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../components/AuthProvider.jsx';
import { api } from '../lib/api.js';
import { errorMessage } from '../lib/errors.js';

// 홈: 오늘 진행률, 훈련 시작/이어서 하기, 지문 소진·할당량 완료 안내.
export default function Home() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [today, setToday] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [streak, setStreak] = useState(null);

  const load = useCallback(async () => {
    try {
      setToday(await api.get('/today'));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    load();
    // 연속 달성일은 부가 정보라 실패해도 홈은 그대로 보여 준다.
    api.get('/stats/me?days=1').then((s) => setStreak(s.streak_days), () => {});
  }, [load]);

  const routeFor = (a) => `/train/${a.id}/${a.status === 'reading' ? 'read' : 'quiz'}`;

  async function start() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { attempt } = await api.post('/attempts', {});
      nav(routeFor(attempt));
    } catch (e) {
      if (e.code === 'attempt_in_progress') await load(); // 이어서 하기로 바뀐다
      else if (e.code === 'quota_done' || e.code === 'no_passages_left') await load();
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  let action = null;
  if (today) {
    const a = today.attempt;
    if (a) {
      action = (
        <button onClick={() => nav(routeFor(a))}>
          {a.paused ? '일시 중지됨 · 이어서 하기' : '이어서 하기'}
        </button>
      );
    } else if (today.quota_done) {
      // A-08: 버튼은 숨기지 않고 비활성으로 보여 준다.
      action = (
        <>
          <button disabled>훈련 시작</button>
          <p className="notice">오늘 훈련을 모두 마쳤어요. 내일 또 만나요!</p>
        </>
      );
    } else if (!today.passages_left) {
      action = <p className="notice">풀 수 있는 지문이 없어요. 새 지문이 추가되면 다시 올게요.</p>;
    } else {
      action = <button onClick={start} disabled={busy}>훈련 시작</button>;
    }
  }

  return (
    <section>
      <h1>안녕, {profile.nickname}!</h1>
      {streak != null && <p className="hint">연속 달성 {streak}일{streak === 0 ? ' · 오늘 3개를 끝내면 시작돼요' : ''}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!today && !error && <p role="status">불러오는 중…</p>}
      {!today && error && <button onClick={() => { setError(''); load(); }}>다시 시도</button>}
      {today && (
        <div className="card">
          <div className="progress-text">
            오늘 진행 <strong>{today.completed_count} / {today.quota}</strong>
            <span className="hint"> · 오늘 점수 {today.today_score}점</span>
          </div>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={today.quota} aria-valuenow={today.completed_count}>
            <div style={{ width: `${Math.min(100, (today.completed_count / today.quota) * 100)}%` }} />
          </div>
          {action}
        </div>
      )}
    </section>
  );
}
