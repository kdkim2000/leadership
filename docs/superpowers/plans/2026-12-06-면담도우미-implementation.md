# 면담도우미 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 신임 보직장 본인 1명이 부서원 20명의 면담을 주기에 맞춰 준비·기록하고, 약속과 이력을 추적하며, 규칙 기반 조언을 받는 로컬 웹앱을 만든다.

**Architecture:** 의존성 없는 Node 24 서버(`node:http`, `node:sqlite`)가 `127.0.0.1`에서 JSON API와 정적 파일을 제공하고, 데이터는 `data/leadership.db` 한 파일에 둔다. 날짜·주기·조언 계산은 DB와 분리된 순수 함수로 두어 테스트한다. 프런트는 빌드 단계 없는 바닐라 ES 모듈 + 해시 라우터이다. 교재 문구는 시드 JSON으로 한 번 추출해 넣는다.

**Tech Stack:** Node 24(이 PC는 v24.18.0), `node:sqlite`, `node:test`, 바닐라 JS/CSS, 글꼴 Pretendard·Noto Serif KR(앱에 포함)

**Spec:** `docs/superpowers/specs/2026-12-06-면담도우미-design.md`(설계, 승인됨), `docs/PRD.md`(요구사항 ID: M-, H-, P-, R-, A-, D-, T-, S-, B-, C-)

## Global Constraints

