// 한국시간(KST, UTC+9) 날짜 헬퍼 — 순수 함수. 시계는 인자(Date)로 주입한다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Date → KST 날짜 'YYYY-MM-DD'. */
export function kstDate(date) {
  return new Date(date.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD'에 n일을 더한 날짜. */
export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
