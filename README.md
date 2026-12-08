# 삐요센세 뽀모도로

수업마다 학생들이 같은 타이머를 실시간으로 함께 보는 웹앱입니다.

- 첫 화면에 수업 목록이 나오고, 수업을 고르면 초대코드를 입력합니다. 코드가 맞으면 그 수업의 타이머로 들어갑니다.
- 수업마다 초대코드, 공개 기간(시작일 00:00 ~ 종료일 23:59, 한국 시간), 타이머 시간(분)을 따로 정합니다.
- 타이머는 시작, 일시정지, 완료만 있습니다. 누가 누르든 모두의 화면에 바로 반영되고, 시간이 다 되면 자동으로 완료됩니다.
- 관리자 페이지 `admin.html`에서 Google로 로그인해 수업을 만들고 고칩니다. 처음 로그인한 계정 하나만 관리자가 됩니다.
- 빌드 없는 정적 사이트이고, 실시간 동기화와 로그인은 Firebase 무료 요금제로 합니다.

## 보안 방식

- 초대코드는 DB 경로의 일부(`rooms/{수업}/{코드}`)라서 코드를 모르면 그 수업의 타이머를 읽거나 쓸 수 없습니다. 수업 목록은 누구나 볼 수 있습니다.
- 공개 기간 밖에는 Firebase 규칙이 서버 시간 기준으로 타이머 쓰기를 막습니다.
- 수업 만들기·수정·삭제와 코드 확인은 관리자 계정만 할 수 있습니다.
- 규칙은 `database.rules.json`에 있고, Firebase 콘솔 > Realtime Database > 규칙에 붙여 넣어 게시해야 적용됩니다.

## Firebase 설정

1. Realtime Database를 만들고 `database.rules.json`을 규칙으로 게시합니다.
2. Authentication > 로그인 방법에서 Google을 켭니다.
3. Authentication > 설정 > 승인된 도메인에 `class.piyosensei.com`을 추가합니다. (사이트 주소: https://class.piyosensei.com, Cloudflare DNS의 `class` CNAME → `butterflier.github.io`, 프록시 끔)
4. 프로젝트 설정 > 내 앱 > 웹 앱의 `firebaseConfig`(apiKey, authDomain, databaseURL, projectId, appId)를 `js/config.js`에 넣습니다.

## 로컬에서 실행

```
python3 -m http.server 8000
```

Firebase에 연결하지 못하면 미리보기 데이터(코드 `piyo`)로 동작합니다.

## 파일

- `js/app.js`: 수업 목록, 코드 입력, 타이머 화면
- `js/admin.js`: 관리자 페이지
- `js/timer.js`: 타이머 상태 계산(순수 함수)
- `js/api.js`, `js/firebase.js`, `js/store-firebase.js`: Firebase 연결
- `js/store-local.js`: 미리보기용 탭 간 동기화
- `assets/img/`: 디자인 툴킷 장식과 삐요쨩 이모티콘, 삐요링고 이미지
