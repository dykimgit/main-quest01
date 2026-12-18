import { useState } from 'react';
import { api, ApiError } from '../lib/api.js';
import { errorMessage } from '../lib/errors.js';
import { useAuth } from '../components/AuthProvider.jsx';

export default function ProfileSetup() {
  const { refreshProfile, signOut } = useAuth();
  const [nickname, setNickname] = useState('');
  const [grade, setGrade] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    const nick = nickname.trim();
    if (nick.length < 2 || nick.length > 10) {
      setError(nick.length === 0 ? '닉네임을 입력해 주세요.' : '닉네임은 2~10자로 입력해 주세요.');
      return;
    }
    if (nick.includes('@')) {
      setError('닉네임에 @는 쓸 수 없어요. 이메일 주소처럼 보이면 안 돼요.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/me/profile', { nickname: nick, grade });
      await refreshProfile(); // ready가 되면 가드가 홈으로 보낸다
    } catch (err) {
      if (err instanceof ApiError && err.code === 'profile_exists') await refreshProfile();
      else if (err instanceof ApiError && err.code === 'invalid_input' && err.details?.length) {
        setError(err.details.join(' '));
      } else setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={onSubmit} noValidate>
      <h1>프로필 정하기</h1>
      <label>닉네임 (2~10자, 다른 친구에게 보여요)
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={10} />
      </label>
      <fieldset>
        <legend>레벨</legend>
        {[1, 2, 3].map((g) => (
          <label key={g} className="radio">
            <input type="radio" name="grade" checked={grade === g} onChange={() => setGrade(g)} /> 중{g}
          </label>
        ))}
      </fieldset>
      <p className="hint">레벨은 한 번 정하면 바꿀 수 없어요.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? '저장 중…' : '시작하기'}</button>
      <button type="button" className="link" onClick={signOut}>로그아웃</button>
    </form>
  );
}
