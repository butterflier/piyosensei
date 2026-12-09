// 수업 목록, 초대코드 확인, 타이머 저장소를 한곳에서 제공합니다.
// Firebase 설정이 없으면 이 브라우저 안에서만 도는 미리보기 데이터로 동작합니다.
import { fb, cleanCode } from './firebase.js?v=16';
import { createLocalStore } from './store-local.js?v=16';

export async function createApi() {
  const f = await fb().catch((e) => { console.error(e); return null; });
  if (f) return firebaseApi(f);
  return localApi();
}

function toList(obj) {
  return Object.entries(obj || {})
    .map(([id, c]) => ({ id, ...c }))
    .filter((c) => !c.archived && c.title && typeof c.startAt === 'number' && typeof c.endAt === 'number')
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.startAt - b.startAt);
}

function firebaseApi(f) {
  const { db, ref, onValue, get } = f;
  return {
    kind: 'firebase',
    now: f.now,
    onClasses(cb) { return onValue(ref(db, 'classes'), (s) => cb(toList(s.val()))); },
    onClass(id, cb) { return onValue(ref(db, `classes/${id}`), (s) => cb(s.val() ? { id, ...s.val() } : null)); },
    async checkCode(classId, code) {
      const c = cleanCode(code);
      if (!c) return false;
      try { return (await get(ref(db, `rooms/${classId}/${c}/key`))).val() === true; } catch { return false; }
    },
    async store(classId, code, personal) {
      const { createFirebaseStore } = await import('./store-firebase.js?v=16');
      return createFirebaseStore(classId, cleanCode(code), personal);
    },
    onConnection(cb) { return onValue(ref(db, '.info/connected'), (s) => cb(s.val() === true)); },
  };
}

function localApi() {
  const day = (offset) => {
    const d = new Date(Date.now() + 9 * 3600e3 + offset * 86400e3);
    return d.toISOString().slice(0, 10);
  };
  const mk = (id, title, a, b, minutes, order, type = 'online') => ({
    id, title, minutes, order, type,
    startDate: day(a), endDate: day(b),
    startAt: Date.parse(`${day(a)}T00:00:00+09:00`), endAt: Date.parse(`${day(b)}T23:59:59.999+09:00`),
  });
  const classes = [
    mk('demo', '미리보기 수업', -1, 3, 50, 1),
    mk('soon', '다음 주 수업', 7, 10, 40, 2, 'homework'),
    mk('past', '지난 수업', -10, -5, 30, 3),
    mk('hw', '미리보기 숙제', -1, 3, 30, 4, 'homework'),
  ];
  return {
    kind: 'local',
    now: () => Date.now(),
    onClasses(cb) { cb(classes); return () => {}; },
    onClass(id, cb) { cb(classes.find((c) => c.id === id) || null); return () => {}; },
    async checkCode(classId, code) { return cleanCode(code) === 'piyo'; },
    async store(classId, code, personal) { return createLocalStore(`${classId}/${cleanCode(code)}${personal ? `/p/${personal}` : ''}`); },
    onConnection(cb) { cb(true); return () => {}; },
  };
}
