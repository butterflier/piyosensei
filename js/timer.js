// 타이머 상태 계산만 하는 순수 함수 모음. 저장소(Firebase/로컬)와 무관하게 동작합니다.

export const MODES = {
  focus: { label: '집중', key: 'focus' },
  short: { label: '짧은 휴식', key: 'short' },
  long: { label: '긴 휴식', key: 'long' },
};

export const DEFAULT_SETTINGS = { focus: 25, short: 5, long: 15, every: 4 };

export function duration(state, mode = state.mode) {
  const s = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
  return s[mode] * 60 * 1000;
}

export function initialState() {
  return {
    mode: 'focus',
    running: false,
    endAt: null,
    remaining: DEFAULT_SETTINGS.focus * 60 * 1000,
    round: 1,
    settings: { ...DEFAULT_SETTINGS },
    lastAction: null,
  };
}

export function normalize(raw) {
  const base = initialState();
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw, settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) } };
  if (!MODES[s.mode]) s.mode = 'focus';
  if (s.running && typeof s.endAt !== 'number') s.running = false;
  if (typeof s.remaining !== 'number') s.remaining = duration(s);
  return s;
}

export function timeLeft(state, now) {
  if (state.running) return Math.max(0, state.endAt - now);
  return Math.max(0, state.remaining);
}

const act = (type, by, at) => ({ type, by: by || '익명 병아리', at });

export function start(state, now, by) {
  if (state.running) return undefined;
  const left = state.remaining > 0 ? state.remaining : duration(state);
  return { ...state, running: true, endAt: now + left, remaining: left, lastAction: act('start', by, now) };
}

export function pause(state, now, by) {
  if (!state.running) return undefined;
  return { ...state, running: false, endAt: null, remaining: Math.max(0, state.endAt - now), lastAction: act('pause', by, now) };
}

export function reset(state, now, by) {
  return { ...state, running: false, endAt: null, remaining: duration(state), lastAction: act('reset', by, now) };
}

export function setMode(state, mode, now, by) {
  if (!MODES[mode]) return undefined;
  return { ...state, mode, running: false, endAt: null, remaining: duration(state, mode), lastAction: act('mode', by, now) };
}

function nextMode(state) {
  if (state.mode === 'focus') {
    return state.round % state.settings.every === 0 ? 'long' : 'short';
  }
  return 'focus';
}

// 한 단계 넘기기. from: 다음 단계가 시작되는 시각
function advanceOnce(state, from, keepRunning) {
  const mode = nextMode(state);
  const round = state.mode !== 'focus' && mode === 'focus' ? state.round + 1 : state.round;
  const next = { ...state, mode, round };
  const d = duration(next);
  if (keepRunning) return { ...next, running: true, endAt: from + d, remaining: d };
  return { ...next, running: false, endAt: null, remaining: d };
}

export function skip(state, now, by) {
  const s = advanceOnce(state, now, state.running);
  return { ...s, lastAction: act('skip', by, now) };
}

// 시간이 다 된 단계를 다음 단계로 자동으로 넘깁니다. 모두가 오래 비워 둔 경우 여러 단계를 한꺼번에 따라잡습니다.
export function catchUp(state, now) {
  if (!state.running || state.endAt > now) return undefined;
  let s = state;
  let guard = 0;
  while (s.running && s.endAt <= now && guard++ < 50) {
    s = advanceOnce(s, s.endAt, true);
  }
  // 아주 오래 비어 있었다면 집중 단계에서 멈춘 상태로 정리
  if (guard >= 50) s = { ...advanceOnce(s, now, false), mode: 'focus', remaining: duration(s, 'focus'), round: 1 };
  return { ...s, lastAction: act('auto', 'Piyo 센세', state.endAt) };
}

export function applySettings(state, settings, now, by) {
  const clean = {};
  for (const k of ['focus', 'short', 'long', 'every']) {
    const v = Math.round(Number(settings[k]));
    const max = k === 'every' ? 12 : 180;
    if (!Number.isFinite(v) || v < 1 || v > max) return undefined;
    clean[k] = v;
  }
  const next = { ...state, settings: clean };
  return { ...next, running: false, endAt: null, remaining: duration(next), lastAction: act('settings', by, now) };
}

export function fmt(ms) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
