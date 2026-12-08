// 수업 하나(초대코드 하나)의 타이머와 접속자를 Firebase로 공유합니다.
import { fb } from './firebase.js?v=14';

// personal: 숙제 수업이면 학생(브라우저)마다 따로 쓰는 타이머 id. 없으면 수업 전체가 같은 타이머를 씁니다.
export async function createFirebaseStore(classId, code, personal) {
  const f = await fb();
  const { db, ref, onValue, runTransaction, set, get, push, onDisconnect, serverTimestamp } = f;
  const base = `rooms/${classId}/${code}`;
  const timerRef = ref(db, personal ? `${base}/personal/${personal}/timer` : `${base}/timer`);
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
    onFile(cb) { const off = onValue(ref(db, `${base}/file`), (s) => cb(s.val()), () => cb(null)); offs.push(off); return off; },
    // 나눠 저장한 PDF 조각을 모아 Blob으로 만듭니다.
    async downloadFile(meta) {
      const parts = [];
      for (let i = 0; i < meta.chunks; i++) parts.push((await get(ref(db, `${base}/chunks/${i}`))).val() || '');
      return b64ToBlob(parts.join(''), meta.type || 'application/pdf');
    },
    // 숙제 기록: 상세(선생님만 읽음)는 homework/, 끝까지 마친 사실만 finished/ (같은 수업 학생도 읽음)
    async recordHomework(pid, rec) {
      try {
        await set(ref(db, `homework/${classId}/${pid}/${rec.startedAt}`), { ...rec, code });
        if (rec.full) await set(ref(db, `${base}/finished/${pid}`), { name: rec.name, at: rec.endedAt });
      } catch (e) { console.warn('숙제 기록 실패', e.message); }
    },
    onFinished(cb) {
      const off = onValue(ref(db, `${base}/finished`), (s) => cb(Object.values(s.val() || {})), () => cb([]));
      offs.push(off);
      return off;
    },
    async recordDownload(name) {
      try { await set(push(ref(db, `${base}/downloads`)), { name: name || '익명', at: serverTimestamp() }); } catch {}
    },
    async leave() {
      offs.forEach((o) => o());
      try { await set(meRef, null); } catch {}
    },
  };
}

export function b64ToBlob(b64, type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
