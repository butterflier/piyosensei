/**
 * 삐요센세 완료 알림 → Slack
 *
 * 웹앱에서 "완료"를 누르면 이 스크립트로 { classId, code }가 옵니다.
 * Firebase에서 그 수업 타이머가 방금 완료됐는지 직접 확인한 뒤에만 Slack으로 보냅니다.
 * Slack 웹훅 주소는 스크립트 속성 SLACK_WEBHOOK_URL에만 저장되고 웹앱 코드에는 드러나지 않습니다.
 */
const DB = 'https://piyosensei-7b802-default-rtdb.asia-southeast1.firebasedatabase.app';
const FRESH_MS = 2 * 60 * 1000; // 완료 후 2분 안의 요청만 인정

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (body.action === 'archive') {
      try { return archiveLog(body); } catch (err) { return json({ ok: false, error: String(err && err.message || err) }); }
    }
    const classId = String(body.classId || '');
    const code = String(body.code || '');
    if (!/^[\w-]{1,64}$/.test(classId) || !code || /[.#$\[\]\/]/.test(code) || code.length > 32) return out('bad request');

    // 숙제 수업은 학생별 개별 타이머(personal), 온라인 수업은 공유 타이머
    const personal = body.personal ? String(body.personal) : '';
    if (personal && !/^[a-z0-9]{8,20}$/.test(personal)) return out('bad request');
    const timerPath = personal ? `personal/${personal}/timer` : 'timer';
    const timer = getJson(`${DB}/rooms/${classId}/${encodeURIComponent(code)}/${timerPath}.json`);
    const a = timer && timer.lastAction;
    if (!timer || timer.done !== true || !a || a.type !== 'complete') return out('not completed');
    if (Date.now() - a.at > FRESH_MS) return out('too old');

    // 같은 완료에 대해 한 번만 보냅니다.
    const props = PropertiesService.getScriptProperties();
    const key = `sent:${classId}:${personal}`;
    if (props.getProperty(key) === String(a.at)) return out('already sent');
    props.setProperty(key, String(a.at));

    const cls = getJson(`${DB}/classes/${classId}.json`) || {};
    const hm = (t) => Utilities.formatDate(new Date(t), 'Asia/Seoul', 'HH:mm');
    const started = typeof timer.startedAt === 'number' ? hm(timer.startedAt) : '?';
    // 예: 김삐요 학생, 14:00 ~ 14:50, 추오 소논문 상종정 261204 완료
    const text = `${a.by || '익명'} 학생, ${started} ~ ${hm(a.at)}, ${cls.title || '수업'} 완료`;

    const url = props.getProperty('SLACK_WEBHOOK_URL');
    if (!url) return out('no webhook');
    UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ text }) });
    return out('ok');
  } catch (err) {
    return out('error');
  }
}

function getJson(url) {
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  return JSON.parse(res.getContentText());
}

function out(t) {
  return ContentService.createTextOutput(t);
}

// 편집기에서 한 번 실행하면 Slack에 테스트 메시지가 갑니다.
function testSlack() {
  const url = PropertiesService.getScriptProperties().getProperty('SLACK_WEBHOOK_URL');
  UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ text: '삐요센세 알림 연결 테스트예요 :hatching_chick:' }) });
}

/**
 * 종료일이 지난 수업의 PDF를 DB에서 지웁니다(다운로드 기록은 남김).
 * 트리거(시계 모양) > 트리거 추가 > cleanupExpiredFiles, 시간 기반, 매일 한 번 으로 등록해 두세요.
 * 프로젝트 주인(Firebase 소유자) 권한으로 DB에 접근하므로 appsscript.json에 Firebase 권한이 있어야 합니다.
 */
