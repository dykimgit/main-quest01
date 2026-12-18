// 시간 배속: URL에 ?timescale=10 을 붙이면 목업 시간이 10배 빠르게 흐른다.
// (M7 이후 타이머·일시 중지 목업이 mockNow()를 쓴다.) 값은 sessionStorage에 유지한다.
function readScale() {
  const fromUrl = new URLSearchParams(window.location.search).get('timescale');
  if (fromUrl !== null) sessionStorage.setItem('mock_timescale', fromUrl);
  const n = Number(sessionStorage.getItem('mock_timescale'));
  return Number.isFinite(n) && n >= 1 && n <= 1000 ? n : 1;
}

export const timescale = readScale();
const startReal = Date.now();

// 목업 현재 시각(ms). 실제 경과 시간에 배속을 곱해 흘려 보낸다.
export function mockNow() {
  return startReal + (Date.now() - startReal) * timescale;
}
