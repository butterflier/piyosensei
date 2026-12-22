import * as T from './timer.js?v=19';
import { createApi } from './api.js?v=19';
import { classStatus, fmtDate, cleanCode } from './firebase.js?v=19';
import { notifyUrl } from './config.js?v=19';

const $ = (id) => document.getElementById(id);
const ui = {
  pill: $('pill'), title: $('title'), period: $('period'), conn: $('conn'),
  views: { list: $('listView'), code: $('codeView'), closed: $('closedView'), timer: $('timerView') },
  classList: $('classList'),
  codeForm: $('codeForm'), codeInput: $('codeInput'), codeError: $('codeError'), codeClass: $('codeClass'), codeDates: $('codeDates'), codeSubmit: $('codeSubmit'),
  closedTitle: $('closedTitle'), closedMsg: $('closedMsg'), closedPiyo: $('closedPiyo'),
  stage: $('stage'), time: $('time'), bar: $('bar'), modeLabel: $('modeLabel'), round: $('round'),
  bubble: $('bubble'), piyo: $('piyoImg'), start: $('start'), pause: $('pause'), complete: $('complete'),
  fileCard: $('fileCard'), fileName: $('fileName'), fileSize: $('fileSize'), fileBtn: $('fileBtn'),
  modeTag: $('modeTag'), finishedCard: $('finishedCard'), finishedList: $('finishedList'), people: $('people'), name: $('name'), sound: $('sound'), last: $('last'),
  toast: $('toast'), toastImg: $('toastImg'), toastTitle: $('toastTitle'), toastText: $('toastText'),
};

const img = (n) => `assets/img/${n}.webp`;
const pref = {
  get(k, d) { try { return localStorage.getItem(`piyo:${k}`) ?? d; } catch { return d; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(`piyo:${k}`); else localStorage.setItem(`piyo:${k}`, v); } catch {} },
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const periodText = (c) => `${fmtDate(c.startDate)} 00:00 ~ ${fmtDate(c.endDate)} 23:59`;

let api;
let classes = [];
let current = null;      // 지금 보고 있는 수업
let offClass = null;
let room = null;         // { store, classId }
let state = T.initialState();
let loaded = false;
let soundOn = pref.get('sound', '0') === '1';

function show(view) {
  for (const [k, el] of Object.entries(ui.views)) el.hidden = k !== view;
}

function setHeader(c) {
  ui.title.textContent = c ? c.title : '소논문 타이머';
  ui.period.textContent = c ? `공개 ${periodText(c)}` : '';
}

// ---------- 라우팅 ----------
function route() {
  const m = location.hash.match(/^#\/c\/([^/]+)/);
  leaveRoom();
  if (offClass) { offClass(); offClass = null; }
  current = null;
  if (!m) { setHeader(null); renderList(); show('list'); return; }
  const id = decodeURIComponent(m[1]);
  let first = true;
  offClass = api.onClass(id, (c) => {
    if (!c) { location.hash = '#/'; return; }
    const changed = !current || current.startAt !== c.startAt || current.endAt !== c.endAt;
    current = c;
    setHeader(c);
    if (room) { if (changed) checkWindow(); return; }
    if (first) { first = false; openClass(c); }
    else if (!ui.views.code.hidden || !ui.views.closed.hidden) openClass(c);
  });
}

async function openClass(c) {
  const st = classStatus(c, api.now());
  if (st !== 'open') return showClosed(c, st);
  const saved = pref.get(`code:${c.id}`, '');
  if (saved && await api.checkCode(c.id, saved)) return enterRoom(c, saved);
  ui.codeClass.textContent = c.title;
  ui.codeDates.textContent = `공개 ${periodText(c)}`;
  ui.codeError.textContent = '';
  ui.codeInput.value = '';
  show('code');
  ui.codeInput.focus();
}

function showClosed(c, st) {
  ui.closedTitle.textContent = c.title;
  ui.closedMsg.innerHTML = st === 'before'
    ? `아직 공개 전이에요.<br>${esc(fmtDate(c.startDate))} 00:00부터 들어올 수 있어요.`
    : `공개 기간이 끝났어요.<br>${esc(fmtDate(c.endDate))} 23:59까지 열려 있었어요.`;
  ui.closedPiyo.src = img(st === 'before' ? 'piyo-peek' : 'piyo-sulky');
  show('closed');
}

// ---------- 수업 리스트 ----------
let lastListHtml = '';
function renderList() {
  if (!classes.length) {
    lastListHtml = '';
    ui.classList.innerHTML = '<li class="empty">아직 열린 수업이 없어요</li>';
    return;
  }
  const now = api.now();
  const label = { open: '공개 중', before: '공개 전', after: '종료' };
  const stub = { open: '입장하기 ›', before: '공개 전', after: '종료' };
  const html = classes.map((c) => {
    const st = classStatus(c, now);
    const hw = c.type === 'homework';
    return `<li><button type="button" class="class-item ticket is-${st}" data-id="${esc(c.id)}">
      <span class="tk-notch top" aria-hidden="true"></span><span class="tk-notch bottom" aria-hidden="true"></span>
      <span class="class-main">
        <span class="tk-kind"><span class="tk-en">${hw ? 'HOMEWORK' : 'ONLINE'}</span><i aria-hidden="true"></i><span>${hw ? '숙제' : '온라인'} 수업</span><span class="badge ${st}">${label[st]}</span></span>
        <span class="class-name">${esc(c.title)}</span>
        <span class="class-dates">공개 ${esc(periodText(c))}</span>
      </span>
      <span class="tk-perf" aria-hidden="true"></span>
      <span class="tk-stub"><span class="tk-label">TIMER</span><span class="tk-min">${c.minutes}<small>분</small></span><span class="tk-go">${stub[st]}</span></span>
    </button></li>`;
  }).join('');
  if (html !== lastListHtml) { lastListHtml = html; ui.classList.innerHTML = html; }
}

ui.classList.addEventListener('click', (e) => {
  const b = e.target.closest('.class-item');
  if (b) location.hash = `#/c/${encodeURIComponent(b.dataset.id)}`;
});

document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => {
  if (room && current) pref.set(`code:${current.id}`, null);
  location.hash = '#/';
}));

