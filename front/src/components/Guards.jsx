import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthProvider.jsx';

function Message({ children }) {
  return <p className="center">{children}</p>;
}

// 화면 가드는 편의 기능이다. 진짜 방어는 백엔드 JWT 검증 (기술명세서 7절).
// 로그인 + 프로필 완료가 필요한 경로
export function RequireProfile() {
  const { status, refreshProfile } = useAuth();
  if (status === 'loading') return <Message>불러오는 중…</Message>;
  if (status === 'out') return <Navigate to="/login" replace />;
  if (status === 'needs_profile') return <Navigate to="/profile-setup" replace />;
  if (status === 'error') {
    return (
      <Message>
        정보를 불러오지 못했어요. <button onClick={refreshProfile}>다시 시도</button>
      </Message>
    );
  }
  return <Outlet />;
}

// 로그인만 필요한 경로(프로필 설정)
export function RequireSession() {
  const { status } = useAuth();
  if (status === 'loading') return <Message>불러오는 중…</Message>;
  if (status === 'out') return <Navigate to="/login" replace />;
  if (status === 'ready') return <Navigate to="/" replace />;
  return <Outlet />;
}

// 로그인 전용 화면(로그인·가입): 이미 로그인했으면 홈으로
export function PublicOnly() {
  const { status } = useAuth();
  if (status === 'loading') return <Message>불러오는 중…</Message>;
  if (status !== 'out') return <Navigate to="/" replace />;
  return <Outlet />;
}
