import { useEffect, useRef, useState } from 'react';
import { USE_MOCK } from './config.js';
import { timescale } from '../mock/time.js';

// 서버가 준 remaining_sec(정수)에서 출발해 화면 표시용으로만 줄여 나간다.
// 시간 판단은 서버가 한다: 0이 되면 onExpire로 finish-reading을 호출할 뿐이다.
// 목업 모드의 시간 배속은 표시에도 똑같이 곱한다.
// base = { sec, key }: key가 바뀔 때마다(서버 응답을 새로 받을 때마다) 기준을 다시 잡는다.
// running이 false면(일시 중지) 값을 서버가 준 sec 그대로 멈춰 둔다.
const SCALE = USE_MOCK ? timescale : 1;

export function useCountdown(base, running, onExpire) {
  const [left, setLeft] = useState(base.sec);
  const expired = useRef(false);
  const cb = useRef(onExpire);
  cb.current = onExpire;

  useEffect(() => {
    expired.current = false;
    setLeft(base.sec);
    if (!running) return undefined;
    const t0 = performance.now();
    const tick = () => {
      const elapsed = ((performance.now() - t0) / 1000) * SCALE;
      const v = Math.max(0, base.sec - elapsed);
      setLeft(v);
      // 계약상 remaining_sec은 내림 정수라 실제 남은 시간은 sec 이상 sec+1 미만이다.
      // 표시는 0으로 두되 만료 호출은 1초 더 기다려, 서버가 활성 시간 ≥ L(timeout)로 판정하게 한다.
      if (elapsed >= base.sec + 1 && !expired.current) {
        expired.current = true;
        cb.current();
      }
    };
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [base.sec, base.key, running]);

  return left;
}
