// 수업 하나(초대코드 하나)의 타이머와 접속자를 Firebase로 공유합니다.
import { fb } from './firebase.js?v=10';

export async function createFirebaseStore(classId, code) {
  const f = await fb();
  const { db, ref, onValue, runTransaction, set, onDisconnect, serverTimestamp } = f;
  const base = `rooms/${classId}/${code}`;
  const timerRef = ref(db, `${base}/timer`);
  const presenceRoot = ref(db, `${base}/presence`);
  const clientId = Math.random().toString(36).slice(2, 10);
  const meRef = ref(db, `${base}/presence/${clientId}`);
  let myName = '';
  const offs = [];

  offs.push(onValue(ref(db, '.info/connected'), async (snap) => {
    if (snap.val() !== true) return;
    try {
      await onDisconnect(meRef).remove();
      await set(meRef, { name: myName || '익명 병아리', at: serverTimestamp() });
    } catch {}
  }));

  return {
    kind: 'firebase',
    now: f.now,
    subscribe(cb) { const off = onValue(timerRef, (s) => cb(s.val())); offs.push(off); return off; },
    onConnection(cb) { const off = onValue(ref(db, '.info/connected'), (s) => cb(s.val() === true)); offs.push(off); return off; },
    async transact(fn) {
      try { return (await runTransaction(timerRef, (cur) => fn(cur))).committed; } catch (e) { console.warn('타이머 저장 실패', e.message); return false; }
    },
    onPresence(cb) {
      const off = onValue(presenceRoot, (s) => cb(Object.values(s.val() || {}).map((p) => p.name || '익명 병아리')));
      offs.push(off);
      return off;
    },
    setName(name) {
      myName = name;
      set(meRef, { name: name || '익명 병아리', at: serverTimestamp() }).catch(() => {});
    },
    async leave() {
      offs.forEach((o) => o());
      try { await set(meRef, null); } catch {}
    },
  };
}