function cleanupExpiredFiles() {
  const token = ScriptApp.getOAuthToken();
  const opt = { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token } };
  const classes = JSON.parse(UrlFetchApp.fetch(`${DB}/classes.json`, opt).getContentText() || 'null') || {};
  const codes = JSON.parse(UrlFetchApp.fetch(`${DB}/adminCodes.json`, opt).getContentText() || 'null') || {};
  const now = Date.now();
  Object.keys(classes).forEach((id) => {
    const c = classes[id];
    const code = codes[id];
    if (!code || !(c.endAt < now)) return;
    const base = `${DB}/rooms/${id}/${encodeURIComponent(code)}`;
    UrlFetchApp.fetch(`${base}/file.json`, Object.assign({ method: 'delete' }, opt));
    UrlFetchApp.fetch(`${base}/chunks.json`, Object.assign({ method: 'delete' }, opt));
  });
}

/**
 * 수업 완료처리: 관리자 페이지가 만든 학습 로그(Markdown)를 GitHub 레포에 커밋합니다.
 * 커밋이 성공했다는 응답을 받은 뒤에만 관리자 페이지가 Firebase의 파일·기록을 지웁니다.
 *
 * 스크립트 속성
 *   GITHUB_TOKEN  로그 레포의 Contents 읽기/쓰기 권한만 있는 fine-grained 토큰
 *   LOG_REPO      로그를 남길 레포 (예: butterflier/piyosensei-logs)
 *
 * 요청한 사람이 관리자인지는 Firebase 로그인 토큰을 Google에 확인해 uid를 받고, admins/{uid}가 true인지 봅니다.
 */
function archiveLog(body) {
  const idToken = String(body.idToken || '');
  if (!idToken) return json({ ok: false, error: '로그인 정보가 없어요' });
  const uid = verifiedUid(idToken);
  if (!uid) return json({ ok: false, error: '로그인 정보를 확인하지 못했어요. 다시 로그인해 주세요' });
  const opt = { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  const admin = UrlFetchApp.fetch(`${DB}/admins/${uid}.json`, opt);
  if (admin.getResponseCode() !== 200 || admin.getContentText() !== 'true') return json({ ok: false, error: '관리자만 완료처리할 수 있어요' });

  const path = String(body.path || '');
  const content = String(body.content || '');
  if (!/^logs\/[^\/]+\/[^\/]+\.md$/.test(path) || path.indexOf('..') >= 0 || path.length > 200) return json({ ok: false, error: '로그 파일 이름이 이상해요' });
  if (!content || content.length > 500000) return json({ ok: false, error: '로그 내용이 비었거나 너무 커요' });

  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('GITHUB_TOKEN');
  const repo = props.getProperty('LOG_REPO');
  if (!token || !repo) return json({ ok: false, error: 'Apps Script 스크립트 속성에 GITHUB_TOKEN과 LOG_REPO를 넣어 주세요' });

  const url = `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const res = UrlFetchApp.fetch(url, {
    method: 'put',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({
      message: `학습 로그: ${path.split('/').pop().replace(/\.md$/, '')}`,
      content: Utilities.base64Encode(content, Utilities.Charset.UTF_8),
    }),
  });
  const code = res.getResponseCode();
  if (code !== 201 && code !== 200) {
    let why = '';
    try { why = JSON.parse(res.getContentText()).message || ''; } catch (err) {}
    return json({ ok: false, error: `GitHub에 저장하지 못했어요 (${code} ${why})` });
  }
  const r = JSON.parse(res.getContentText());
  return json({ ok: true, url: (r.content && r.content.html_url) || '', commit: (r.commit && r.commit.sha) || '' });
}

// Firebase 로그인 토큰이 진짜인지 Google(Identity Toolkit)에 물어보고 uid를 받습니다.
// 토큰은 URL 길이 제한(2KB)을 넘을 수 있어서 POST 본문으로 보냅니다. API 키는 웹앱 config.js에 있는 공개용 값입니다.
const FIREBASE_API_KEY = 'AIzaSyDdKN4kmZ68--SCXZEkQmvnkylviqrnGOQ';
function verifiedUid(idToken) {
  const res = UrlFetchApp.fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ idToken }),
  });
  if (res.getResponseCode() !== 200) return '';
  const u = (JSON.parse(res.getContentText()).users || [])[0];
  return u && /^[\w-]{1,128}$/.test(u.localId || '') ? u.localId : '';
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
