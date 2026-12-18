import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { errorMessage } from '../lib/errors.js';

// 결과 화면. 점수·정답·해설은 submit 응답(서버)이 준 값을 그대로 보여 준다. 화면에서 다시 계산하지 않는다.
// 제출 직후 Quiz가 sessionStorage에 넣어 둔 응답을 읽는다(계약에 결과 재조회 API는 없다).
export default function Result() {
  const { attemptId } = useParams();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  let data = null;
  try {
    data = JSON.parse(sessionStorage.getItem(`quiz_result:${attemptId}`));
  } catch {
    data = null;
  }
  if (!data?.result) return <Navigate to="/" replace />;
  const { result: r, today, questions } = data;
  const qOf = (id) => questions.find((q) => q.id === id);

  async function next() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { attempt } = await api.post('/attempts', {});
      nav(`/train/${attempt.id}/read`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <section className="result">
      <div className="card">
        <h1>결과</h1>
        <div className="big-score"><strong>{r.score}</strong>점</div>
        <p className="hint">
          만점 기준 {r.max_score}점 × 정답률 {r.correct_count}/{r.total_count} × (0.9 + 0.1 × 속도 계수 {r.speed_factor}) = {r.score}점
        </p>
        <ul className="breakdown">
          <li>다시 읽기 {r.reread_count}회 → 만점 기준 {r.max_score}점 (100 − 20 × {r.reread_count})</li>
          <li>정답 {r.correct_count}개 / {r.total_count}문제</li>
          <li>
            읽은 시간 {r.reading_sec}초 / 제한 {r.time_limit_sec}초 ({r.finish_reason === 'early' ? '일찍 끝냈어요' : '시간이 다 되어 자동으로 숨겨졌어요'})
          </li>
          <li>읽기 속도 분당 {r.reading_speed_cpm}자</li>
        </ul>
        <p className="hint">오늘 {today.completed_count} / {today.quota} 완료 · 오늘 점수 {today.today_score}점</p>
      </div>

      {r.answers.map((a, i) => {
        const q = qOf(a.question_id);
        return (
          <div key={a.question_id} className={`card answer ${a.is_correct ? 'right' : 'wrong'}`}>
            <h3>{i + 1}. {q?.prompt} <span>{a.is_correct ? '정답' : '오답'}</span></h3>
            <p>내 답: {q?.choices[a.selected_index]}</p>
            {!a.is_correct && <p>정답: {q?.choices[a.correct_index]}</p>}
            <p className="hint">{a.explanation}</p>
          </div>
        );
      })}

      {error && <p className="error">{error}</p>}
      <div className="actions">
        {!today.quota_done && <button onClick={next} disabled={busy}>다음 지문</button>}
        <Link to="/" className="button-link">홈으로</Link>
      </div>
    </section>
  );
}
