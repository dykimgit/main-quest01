import { Link } from 'react-router-dom';

// 없는 주소. 로그인 여부와 상관없이 안내만 보여 주고, 홈으로 가는 링크를 둔다.
// (홈은 가드가 로그인 여부를 판단해 /login 또는 홈으로 보낸다.)
export default function NotFound() {
  return (
    <div className="card" role="alert">
      <h1>페이지를 찾을 수 없어요</h1>
      <p>주소가 잘못되었거나 없어진 페이지예요.</p>
      <p><Link to="/">홈으로 가기</Link></p>
    </div>
  );
}
