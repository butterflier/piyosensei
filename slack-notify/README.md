# 완료 알림을 Slack으로 보내기

정적 사이트에 Slack 웹훅 주소를 넣으면 누구나 볼 수 있어서, 무료인 Google Apps Script가 중간에서 대신 보냅니다.
웹앱은 "어느 수업이 완료됐는지"만 알리고, 스크립트가 Firebase에서 실제로 방금 완료됐는지 확인한 뒤에만 Slack으로 보냅니다.

## 1. Slack 웹훅 만들기

1. https://api.slack.com/apps 에서 Create New App > From scratch. 이름은 "삐요센세", 워크스페이스를 고릅니다.
2. 왼쪽 Incoming Webhooks > 켜기 > Add New Webhook to Workspace > 알림 받을 채널을 고르고 허용합니다.
3. 생긴 `https://hooks.slack.com/services/...` 주소를 복사합니다. 이 주소는 다른 곳에 올리지 마세요.

## 2. Apps Script 만들기

1. https://script.google.com 에서 새 프로젝트를 만들고 `Code.gs` 내용을 통째로 붙여 넣습니다.
2. 왼쪽 톱니바퀴(프로젝트 설정) > 스크립트 속성 > 속성 추가: 이름 `SLACK_WEBHOOK_URL`, 값은 위에서 복사한 주소.
3. 편집기에서 `testSlack`을 골라 실행합니다. 권한을 허용하면 Slack에 테스트 메시지가 옵니다.
4. 배포 > 새 배포 > 유형 "웹 앱", 실행 계정 "나", 액세스 권한 "모든 사용자" > 배포.
5. 나오는 웹 앱 URL(`https://script.google.com/macros/s/.../exec`)을 `js/config.js`의 `notifyUrl`에 넣습니다.

## 3. 기간 지난 파일 자동 삭제 (매일)

1. Apps Script 왼쪽 톱니바퀴 > "편집기에서 appsscript.json 매니페스트 파일 표시"를 켭니다.
2. 편집기에 생긴 `appsscript.json`을 이 폴더의 `appsscript.json` 내용으로 바꿉니다.
3. 편집기에서 `cleanupExpiredFiles`를 한 번 실행해 권한을 허용합니다.
4. 왼쪽 시계 모양(트리거) > 트리거 추가 > 함수 `cleanupExpiredFiles`, 이벤트 소스 "시간 기반", "일 단위 타이머", 오전 0~1시.
5. 코드를 바꿨으니 배포 > 배포 관리 > 수정 > 새 버전 > 배포.

종료일이 지나면 학생은 그때부터 파일을 받을 수 없고(DB 규칙), 실제 파일 삭제는 다음 날 새벽 트리거나 관리자 페이지를 열 때 이뤄집니다.

## 4. 수업 완료처리 (학습 로그를 git에 남기고 파일 삭제)

관리자 페이지의 **완료처리** 버튼을 누르면:

1. 관리자 페이지가 그 수업의 학습 로그(Markdown)를 만듭니다. 온라인 수업은 타이머 시작·마침·일시정지와 자료 다운로드 명단, 숙제 수업은 학생별 켠·마친 시각, 걸린 시간, 일시정지 횟수, 끝까지 했는지.
2. 이 스크립트가 요청한 사람이 관리자인지 확인하고 로그를 GitHub 레포의 `logs/연도/날짜_시각_수업이름.md`로 커밋합니다.
3. 커밋이 성공한 뒤에만 Firebase에서 그 수업의 PDF·다운로드 기록·타이머·숙제 기록·초대코드를 지웁니다. 수업 이름·기간과 로그 주소만 목록에 "완료처리됨"으로 남고, 학생 목록에서는 사라집니다.

설정 (한 번만):

1. 로그를 남길 레포를 정합니다. 학생 이름이 들어가니 **비공개 레포**를 권해요 (예: `butterflier/piyosensei-logs`).
2. https://github.com/settings/personal-access-tokens/new 에서 fine-grained 토큰을 만듭니다. Repository access는 그 레포 하나만, Permissions > Contents는 "Read and write". 만료일은 넉넉히(최대 1년) 잡고, 만료되면 새로 만들어 바꿔 넣어 주세요.
3. Apps Script 왼쪽 톱니바퀴 > 스크립트 속성에 두 개를 추가합니다.
   - `GITHUB_TOKEN`: 방금 만든 토큰
   - `LOG_REPO`: `butterflier/piyosensei-logs` 처럼 `주인/레포이름`
4. `Code.gs`를 이 폴더의 최신 내용으로 바꾸고 배포 > 배포 관리 > 수정 > 새 버전 > 배포. (주소는 그대로라 `notifyUrl`은 안 바꿔도 돼요.)

git 저장이 실패하면 아무것도 지우지 않고 관리자 페이지에 이유를 보여 줍니다.
