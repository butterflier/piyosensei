import * as T from './timer.js';
import { firebaseConfig } from './config.js';
import { createLocalStore } from './store-local.js';

const $ = (id) => document.getElementById(id);
const room = new URLSearchParams(location.search).get('room') || 'main';

const ui = {
  note: $('note'), stage: $('stage'), time: $('time'), bar: $('bar'), modeLabel: $('modeLabel'),
  round: $('round'), bubble: $('bubble'), piyo: $('piyoImg'), toggle: $('toggle'), reset: $('reset'),
  skip: $('skip'), people: $('people'), name: $('name'), sound: $('sound'), last: $('last'), conn: $('conn'),
  settings: $('settings'), settingsForm: $('settingsForm'), openSettings: $('openSettings'),
  toast: $('toast'), toastImg: $('toastImg'), toastTitle: $('toastTitle'), toastText: $('toastText'),
};

const img = (n) => `assets/img/${n}.webp`;

const pref = {
  get(k, d) { try { return localStorage.getItem(`piyo:${k}`) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`piyo:${k}`, v); } catch {} },
};

let store;
let state = T.initialState();
let loaded = false;
let prevKey = null;
let lastCatchUp = 0;
let soundOn = pref.get('sound', '0') === '1';

async function init() {
  if (firebaseConfig) {
    try {
      const { createFirebaseStore } = await import('./store-firebase.js');
      store = await createFirebaseStore(firebaseConfig, room);
    } catch (e) {
      console.error('Firebase 연결 실패, 미리보기 모드로 실행합니다.', e);
    }
  }
  if (!store) store = createLocalStore(room);

  ui.name.value = pref.get('name', '');
  store.setName(ui.name.value.trim());

  store.onConnection((ok) => {
    const local = store.kind === 'local';
    ui.conn.innerHTML = `<span class="status-dot${ok ? '' : ' off'}"></span>` +
      (local ? '<span class="badge-local">미리보기 모드 · 이 브라우저의 탭끼리만 공유돼요</span>'
        : ok ? '실시간 연결됨' : '연결이 끊겼어요 · 다시 연결하는 중');
  });

  store.onPresence((names) => {
    const chips = names.slice(0, 12).map((n) => `<span class="chip">${esc(n)}</span>`).join('');
    const more = names.length > 12 ? `<span>외 ${names.length - 12}명</span>` : '';
    ui.people.innerHTML = `<strong>${names.length}명</strong>이 함께 보는 중 ${chips}${more}`;
  });

  store.subscribe((raw) => {
    state = T.normalize(raw);
    const key = `${state.mode}:${state.round}`;
    if (loaded && prevKey && key !== prevKey && ['auto', 'skip'].includes(state.lastAction?.type)) {
      celebrate(prevKey.split(':')[0], state);
    }
    prevKey = key;
    if (!loaded) {
      loaded = true;
      [ui.toggle, ui.reset, ui.skip].forEach((b) => (b.disabled = false));
    }
    render();
  });

  setInterval(tick, 250);
}

const me = () => ui.name.value.trim() || '익명 병아리';

function act(fn) {
  return store.transact((cur) => fn(T.normalize(cur), store.now(), me()));
}

function tick() {
  if (!loaded) return;
  const now = store.now();
  if (state.running && state.endAt <= now && now - lastCatchUp > 1000) {
    lastCatchUp = now;
    store.transact((cur) => T.catchUp(T.normalize(cur), store.now()));
  }
  render();
}

function mood(s, left) {
  const full = left >= T.duration(s) - 500;
  if (s.mode === 'focus') {
    if (!s.running && full) return ['piyo-peek', '준비됐나요? 시작을 눌러 주세요'];
    if (!s.running) return ['piyo-troubled', '잠깐 멈췄어요'];
    if (left <= 60 * 1000) return ['piyo-shout', '조금만 더! 거의 다 왔어요'];
    return ['piyo-serious', '집중! 딴짓 금지예요'];
  }
  if (!s.running) return ['piyo-aha', s.mode === 'long' ? '긴 휴식을 시작할까요?' : '쉬는 시간을 시작할까요?'];
  if (left <= 30 * 1000) return ['piyo-surprised', '곧 다시 집중이에요'];
  return ['piyo-smile', s.mode === 'long' ? '푹 쉬어요. 정말 잘했어요' : '물 한 잔 마시고 와요'];
}

