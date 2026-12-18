// 오류를 화면 문구로 바꾼다 (M9). 화면은 ApiError.code / status로 분기한다. 서버 내부 정보는 쓰지 않는다.
export function errorKind(e) {
  if (e?.code === 'network_error' || e?.status === 0) return 'network';
  if (e?.status === 401) return 'unauthorized';
  if (e?.status === 404 && e?.code !== 'profile_required') return 'not_found';
  if (e?.status >= 500 || e?.code === 'server_error') return 'server';
  return 'other';
}

export function errorMessage(e) {
  switch (errorKind(e)) {
    case 'network':
      return '인터넷 연결을 확인하고 다시 시도해 주세요.';
    case 'unauthorized':
      return '로그인이 끝났어요. 다시 로그인해 주세요.';
    case 'not_found':
      return '찾을 수 없어요. 홈에서 다시 시작해 주세요.';
    case 'server':
      return '서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
    default:
      return e?.message || '문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
  }
}
