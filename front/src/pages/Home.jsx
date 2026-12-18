import { useAuth } from '../components/AuthProvider.jsx';

// 빈 틀. 오늘 진행률·훈련 시작은 M7에서 채운다.
export default function Home() {
  const { profile } = useAuth();
  return (
    <section>
      <h1>안녕, {profile.nickname}!</h1>
      <p>중{profile.grade} 훈련을 준비하고 있어요. (홈 화면은 M7에서 만들어요.)</p>
    </section>
  );
}
