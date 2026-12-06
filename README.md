# 면담도우미

신임 보직장이 부서원과의 면담을 정례적으로 **준비·기록**하고, 면담에서 합의한 **약속을 다음 면담으로 이어 가도록** 돕는 로컬 웹앱입니다.

- 핵심 가치: **정례화**(면담을 빠뜨리지 않기)와 **축적**(이전 약속을 다음 면담에서 이어 가기)
- 평가 도구가 아닙니다. 점수화·서열화 기능은 없습니다.
- 부서원 정보는 민감하므로 모든 데이터는 내 PC의 파일(SQLite)에만 저장되고 외부 서비스로 전송되지 않습니다.

## 현재 구현 상태

Task 1~13까지 구현했고, 이후 작업(설정 화면, 종단 검증)은 하지 않은 채 마무리했습니다.

| 영역 | 상태 |
| --- | --- |
| 서버·API·DB·백업·내보내기 | 완료 |
| 규칙 기반 조언, 면담 기한·월 격자 | 완료 |
| 홈(월 격자, 챙길 사람) | 완료 |
| 부서원 목록·등록(명단 붙여넣기)·상세·주기 수정 | 완료 |
| 면담 직전 요약과 준비 시트 | 완료 |
| 면담 기록 입력 | 완료 |
| **설정 화면** | **미구현** (메뉴에서 숨김, 아래 "화면에 없는 기능" 참고) |
| 종단·성능 검증 | 미실시 (화면을 실제 브라우저에서 눈으로 확인하지 못했음) |

### 화면에 없는 기능 (API로만 가능)

- 새 부서원의 기본 주기, 경고 기준(`cadenceGraceDays` 등), 백업 폴더·보관 개수: `PUT /api/settings`
- 지금 백업: `POST /api/backup` · 전체 내보내기: `GET /api/export.json`
- 예정 면담 건너뛰기·삭제, 기록·부서원 삭제, 백업 복원(`data/leadership.db` 파일을 직접 교체)
- **백업은 서버를 켤 때 한 번만** 만들어집니다. 서버를 몇 주씩 켜 둔다면 가끔 다시 시작하세요.

## 요구 사항

- **Node.js 24 이상** (내장 `node:sqlite` 사용)
- 외부 패키지 설치 없음 (`npm install` 불필요, 런타임 의존성 0개)
- 운영체제: Windows 기준으로 작성했으나 Node 24가 있으면 macOS/Linux에서도 동작합니다.

## 실행

```bash
git clone https://github.com/kdkim2000/leadership.git
cd leadership
git checkout build/mendam-helper   # 현재 작업 브랜치
npm start
```

- Windows에서는 `start.bat`을 더블클릭해도 됩니다. 브라우저를 열고 서버를 시작합니다.
- 서버 주소: <http://127.0.0.1:4310> (내 PC에서만 접속됩니다. 외부 접속 불가)
- 시작 메시지: `면담도우미 실행 중: http://127.0.0.1:4310`
- `이미 면담도우미가 실행 중이거나 4310 포트를 다른 프로그램이 쓰고 있습니다.`가 보이면 이미 실행 중인 창을 닫거나 4310 포트를 쓰는 프로그램을 종료하세요.
- 종료: 터미널에서 `Ctrl+C`
- 상태 확인: `GET /api/health` → `{"ok":true}`

## 테스트

```bash
npm test
```

Node 내장 테스트 러너(`node:test`)로 `tests/*.test.js`를 실행합니다. 테스트는 메모리 DB(`:memory:`)를 쓰므로 실제 데이터에 영향이 없습니다.

## 데이터 위치와 백업

- DB 파일: `data/leadership.db` (처음 실행할 때 자동 생성, 스키마는 자동 마이그레이션)
- 백업 폴더 기본값: `data/backups` (설정 `backupDir`, 보관 개수 `backupKeep` 기본 14)
- 서버를 켤 때마다(기존 데이터가 있을 때) 자동으로 백업합니다. 파일명은 `leadership-YYYYMMDD-HHmmss.db`이고, 보관 개수를 넘는 오래된 백업은 지웁니다. 상대 경로는 프로젝트 폴더 기준입니다. 실패해도 서버는 시작하고 경고만 출력합니다.
- 수동 백업: `POST /api/backup` → `{path, syncWarning}`. 폴더가 OneDrive·Dropbox·Google Drive 안이면 `syncWarning: true`(동기화 폴더는 DB가 깨질 수 있어 권장하지 않음).
- 내보내기: `GET /api/export.json`(전체 테이블), `GET /api/members/:id/export.md`, `GET /api/members/:id/export.csv`(UTF-8 BOM이라 엑셀에서 한글이 그대로 열림).
- `data/`는 `.gitignore`에 포함되어 저장소에 올라가지 않습니다.
- 가장 단순한 백업·이전 방법: **서버를 끈 뒤 `data/leadership.db` 파일을 복사**하세요. 새 PC의 `data/` 폴더에 넣으면 그대로 이어서 쓸 수 있습니다.

