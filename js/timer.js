// 수업 타이머 상태 계산(순수 함수). 수업마다 정해 둔 시간 하나를 시작·일시정지·완료합니다.

export const DEFAULT_MINUTES = 50;

export function initialState(minutes = DEFAULT_MINUTES) {
  const d = minutes * 60 * 1000;
  return { running: false, done: false, endAt: null, remaining: d, duration: d, startedAt: null, lastAction: null };
}

// minutes: 수업에 설정된 시간(분). 설정이 바뀌면 멈춰 있는 타이머는 새 시간으로 맞춥니다.
export function normalize(raw, minutes = DEFAULT_MINUTES) {
  const d = minutes * 60 * 1000;
  if (!raw || typeof raw !== 'object') return initialState(minutes);
  const s = { ...initialState(minutes), ...raw };
  if (s.running && typeof s.endAt !== 'number') s.running = false;
  if (typeof s.remaining !== 'number') s.remaining = d;
  if (s.duration !== d) {
    if (!s.running && !s.done && s.remaining === s.duration) s.remaining = d;
    s.duration = d;
  }
  return s;
}

export function timeLeft(s, now) {
  if (s.done) return 0;
  if (s.running) return Math.max(0, s.endAt - now);
  return Math.max(0, s.remaining);
}

const act = (type, by, at) => ({ type, by: by || '익명 병아리', at });

export function start(s, now, by) {
  if (s.running) return undefined;
  const fresh = s.done || s.remaining <= 0 || s.remaining >= s.duration || typeof s.startedAt !== 'number';
  const left = !s.done && s.remaining > 0 ? s.remaining : s.duration;
  // startedAt: 이번 회차를 처음 시작한 시각 (일시정지 후 이어서 시작해도 유지)
  return { ...s, running: true, done: false, endAt: now + left, remaining: left, startedAt: fresh ? now : s.startedAt, pauses: fresh ? 0 : (s.pauses || 0), full: false, completedAt: null, lastAction: act(s.done ? 'restart' : 'start', by, now) };
}

export function pause(s, now, by) {
  if (!s.running) return undefined;
  return { ...s, running: false, endAt: null, remaining: Math.max(0, s.endAt - now), pauses: (s.pauses || 0) + 1, lastAction: act('pause', by, now) };
}

export function complete(s, now, by) {
  if (s.done) return undefined;
  // full: 정해진 시간을 끝까지 채웠는지 (1초 이내 남았으면 끝까지 한 것으로 봄)
  const left = s.running ? s.endAt - now : s.remaining;
  return { ...s, running: false, done: true, endAt: null, remaining: 0, full: left <= 1000 && typeof s.startedAt === 'number', completedAt: now, lastAction: act('complete', by, now) };
}

// 시간이 다 되면 자동으로 완료
export function catchUp(s, now) {
  if (!s.running || s.endAt > now) return undefined;
  return { ...s, running: false, done: true, endAt: null, remaining: 0, full: true, completedAt: s.endAt, lastAction: act('auto', '삐요센세', s.endAt) };
}

export function fmt(ms) {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
