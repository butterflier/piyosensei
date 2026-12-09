import { fb, fbAuth, cleanCode, kstStart, kstEnd, classStatus, fmtDate } from './firebase.js?v=16';
import { notifyUrl } from './config.js?v=16';
import { buildLog, logPath } from './learning-log.js?v=16';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const form = $('form');
let f, A, classes = {}, codes = {}, editing = null;
const rooms = {};      // 수업별 { file, downloads }
const roomOffs = {};   // 수업별 구독 해제 함수
const CHUNK = 2 * 1024 * 1024; // base64 글자 수 기준 조각 크기
const MAX_FILE = 20 * 1024 * 1024;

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
  onValue(ref(db, 'adminCodes'), (s) => { codes = s.val() || {}; watchRooms(); renderList(); });
  onValue(ref(db, '.info/connected'), (s) => {
    $('conn').innerHTML = `<span class="status-dot${s.val() ? '' : ' off'}"></span>${s.val() ? '실시간 연결됨' : '연결 중…'}`;
  });
}

// 수업마다 올린 파일과 다운로드 기록을 실시간으로 봅니다.
function watchRooms() {
  const { db, ref, onValue } = f;
  for (const [id, off] of Object.entries(roomOffs)) {
    if (off.code !== codes[id]) { off.fns.forEach((fn) => fn()); delete roomOffs[id]; delete rooms[id]; }
  }
  for (const [id, code] of Object.entries(codes)) {
    if (roomOffs[id]) continue;
    rooms[id] = { file: null, downloads: {}, hw: {}, personal: {} };
    const base = `rooms/${id}/${code}`;
    roomOffs[id] = { code, fns: [
      onValue(ref(db, `${base}/file`), (s) => { rooms[id].file = s.val(); renderList(); cleanupExpired(); }),
      onValue(ref(db, `${base}/downloads`), (s) => { rooms[id].downloads = s.val() || {}; renderList(); }),
      onValue(ref(db, `homework/${id}`), (s) => { rooms[id].hw = s.val() || {}; renderList(); }),
      onValue(ref(db, `${base}/personal`), (s) => { rooms[id].personal = s.val() || {}; renderList(); }),
    ] };
  }
}

// 종료일이 지난 수업의 파일은 지웁니다(다운로드 기록은 남김).
const cleaning = new Set();
async function cleanupExpired() {
  const { db, ref, update } = f;
  const now = f.now();
  for (const [id, c] of Object.entries(classes)) {
    const code = codes[id];
    if (!code || !rooms[id]?.file || cleaning.has(id) || classStatus(c, now) !== 'after') continue;
    cleaning.add(id);
    try { await update(ref(db), { [`rooms/${id}/${code}/file`]: null, [`rooms/${id}/${code}/chunks`]: null }); }
    catch (e) { console.warn('파일 정리 실패', e); }
    cleaning.delete(id);
  }
}

