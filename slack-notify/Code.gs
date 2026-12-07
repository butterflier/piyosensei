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
