// Firebase Realtime Database로 모든 접속자가 하나의 타이머를 공유합니다.
const V = '10.12.2';

export async function createFirebaseStore(config, room = 'main') {
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const db_ = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
  const { getDatabase, ref, onValue, runTransaction, set, onDisconnect, serverTimestamp } = db_;

  const app = initializeApp(config);
  const db = getDatabase(app);
  const timerRef = ref(db, `rooms/${room}/timer`);
  const presenceRoot = ref(db, `rooms/${room}/presence`);

  let offset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), (snap) => { offset = snap.val() || 0; });

  const clientId = Math.random().toString(36).slice(2, 10);
  const meRef = ref(db, `rooms/${room}/presence/${clientId}`);
  let myName = '';

  onValue(ref(db, '.info/connected'), async (snap) => {
    if (snap.val() !== true) return;
    await onDisconnect(meRef).remove();
    await set(meRef, { name: myName || '익명 병아리', at: serverTimestamp() });
  });

  return {
    kind: 'firebase',
    now: () => Date.now() + offset,
    subscribe(cb) {
      return onValue(timerRef, (snap) => cb(snap.val()));
    },
    onConnection(cb) {
      return onValue(ref(db, '.info/connected'), (snap) => cb(snap.val() === true));
    },
    // fn(current) -> 새 상태, 혹은 바꾸지 않으려면 undefined
    async transact(fn) {
      await runTransaction(timerRef, (cur) => fn(cur));
    },
    onPresence(cb) {
      return onValue(presenceRoot, (snap) => {
        const v = snap.val() || {};
        cb(Object.values(v).map((p) => p.name || '익명 병아리'));
      });
    },
    setName(name) {
      myName = name;
      set(meRef, { name: name || '익명 병아리', at: serverTimestamp() }).catch(() => {});
    },
  };
}
