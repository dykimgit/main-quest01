import { useState } from 'react';
import { Link } from 'react-router-dom';
import { signIn } from '../lib/auth.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error } = await signIn(email, password);
    if (error) setError(error.message);
    setBusy(false); // 성공하면 AuthProvider가 상태를 바꿔 홈으로 보낸다
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <h1>로그인</h1>
      <label>이메일
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </label>
      <label>비밀번호
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? '확인 중…' : '로그인'}</button>
      <p>처음이에요? <Link to="/signup">가입하기</Link></p>
    </form>
  );
}
