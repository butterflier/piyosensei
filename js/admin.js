import { fb, fbAuth, cleanCode, kstStart, kstEnd, classStatus, fmtDate } from './firebase.js?v=10';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const form = $('form');
let f, A, classes = {}, codes = {}, editing = null;

function msg(t) { $('authMsg').textContent = t; }

async function main() {
  f = await fb();
  if (!f) { msg('js/config.js에 Firebase 설정이 없어요.'); $('signIn').disabled = true; return; }
  try { A = await fbAuth(); } catch (e) { msg('로그인 기능을 불러오지 못했어요. Firebase 설정에 apiKey가 있는지 확인해 주세요.'); return; }

  $('signIn').onclick = async () => {
    try { await A.signInWithPopup(A.auth, new A.GoogleAuthProvider()); }
    catch (e) { msg(`로그인하지 못했어요 (${e.code || e.message})`); }
  };
  $('signOut').onclick = () => A.signOut(A.auth);

  A.onAuthStateChanged(A.auth, async (user) => {
    if (!user) { $('signedOut').hidden = false; $('signedIn').hidden = true; return; }
    const ok = await ensureAdmin(user);
    if (!ok) {
      msg(`${user.email} 계정은 관리자가 아니에요. 처음 로그인한 계정만 관리자가 돼요.`);
      $('signedOut').hidden = false; $('signedIn').hidden = true;
      return;
    }
    $('who').textContent = `${user.email} 로그인됨`;
    $('signedOut').hidden = true; $('signedIn').hidden = false;
    subscribe();
  });
}

// 관리자가 아직 아무도 없으면 처음 로그인한 계정을 관리자로 등록합니다(규칙이 한 번만 허용).
async function ensureAdmin(user) {
  const { db, ref, get, set } = f;
  const me = ref(db, `admins/${user.uid}`);
  try { if ((await get(me)).val() === true) return true; } catch {}
  try { await set(me, true); return true; } catch { return false; }
}

let subscribed = false;
function subscribe() {
  if (subscribed) return;
  subscribed = true;
  const { db, ref, onValue } = f;
  onValue(ref(db, 'classes'), (s) => { classes = s.val() || {}; renderList(); });
  onValue(ref(db, 'adminCodes'), (s) => { codes = s.val() || {}; renderList(); });
  onValue(ref(db, '.info/connected'), (s) => {
    $('conn').innerHTML = `<span class="status-dot${s.val() ? '' : ' off'}"></span>${s.val() ? '실시간 연결됨' : '연결 중…'}`;
  });
}

function renderList() {
  const now = f.now();
  const label = { open: '공개 중', before: '공개 전', after: '종료' };
  const list = Object.entries(classes).map(([id, c]) => ({ id, ...c }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.startAt - b.startAt);
  $('adminList').innerHTML = list.length ? list.map((c) => {
    const st = classStatus(c, now);
    return `<li class="admin-item">
      <div class="class-main"><span class="class-name">${esc(c.title)}</span>
        <span class="class-dates">${esc(fmtDate(c.startDate))} ~ ${esc(fmtDate(c.endDate))} · ${c.minutes}분 · 코드 <b>${esc(codes[c.id] || '?')}</b></span></div>
      <span class="badge ${st}">${label[st]}</span>
      <span class="admin-actions">
        <button class="icon-btn" data-edit="${esc(c.id)}">수정</button>
        <button class="icon-btn" data-reset="${esc(c.id)}">타이머 초기화</button>
        <button class="icon-btn" data-del="${esc(c.id)}">삭제</button>
      </span></li>`;
  }).join('') : '<li class="empty">아직 수업이 없어요. 아래에서 만들어 주세요.</li>';
}

$('adminList').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { db, ref, update, set } = f;
  if (b.dataset.edit) startEdit(b.dataset.edit);
  if (b.dataset.reset) {
    const id = b.dataset.reset;
    if (!codes[id]) return;
    await set(ref(db, `rooms/${id}/${codes[id]}/timer`), null);
    b.textContent = '초기화했어요';
    setTimeout(() => (b.textContent = '타이머 초기화'), 1500);
  }
  if (b.dataset.del) {
    const id = b.dataset.del;
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = '한 번 더 누르면 삭제'; return; }
    await update(ref(db), { [`classes/${id}`]: null, [`adminCodes/${id}`]: null, [`rooms/${id}`]: null });
    if (editing === id) stopEdit();
  }
});

function startEdit(id) {
  const c = classes[id];
  editing = id;
  form.title.value = c.title;
  form.code.value = codes[id] || '';
  form.startDate.value = c.startDate;
  form.endDate.value = c.endDate;
  form.minutes.value = c.minutes;
  form.order.value = c.order ?? 1;
  $('formTitle').textContent = `수업 수정 · ${c.title}`;
  $('cancelEdit').hidden = false;
  form.scrollIntoView({ behavior: 'smooth' });
}

function stopEdit() {
  editing = null;
  form.reset();
  $('formTitle').textContent = '새 수업 만들기';
  $('cancelEdit').hidden = true;
  $('formError').textContent = '';
}
$('cancelEdit').onclick = stopEdit;

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('formError');
  err.textContent = '';
  const title = form.title.value.trim();
  const code = cleanCode(form.code.value);
  const { startDate, endDate } = form;
  const minutes = Math.round(Number(form.minutes.value));
  const order = Math.round(Number(form.order.value) || 0);
  if (!code) return (err.textContent = '초대코드를 입력해 주세요.');
  if (endDate.value < startDate.value) return (err.textContent = '종료일이 시작일보다 빨라요.');

  const { db, ref, update, push } = f;
  const id = editing || push(ref(db, 'classes')).key;
  const old = codes[id];
  const changes = {
    [`classes/${id}`]: {
      title, minutes, order,
      startDate: startDate.value, endDate: endDate.value,
      startAt: kstStart(startDate.value), endAt: kstEnd(endDate.value),
    },
    [`adminCodes/${id}`]: code,
    [`rooms/${id}/${code}/key`]: true,
  };
  if (old && old !== code) changes[`rooms/${id}/${old}`] = null;
  $('save').disabled = true;
  try {
    await update(ref(db), changes);
    stopEdit();
  } catch (e2) {
    err.textContent = `저장하지 못했어요 (${e2.message})`;
  } finally {
    $('save').disabled = false;
  }
});

main();
