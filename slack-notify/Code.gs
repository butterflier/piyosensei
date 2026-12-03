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

    const timer = getJson(`${DB}/rooms/${classId}/${encodeURIComponent(code)}/timer.json`);
    const a = timer && timer.lastAction;
    if (!timer || timer.done !== true || !a || a.type !== 'complete') return out('not completed');
    if (Date.now() - a.at > FRESH_MS) return out('too old');

    // 같은 완료에 대해 한 번만 보냅니다.
    const props = PropertiesService.getScriptProperties();
    const key = `sent:${classId}`;
    if (props.getProperty(key) === String(a.at)) return out('already sent');
    props.setProperty(key, String(a.at));

    const cls = getJson(`${DB}/classes/${classId}.json`) || {};
    const when = Utilities.formatDate(new Date(a.at), 'Asia/Seoul', 'M월 d일 HH:mm');
    const text = `:white_check_mark: *${cls.title || '수업'}* 타이머 완료\n${a.by || '익명 병아리'}님이 ${when}에 완료를 눌렀어요.`;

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
