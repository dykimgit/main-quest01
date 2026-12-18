// M0 단독 테스트: API_CONTRACT.md의 JSON 예시가 모두 파싱되는지,
// 기술명세서 6절의 엔드포인트가 계약 문서에 빠짐없이 있는지 대조한다.
// 실행: npm run check:contract
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..');
const contract = readFileSync(join(docs, 'API_CONTRACT.md'), 'utf8').replace(/\r\n/g, '\n');
const spec = readFileSync(join(docs, '2_TECH_SPEC.md'), 'utf8').replace(/\r\n/g, '\n');
let failed = 0;
const fail = (m) => { failed++; console.error('FAIL  ' + m); };

// 1) ```json 블록 전부 파싱
const blocks = [...contract.matchAll(/```json\n([\s\S]*?)```/g)];
let parsed = 0;
const errorCodes = new Set();
for (const [i, m] of blocks.entries()) {
  try {
    const v = JSON.parse(m[1]);
    parsed++;
    if (v?.error?.code) errorCodes.add(v.error.code);
  } catch (e) {
    const line = contract.slice(0, m.index).split('\n').length;
    fail(`JSON 블록 #${i + 1} (문서 ${line}행 부근) 파싱 실패: ${e.message}`);
  }
}
console.log(`JSON 블록 ${blocks.length}개 중 ${parsed}개 파싱 성공`);
if (blocks.length === 0) fail('JSON 블록이 하나도 없다');

// 2) 기술명세서 6절 표의 엔드포인트 추출
const sec6 = spec.split(/^## 6\. /m)[1]?.split(/^## 7\. /m)[0] ?? '';
const endpoints = [...sec6.matchAll(/^\| `(GET|POST) (\/[^`?\s]*)/gm)].map((m) => `${m[1]} /api${m[2]}`);
const unique = [...new Set(endpoints)];
console.log(`기술명세서 6절 엔드포인트 ${unique.length}개`);
if (unique.length === 0) fail('기술명세서 6절에서 엔드포인트를 찾지 못했다');
const headings = new Set([...contract.matchAll(/^### `(GET|POST) (\/[^`?\s]*)`/gm)].map((m) => `${m[1]} ${m[2]}`));
for (const e of unique) if (!headings.has(e)) fail(`계약 문서에 없는 엔드포인트: ${e}`);
for (const h of headings) if (!unique.includes(h)) fail(`기술명세서에 없는 엔드포인트가 계약에 있음: ${h}`);

// 3) 필수 오류 코드의 예시 존재
for (const c of ['unauthorized', 'profile_required', 'no_passages_left', 'quota_done', 'attempt_paused', 'nickname_taken', 'reread_limit', 'invalid_input']) {
  if (!errorCodes.has(c)) fail(`오류 코드 JSON 예시 없음: ${c}`);
}

// 4) 일시 중지 중 응답에 지문·문제 내용이 없는지 (pause 절 전체)
const pauseSec = contract.split(/^### `POST \/api\/attempts\/:id\/pause`/m)[1]?.split(/^### /m)[0] ?? '';
if (/"passage"|"questions"|"body"/.test(pauseSec)) fail('pause 응답 예시에 지문·문제 내용이 있다');

// 5) 정답 필드는 submit 절 밖(문제 조회 등)에 없어야 한다
const outside = contract.replace(/^### `POST \/api\/attempts\/:id\/submit`[\s\S]*?(?=^### )/m, '');
const jsonOutside = [...outside.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n');
if (/correct_index|explanation/.test(jsonOutside)) fail('submit 밖의 JSON 예시에 정답·해설 필드가 있다');

console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
