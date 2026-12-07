// Firebase 설정 전 미리보기용 저장소. 같은 브라우저의 여러 탭끼리만 동기화됩니다.
export function createLocalStore(room = 'main') {
  const KEY = `piyo-timer:${room}`;
  const PKEY = `piyo-presence:${room}`;
  const ch = new BroadcastChannel(KEY);
  const clientId = Math.random().toString(36).slice(2, 10);
  let myName = '';
  const listeners = new Set();
  const presenceListeners = new Set();

  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const readP = () => { try { return JSON.parse(localStorage.getItem(PKEY)) || {}; } catch { return {}; } };
  const emit = () => { const v = read(); listeners.forEach((cb) => cb(v)); };
  const emitP = () => {
    const now = Date.now();
    const names = Object.values(readP()).filter((p) => now - p.at < 6000).map((p) => p.name || '익명 병아리');
    presenceListeners.forEach((cb) => cb(names));
  };

  ch.onmessage = (e) => { if (e.data === 'timer') emit(); else emitP(); };

  const beat = () => {
    const p = readP();
    const now = Date.now();
    for (const [k, v] of Object.entries(p)) if (now - v.at > 6000) delete p[k];
    p[clientId] = { name: myName || '익명 병아리', at: now };
    try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch {}
    ch.postMessage('presence');
    emitP();
  };
  beat();
  const iv = setInterval(beat, 2000);
  const bye = () => {
    const p = readP(); delete p[clientId];
    try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch {}
    ch.postMessage('presence');
  };
  addEventListener('pagehide', bye);

  return {
    kind: 'local',
    now: () => Date.now(),
    subscribe(cb) { listeners.add(cb); cb(read()); return () => listeners.delete(cb); },
    onConnection(cb) { cb(true); return () => {}; },
    async transact(fn) {
      const next = fn(read());
      if (next === undefined) return false;
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
      ch.postMessage('timer');
      emit();
      return true;
    },
    onPresence(cb) { presenceListeners.add(cb); emitP(); return () => presenceListeners.delete(cb); },
    setName(name) { myName = name; beat(); },
    onFile(cb) { cb(room.startsWith('demo/') ? { name: '미리보기 자료.pdf', size: 1234, type: 'application/pdf', chunks: 1 } : null); return () => {}; },
    async downloadFile() { return new Blob(['%PDF-1.4 미리보기'], { type: 'application/pdf' }); },
    async recordHomework(pid, rec) {
      const k = `piyo-finished:${room.split('/p/')[0]}`;
      try { localStorage.setItem(`piyo-hw:${room}:${rec.startedAt}`, JSON.stringify(rec)); if (rec.full) { const m = JSON.parse(localStorage.getItem(k) || '{}'); m[pid] = { name: rec.name, at: rec.endedAt }; localStorage.setItem(k, JSON.stringify(m)); ch.postMessage('timer'); emit(); } } catch {}
    },
    onFinished(cb) {
      const k = `piyo-finished:${room.split('/p/')[0]}`;
      const f = () => { try { cb(Object.values(JSON.parse(localStorage.getItem(k) || '{}'))); } catch { cb([]); } };
      listeners.add(f); f(); return () => listeners.delete(f);
    },
    async recordDownload(name) {
      const k = `piyo-downloads:${room}`;
      try { const l = JSON.parse(localStorage.getItem(k) || '[]'); l.push({ name, at: Date.now() }); localStorage.setItem(k, JSON.stringify(l)); } catch {}
    },
    async leave() {
      clearInterval(iv); removeEventListener('pagehide', bye); bye();
      listeners.clear(); presenceListeners.clear(); ch.close();
    },
  };
}