let lastMood = '';
function render() {
  const now = store ? store.now() : Date.now();
  const left = T.timeLeft(state, now);
  const total = T.duration(state);
  const text = T.fmt(left);
  ui.time.textContent = text;
  ui.bar.style.width = `${Math.min(100, ((total - left) / total) * 100)}%`;
  ui.modeLabel.textContent = T.MODES[state.mode].label + (state.running ? '' : ' · 멈춤');
  ui.stage.classList.toggle('is-break', state.mode !== 'focus');
  const every = state.settings.every;
  ui.round.textContent = `${state.round}번째 뽀모도로 · ${every}번마다 긴 휴식`;
  ui.toggle.textContent = state.running ? '일시정지' : (left < total - 500 ? '이어서 시작' : '시작');
  document.querySelectorAll('.modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
  document.title = `${text} ${T.MODES[state.mode].label} · 삐요센세`;

  const [face, line] = mood(state, left);
  if (face + line !== lastMood) {
    lastMood = face + line;
    ui.piyo.src = img(face);
    ui.bubble.textContent = line;
  }

  const a = state.lastAction;
  if (a) {
    const verbs = { start: '시작했어요', pause: '일시정지했어요', reset: '처음으로 되돌렸어요', mode: '타이머 종류를 바꿨어요', skip: '다음 단계로 넘겼어요', settings: '시간 설정을 바꿨어요', auto: '다음 단계로 넘어갔어요' };
    const who = a.type === 'auto' ? '시간이 다 돼서' : `${a.by}님이`;
    ui.last.textContent = `${who} ${verbs[a.type] || ''} · ${ago(now - a.at)}`;
  }
}

function ago(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 10) return '방금';
  if (s < 60) return `${s}초 전`;
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  return `${Math.floor(s / 3600)}시간 전`;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer;
function celebrate(fromMode, s) {
  let pic, title, text;
  if (fromMode === 'focus' && s.mode === 'long') {
    [pic, title, text] = ['ringo-veryverygood', `${s.settings.every}번 완주!`, '긴 휴식 시간이에요. 최고예요'];
  } else if (fromMode === 'focus') {
    [pic, title, text] = ['ringo-veryverygoodgood', '집중 끝!', '정말 잘했어요. 잠깐 쉬어요'];
  } else {
    [pic, title, text] = ['ringo-verygood', '다시 집중!', `${s.round}번째 뽀모도로를 시작해요`];
  }
  ui.toastImg.src = img(pic);
  ui.toastTitle.textContent = title;
  ui.toastText.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 6000);
  chime(fromMode === 'focus');
}

let audioCtx;
function chime(happy) {
  if (!soundOn) return;
  try {
    audioCtx ||= new AudioContext();
    const notes = happy ? [784, 988, 1175] : [660, 784];
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      const t = audioCtx.currentTime + i * 0.18;
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 0.55);
    });
  } catch {}
}

function renderSound() {
  ui.sound.textContent = soundOn ? '소리 켜짐' : '소리 꺼짐';
  ui.sound.setAttribute('aria-pressed', String(soundOn));
}

// 이벤트
ui.toggle.addEventListener('click', () => act((s, now, by) => (s.running ? T.pause(s, now, by) : T.start(s, now, by))));
ui.reset.addEventListener('click', () => act(T.reset));
ui.skip.addEventListener('click', () => act(T.skip));
document.querySelectorAll('.modes button').forEach((b) =>
  b.addEventListener('click', () => {
    if (b.dataset.mode === state.mode) return;
    act((s, now, by) => T.setMode(s, b.dataset.mode, now, by));
  }));

let nameTimer;
ui.name.addEventListener('input', () => {
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => {
    pref.set('name', ui.name.value.trim());
    store?.setName(ui.name.value.trim());
  }, 400);
});

ui.sound.addEventListener('click', () => {
  soundOn = !soundOn;
  pref.set('sound', soundOn ? '1' : '0');
  renderSound();
  if (soundOn) chime(true);
});
renderSound();

ui.openSettings.addEventListener('click', () => {
  const f = ui.settingsForm.elements;
  for (const k of ['focus', 'short', 'long', 'every']) f[k].value = state.settings[k];
  ui.settings.showModal();
});
ui.settings.addEventListener('close', () => {
  if (ui.settings.returnValue !== 'save') return;
  const f = ui.settingsForm.elements;
  const next = Object.fromEntries(['focus', 'short', 'long', 'every'].map((k) => [k, f[k].value]));
  act((s, now, by) => T.applySettings(s, next, now, by));
});

document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !['INPUT', 'BUTTON', 'TEXTAREA'].includes(document.activeElement?.tagName) && !ui.settings.open) {
    e.preventDefault();
    ui.toggle.click();
  }
});

init();