// ---------- 초대코드 ----------
ui.codeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!current) return;
  const code = cleanCode(ui.codeInput.value);
  ui.codeSubmit.disabled = true;
  ui.codeError.textContent = '';
  const ok = await api.checkCode(current.id, code);
  ui.codeSubmit.disabled = false;
  if (!ok) {
    ui.codeError.textContent = '코드가 맞지 않아요. 다시 확인해 주세요.';
    ui.codeInput.select();
    return;
  }
  if (classStatus(current, api.now()) !== 'open') return showClosed(current, classStatus(current, api.now()));
  pref.set(`code:${current.id}`, code);
  enterRoom(current, code);
});

// ---------- 타이머 방 ----------
async function enterRoom(c, code) {
  // 숙제 수업은 학생마다 따로 도는 개별 타이머, 온라인 수업은 모두 같이 보는 공유 타이머
  const personal = c.type === 'homework' ? personalId() : null;
  const store = await api.store(c.id, code, personal);
  room = { store, classId: c.id, code: cleanCode(code), personal };
  ui.modeTag.textContent = personal ? '숙제 · 나만의 타이머' : '온라인 수업 · 다 같이 보는 타이머';
  loaded = false;
  state = T.normalize(null, c.minutes);
  [ui.start, ui.pause, ui.complete].forEach((b) => (b.disabled = true));
  lastMood = '';
  show('timer');
  store.setName(ui.name.value.trim());
  askName();
  store.onPresence((names) => {
    const chips = names.slice(0, 12).map((n) => `<span class="chip">${esc(n)}</span>`).join('');
    const more = names.length > 12 ? `<span>외 ${names.length - 12}명</span>` : '';
    ui.people.innerHTML = `<strong>${names.length}명</strong>이 ${room?.personal ? '함께 공부하는 중' : '함께 보는 중'} ${chips}${more}`;
  });
  ui.fileCard.hidden = true;
  store.onFile((meta) => {
    if (!room || room.store !== store) return;
    room.file = meta && meta.chunks ? meta : null;
    ui.fileCard.hidden = !room.file;
    if (room.file) {
      ui.fileName.textContent = room.file.name;
      ui.fileSize.textContent = fmtSize(room.file.size);
    }
  });
  ui.finishedCard.hidden = !personal;
  if (personal) store.onFinished((list) => {
    if (!room || room.store !== store) return;
    const chips = list.sort((a, b) => a.at - b.at).map((p) => `<span class="chip">${esc(p.name)} · ${esc(clock(p.at))}</span>`).join('');
    ui.finishedList.innerHTML = chips || '<span>아직 아무도 없어요. 첫 번째가 되어 볼까요?</span>';
  });
  let prevDone = null;
  store.subscribe((raw) => {
    if (!room || room.store !== store) return;
    state = T.normalize(raw, current?.minutes);
    if (loaded && prevDone === false && state.done) {
      celebrate();
      if (personal && typeof state.startedAt === 'number') {
        store.recordHomework(personal, {
          name: me(), startedAt: state.startedAt, endedAt: state.completedAt || store.now(),
          pauses: state.pauses || 0, full: state.full === true, minutes: c.minutes,
        });
      }
    }
    prevDone = state.done;
    loaded = true;
    render();
  });
}