## 도메인 개요

### 면담 5종

| 코드 | 이름 | 기본 주기 |
| --- | --- | --- |
| `orientation` | 오리엔테이션 | 연초·합류 시 |
| `quick` | 퀵 커넥트 | 기본 꺼짐(켜면 7 또는 14일) |
| `checkin` | 체크인 | 30일 |
| `development` | 개발 면담 | 프로젝트 시작·종료 시 |
| `review` | 진척 리뷰 | 90일 |

주기는 부서원 상세 화면에서 부서원별로 바꿀 수 있습니다. 새 부서원의 기본값은 `PUT /api/settings`로 바꿉니다.

### 면담의 생애

1. **예정(planned)**: 면담을 잡습니다. 준비 시트(목적, 관찰, 인정 초안, 성장 질문, 피할 것 체크 등)를 미리 채워 둘 수 있습니다.
2. **기록(done)**: 면담 직후 들은 핵심, 새로 알게 된 점, 다음에 바꿀 점, 인정(사실·영향·강점), 약속(누가·무엇을·언제까지), 태그를 저장합니다.
3. **다음 면담 자동 예약**: 기록을 저장하면 `nextMeetingOn` 날짜로 다음 예정 면담이 자동 생성됩니다. 유형(`nextType`)을 생략하면 도래한 주기 중 가장 이른 유형이 제안됩니다.
3-1. **지난 예정 정리**: 예정 면담 없이 새 기록을 저장하면, 그 날짜 이전의 예정 면담은 `skipped`로 정리됩니다. 예정 면담을 기록할 때는 타임라인이나 준비 화면의 "기록하기" 링크를 쓰세요.
4. **약속 추적**: 약속은 `open`/`done`/`cancelled` 상태를 가지며 다음 면담에서 이어서 확인합니다.

### 기록 재저장 규칙

같은 면담(`meetingId`)을 다시 저장하면 **덮어쓰기(replace)** 로 동작합니다.

- 그 면담의 약속·인정·태그를 지우고 새 내용으로 다시 넣습니다.
- **알려진 한계**: 다시 저장하면 이미 `완료`/`취소`로 바꾼 약속이 `open`으로 돌아가고, 다음 면담에 미리 적어 둔 준비 내용이 사라집니다. 기록은 한 번에 정확히 저장하세요.
- 이전 저장이 만든 아직 `planned`인 다음 면담은 지우고 새 날짜로 다시 만듭니다.
- 이미 `done`으로 기록된 다음 면담이 있으면 그 기록은 보존하고, 새 예정 면담은 만들지 않습니다.
- 저장은 한 트랜잭션입니다. 중간에 오류가 나면 아무것도 저장되지 않습니다.
- 인정 3칸(사실·영향·강점)이 모두 비어 있으면 인정 행을 만들지 않습니다.

## API 사용 방법

모든 요청과 응답은 JSON이고 필드 이름은 camelCase입니다. 오류는 `{"error": "메시지"}` 형태로 400(입력 오류), 404(없음), 403(허용되지 않은 Host), 413(본문 1MB 초과), 415(쓰기 요청이 JSON이 아님)로 응답합니다. 날짜는 로컬 기준 `YYYY-MM-DD`이고 실제 달력에 있는 날짜만 허용합니다(`2026-02-30`은 400).

### 부서원 · 설정

| 메서드·경로 | 설명 |
| --- | --- |
| `GET /api/members` | 부서원 목록 (활성 먼저, 가나다순) |
| `POST /api/members` | 등록 `{name, initials?, memo?, joinedOn?, quickIntervalDays?, checkinIntervalDays?, reviewIntervalDays?}` → 201 |
| `POST /api/members/bulk` | 명단 붙여넣기 일괄 등록 `{text}` (한 줄에 한 명, 탭으로 메모 구분, 중복·빈 줄은 건너뜀) → `{created, skipped}` |
| `PUT /api/members/:id` | 수정 (`active: false`로 비활성화) |
| `GET /api/settings`, `PUT /api/settings` | 설정 조회·부분 수정 (`cadenceGraceDays`, `recognitionWindow`, `tagRepeat`, `backupKeep`, `backupDir`, `defaultCheckinDays`, `defaultReviewDays`, `defaultQuickDays`) |
| `GET /api/guidance` | 교재 문구(면담 단계별 질문·안내) |

