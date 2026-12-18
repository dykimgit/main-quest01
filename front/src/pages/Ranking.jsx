import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Loading, ErrorBox } from '../components/Status.jsx';

const TABS = [['today', '오늘'], ['week', '최근 7일']];
const fmt = (v) => (v == null ? '-' : v);

function Row({ r, me }) {
  return (
    <tr className={me ? 'me' : ''} aria-current={me ? 'true' : undefined}>
      <td>{r.rank}</td>
      <td>{r.nickname}{me && <span className="badge">나</span>}</td>
      <td>{r.avg_score}점</td>
      <td>{fmt(r.avg_speed_cpm)}</td>
    </tr>
  );
}

export default function Ranking() {
  const [period, setPeriod] = useState('today');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    setData(null);
    try {
      setData(await api.get(`/ranking?period=${period}`));
    } catch (e) {
      setError(e);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  const inTop = data?.top.some((r) => r.is_me);

  return (
    <section>
      <h1>순위</h1>
      <p className="hint">같은 레벨{data ? `(중${data.grade})` : ''} 친구끼리 비교해요. 안 푼 지문은 0점으로 계산해요.</p>
      <div className="tabs" role="tablist" aria-label="기간">
        {TABS.map(([k, name]) => (
          <button key={k} role="tab" aria-selected={period === k} className={period === k ? 'tab on' : 'tab'} onClick={() => setPeriod(k)}>
            {name}
          </button>
        ))}
      </div>
      {error && <ErrorBox error={error} onRetry={load} />}
      {!error && !data && <Loading />}
      {data && (
        <div className="card">
          {data.top.length === 0 ? (
            <p className="notice">아직 이 기간에 훈련한 친구가 없어요. 첫 번째 주인공이 되어 보세요!</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>등수</th><th>닉네임</th><th>평균 점수</th><th>속도</th></tr>
                </thead>
                <tbody>
                  {data.top.map((r, i) => <Row key={`${r.rank}-${i}`} r={r} me={r.is_me} />)}
                  {data.me && !inTop && (
                    <>
                      <tr className="gap"><td colSpan={4}>⋮</td></tr>
                      <Row r={data.me} me />
                    </>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {!data.me && <p className="notice">이 기간에는 내 기록이 없어서 순위에 없어요.</p>}
          <p className="hint">속도는 분당 글자 수예요. 평균 점수가 같으면 속도가 빠른 사람이 앞서요.</p>
        </div>
      )}
    </section>
  );
}