function leaveRoom() {
  if (document.getElementById('nameDialog')?.open) document.getElementById('nameDialog').close();
  if (!room) return;
  room.store.leave();
  room = null;
  document.title = '소논문 타이머 · 삐요센세';
}

function checkWindow() {
  if (!current) return;
  const st = classStatus(current, api.now());
  if (room && st !== 'open') { leaveRoom(); showClosed(current, st); }
}

const me = () => ui.name.value.trim() || '익명 병아리';
const act = (fn) => room?.store.transact((cur) => fn(T.normalize(cur, current?.minutes), room.store.now(), me()));

let lastCatchUp = 0;
function tick() {
  if (!room) {
    if (!ui.views.list.hidden) renderList();
    return;
  }
  checkWindow();
  if (!room || !loaded) return;
  const now = room.store.now();
  if (state.running && state.endAt <= now && now - lastCatchUp > 1000) {
    lastCatchUp = now;
    room.store.transact((cur) => T.catchUp(T.normalize(cur, current?.minutes), room.store.now()));
  }
  render();
}

function mood(s, left) {
  if (s.done) return ['piyo-smile', '수고했어요! 오늘도 해냈어요'];
  if (!s.running && left >= s.duration - 500) return ['piyo-peek', '준비됐나요? 시작을 눌러 주세요'];
  if (!s.running) return ['piyo-troubled', '잠깐 멈췄어요'];
  if (left <= 60 * 1000) return ['piyo-shout', '조금만 더! 거의 다 왔어요'];
  return ['piyo-serious', '집중! 딴짓 금지예요'];
}

let lastMood = '';
function render() {
  const now = room ? room.store.now() : Date.now();
  const left = T.timeLeft(state, now);
  const total = state.duration;
  const text = T.fmt(left);
  ui.time.textContent = text;
  ui.bar.style.width = `${Math.min(100, ((total - left) / total) * 100)}%`;
  const fresh = !state.running && !state.done && left >= total - 500;
  ui.modeLabel.textContent = state.done ? '완료' : state.running ? '집중 중' : fresh ? '준비' : '일시정지';
  ui.stage.classList.toggle('is-break', state.done);
  ui.round.textContent = `${current?.minutes ?? ''}분 타이머`;
  ui.start.textContent = state.done ? '다시 시작' : fresh || state.running ? '시작' : '이어서 시작';
  ui.start.disabled = !loaded || state.running;
  ui.pause.disabled = !loaded || !state.running;
  ui.complete.disabled = !loaded || state.done;
  document.title = `${text} · ${current?.title || '삐요센세'}`;

  const [face, line] = mood(state, left);
  if (face + line !== lastMood) {
    lastMood = face + line;
    ui.piyo.src = img(face);
    ui.bubble.textContent = line;
  }

  const a = state.lastAction;
  if (a) {
    const verbs = { start: '시작했어요', restart: '다시 시작했어요', pause: '일시정지했어요', complete: '완료했어요', auto: '' };
    ui.last.textContent = a.type === 'auto' ? `시간이 다 돼서 끝났어요 · ${ago(now - a.at)}` : `${a.by}님이 ${verbs[a.type] || ''} · ${ago(now - a.at)}`;
  } else ui.last.textContent = '';
}

function ago(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 10) return '방금';
  if (s < 60) return `${s}초 전`;
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  return `${Math.floor(s / 3600)}시간 전`;
}