const hm = (t) => { const d = new Date(t + 9 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; }; // 한국 시간
// 숙제 수업: 학생별 시작·종료 시각, 일시정지 횟수, 끝까지 했는지
function homeworkHtml(id) {
  const r = rooms[id] || {};
  const rows = [];
  for (const runs of Object.values(r.hw || {})) {
    for (const x of Object.values(runs || {})) rows.push({ ...x, state: x.full ? 'full' : 'part' });
  }
  // 아직 진행 중이거나 멈춰 있는 학생
  for (const p of Object.values(r.personal || {})) {
    const t = p?.timer;
    if (!t || t.done || typeof t.startedAt !== 'number') continue;
    rows.push({ name: t.lastAction?.by || '?', startedAt: t.startedAt, endedAt: null, pauses: t.pauses || 0, state: t.running ? 'run' : 'pause' });
  }
  rows.sort((a, b) => b.startedAt - a.startedAt);
  const done = new Set(rows.filter((x) => x.state === 'full').map((x) => x.name));
  const label = { full: '<span class="hw-full">끝까지 완료</span>', part: '<span class="hw-part">중간에 완료</span>', run: '진행 중', pause: '일시정지 중' };
  const body = rows.length ? `<table class="hw-table"><thead><tr><th>학생</th><th>켠 시간</th><th>마친 시간</th><th>일시정지</th><th>결과</th></tr></thead><tbody>${
    rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(hm(x.startedAt))}</td><td>${x.endedAt ? esc(hm(x.endedAt)) : '-'}</td><td>${x.pauses}번</td><td>${label[x.state]}</td></tr>`).join('')
  }</tbody></table>` : '아직 숙제 기록이 없어요';
  return `<div class="dl">숙제 끝까지 마친 학생 <b>${done.size}명</b>${body}</div>`;
}

function downloadsHtml(id, c) {
  if (c.type === 'homework') return homeworkHtml(id);
  const r = rooms[id] || {};
  const byName = {};
  for (const d of Object.values(r.downloads || {})) {
    if (!byName[d.name] || byName[d.name] > d.at) byName[d.name] = d.at; // 처음 받은 시각
  }
  const names = Object.entries(byName).sort((a, b) => a[1] - b[1]);
  const file = r.file ? `자료 <b>${esc(r.file.name)}</b>` : (classStatus(c, f.now()) === 'after' ? '자료 기간 끝나서 지움' : '자료 없음');
  const list = names.length
    ? names.map(([n, t]) => `<span class="chip" title="처음 받은 시각">${esc(n)} · ${esc(hm(t))}</span>`).join('')
    : '아직 받은 학생이 없어요';
  return `<div class="dl">${file} · 다운로드 <b>${names.length}명</b><br>${list}</div>`;
}

function renderList() {
  const now = f.now();
  const label = { open: '공개 중', before: '공개 전', after: '종료' };
  const list = Object.entries(classes).map(([id, c]) => ({ id, ...c }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.startAt - b.startAt);
  $('adminList').innerHTML = list.length ? list.map((c) => {
    const st = classStatus(c, now);
    if (c.archived) return archivedHtml(c);
    return `<li class="admin-item">
      <div class="class-main"><span class="class-name">${esc(c.title)}</span>
        <span class="class-dates"><span class="type-tag">${c.type === 'homework' ? '숙제' : '온라인'}</span>${esc(fmtDate(c.startDate))} ~ ${esc(fmtDate(c.endDate))} · ${c.minutes}분 · 코드 <b>${esc(codes[c.id] || '?')}</b></span></div>
      <span class="badge ${st}">${label[st]}</span>
      <span class="admin-actions">
        <button class="icon-btn" data-edit="${esc(c.id)}">수정</button>
        <button class="icon-btn" data-reset="${esc(c.id)}">타이머 초기화</button>
        <button class="icon-btn" data-archive="${esc(c.id)}">완료처리</button>
        <button class="icon-btn" data-del="${esc(c.id)}">삭제</button>
      </span>${downloadsHtml(c.id, c)}${archiveMsg[c.id] ? `<p class="hint archive-msg">${esc(archiveMsg[c.id])}</p>` : ''}</li>`;
  }).join('') : '<li class="empty">아직 수업이 없어요. 아래에서 만들어 주세요.</li>';
}

// 완료처리한 수업: 기록은 git에 있고 DB에는 수업 이름·기간과 로그 주소만 남아 있어요.
function archivedHtml(c) {
  const a = c.archived || {};
  const link = a.url ? ` · <a href="${esc(a.url)}" target="_blank" rel="noopener">학습 로그 보기</a>` : '';
  return `<li class="admin-item is-archived">
      <div class="class-main"><span class="class-name">${esc(c.title)}</span>
        <span class="class-dates"><span class="type-tag">${c.type === 'homework' ? '숙제' : '온라인'}</span>${esc(fmtDate(c.startDate))} ~ ${esc(fmtDate(c.endDate))} · ${c.minutes}분</span></div>
      <span class="badge after">완료처리됨</span>
      <span class="admin-actions"><button class="icon-btn" data-del="${esc(c.id)}">목록에서 지우기</button></span>
      <div class="dl">${a.at ? `${esc(hm(a.at))}에 완료처리 · ` : ''}자료와 기록은 지웠어요${link}</div></li>`;
}

// ---------- 완료처리: 학습 로그를 git에 남기고 DB의 파일·기록을 지웁니다 ----------
const archiveMsg = {};
const archiving = new Set();
function setArchiveMsg(id, t) { archiveMsg[id] = t; renderList(); }

async function archiveClass(id) {
  const c = classes[id];
  const code = codes[id];
  if (!c || c.archived || archiving.has(id)) return;
  if (!notifyUrl) return setArchiveMsg(id, 'js/config.js의 notifyUrl(Apps Script 주소)이 비어 있어서 완료처리를 할 수 없어요.');
  archiving.add(id);
  const { db, ref, get, update } = f;
  try {
    setArchiveMsg(id, '학습 로그 만드는 중…');
    const base = `rooms/${id}/${code}`;
    const val = async (p) => (code || !p.startsWith('rooms/') ? (await get(ref(db, p))).val() : null);
    // chunks(파일 본문)는 크니까 받지 않아요.
    const [timer, file, downloads, personal, finished, homework] = await Promise.all([
      val(`${base}/timer`), val(`${base}/file`), val(`${base}/downloads`), val(`${base}/personal`), val(`${base}/finished`), val(`homework/${id}`),
    ]);
    const at = f.now();
    const user = A.auth.currentUser;
    const content = buildLog({ id, cls: c, timer, file, downloads, personal, finished, homework, at, by: user?.email || '' });
    const path = logPath(c, at);

    setArchiveMsg(id, 'git에 학습 로그 저장하는 중…');
    const idToken = await user.getIdToken();
    const res = await fetch(notifyUrl, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'archive', idToken, classId: id, path, content }),
    });
    let r;
    try { r = JSON.parse(await res.text()); } catch { r = { ok: false, error: '스크립트 응답을 읽지 못했어요. Apps Script를 새 버전으로 배포했는지 확인해 주세요.' }; }
    if (!r.ok) throw new Error(r.error || 'git 저장 실패');

    // git에 저장된 걸 확인한 뒤에만 지워요.
    setArchiveMsg(id, '파일과 기록 지우는 중…');
    await update(ref(db), {
      [`classes/${id}/archived`]: { at, url: r.url || '', path },
      [`rooms/${id}`]: null,
      [`homework/${id}`]: null,
      [`adminCodes/${id}`]: null,
    });
    delete archiveMsg[id];
    if (editing === id) stopEdit();
  } catch (e) {
    setArchiveMsg(id, `완료처리하지 못했어요. 아무것도 지우지 않았어요. (${e.message})`);
  } finally {
    archiving.delete(id);
    renderList();
  }
}

$('adminList').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { db, ref, update, set } = f;
  if (b.dataset.edit) startEdit(b.dataset.edit);
  if (b.dataset.reset) {
    const id = b.dataset.reset;
    if (!codes[id]) return;
    await f.update(ref(db), { [`rooms/${id}/${codes[id]}/timer`]: null, [`rooms/${id}/${codes[id]}/personal`]: null });
    b.textContent = '초기화했어요';
    setTimeout(() => (b.textContent = '타이머 초기화'), 1500);
  }
  if (b.dataset.archive) {
    const id = b.dataset.archive;
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = '한 번 더 누르면 로그 저장 후 파일 삭제'; return; }
    b.disabled = true;
    await archiveClass(id);
  }
  if (b.dataset.del) {
    const id = b.dataset.del;
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = '한 번 더 누르면 삭제'; return; }
    await update(ref(db), { [`classes/${id}`]: null, [`adminCodes/${id}`]: null, [`rooms/${id}`]: null, [`homework/${id}`]: null });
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
  form.type.value = c.type || 'online';
  form.file.value = '';
  form.removeFile.checked = false;
  const fl = rooms[id]?.file;
  $('fileNow').textContent = fl ? `지금 올려 둔 파일: ${fl.name} · 새 파일을 고르면 바뀌어요` : '';
  $('removeFileLabel').hidden = !fl;
  syncType();
  $('formTitle').textContent = `수업 수정 · ${c.title}`;
  $('cancelEdit').hidden = false;
  form.scrollIntoView({ behavior: 'smooth' });
}

function stopEdit() {
  editing = null;
  form.reset();
  $('fileNow').textContent = '';
  $('removeFileLabel').hidden = true;
  $('progress').textContent = '';
  syncType();
  $('formTitle').textContent = '새 수업 만들기';
  $('cancelEdit').hidden = true;
  $('formError').textContent = '';
}
$('cancelEdit').onclick = stopEdit;

function syncType() { $('fileRow').hidden = form.type.value !== 'online'; }
form.querySelectorAll('input[name=type]').forEach((r) => r.addEventListener('change', syncType));

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

// PDF를 2MB 조각으로 나눠 DB에 올립니다. 조각을 다 올린 뒤 file 정보를 써서 학생에게 보이게 합니다.
async function uploadFile(id, code, file) {
  const { db, ref, set, update } = f;
  const base = `rooms/${id}/${code}`;
  await update(ref(db), { [`${base}/file`]: null, [`${base}/chunks`]: null });
  const b64 = await readBase64(file);
  const n = Math.ceil(b64.length / CHUNK);
  for (let i = 0; i < n; i++) {
    $('progress').textContent = `파일 올리는 중… ${Math.round((i / n) * 100)}%`;
    await set(ref(db, `${base}/chunks/${i}`), b64.slice(i * CHUNK, (i + 1) * CHUNK));
  }
  await set(ref(db, `${base}/file`), { name: file.name, size: file.size, type: 'application/pdf', chunks: n, uploadedAt: Date.now() });
  $('progress').textContent = '파일을 올렸어요.';
}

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
  const type = form.type.value === 'homework' ? 'homework' : 'online';
  const file = type === 'online' ? form.file.files[0] : null;
  if (file && !/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return (err.textContent = 'PDF 파일만 올릴 수 있어요.');
  if (file && file.size > MAX_FILE) return (err.textContent = '파일이 20MB보다 커요.');

  const { db, ref, update, push, get } = f;
  const id = editing || push(ref(db, 'classes')).key;
  const old = codes[id];
  const changes = {
    [`classes/${id}`]: {
      title, minutes, order, type,
      startDate: startDate.value, endDate: endDate.value,
      startAt: kstStart(startDate.value), endAt: kstEnd(endDate.value),
    },
    [`adminCodes/${id}`]: code,
    [`rooms/${id}/${code}/key`]: true,
  };
  if (old && old !== code) {
    // 코드를 바꾸면 기존 타이머·파일·다운로드 기록을 새 코드 쪽으로 옮깁니다.
    const prev = (await get(ref(db, `rooms/${id}/${old}`))).val() || {};
    for (const [k, v] of Object.entries(prev)) if (k !== 'key' && k !== 'presence') changes[`rooms/${id}/${code}/${k}`] = v;
    changes[`rooms/${id}/${old}`] = null;
  }
  const dropFile = type === 'homework' || form.removeFile.checked;
  if (dropFile && !file) { changes[`rooms/${id}/${code}/file`] = null; changes[`rooms/${id}/${code}/chunks`] = null; }
  $('save').disabled = true;
  try {
    await update(ref(db), changes);
    if (file) await uploadFile(id, code, file);
    stopEdit();
  } catch (e2) {
    err.textContent = `저장하지 못했어요 (${e2.message})`;
  } finally {
    $('save').disabled = false;
  }
});

main();
