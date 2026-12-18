import { useId } from 'react';

// 모래시계. ratio = 남은 시간 비율(0~1) — 위쪽 모래 양, 아래쪽은 나머지.
// 순수 SVG(사용자 입력을 HTML로 넣지 않음). running이 false면 모래 흐름 선을 그리지 않는다.
export default function Hourglass({ ratio, running }) {
  const id = useId().replace(/:/g, '');
  const r = Math.min(1, Math.max(0, ratio));
  const topY = 6 + 44 * (1 - r); // 위 칸 모래 윗면
  const botY = 94 - 44 * (1 - r); // 아래 칸 모래 윗면
  return (
    <svg className="hourglass" viewBox="0 0 60 100" role="img" aria-label={`남은 시간 ${Math.round(r * 100)}%`}>
      <defs>
        <clipPath id={`top${id}`}><polygon points="8,6 52,6 30,50" /></clipPath>
        <clipPath id={`bot${id}`}><polygon points="30,50 8,94 52,94" /></clipPath>
      </defs>
      <rect x="6" y="2" width="48" height="4" rx="2" fill="#8a6d3b" />
      <rect x="6" y="94" width="48" height="4" rx="2" fill="#8a6d3b" />
      <rect x="0" y={topY} width="60" height={50 - topY} fill="#e0b24a" clipPath={`url(#top${id})`} />
      <rect x="0" y={botY} width="60" height={94 - botY} fill="#e0b24a" clipPath={`url(#bot${id})`} />
      {running && r > 0 && r < 1 && <line x1="30" y1="50" x2="30" y2={botY} stroke="#e0b24a" strokeWidth="1.5" />}
      <polygon points="8,6 52,6 30,50 52,94 8,94 30,50" fill="none" stroke="#8a6d3b" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
