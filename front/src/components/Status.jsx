import { useAuth } from './AuthProvider.jsx';
import { errorKind, errorMessage } from '../lib/errors.js';

export function Loading({ text = '불러오는 중…' }) {
  return <p className="center" role="status">{text}</p>;
}

// 오류 상자. 401이면 다시 로그인 버튼, 그 밖에는 다시 시도 버튼(onRetry가 있을 때).
export function ErrorBox({ error, onRetry }) {
  const { signOut } = useAuth();
  const kind = errorKind(error);
  return (
    <div className="card error-box" role="alert">
      <p className="error">{errorMessage(error)}</p>
      {kind === 'unauthorized' ? (
        <button onClick={signOut}>다시 로그인</button>
      ) : (
        onRetry && <button onClick={onRetry}>다시 시도</button>
      )}
    </div>
  );
}
