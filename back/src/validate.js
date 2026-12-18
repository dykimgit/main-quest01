import { Errors } from './errors.js';

/** zod 스키마로 값을 검증한다. 실패하면 400 invalid_input(details: "필드: 안내"). */
export function parseInput(schema, value) {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const details = r.error.issues.map((i) => {
    const path = i.path.join('.');
    return path ? `${path}: ${i.message}` : i.message;
  });
  throw Errors.invalidInput('입력값을 확인해 주세요.', details);
}
