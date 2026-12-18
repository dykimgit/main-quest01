import { USE_MOCK, API_BASE_URL } from './config.js';
import { getSession } from './auth.js';
import { handleMock } from '../mock/api.js';

// 오류는 항상 ApiError. 화면은 code로 분기한다 (API_CONTRACT 0.1절).
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(method, path, body) {
  const session = await getSession();
  if (USE_MOCK) {
    const res = await handleMock(method, path, body, session);
    return unwrap(res.status, res.body);
  }

  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiError(0, 'network_error', '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.');
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* 본문이 JSON이 아님 */
  }
  return unwrap(res.status, json);
}

function unwrap(status, json) {
  if (status === 0) throw new ApiError(0, 'network_error', '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.');
  if (status >= 200 && status < 300) return json;
  const e = json?.error;
  throw new ApiError(
    status,
    e?.code ?? 'server_error',
    e?.message ?? '문제가 생겼어요. 잠시 후 다시 시도해 주세요.',
    e?.details,
  );
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
};
