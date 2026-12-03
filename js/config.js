// Firebase 실시간 DB 설정. Realtime Database만 쓰므로 databaseURL만 있으면 됩니다.
// 이 값은 공개되어도 괜찮습니다. 접근 제한은 database.rules.json(Firebase 콘솔 > 규칙)으로 합니다.
// null로 바꾸면 같은 브라우저의 탭끼리만 동기화되는 미리보기 모드로 실행됩니다.
export const firebaseConfig = {
  projectId: 'piyosensei-7b802',
  databaseURL: 'https://piyosensei-7b802-default-rtdb.asia-southeast1.firebasedatabase.app',
};

// 완료 알림을 Slack으로 보내는 Google Apps Script 웹 앱 주소 (slack-notify/README.md 참고). 비워 두면 알림을 보내지 않습니다.
export const notifyUrl = '';