주기 값은 1~365의 정수여야 하고 이름은 40자 이하입니다.

### 면담 준비·기록·약속

| 메서드·경로 | 설명 |
| --- | --- |
| `POST /api/meetings` | 예정 면담 생성 `{memberId, type, scheduledAt, location?}` → 201. `scheduledAt`은 `YYYY-MM-DD` 또는 `YYYY-MM-DDTHH:MM` |
| `GET /api/meetings/:id` | 면담 + `actions`, `recognition`, `tags` |
| `PUT /api/meetings/:id/prep` | 준비 시트 부분 저장 (보낸 필드만 바뀜) |
| `POST /api/records` | 면담 기록 저장 |
| `PATCH /api/actions/:id` | 약속 상태 변경 `{status: "open"\|"done"\|"cancelled"}` |
| `GET /api/tags` | 태그 목록 (사용 횟수 내림차순, 같으면 가나다순) |

준비 시트 필드: `prepMaterials`, `prepObservation`, `openPurpose`, `openNotEval`, `openExpected`, `prepRecFact`, `prepRecImpact`, `prepRecStrength`, `growthQ1`, `growthQ2`, `expectedReaction`, `avoidChecked`(0 이상 정수 배열).

기록 저장 필수값은 `heardCore`(공백 제외 비어 있지 않음)와 `nextMeetingOn`(`heldOn` 이상)뿐입니다. 태그는 앞뒤 공백 제거·중복 제거·20자 이하입니다.

### 예시 (curl)

```bash
# 1) 부서원 등록
curl -X POST http://127.0.0.1:4310/api/members \
  -H "Content-Type: application/json" \
  -d '{"name":"김철수"}'

# 2) 예정 면담 만들기 (memberId는 1번 응답의 id)
curl -X POST http://127.0.0.1:4310/api/meetings \
  -H "Content-Type: application/json" \
  -d '{"memberId":1,"type":"checkin","scheduledAt":"2026-12-10T14:00"}'

# 3) 준비 시트 저장
curl -X PUT http://127.0.0.1:4310/api/meetings/1/prep \
  -H "Content-Type: application/json" \
  -d '{"openPurpose":"최근 업무 부담 확인","avoidChecked":[0,2]}'

# 4) 면담 후 기록 저장 (다음 면담 자동 예약)
curl -X POST http://127.0.0.1:4310/api/records \
  -H "Content-Type: application/json" \
  -d '{
    "meetingId": 1, "memberId": 1, "type": "checkin",
    "heldOn": "2026-12-10", "heardCore": "일정 압박을 느끼고 있음",
    "nextMeetingOn": "2027-01-09",
    "recognition": {"fact":"배포 장애를 먼저 보고함","impact":"피해를 줄임","strength":"책임감"},
    "actions": [
      {"owner":"member","what":"일정 재산정안 공유","dueOn":"2026-12-17"},
      {"owner":"me","what":"우선순위 조율 요청"}
    ],
    "tags": ["일정","성장"]
  }'

# 5) 약속 완료 처리
curl -X PATCH http://127.0.0.1:4310/api/actions/1 \
  -H "Content-Type: application/json" -d '{"status":"done"}'
```

Windows PowerShell에서는 `curl`이 다른 명령의 별칭이므로 `curl.exe`를 쓰거나 `Invoke-RestMethod`를 사용하세요.

## 프로젝트 구조

```
server/
  index.js        진입점 (포트 4310, DB 열기, 서버 시작)
  http.js         node:http 라우터, 오류·JSON 처리, 정적 파일 제공
  db.js, migrations.js   SQLite 연결과 스키마 마이그레이션
  routes/         HTTP 모양과 입력 검증 (members, settings, meetings, guidance)
  repo/           SQL 접근
  logic/          순수 계산 (날짜, 주기·기한, 조언 규칙)
  seed/           교재 문구 시드
public/           정적 화면 (현재 자리표시자)
tests/            node:test 테스트
docs/             PRD, 설계·계획 문서, 근거 문서
data/             DB와 백업 (저장소 제외)
```

## 참고 문서

- `docs/PRD.md` : 제품 요구사항
- `docs/신임보직장_면담역량향상_정리_확장판.md` : 근거 문서 (면담 준비 시트·기록 시트 포함)
- `docs/superpowers/` : 설계 스펙과 구현 계획