let toastTimer;
function celebrate() {
  ui.toastImg.src = img('ringo-veryverygoodgood');
  ui.toastTitle.textContent = '타이머 완료!';
  ui.toastText.textContent = '정말 잘했어요. 푹 쉬어요';
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 6000);
  chime();
}

let audioCtx;
function chime() {
  if (!soundOn) return;
  try {
    audioCtx ||= new AudioContext();
    [784, 988, 1175].forEach((f, i) => {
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

const clock = (t) => { const d = new Date(t + 9 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; }; // 한국 시간

// 이 브라우저의 학생 id (개별 타이머용, 한 번 만들면 계속 씀)
function personalId() {
  let id = pref.get('pid', '');
  if (!/^[a-z0-9]{8,20}$/.test(id)) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
    pref.set('pid', id);
  }
  return id;
}

// ---------- 수업 자료(PDF) ----------
function fmtSize(n) {
  if (!n) return '';
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`;
}
ui.fileBtn.addEventListener('click', async () => {
  const r = room;
  if (!r?.file) return;
  ui.fileBtn.disabled = true;
  ui.fileBtn.textContent = '내려받는 중…';
  try {
    const blob = await r.store.downloadFile(r.file);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = r.file.name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1000);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    r.store.recordDownload(me()); // 선생님이 누가 받았는지 볼 수 있게 기록
    ui.fileBtn.textContent = '다시 내려받기';
  } catch (e) {
    console.error(e);
    ui.fileBtn.textContent = '실패했어요 · 다시 시도';
  } finally {
    ui.fileBtn.disabled = false;
  }
});

// ---------- 이름 팝업 ----------
const nameDialog = $('nameDialog');
const nameDialogInput = $('nameDialogInput');
function askName() {
  nameDialogInput.value = ui.name.value.trim();
  if (!nameDialog.open) nameDialog.showModal();
  nameDialogInput.focus();
  nameDialogInput.select();
}
nameDialog.addEventListener('cancel', (e) => e.preventDefault()); // 이름 없이 닫지 못하게
$('nameForm').addEventListener('submit', (e) => {
  const n = nameDialogInput.value.trim();
  if (!n) { e.preventDefault(); nameDialogInput.value = ''; nameDialogInput.focus(); return; }
  ui.name.value = n;
  pref.set('name', n);
  room?.store.setName(n);
});

// ---------- 버튼 ----------
ui.start.addEventListener('click', () => act(T.start));
ui.pause.addEventListener('click', () => act(T.pause));
ui.complete.addEventListener('click', async () => {
  const r = room;
  const committed = await act(T.complete);
  if (committed && r && current) notifyComplete(current.id, r.code, r.personal);
});

// 완료 알림: Slack 웹훅 주소는 Apps Script 쪽에만 있고, 여기서는 수업과 코드만 보냅니다.
function notifyComplete(classId, code, personal) {
  if (!notifyUrl || api.kind !== 'firebase') return;
  fetch(notifyUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(personal ? { classId, code, personal } : { classId, code }) }).catch(() => {});
}

let nameTimer;
ui.name.value = pref.get('name', '');
ui.name.addEventListener('input', () => {
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => {
    pref.set('name', ui.name.value.trim());
    room?.store.setName(ui.name.value.trim());
  }, 400);
});

function renderSound() {
  ui.sound.textContent = soundOn ? '소리 켜짐' : '소리 꺼짐';
  ui.sound.setAttribute('aria-pressed', String(soundOn));
}
ui.sound.addEventListener('click', () => {
  soundOn = !soundOn;
  pref.set('sound', soundOn ? '1' : '0');
  renderSound();
  if (soundOn) chime();
});
renderSound();

document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && room && !['INPUT', 'BUTTON', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    (state.running ? ui.pause : ui.start).click();
  }
});

// ---------- 시작 ----------
(async () => {
  api = await createApi();
  api.onConnection((ok) => {
    ui.conn.innerHTML = `<span class="status-dot${ok ? '' : ' off'}"></span>` +
      (api.kind === 'local' ? '<span class="badge-local">미리보기 모드 · 코드는 piyo</span>' : ok ? '실시간 연결됨' : '연결이 끊겼어요 · 다시 연결하는 중');
  });
  api.onClasses((list) => { classes = list; if (!ui.views.list.hidden) renderList(); });
  addEventListener('hashchange', route);
  route();
  setInterval(tick, 250);
})();
