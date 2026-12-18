// 비밀번호 정책 (기술명세서 8절): 8자 이상 + 영문 대소문자·숫자 포함
export function checkPassword(pw) {
  const problems = [];
  if (pw.length < 8) problems.push('8자 이상이어야 해요.');
  if (!/[a-z]/.test(pw)) problems.push('영문 소문자를 포함해 주세요.');
  if (!/[A-Z]/.test(pw)) problems.push('영문 대문자를 포함해 주세요.');
  if (!/[0-9]/.test(pw)) problems.push('숫자를 포함해 주세요.');
  return problems;
}

// 이메일 형식의 간단한 확인(진짜 검증은 인증 서비스가 한다)
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
