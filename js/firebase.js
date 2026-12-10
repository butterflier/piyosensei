// Firebase 앱 하나를 만들어 여러 모듈이 같이 씁니다.
import { firebaseConfig } from './config.js?v=17';

const V = '10.12.2';
let cached;

export async function fb() {
  if (cached) return cached;
  if (!firebaseConfig) return null;
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const database = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
  const app = initializeApp(firebaseConfig);
  const db = database.getDatabase(app);
  let offset = 0;
  database.onValue(database.ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  cached = { app, db, ...database, now: () => Date.now() + offset, V };
  return cached;
}

export async function fbAuth() {
  const f = await fb();
  if (!f) return null;
  const auth = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
  return { ...auth, auth: auth.getAuth(f.app) };
}

// 초대코드는 대소문자를 구분하지 않고, Firebase 경로에 못 쓰는 글자는 뺍니다.
export function cleanCode(code) {
  return String(code || '').trim().toLowerCase().replace(/[.#$\[\]\/\s]/g, '');
}

// KST 날짜(YYYY-MM-DD) → 시작일 00:00, 종료일 23:59:59.999 (ms)
export const kstStart = (d) => Date.parse(`${d}T00:00:00+09:00`);
export const kstEnd = (d) => Date.parse(`${d}T23:59:59.999+09:00`);

export function classStatus(c, now) {
  if (c.archived) return 'after'; // 완료처리한 수업
  if (now < c.startAt) return 'before';
  if (now > c.endAt) return 'after';
  return 'open';
}

export function fmtDate(d) {
  const [y, m, day] = d.split('-').map(Number);
  const w = '일월화수목금토'[new Date(Date.UTC(y, m - 1, day)).getUTCDay()];
  return `${m}월 ${day}일(${w})`;
}
