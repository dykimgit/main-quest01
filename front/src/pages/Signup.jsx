import { useState } from 'react';
import { Link } from 'react-router-dom';
import { signUp, checkPassword } from '../lib/auth.js';
import { EMAIL } from '../lib/password.js';

export default function Signup() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!EMAIL.test(email.trim())) return setError('이메일 형식을 확인해 주세요. 예: name@example.com');
    const problems = checkPassword(password);
    if (problems.length) {
      setError(`비밀번호: ${problems.join(' ')}`);
      return;
    }
    if (password !== password2) return setError('비밀번호가 서로 달라요. 같은 비밀번호를 두 번 입력해 주세요.');
    setBusy(true);
    const { error: err, session } = await signUp(email, password);
    setBusy(false);
    if (err) setError(err.message);
    else if (!session) setNotice('가입 요청을 보냈어요. 이메일 확인이 필요하면 메일함을 확인해 주세요.');
    // 세션이 오면 AuthProvider가 프로필 설정 화면으로 보낸다
  }

  return (
    <form className="card" onSubmit={onSubmit} noValidate>
      <h1>가입</h1>
      <p className="hint">닉네임과 레벨은 다음 화면에서 정해요.</p>
      <label>이메일
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </label>
      <label>비밀번호
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      </label>
      <label>비밀번호 확인
        <input type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
      </label>
      <p className="hint">8자 이상, 영문 대문자·소문자·숫자를 모두 포함해 주세요.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button type="submit" disabled={busy}>{busy ? '가입 중…' : '가입하기'}</button>
      <p>이미 계정이 있어요. <Link to="/login">로그인</Link></p>
    </form>
  );
}