- 서버는 `127.0.0.1`에만 연결하고, 외부 네트워크로 어떤 데이터도 보내지 않는다. 글꼴·스크립트는 앱에 포함하며 인터넷 없이 동작한다.
- Windows에서 `start.bat` 하나로 실행한다. 데이터 파일은 `data/leadership.db`, 백업 기본 위치는 `data/backups/`.
- 부서원 점수·등급·순위·비교 기능과 평가 등급 필드를 만들지 않는다.
- 면담 기록의 필수 입력은 "들은 핵심"과 "다음 면담 날짜" 두 가지뿐이다.
- 교재 문구는 💡 보충을 제외한 원문 그대로 쓴다. 새로 지어내지 않는다.
- UI는 한국어, 문장형 표기, 버튼은 동작 그대로("기록 저장"), 같은 동작은 흐름 전체에서 같은 이름("기록 저장" → "기록을 저장했습니다."). 빈 화면은 다음 행동을 안내한다.
- 면담 5종 코드: `orientation` `quick` `checkin` `development` `review`. 기본 주기: 체크인 30일, 진척 리뷰 90일, 퀵 커넥트 꺼짐(null, 켜면 7 또는 14일).
- 날짜는 로컬 날짜 문자열 `YYYY-MM-DD`로 다룬다(UTC 변환 금지).
- 커밋 메시지는 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` 줄로 끝낸다. `data/`는 커밋하지 않는다.
- 접근성: 키보드 포커스 표시, `prefers-reduced-motion` 존중, 화면이 좁아져도 깨지지 않음.

## Review Focus

1. 처음 등록 직후(면담 0건)에 20명이 전부 "기한 초과"로 뜨지 않는다 → Task 2
2. 엑셀·메모장에서 붙여 넣은 명단(CRLF, 빈 줄, 앞뒤 공백, 중복, 탭 구분 2열)이 깨지지 않는다 → Task 4
3. 한국 새벽 시간대에도 "오늘" 날짜가 하루 어긋나지 않는다 → Task 2
4. 기록 저장이 중간에 실패하거나 같은 면담을 다시 저장해도 반쪽 저장·예정 면담 중복이 생기지 않는다 → Task 5
5. 엑셀로 연 CSV의 한글이 깨지지 않고 쉼표·따옴표·줄바꿈이 보존된다 → Task 8

---

## File Structure

```
package.json            type: module, scripts: start, test
start.bat               node server/index.js 실행, 브라우저 열기
server/index.js         부팅: DB 열기, 시작 백업, 서버 listen, 포트 사용 중 안내
server/http.js          Router, HttpError, JSON 본문 파싱, 정적 파일 서빙
server/db.js            openDb(path) + 마이그레이션 실행
server/migrations.js    스키마 SQL
server/logic/dates.js   날짜 유틸 (순수)
server/logic/schedule.js  기한·다음 면담·월 격자 계산 (순수)
server/logic/advice.js  조언 규칙 T-1~T-5 (순수)
server/repo/*.js        members, meetings, actions, settings (SQL 접근)
server/routes/*.js      members, meetings, views, system(설정·백업·내보내기·guidance)
server/backup.js        VACUUM INTO 백업과 보관 개수 정리
server/export.js        JSON·마크다운·CSV 직렬화
server/seed/guidance.json  교재 원문 시드
public/index.html, app.css, app.js
public/lib/dom.js, api.js, router.js
public/views/home.js, members.js, member.js, brief.js, record.js, settings.js
public/fonts/           Pretendard, Noto Serif KR
scripts/vendor-fonts.mjs
tests/*.test.js
```

---

### Task 1: 프로젝트 뼈대, DB, 서버

**Files:**
- Create: `package.json`, `.gitignore`(`data/`, `node_modules/`), `start.bat`, `server/index.js`, `server/http.js`, `server/db.js`, `server/migrations.js`
- Test: `tests/db.test.js`, `tests/server.test.js`

**Interfaces:**
- Produces:
  - `openDb(path: string): DatabaseSync` — `:memory:` 허용, 마이그레이션을 여러 번 실행해도 안전
  - `createServer({ db, publicDir, guidance?, backupDir? }): { listen(port: number): Promise<number>, close(): Promise<void>, server: http.Server }`
  - `class HttpError extends Error { constructor(status: number, message: string) }`
  - `router.route(method: string, pattern: string, handler: (ctx: { params, query, body, deps }) => any)` — 반환값은 JSON, 던진 `HttpError`는 `{error: message}`와 해당 상태 코드
  - 스키마(snake_case, 모든 테이블 `id INTEGER PRIMARY KEY`):
    - `members(name, initials, memo, joined_on, active, quick_interval_days NULL, checkin_interval_days, review_interval_days)`
    - `meetings(member_id, type, status 'planned'|'done'|'skipped', scheduled_at, held_on NULL, location, created_from_meeting_id NULL, prep_materials, prep_observation, open_purpose, open_not_eval, open_expected, prep_rec_fact, prep_rec_impact, prep_rec_strength, growth_q1, growth_q2, expected_reaction, avoid_checked(JSON 배열 문자열), heard_core, new_insight, next_tweak, next_meeting_on NULL)`
    - `action_items(meeting_id, member_id, owner 'member'|'me', what, due_on NULL, status 'open'|'done'|'cancelled')`
    - `recognitions(meeting_id, member_id, fact, impact, strength)`
    - `meeting_tags(meeting_id, tag)`, `settings(key PRIMARY KEY, value)`
    - 외래 키 `ON DELETE CASCADE`, `PRAGMA foreign_keys = ON`

- [ ] **Step 1:** `git init`, 위 파일 중 `package.json`(`"type":"module"`, `"scripts": {"start": "node server/index.js", "test": "node --test tests/"}`)과 `.gitignore`를 만든다.
- [ ] **Step 2: 실패하는 테스트 작성** — `db.test.js`: `openDb(':memory:')`로 7개 테이블이 모두 존재하고, 마이그레이션을 두 번 실행해도 오류가 없으며, 존재하지 않는 `member_id`로 `meetings` 삽입이 외래 키 오류로 실패한다. `server.test.js`: `listen(0)` 후 `server.address().address === '127.0.0.1'`, `GET /api/health`가 `{ok:true}`, `GET /../package.json`과 `GET /%2e%2e/package.json`이 404, 같은 포트로 두 번째 `listen`이 `EADDRINUSE`로 reject된다.
- [ ] **Step 3: 실패 확인** — Run: `npm test` / Expected: FAIL (모듈 없음)
- [ ] **Step 4: 구현** — 위 시그니처대로 `db.js`, `migrations.js`, `http.js`를 만든다. 정적 서빙은 `publicDir` 밖으로 나가는 경로를 거부한다. `index.js`는 `127.0.0.1:4310`에 listen하고 `EADDRINUSE`면 "이미 면담도우미가 실행 중이거나 4310 포트를 다른 프로그램이 쓰고 있습니다." 를 출력하고 종료 코드 1로 끝난다. `start.bat`은 `node server/index.js`를 실행하고 `http://127.0.0.1:4310`을 연다(`start "" http://...`).
- [ ] **Step 5: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 6: 커밋** — `chore: 프로젝트 뼈대와 DB·서버 기본 구성`

---

### Task 2: 날짜·일정 계산 (순수 로직)

**Files:**
- Create: `server/logic/dates.js`, `server/logic/schedule.js`
- Test: `tests/schedule.test.js`

**Interfaces:**
- Produces (타입: `Member = {id, joined_on, quick_interval_days, checkin_interval_days, review_interval_days}`, `Meeting = {id, member_id, type, status, scheduled_at, held_on, next_meeting_on}`):
  - `todayLocal(now?: Date): string`, `addDays(date: string, n: number): string`, `monthOf(date): string`(`YYYY-MM`), `endOfMonth(date): string`
  - `dueDates(member, meetings): Array<{type: 'checkin'|'review'|'quick', dueOn: string}>` — 유형별 기준일 = 마지막 `done` 면담의 `held_on`, 없으면 `joined_on`. 퀵은 `quick_interval_days`가 null이면 제외. 오리엔테이션·개발 면담은 주기가 없다.
  - `nextDueOn(member, meetings): {dueOn: string, type: string | null} | null` — `dueDates`의 최솟값과 가장 최근 `done` 면담의 `next_meeting_on` 중 이른 쪽(S-1). 주기가 전부 꺼져 있고 `next_meeting_on`도 없으면 null.
  - `suggestNextType(member, meetings, today): MeetingType` — `done` 면담이 0건이면 `orientation`, 아니면 기한이 가장 이른 유형, 그 외 `checkin`
  - `buildGrid(members, meetings, year: number): Array<{memberId: number, months: Array<{done: MeetingType[], planned: MeetingType[]}>}>` — 12칸(1~12월). `done`은 `held_on`, `planned`는 `scheduled_at`의 앞 10자 기준. `skipped`는 제외.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `todayLocal(new Date(2026, 11, 31, 23, 30))` → `'2026-12-31'`, `todayLocal(new Date(2026, 0, 1, 0, 10))` → `'2026-01-01'` (UTC로 바꾸면 틀린다)
  - `addDays('2028-02-28', 1)` → `'2028-02-29'`, `addDays('2026-12-31', 1)` → `'2027-01-01'`, `addDays('2026-03-01', -1)` → `'2026-02-28'`
  - `dueDates`: 합류일 `2026-01-05`·면담 0건 → 체크인 `2026-02-04`, 리뷰 `2026-04-05`, 퀵 항목 없음. 합류일 직후 `today`가 합류일인 20명 전부 `nextDueOn.dueOn > today`(Review Focus 1). 체크인 `held_on 2026-03-01` 완료 → 체크인 `2026-03-31`. `planned`·`skipped` 면담은 기준일에 영향이 없다. 퀵 14일 설정 → 퀵 항목 포함.
  - `nextDueOn`: 최근 `done` 면담의 `next_meeting_on`이 계산값보다 이르면 그 날짜가 반환된다.
  - `suggestNextType`: 면담 0건 → `orientation`
  - `buildGrid`: 1월 체크인 완료와 7월 예정 면담이 각각 `months[0].done`, `months[6].planned`에 들어가고, 다른 해 면담은 제외된다.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/schedule.test.js` / Expected: FAIL
- [ ] **Step 3: 구현** — 날짜는 `new Date(y, m-1, d)`로 만들어 로컬 연산한다. 위 시그니처를 정확히 따른다.
- [ ] **Step 4: 통과 확인** — Run: `node --test tests/schedule.test.js` / Expected: PASS
- [ ] **Step 5: 커밋** — `feat: 날짜·면담 기한·월 격자 계산`

---

### Task 3: 규칙 기반 조언 (순수 로직)

**Files:**
- Create: `server/logic/advice.js`
- Test: `tests/advice.test.js`

**Interfaces:**
- Consumes: Task 2의 `dueDates`, `nextDueOn`, `addDays`, `endOfMonth`
- Produces:
  - `type Advice = {memberId: number, rule: 'T-1'|'T-2'|'T-3'|'T-4'|'T-5', level: 'warn'|'info', message: string}`
  - `buildAdvice(input: {today, members, meetings, actions, recognitions, tags, settings}): Advice[]` — `actions` 행 `{member_id, owner, what, due_on, status}`, `recognitions` 행 `{meeting_id}`, `tags` 행 `{meeting_id, tag}`, `settings`는 `{cadenceGraceDays: 7, recognitionWindow: 3, tagRepeat: 3}`. `active = 0`인 부서원은 제외한다.
  - `attentionList(advice, members): Array<{memberId, name, items: Advice[]}>` — `warn` 개수 내림차순, 같으면 이름순. 조언이 없는 부서원은 제외.
- 규칙과 메시지(정확한 문구):
  - T-1 `warn`: 기한이 `cadenceGraceDays`보다 더 지남 → `체크인 기한이 12일 지났습니다`(유형명 체크인/진척 리뷰/퀵 커넥트, 지난 일수). `info`: 기한이 이번 달 안 → `이번 달 체크인 예정 (12/20)`
  - T-2 `warn`: `status='open'`이고 `due_on < today` → `기한 지난 약속 2건 (내가 약속한 것 1건)` ("내가 약속한 것"이 0건이면 괄호 생략)
  - T-3 `warn`: `status='planned'`이고 `scheduled_at` 날짜 < today → `예정 면담(12/01)의 기록이 없습니다`. (R-2로 다음 면담 날짜가 항상 있으므로, PRD의 "날짜를 정하지 않음"은 "예정 날짜가 지났는데 기록이 없음"으로 구현한다. 빌더 판단.)
  - T-4 `info`: `done` 면담이 `recognitionWindow`회 이상이고 가장 최근 그 횟수의 면담 모두에 `recognitions`가 없음 → `최근 3회 면담에 인정 문장이 없습니다`
  - T-5 `info`: 같은 태그가 `done` 면담들에서 `tagRepeat`회 이상 → `'요구사항 변경' 주제가 3회 반복되었습니다. 개발 면담이나 커리어 면담을 고려해 보세요`

- [ ] **Step 1: 실패하는 테스트 작성** — 규칙마다 발동 1건, 미발동 1건(경계: 유예일수 딱 7일 지남은 미발동, 8일은 발동 / 태그 2회는 미발동, 3회는 발동), `active=0` 제외, `attentionList` 정렬(warn 2건 부서원이 info만 있는 부서원보다 앞). 메시지는 위 문구와 정확히 일치한다.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/advice.test.js` / Expected: FAIL
- [ ] **Step 3: 구현** — `buildAdvice`는 부서원별로 규칙 함수 5개를 호출해 배열을 합친다.
- [ ] **Step 4: 통과 확인** — Run: `node --test tests/advice.test.js` / Expected: PASS
- [ ] **Step 5: 커밋** — `feat: 규칙 기반 조언 T-1~T-5`

---

### Task 4: 부서원·설정 API (M-1~M-4, B-5의 기본값)

**Files:**
- Create: `server/repo/members.js`, `server/repo/settings.js`, `server/routes/members.js`, `server/routes/settings.js`
- Modify: `server/http.js`(라우트 등록 연결), `server/index.js`
- Test: `tests/members.test.js`

**Interfaces:**
- Consumes: Task 1의 `createServer`, `openDb`
- Produces (모두 JSON, 필드는 camelCase 응답):
  - `GET /api/members` → `Member[]` (재직자 먼저, 이름순)
  - `POST /api/members` `{name, initials?, memo?, joinedOn?, quickIntervalDays?, checkinIntervalDays?, reviewIntervalDays?}` → 201 `Member`. `joinedOn` 기본값은 등록한 날, `initials` 기본값은 이름의 첫 글자, 주기 기본값은 설정의 `defaultCheckinDays`·`defaultReviewDays`·`defaultQuickDays`
  - `PUT /api/members/:id` 위 필드 + `active: boolean`
  - `POST /api/members/bulk` `{text: string}` → `{created: Member[], skipped: Array<{line: string, reason: 'empty'|'duplicate'}>}`
  - `GET /api/settings` → 기본값이 채워진 `{cadenceGraceDays: 7, recognitionWindow: 3, tagRepeat: 3, backupKeep: 14, backupDir: 'data/backups', defaultCheckinDays: 30, defaultReviewDays: 90, defaultQuickDays: null}`, `PUT /api/settings`(부분 갱신)
  - 검증: 이름은 공백 제외 1~40자, 주기는 1~365 정수(`quickIntervalDays`만 null 허용). 위반 시 400과 한국어 오류 메시지. 정의되지 않은 필드(예: `rating`)는 저장하지 않고 응답에도 없다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - 생성 기본값: 주기 30/90/null, `joinedOn`은 오늘, 이니셜은 `'김'`(이름 `김철수`)
  - `rating: 5`를 보내도 응답에 `rating`이 없다(M-4)
  - 이름 `'   '`와 41자 이름은 400, `checkinIntervalDays: 0`은 400
  - 일괄 등록(Review Focus 2): `"김철수\r\n\r\n  이영희  \r\n김철수\r\n박민수\t백엔드 5년"` → created 3명(`김철수`, `이영희`, `박민수` + 메모 `백엔드 5년`), skipped `[{line:'', reason:'empty'}, {line:'김철수', reason:'duplicate'}]`. 이미 있는 이름과의 중복도 skipped.
  - `PUT`으로 `active: false` 처리 후 `GET`에서 재직자 뒤로 간다. 설정 부분 갱신 후 나머지 기본값이 유지된다.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/members.test.js` / Expected: FAIL
- [ ] **Step 3: 구현** — 일괄 등록은 `\r?\n`으로 나누고 각 줄을 `\t`로 분리해 첫 칸을 이름, 둘째 칸을 메모로 쓴다. 한 번에 한 트랜잭션.
- [ ] **Step 4: 통과 확인** — Run: `node --test tests/members.test.js` / Expected: PASS
- [ ] **Step 5: 커밋** — `feat: 부서원 등록·일괄 등록·설정 API`

---

### Task 5: 면담 준비·기록·약속 API (P-1, R-1~R-6, A-1)

**Files:**
- Create: `server/repo/meetings.js`, `server/repo/actions.js`, `server/routes/meetings.js`
- Test: `tests/records.test.js`

**Interfaces:**
- Consumes: Task 2의 `suggestNextType`, `todayLocal`
- Produces:
  - `POST /api/meetings` `{memberId, type, scheduledAt, location?}` → 201 `Meeting`(status `planned`)
  - `GET /api/meetings/:id` → `Meeting` + `actions`, `recognition`, `tags`
  - `PUT /api/meetings/:id/prep` `{prepMaterials?, prepObservation?, openPurpose?, openNotEval?, openExpected?, prepRecFact?, prepRecImpact?, prepRecStrength?, growthQ1?, growthQ2?, expectedReaction?, avoidChecked?: number[]}` → `Meeting`
  - `POST /api/records` `{meetingId?: number, memberId, type, heldOn, location?, heardCore, nextMeetingOn, nextType?, newInsight?, nextTweak?, recognition?: {fact, impact, strength}, actions: Array<{owner: 'member'|'me', what: string, dueOn?: string}>, tags: string[]}` → 200 `Meeting`. `meetingId`가 있으면 그 면담을 기록하고(재저장도 허용), 없으면 새 `done` 면담을 만든다.
  - `PATCH /api/actions/:id` `{status: 'open'|'done'|'cancelled'}` → `ActionItem`
  - `GET /api/tags` → `string[]` (사용 횟수 내림차순, 같으면 가나다순)
- 규칙: 필수는 `heardCore`(공백 제외 비어 있지 않음)와 `nextMeetingOn`(유효한 날짜이고 `heldOn` 이상) 뿐. `nextType` 생략 시 `suggestNextType`. 태그는 앞뒤 공백 제거·중복 제거·20자 이하. 기록 저장은 **한 트랜잭션**이며 재저장은 replace 의미: 이 면담의 약속·인정·태그를 지우고 다시 넣고, 이전 저장이 만든 예정 면담(`created_from_meeting_id` = 이 면담, 아직 `planned`)은 삭제 후 새로 만든다. 인정 3칸이 모두 비어 있으면 `recognitions` 행을 만들지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - 기록 저장 후: 면담 `done`·`held_on` 반영, 약속 행(owner `member` 1, `me` 1), 인정 행 1, 태그 2, 예정 면담 1건(날짜 = `nextMeetingOn`, 유형 = `nextType`)
  - `heardCore: '  '` → 400, `nextMeetingOn`이 `heldOn`보다 이르면 400, `actions[].what` 공백 → 400 — 각각 DB에 아무것도 남지 않는다(면담 행 포함)
  - 재저장(Review Focus 4): 같은 `meetingId`로 두 번 저장해도 약속·태그가 중복되지 않고 예정 면담은 정확히 1건이며 새 날짜로 바뀐다. 이미 사용자가 기록한(`done`) 예정 면담은 삭제되지 않는다.
  - 저장 도중 오류(예: 잘못된 `owner`)는 전체 롤백된다.
  - 인정 3칸 모두 공백이면 `recognitions` 행 없음, 한 칸만 있어도 행 생성
  - `PATCH /api/actions/:id`로 상태 변경, 잘못된 상태는 400. `GET /api/tags` 정렬.
  - `PUT prep`에 `avoidChecked: [0, 2]` 저장·조회
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/records.test.js` / Expected: FAIL
- [ ] **Step 3: 구현** — 검증을 모두 통과한 뒤 트랜잭션을 시작한다. `created_from_meeting_id`로 자동 생성한 예정 면담을 추적한다.
- [ ] **Step 4: 통과 확인** — Run: `node --test tests/records.test.js` / Expected: PASS
- [ ] **Step 5: 커밋** — `feat: 면담 준비·기록 저장과 약속 추적 API`

---

### Task 6: 교재 문구 시드와 `GET /api/guidance` (T-6, C-1)

**Files:**
- Create: `server/seed/guidance.json`, `server/routes/guidance.js`
- Test: `tests/guidance.test.js`

**Interfaces:**
- Produces: `GET /api/guidance` → 시드 JSON 그대로
  - `types: Record<MeetingType, {label: string, when: string, questions: string[]}>` — `questions`는 교재 3-1의 대표 질문 원문(굵은 표시 `**` 제거)
  - `commonOpen`, `commonClose`
  - `preChecklist: string[]`(교재 3-A 8개), `postChecklist: string[]`(3-C 5개)
  - `openingFrames: [string, string, string]`(부록 4-A 여는 말 ①②③ 문장틀), `avoidCheck: string[]`(4-A 피해야 할 것 3개)
- 근거 위치: 교재 3-1 표(312~318행), 3-A(1269~1278행), 3-C(1296~1302행), 4-A(1426~1428, 1434행), 공통 시작·마무리(3-1, 326~327행)

- [ ] **Step 1: 실패하는 테스트 작성** — 다섯 유형 대표 질문이 정확히 일치한다: `앞으로 3개월 동안 이루고 싶은 목표는 무엇인가요?` / `지금 집중하는 일은 무엇이고, 방해가 되는 것은 무엇인가요?` / `목표 대비 어디까지 왔고, 도움이 필요한 것은 무엇인가요?` / `이 일을 통해 키우고 싶은 역량은 무엇인가요?` / `그동안 해낸 일 중 가장 의미 있었던 것은 무엇인가요?`. `preChecklist.length === 8`, `postChecklist.length === 5`, `avoidCheck.length === 3`, `commonOpen === '요즘 어떻게 지내세요?'`, `commonClose === '오늘 대화로 새롭게 알게 된 점은 무엇인가요?'`. 모든 문자열에 `💡`, `🎙`, `**`가 없다. 서버가 시작 시 이 파일을 읽고 `GET /api/guidance`가 200으로 반환한다.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/guidance.test.js` / Expected: FAIL
- [ ] **Step 3: 교재에서 추출** — 위 근거 위치에서 원문을 옮겨 `guidance.json`을 만든다(체크박스 `- [ ]`와 굵은 표시만 제거).
- [ ] **Step 4: 통과 확인** — Run: `node --test tests/guidance.test.js` / Expected: PASS
- [ ] **Step 5: 사용자 검수** — 추출된 JSON 전체를 사용자에게 보여 주고 확인을 받는다(설계 12장). 수정 요청이 있으면 반영하고 Step 4를 다시 실행한다. 확인 전에는 Task 7로 넘어가지 않는다.
- [ ] **Step 6: 커밋** — `feat: 교재 문구 시드와 guidance API`

---

### Task 7: 화면용 집계 API (H-1~H-4, P-2, D-1, D-2, A-2)

**Files:**
- Create: `server/routes/views.js`
- Test: `tests/views.test.js`

**Interfaces:**
- Consumes: Task 2·3의 `buildGrid`, `nextDueOn`, `buildAdvice`, `attentionList`, Task 6의 guidance
- Produces:
  - `GET /api/home?year=YYYY` → `{today, year, members: Member[](재직자), grid: ReturnType<buildGrid>, attention: ReturnType<attentionList>, nextDue: Record<memberId, {dueOn, type}|null>}`. `year` 생략 시 올해.
  - `GET /api/members/:id/detail` → `{member, timeline: Array<Meeting & {actions, recognition, tags}>(최신순), openActions: ActionItem[], overdueActions: ActionItem[], recognitions: Array<{fact, impact, strength, heldOn}>, growthQuestions: Array<{heldOn, question}>, tagCounts: Array<{tag, count}>, advice: Advice[]}`
  - `GET /api/brief/:memberId?type=checkin` → `{member, type, plannedMeeting: Meeting|null, openActions, mine: ActionItem[](owner=me), lastInsight: string|null, recentTweaks: string[](최근 3개, 비어 있지 않은 것), recognitionMaterials: Array<{fact, impact, strength}>(최근 3개), questions: string[], commonOpen, commonClose, preChecklist}`
- 홈의 `attention`에는 T-1(`warn`·`info`)·T-2·T-3은 포함하고, T-4·T-5는 포함하지 않는다(부서원 상세에서만 본다).

- [ ] **Step 1: 실패하는 테스트 작성** — 시드 데이터(부서원 3명, 면담·약속 몇 건)로 홈의 `grid[i].months` 12칸, `attention`에 기한 지난 약속 보유자가 포함되고 T-5만 있는 부서원은 제외됨, 면담 0건인 신규 부서원은 `attention`에 없음(Review Focus 1). 상세의 `timeline` 최신순, `overdueActions`가 `openActions`의 부분집합. 브리프의 `questions`가 `guidance.types[type].questions`와 같고 `mine`은 `owner='me'`·`open`만 포함. 없는 부서원 ID는 404.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/views.test.js` / Expected: FAIL
- [ ] **Step 3: 구현** — 각 엔드포인트는 repo에서 행을 읽어 순수 함수를 호출하고 모양만 맞춘다.
- [ ] **Step 4: 통과 확인** — Run: `node --test tests/views.test.js` / Expected: PASS
- [ ] **Step 5: 커밋** — `feat: 홈·부서원 상세·직전 요약 집계 API`

---

### Task 8: 백업과 내보내기 (B-1~B-4)

**Files:**
- Create: `server/backup.js`, `server/export.js`, `server/routes/system.js`
- Modify: `server/index.js`(시작 시 백업 호출)
- Test: `tests/backup.test.js`, `tests/export.test.js`

**Interfaces:**
- Produces:
  - `backupDb(db, dir: string, keep: number, now?: Date): string` — `VACUUM INTO`로 `leadership-YYYYMMDD-HHmmss.db`를 만들고 파일명 정렬로 `keep`개를 넘는 오래된 것을 삭제. 폴더가 없으면 만든다. 반환값은 만든 파일 경로.
  - `POST /api/backup` → `{path, syncWarning: boolean}` — 경로에 `onedrive`, `dropbox`, `google drive`가 대소문자 무시로 포함되면 `syncWarning: true`. 폴더에 쓸 수 없으면 500과 "백업 폴더에 쓸 수 없습니다: <경로>".
  - `GET /api/export.json`(첨부 다운로드, 전체 테이블), `GET /api/members/:id/export.md`, `GET /api/members/:id/export.csv`(UTF-8 BOM으로 시작, 열: 일시, 종류, 상태, 들은 핵심, 새롭게 알게 된 점, 다음에 바꿔 볼 말, 약속, 태그)
  - `toCsv(rows: string[][]): string` — 쉼표·큰따옴표·줄바꿈이 있는 칸은 큰따옴표로 감싸고 내부 `"`는 `""`

- [ ] **Step 1: 실패하는 테스트 작성** — 백업: 파일 생성·`keep=2`로 세 번 호출 시 2개만 남음·열어 보면 원본과 같은 행 수·존재하지 않는 중첩 폴더 자동 생성·`syncWarning` 경로 판정. CSV(Review Focus 5): 출력이 `\uFEFF`로 시작, `toCsv([['가,나','"인용"','줄\n바꿈']])` → `"가,나","""인용""","줄\n바꿈"` 형태, 한글이 그대로 보존. 마크다운 내보내기에 면담 일시·들은 핵심이 포함됨. `export.json`에 모든 테이블 키가 있음.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/backup.test.js tests/export.test.js` / Expected: FAIL
- [ ] **Step 3: 구현** — `index.js`는 부팅할 때 DB 파일이 이미 있으면 `backupDb(db, settings.backupDir, settings.backupKeep)`를 호출하되 실패해도 서버는 시작하고 경고만 출력한다.
- [ ] **Step 4: 통과 확인** — Run: `node --test tests/backup.test.js tests/export.test.js` / Expected: PASS
- [ ] **Step 5: 커밋** — `feat: 자동 백업과 JSON·마크다운·CSV 내보내기`

---

### Task 9: 프런트 뼈대·디자인 토큰·글꼴

**Files:**
- Create: `public/index.html`, `public/app.css`, `public/app.js`, `public/lib/dom.js`, `public/lib/api.js`, `public/lib/router.js`, `scripts/vendor-fonts.mjs`, `public/fonts/*`
- Test: `tests/no-external.test.js`

**Interfaces:**
- Produces:
  - `h(tag: string, attrs?: object, ...children): HTMLElement` (`class`, `on*` 이벤트, `aria-*` 지원)
  - `api.get(path)`, `api.post(path, body)`, `api.put`, `api.patch` → 파싱된 JSON, 실패 시 서버의 `error` 메시지로 `Error` throw
  - `route(pattern: string, render: (params) => HTMLElement | Promise<HTMLElement>)`, `navigate(hash: string)`, `toast(message: string)`
  - 해시 경로: `#/`(홈), `#/members`(명단·일괄 등록), `#/member/:id`, `#/brief/:id`, `#/record/:memberId`(`?meeting=ID&type=`), `#/settings`
  - CSS 변수: `--fog:#F2F4F1; --ink:#1E2A36; --slate:#66727D; --teal:#1F6F6B; --ochre:#B9791E; --brick:#A2402F`. 본문 Pretendard, 교재 문장·질문은 `.say` 클래스(Noto Serif KR).
- 상단 내비: 홈 / 부서원 / 설정. 각 페이지 제목은 `<h1>`이고 이동 시 포커스가 옮겨진다.

- [ ] **Step 1: 실패하는 테스트 작성** — `no-external.test.js`: `public/`의 `.html`·`.css`·`.js`에 `https?://` 문자열이 없다(`http://www.w3.org/` 같은 XML 네임스페이스만 예외). 서버 `GET /`가 200이고 `<html lang="ko">`를 포함한다. `GET /fonts/`의 woff2 파일이 `font/woff2`로 서빙된다.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/no-external.test.js` / Expected: FAIL
- [ ] **Step 3: 글꼴 포함** — `npm i -D pretendard @fontsource/noto-serif-kr` 후 `scripts/vendor-fonts.mjs`가 필요한 woff2(Pretendard 가변, Noto Serif KR 400·600)를 `public/fonts/`로 복사하고 `public/app.css`에 `@font-face`(CDN 주소 없이 상대 경로)를 쓴다. 복사한 파일은 커밋한다(`node_modules`는 제외).
- [ ] **Step 4: 뼈대 구현** — 위 인터페이스대로 `dom.js`, `api.js`, `router.js`, 내비·토스트(`role="status"`)·포커스 스타일·`prefers-reduced-motion` 규칙을 만든다. 라우트는 아직 빈 페이지로 연결한다.
- [ ] **Step 5: 통과 확인** — Run: `node --test tests/no-external.test.js` / Expected: PASS. 이어서 `npm start`로 `http://127.0.0.1:4310`을 열어 내비 이동과 글꼴 적용을 눈으로 확인하고, 개발자 도구의 네트워크 탭에 외부 요청이 없는지 본다.
- [ ] **Step 6: 커밋** — `feat: 프런트 뼈대와 디자인 토큰, 글꼴 포함`

---

### Task 10: 홈 화면 (H-1~H-4)

**Files:**
- Create: `public/views/home.js`
- Modify: `public/app.js`, `public/app.css`

**Interfaces:**
- Consumes: `GET /api/home?year=`
- Produces: `#/` 화면 — 연도 이동(이전/다음 해), 부서원 × 12개월 격자, "이번 달 챙길 사람" 목록

- [ ] **Step 1: 구현**
  - 격자: 첫 열(부서원 이름)은 가로 스크롤 시 고정, 이번 달 열은 강조, 완료는 청록 채운 칸 + 유형 약자(체·리·퀵·개·오), 예정은 윤곽만 있는 칸, 칸에는 `aria-label`(예: "김철수 3월 체크인 완료"). 칸 클릭은 `#/member/:id`로 이동(H-3). 미래 달은 예정 면담이 있을 때만 표시(H-4).
  - "이번 달 챙길 사람": `attention` 항목을 이름과 사유 문장으로 나열, 이름 클릭 → `#/brief/:id`, 기한 지난 약속 사유는 벽돌색. 항목이 없으면 "이번 달 챙길 사람이 없습니다."
  - 빈 상태(부서원 0명): "부서원이 없습니다. 이름을 한 줄에 한 명씩 붙여 넣어 등록하세요." + "부서원 등록" 버튼 → `#/members`
  - 20명 × 12개월이 1280px 너비에서 가로 스크롤 없이 보이고, 좁은 화면에서는 격자만 가로 스크롤된다.
- [ ] **Step 2: 확인** — `npm start` 후 `POST /api/members/bulk`로 부서원 20명을 넣고 홈을 연다. 기대: 격자 20행·12열, 이번 달 강조, 신규 부서원 20명이 모두 챙길 사람에 뜨지 않음, 키보드 Tab으로 모든 칸에 포커스 이동, 창 폭 600px에서 레이아웃이 깨지지 않음.
- [ ] **Step 3: 커밋** — `feat: 홈 화면 월 격자와 챙길 사람 목록`

---

### Task 11: 부서원 등록·상세 화면 (M-1~M-3, A-1, A-2, D-1, D-2)

**Files:**
- Create: `public/views/members.js`, `public/views/member.js`
- Modify: `public/app.js`, `public/app.css`

**Interfaces:**
- Consumes: `GET/POST/PUT /api/members`, `POST /api/members/bulk`, `GET /api/members/:id/detail`, `PATCH /api/actions/:id`, `GET /api/settings`

- [ ] **Step 1: 구현**
  - `#/members`: 명단 표(이름, 직무 메모, 주기 요약, 재직 여부), 개별 등록 폼, "일괄 등록" 텍스트 영역과 "일괄 등록" 버튼. 결과는 "3명을 등록했습니다. 건너뛴 줄 2개: 빈 줄, 중복(김철수)" 형태로 표시.
  - `#/member/:id`: 머리말(이름, 다음 기한, "면담 준비" → `#/brief/:id`, "기록하기" → `#/record/:id`), 부서원 정보·주기 수정 폼(퀵 커넥트 꺼짐/주 1회/격주 선택, 체크인·리뷰 일수), 미완료 약속(내 약속은 구분 표시, 기한 지난 것은 벽돌색, 완료·취소 버튼), 조언 목록(T-1~T-5), 타임라인(최신순, 면담마다 종류·날짜·들은 핵심·약속·태그), 인정 문장 모음("사실·영향·강점"을 `.say`로), 성장 질문 기록, 반복 태그.
  - 내보내기 링크: "마크다운으로 내보내기", "CSV로 내보내기"
- [ ] **Step 2: 확인** — 일괄 등록에 Excel에서 복사한 2열 데이터와 빈 줄을 붙여 넣어 메시지를 확인한다. 상세에서 약속 "완료" 처리 시 목록에서 사라지고 토스트 "약속을 완료했습니다."가 뜬다. 면담이 없는 부서원 상세는 "아직 면담 기록이 없습니다. 기록하기에서 첫 면담을 남겨 보세요."를 보인다.
- [ ] **Step 3: 커밋** — `feat: 부서원 등록과 상세 화면`

---

### Task 12: 면담 직전 요약과 준비 시트 (P-1~P-3)

**Files:**
- Create: `public/views/brief.js`
- Modify: `public/app.js`, `public/app.css`

**Interfaces:**
- Consumes: `GET /api/brief/:memberId?type=`, `GET /api/guidance`, `POST /api/meetings`, `PUT /api/meetings/:id/prep`

- [ ] **Step 1: 구현**
  - `#/brief/:id`: 상단에 면담 종류 선택(기본은 다음 기한 유형 또는 예정 면담의 유형)과 일시·장소 입력. 한 장 요약: 지난 약속(내 약속 먼저), 지난번 새로 알게 된 점, 인정 재료, 최근 "다음에 바꿔 볼 말", 이번 면담 종류의 교재 대표 질문(`.say`), 공통 시작·마무리 질문.
  - 준비 시트(접을 수 있음): 부서원이 준비할 자료, 내가 정리한 관찰, 여는 말 ①②③(`openingFrames` 문장틀을 자리표시 문구로 사용), 인정 문장 사실·영향·강점, 성장 질문 1~2개, 예상 반응, 피해야 할 것 점검(`avoidCheck` 체크박스). "준비 저장" 버튼은 예정 면담이 없으면 `POST /api/meetings`로 먼저 만든 뒤 `PUT prep`을 호출하고 토스트 "준비 내용을 저장했습니다."
  - 면담 전 체크리스트(`preChecklist`)는 체크할 수 있되 저장하지 않는다. 교재에 없는 안내 문구를 새로 지어 넣지 않는다(화면의 라벨과 빈 상태 안내만 예외).
- [ ] **Step 2: 확인** — 기록이 있는 부서원과 없는 부서원 둘 다 연다. 기록이 없으면 지난 약속·인정 재료 칸에 "아직 없습니다. 첫 면담 기록 후 여기에 나타납니다." 같은 빈 상태 안내가 나온다. 준비 저장 후 새로고침해도 입력이 유지된다.
- [ ] **Step 3: 커밋** — `feat: 면담 직전 요약과 준비 시트 화면`

---

### Task 13: 면담 기록 입력 화면 (R-1~R-7)

**Files:**
- Create: `public/views/record.js`
- Modify: `public/app.js`, `public/app.css`

**Interfaces:**
- Consumes: `POST /api/records`, `GET /api/tags`, `GET /api/guidance`, `GET /api/members/:id/detail`

- [ ] **Step 1: 구현**
  - `#/record/:memberId?meeting=ID&type=`: 위에서 아래로 "들은 핵심"(필수 표시), "다음 면담 날짜"(필수 표시, 기본값은 `GET /api/home`의 `nextDue`에 있는 그 부서원의 기한 날짜이고, 없으면 비워 둔다. 옆의 "다음 면담 종류" 선택은 `nextDue.type`을 기본값으로 하고 비어 있으면 `checkin`), 그 아래는 `<details>`로 접힌 선택 항목: 내가 한 인정(사실·영향·강점 3칸), 약속(담당 선택 "부서원/나" + 무엇을 + 기한, 행 추가·삭제), 새롭게 알게 된 점, 다음에 바꿔 볼 말, 주제 태그(칩 입력, `GET /api/tags` 자동완성).
  - 면담 날짜 기본값은 오늘, 종류 선택 가능. 이미 기록한 면담을 `?meeting=`으로 열면 기존 값이 채워지고 저장은 replace.
  - "기록 저장" 버튼: 저장 중에는 비활성화(두 번 눌러도 한 번만 전송). 서버 오류 메시지는 폼 상단에 표시하고 입력은 유지. 성공하면 `#/member/:id`로 이동하고 토스트 "기록을 저장했습니다."
  - 저장 직후 상세 화면 상단에 면담 후 체크리스트(`postChecklist`, 저장하지 않음)를 한 번 보여 준다.
- [ ] **Step 2: 확인** — 필수 두 칸만 채워 저장해 2분 안에 끝나는지 확인한다. 필수를 비우면 서버 오류 메시지가 보이고 입력이 사라지지 않는다. 같은 기록을 열어 수정·재저장하면 예정 면담이 하나만 남는다(홈 격자에서 확인). 버튼을 빠르게 두 번 눌러도 기록이 한 번만 생긴다.
- [ ] **Step 3: 커밋** — `feat: 면담 기록 입력 화면`

---

### Task 14: 설정 화면 (B-2, B-3, B-5)

**Files:**
- Create: `public/views/settings.js`
- Modify: `public/app.js`

**Interfaces:**
- Consumes: `GET/PUT /api/settings`, `POST /api/backup`, `GET /api/export.json`

- [ ] **Step 1: 구현** — 새 부서원 기본 주기(체크인·리뷰 일수, 퀵 커넥트 꺼짐/주 1회/격주), 조언 임계값(기한 유예 일수, 인정 공백 면담 횟수, 태그 반복 횟수), 백업 폴더와 보관 개수, "지금 백업" 버튼(성공 시 토스트 "백업했습니다: <경로>", `syncWarning`이면 "이 폴더는 PC 밖으로 동기화될 수 있습니다." 경고를 함께 표시), "전체 JSON 내보내기" 링크. 저장 버튼은 "설정 저장", 토스트 "설정을 저장했습니다."
- [ ] **Step 2: 확인** — 임계값을 바꾸고 저장한 뒤 홈·상세의 조언이 달라지는지 본다. 백업 폴더를 `C:\Users\...\OneDrive\...` 형태로 바꿔 경고가 뜨는지 본다.
- [ ] **Step 3: 커밋** — `feat: 설정 화면`

---

### Task 15: 종단 검증, 성능, 문서

**Files:**
- Create: `tests/e2e.test.js`
- Modify: `CLAUDE.md`(명령어·구조 절 추가), `docs/PRD.md`(기능 상태 갱신 필요 시)

- [ ] **Step 1: 종단 테스트 작성** — 실제 서버를 임시 DB·임시 폴더로 띄워 `fetch`로 시나리오를 실행한다: 일괄 등록 20명 → 한 명의 예정 면담 생성·준비 저장 → 기록 저장(약속 2건, 인정, 태그) → `GET /api/brief`에 지난 약속·인정 재료 표시 → 약속 기한을 과거로 두고 `GET /api/home`의 `attention`에 포함 → 백업·CSV 내보내기 성공.
- [ ] **Step 2: 성능 테스트 추가** — 부서원 20명 × 3년 분량 면담(체크인 월 1회, 약속·태그 포함)을 DB에 직접 넣고 `GET /api/home`과 `GET /api/members/:id/detail`이 각각 1000ms 안에 응답한다.
- [ ] **Step 3: 전체 실행** — Run: `npm test` / Expected: 전체 PASS
- [ ] **Step 4: 실제 실행 확인** — `start.bat`을 더블클릭해 서버가 뜨고 브라우저가 열리는지, 같은 PC가 아닌 기기에서 `http://<PC IP>:4310`에 접속되지 않는지 확인한다. 화면 흐름(등록 → 준비 → 기록 → 홈 격자 반영 → 설정 백업)을 1회 끝까지 따라가고, 키보드만으로 기록 저장까지 가능한지 확인한다.
- [ ] **Step 5: 문서** — `CLAUDE.md`에 실행(`start.bat`, `npm start`)·테스트(`npm test`) 명령과 폴더 구조 절을 추가한다.
- [ ] **Step 6: 커밋** — `test: 종단·성능 검증과 문서 갱신`
