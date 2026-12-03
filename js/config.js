// Firebase 콘솔 > 프로젝트 설정 > 내 앱(웹)의 값입니다. 공개되어도 괜찮은 클라이언트용 값이고,
// 접근 제한은 database.rules.json(Firebase 콘솔 > Realtime Database > 규칙)으로 합니다.
// null로 바꾸면 같은 브라우저의 탭끼리만 동기화되는 미리보기 모드로 실행됩니다.
export const firebaseConfig = {
  apiKey: 'AIzaSyDdKN4kmZ68--SCXZEkQmvnkylviqrnGOQ',
  authDomain: 'piyosensei-7b802.firebaseapp.com',
  databaseURL: 'https://piyosensei-7b802-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'piyosensei-7b802',
  storageBucket: 'piyosensei-7b802.firebasestorage.app',
  messagingSenderId: '375025287689',
  appId: '1:375025287689:web:38b107686f53d4e92caed8',
};

// 완료 알림을 Slack으로 보내는 Google Apps Script 웹 앱 주소 (slack-notify/README.md 참고). 비워 두면 알림을 보내지 않습니다.
export const notifyUrl = 'https://script.google.com/macros/s/AKfycbwIIyiQDv5RLpcJ70RZmNMgDQrNodYLsptatlWwvOAH2F1wwgXbNsCynefpYJpzfFQd/exec';
