import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Loading, ErrorBox } from '../components/Status.jsx';

const QUOTA = 3;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const label = (d) => {
  const [, m, day] = d.split('-');
  return `${Number(m)}/${Number(day)}`;
};
const weekday = (d) => WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()];
const fmt = (v) => (v == null ? '-' : v);

// 막대(일별 점수)와 꺾은선(일별 속도, 없는 날은 끊김)을 SVG로 그린다. 값은 텍스트(React 노드)로만 넣는다.
function Charts({ daily }) {
  const W = 320, H = 110, pad = 6;
  const step = (W - pad * 2) / daily.length;
  const maxScore = Math.max(100, ...daily.map((d) => d.score));
  const speeds = daily.map((d) => d.avg_speed_cpm);
  const known = speeds.filter((s) => s != null);
  const lo = known.length ? Math.min(...known) : 0;
  const hi = known.length ? Math.max(...known) : 1;
  const y = (s) => H - pad - ((s - lo) / Math.max(hi - lo, 1)) * (H - pad * 2);
  const segs = [];
  let cur = [];
  speeds.forEach((s, i) => {
    if (s == null) {
      if (cur.length) segs.push(cur), (cur = []);
    } else cur.push([pad + step * i + step / 2, y(s)]);
  });
  if (cur.length) segs.push(cur);
  return (
    <>
      <h2>일별 점수</h2>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="일별 점수 막대 그래프">
        {daily.map((d, i) => {
          const h = (d.score / maxScore) * (H - pad * 2);
          return <rect key={d.date} x={pad + step * i + step * 0.15} y={H - pad - h} width={step * 0.7} height={Math.max(h, d.score ? 1 : 0)} rx="2" className="bar" />;
        })}
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} className="axis" />
      </svg>
      <h2>읽기 속도 추이 <span className="hint">(분당 글자 수)</span></h2>
      {known.length === 0 ? (
        <p className="hint">아직 속도 기록이 없어요.</p>
      ) : (
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="일별 읽기 속도 꺾은선 그래프">
          {segs.map((seg, k) =>
            seg.length > 1 ? <polyline key={k} points={seg.map((p) => p.join(',')).join(' ')} className="line" /> : null,
          )}
          {segs.flat().map(([cx, cy], k) => <circle key={k} cx={cx} cy={cy} r="3" className="dot" />)}
          <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} className="axis" />
        </svg>
      )}
    </>
  );
}

export default function Stats() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    setData(null);
    try {
      setData(await api.get(`/stats/me?days=${days}`));
    } catch (e) {
      setError(e);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section>
      <h1>내 기록</h1>
      <div className="tabs" role="tablist" aria-label="기간">
        {[7, 14, 30].map((n) => (
          <button key={n} role="tab" aria-selected={days === n} className={days === n ? 'tab on' : 'tab'} onClick={() => setDays(n)}>
            최근 {n}일
          </button>
        ))}
      </div>
      {error && <ErrorBox error={error} onRetry={load} />}
      {!error && !data && <Loading />}
      {data && (
        <>
          <div className="card summary">
            <div><span className="hint">연속 달성일</span><strong>{data.streak_days}일</strong></div>
            <div><span className="hint">평균 읽기 속도</span><strong>{data.avg_reading_speed_cpm == null ? '아직 없어요' : `${data.avg_reading_speed_cpm}자/분`}</strong></div>
          </div>
          <div className="card">
            <h2>달성 달력 <span className="hint">(하루 {QUOTA}개 모두 끝내면 달성)</span></h2>
            <div className="cal">
              {data.daily.map((d) => (
                <div key={d.date} className={d.completed_count >= QUOTA ? 'day done' : d.completed_count ? 'day part' : 'day'} title={`${d.date} ${d.completed_count}/${QUOTA}`}>
                  <span>{label(d.date)}</span>
                  <b>{d.completed_count >= QUOTA ? '✓' : `${d.completed_count}/${QUOTA}`}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <Charts daily={data.daily} />
          </div>
          <div className="card">
            <h2>일별 기록</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>날짜</th><th>점수</th><th>완료</th><th>속도</th></tr>
                </thead>
                <tbody>
                  {[...data.daily].reverse().map((d) => (
                    <tr key={d.date} className={d.completed_count === 0 ? 'empty' : ''}>
                      <td>{label(d.date)} ({weekday(d.date)})</td>
                      <td>{d.score}점</td>
                      <td>{d.completed_count}/{QUOTA}</td>
                      <td>{fmt(d.avg_speed_cpm)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint">기록이 없는 날은 0점이에요. 속도는 분당 글자 수예요.</p>
          </div>
        </>
      )}
    </section>
  );
}
