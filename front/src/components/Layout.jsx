import { Link, Outlet } from 'react-router-dom';
import { useAuth } from './AuthProvider.jsx';
import { USE_MOCK } from '../lib/config.js';
import { timescale } from '../mock/time.js';

export default function Layout() {
  const { profile, signOut } = useAuth();
  return (
    <>
      {USE_MOCK && (
        <div className="mock-banner">
          목업 모드{timescale > 1 ? ` · 시간 ${timescale}배속` : ''}
        </div>
      )}
      <header className="topbar">
        <Link to="/" className="brand" aria-label="독해력 훈련 홈으로 가기">독해력 훈련</Link>
        <nav>
          <Link to="/">홈</Link>
          <Link to="/stats">내 기록</Link>
          <Link to="/ranking">순위</Link>
        </nav>
        <span className="who">{profile?.nickname}</span>
        <button onClick={signOut}>로그아웃</button>
      </header>
      <main className="page"><Outlet /></main>
    </>
  );
}
