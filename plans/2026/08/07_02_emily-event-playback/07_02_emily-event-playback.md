# 계획서 — 이벤트 재생 파이프라인 (대기열·트리거·재생 화면) + 메타데이터 UI 편집기

> 상태: 완료 | 작성일: 2026-08-06 | 완료일: 2026-08-07
> 작업 유형: B (E 포함 — DB 마이그레이션)
> 선행: `C:\dev\emily\plans\2026\08\07_01_emily-event-scenes\07_01_emily-event-scenes.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-06 | 최초 작성 | - |
| 2026-08-07 | §8 실행 로그 작성 | 전체 구현 + E2E 44건 그린 확정, 상태 완료 처리 |

---

## 요구사항 원자화

> 사용자 원문: ①새로 시작했는데 첫 만남 이벤트가 동작하지 않는다. ②메타데이터의 경우 원본보기는 JSON 타입으로 출력하고, UI로 보기로 전환하면 사용자가 화면에서 직접 편하게 수정하는 형태로 해달라.
>
> 사용자 확정: ①재생 파이프라인은 계획서 `07_01` §4 순서 4~10 전체 구현. ②메타데이터 UI 보기는 **제네릭 JSON 트리 편집기**(모든 17개 카테고리 공통 적용).

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | `user_state`에 `pending_events`/`seen_events` 컬럼이 추가되고 기존 DB에 ALTER로 보정되는가? | Y | |
| 1.2 | 새 게임 시작 시 `new_game` 트리거 이벤트가 대기열에 적재되고 `pendingEventId`가 반환되는가? | Y | |
| 1.3 | `/events` 재생 화면이 DSL을 순차 연출(배경/딜레이/대화/독백/설명)하고 완료 시 대시보드로 진입하는가? | Y | |
| 1.4 | 조건(호감도·레벨·주차 등)·액션(action_logs 횟수) 기반 이벤트가 재평가되어 대기열에 추가되는가? | Y | |
| 1.5 | 게임 진입 시 미재생 이벤트가 있으면 `/events`로 리다이렉트되고, 재생 기록은 슬롯별로 저장되어 재재생되지 않는가? | Y | |
| 2.1 | 메타데이터 페이지에 원본보기(JSON) / UI보기 토글이 존재하는가? | Y | |
| 2.2 | UI보기에서 JSON 객체/배열/원시값을 트리 형태로 필드 추가·삭제·수정할 수 있는가? | Y | |
| 2.3 | 원본·UI 두 보기가 동일한 저장 액션(`saveMetadataJson`)으로 검증·저장되는가? | Y | |

---

## 1. 배경 및 목적

- `07_01` 계획서로 이벤트 **제작 화면**(`/admin/events`)과 메타데이터(`npc/bg/events_metadata.json`), DSL 파서(`script.ts`)까지 완성됐지만, **재생 계층이 전혀 구현되지 않아** 새 게임을 시작해도 "첫 만남" 이벤트가 나타나지 않는다. `EVT_INTRO_001` 데이터는 존재하나 게임과 연결된 실행 체인이 하나도 없다.
- 메타데이터 관리 화면(`/admin/metadata`)은 현재 17개 카테고리 전부를 **단일 JSON Textarea**로만 편집한다. 사용자는 **원본보기(JSON 뷰어)와 UI보기(폼 편집) 전환**을 원한다.
- 이번 작업의 목표:
  1. **이벤트 재생 파이프라인**: DB 컬럼 → 대기열/트리거 로직(`events.ts`) → 서버 액션 → 재생 화면(`/events` + `EventScene`) → 클라이언트 연결(시작 화면/게임 게이트/액션 배선)까지 `07_01` 설계대로 전체 구현.
  2. **메타데이터 UI 편집기**: 제네릭 JSON 트리 편집기로 17개 카테고리 모두 원본보기/UI보기 편집을 지원.

---

## 2. 현재 시스템 분석 (실측)

- **DB** (`src/db/schema.ts:16-37`, `src/db/index.ts:42-61/220-228/377-413`): `userState`에 이벤트 컬럼 없음. 마이그레이션은 `ensureUserStateColumns`의 ALTER 패턴 사용 (`week_number`/`weekly_plan` 선례). `copySlotData`/`clearSlotData`/`autoSave`는 `user_state` **전체 행 복사** 방식이라 컬럼 추가 시 자동 포함됨.
- **메타데이터** (`src/lib/metadata.ts`): `METADATA_CATEGORIES` 17종, `readMetadata`/`writeMetadata` 동기 함수, `invalidateMetadataCache`. `npc`/`bg`/`events` 전용 액션(`loadNpcsJson` 등)은 이미 `actions.ts:695-762`에 존재(제작 화면 전용).
- **메타데이터 편집기** (`src/components/metadata-editor.tsx`, 93줄): 카테고리 Select + JSON Textarea + `saveMetadataJson`. 원본/UI 보기 전환 없음.
- **서버 액션** (`src/app/actions.ts`): `newGame:74-117`(슬롯 생성+autoSave), `ActionResponse:58-62`(`ok/message/newBadges`), `loadMetadataJson:517-524`/`saveMetadataJson:526-540`(화이트리스트 + `validateMetadataStructure`).
- **라우팅/클라이언트**: `start-screen.tsx:57-77`(항상 `/dashboard`로 push), `(game)/layout.tsx:12`(활성 슬롯 게이트만 존재), 액션 호출 컴포넌트 5종(`dashboard-actions`/`housing-board`/`shop-catalog`/`schedule-planner`/`settings-client`).
- **게임 상태 조회**: `src/lib/game/state.ts`의 `getGameState()` 등 — 조건 트리거 평가에 userState/emilyState 값 사용 가능.
- **설정** (`src/lib/game/settings.ts`): `textSpeed`/`skipDialogue` — 재생 씬 연출에 활용.
- **E2E**: `tests/event-scenes.spec.ts`(제작 화면 4건), `tests/start-screen.spec.ts:46`(자동저장 불러오기 → `/dashboard` 검증). `tests/helpers/turn-reset.ts`(턴 상태 리셋).

---

## 3. 구현 상세

### 3.1 DB 마이그레이션 (type-e)

`src/db/schema.ts` `userState`에 컬럼 2개 추가 (`:34` 근처):
```ts
pendingEvents: text("pending_events"),  // JSON 배열 (대기열)
seenEvents: text("seen_events"),        // JSON 배열 (재생 기록)
```

`src/db/index.ts`:
- user_state DDL(`:42-60`)에 `pending_events TEXT`, `seen_events TEXT` 추가
- user_state copy INSERT/SELECT 목록에 신규 컬럼 포함 — **기존 copy에서 누락된 `week_number`/`weekly_plan`도 함께 보정** (테이블 재생성 시 데이터 손실 방지)
- `ensureUserStateColumns`(`:220-228`)에 ALTER 2문 추가 (기존 DB 보정):
  ```sql
  ALTER TABLE user_state ADD COLUMN pending_events TEXT;
  ALTER TABLE user_state ADD COLUMN seen_events TEXT;
  ```
- `seed()`(`:383-395`)에 `pendingEvents: "[]"`, `seenEvents: "[]"` 명시
- `copySlotData`/`clearSlotData`/`autoSave`는 `user_state` 전체 행을 다루므로 **무변경** (07_01 §3.4)

### 3.2 이벤트 로직 — 신규 `src/lib/game/events.ts`

- `getSeenEvents(slotId): string[]` / `getPendingEvents(slotId): string[]` — user_state에서 JSON 파싱, 손상/누락 시 `[]` 폴백
- `seedIntroEvents(slotId): Promise<string[]>` — 새 게임 시 `seenEvents=[]`, `pendingEvents`에 `new_game` 트리거 이벤트 id 적재 (`getEvents()` 정의 순서)
- `evaluateCondition(cond, user, emily): boolean` — `CONDITION_TARGETS` 대상(`emily.affection` 등)을 userState/emilyState 값으로 평가, `CONDITION_OPS` 연산자 지원
- `evaluateActionTrigger(trigger, slotId): Promise<boolean>` — action_logs에서 해당 `action_type` 행 수 카운트
- `refreshPendingEvents(slotId): Promise<string[]>` — 미재생 `condition`/`action` 이벤트 재평가 → 대기열 추가 (중복 방지). 새로 추가된 이벤트 id 배열 반환
- `getFirstPendingEvent(slotId): Promise<{ event?: EventDef; hasMore: boolean }>` — 대기열 첫 번째 이벤트 + 남은 대기열 존재 여부
- `completeEvent(slotId, eventId): Promise<{ ok: boolean; hasMore: boolean }>` — pending에서 제거 + seen에 추가
- `hasPendingEvents(slotId): Promise<boolean>` — `(game)/layout` 게이트용

### 3.3 서버 액션 — `src/app/actions.ts`

- `ActionResponse`(`:58-62`)에 `pendingEventId?: string` 추가
- **신규 액션**:
  - `getPendingEvent(): Promise<ActionResponse & { eventId?: string }>` — 활성 슬롯 대기열 첫 이벤트 id (리다이렉트 판단용)
  - `completeEvent(eventId): Promise<ActionResponse & { hasMore?: boolean }>` — `completeEvent` 호출
- `newGame()`(`:74-117`): 슬롯 생성 후 `seedIntroEvents` → 인트로 `pendingEventId` 반환
- `loadGame()`(`:135-144`): 로드한 슬롯에 pending 있으면 `pendingEventId` 반환
- **액션 핸들러 배선**: `restEmily`/`buyObject`/`placeItem`/`removeItem`/`upgradeSpace`/`executeActivity`/`executeWeekly` 성공 시 `refreshPendingEvents` → 새 이벤트 있으면 `pendingEventId` 반환

### 3.4 재생 화면 — 신규 `src/app/events/page.tsx` + `src/components/event-scene.tsx`

- `/events` (server component): 활성 슬롯 없으면 `redirect("/")`, `getFirstPendingEvent` 없으면 `redirect("/dashboard")`, 있으면 `<EventScene />` 렌더 (이벤트 데이터·NPC·배경을 props로 전달)
- `EventScene` (client, 07_01 §3.7 설계):
  - `parseScript(lines, npcs, backgrounds)`로 라인 배열 구성 후 순차 재생
  - **배경**: `/배경` → 이미지 교체, `/fade`면 opacity 전환(300ms)
  - **딜레이**: `/delay` → 자동 대기(ms)
  - **대화**: 하단 대화창 — 화자 이름 + 포트레이트(`npc.image`, 없으면 이니셜 폴백) + 텍스트
  - **독백**: 이탤릭/생각 연출
  - **설명**: 중앙 내레이션 (화자 없음)
  - **진행**: [다음] 버튼/클릭으로 라인 진행, `i/N` 라인 표시, [스킵]. `loadSettings()`의 `textSpeed`(타자 효과)·`skipDialogue` 반영
  - **완료**: `completeEvent(eventId)` → `hasMore`면 재조회(자동 진행), 아니면 `router.push("/dashboard")`

### 3.5 클라이언트 연결

- `start-screen.tsx:57-77`: `newGame()`/`loadGame()` 성공 시 `result.pendingEventId` 있으면 `router.push("/events")`, 없으면 `/dashboard`
- `(game)/layout.tsx:12`: 활성 슬롯 확인 후 `hasPendingEvents`면 `redirect("/events")` (게임 진입 게이트)
- **액션 호출 클라이언트 5종**(`dashboard-actions.tsx`/`housing-board.tsx`/`shop-catalog.tsx`/`schedule-planner.tsx`/`settings-client.tsx`): 액션 응답에 `pendingEventId`가 있으면 `router.push("/events")`

### 3.6 메타데이터 UI 편집기

- **신규 `src/components/json-tree-editor.tsx`** (재귀 제네릭 편집기, props `{ value: unknown; onChange: (v: unknown) => void }`):
  - **객체**: 필드 행 목록 — 키 입력 + 값 에디터 + 삭제 버튼, [필드 추가]
  - **배열**: 인덱스별 값 에디터 + 삭제 + 위/아래 이동, [항목 추가]
  - **원시값**: 문자열 `Input` / 숫자 `Input type=number` / 불리언 `Checkbox` / `null` (타입 전환 UI 포함)
  - 값 변경 시 즉시 부모 상태 갱신 (직렬화는 저장 시)
- **개편 `src/components/metadata-editor.tsx`**:
  - 카테고리 Select 유지 + **원본보기 / UI보기** 토글(`Tabs`)
  - **원본보기**: 기존 JSON Textarea + 클라이언트 문법 검증 유지
  - **UI보기**: 로드된 JSON 객체를 `JsonTreeEditor`로 렌더, 필드 단위 편집
  - 저장: 두 보기 모두 기존 `saveMetadataJson(category, jsonText)` 재사용 (검증·백업 로직 무변경). UI보기 저장 시 `JSON.stringify(tree, null, 2)`

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | DB 마이그레이션: `schema.ts` 컬럼 + `db/index.ts` DDL/ALTER/copy 보정/seed | - |
| 2 | `events.ts`: 대기열/재생 기록/트리거 평가 | 1 |
| 3 | `actions.ts`: `ActionResponse.pendingEventId` + `getPendingEvent`/`completeEvent` + `newGame`/`loadGame`/액션 배선 | 2 |
| 4 | 재생 화면: `event-scene.tsx` + `/events` 라우트 | 2,3 |
| 5 | 클라이언트 연결: `start-screen`/`(game)/layout`/액션 호출부 5종 | 3,4 |
| 6 | 메타데이터 UI: `json-tree-editor.tsx` + `metadata-editor.tsx` 개편 | - |
| 7 | 테스트 + 문서/인덱스 갱신 | 1~6 |

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `src/db/schema.ts`, `src/db/index.ts` | TO_MODIFY | 컬럼 2개 + DDL/ALTER/seed/copy 보정 |
| `src/lib/game/events.ts` | CREATE | 대기열/재생 기록/트리거 |
| `src/app/actions.ts` | TO_MODIFY | `pendingEventId` + 신규 액션 + 배선 |
| `src/app/events/page.tsx`, `src/components/event-scene.tsx` | CREATE | 재생 화면 |
| `src/components/start-screen.tsx`, `src/app/(game)/layout.tsx` | TO_MODIFY | 리다이렉트/게이트 |
| 액션 호출 클라이언트 5종 | TO_MODIFY | `pendingEventId` 처리 |
| `src/components/json-tree-editor.tsx` | CREATE | 제네릭 JSON 편집기 |
| `src/components/metadata-editor.tsx` | TO_MODIFY | 원본/UI 보기 토글 |
| `tests/event-scenes.spec.ts` (+ 신규) | TO_MODIFY | 재생 흐름·트리거·메타데이터 E2E |

## 6. 테스트/검증 계획

- **신규/확장 E2E** (`tests/event-scenes.spec.ts`):
  - 재생 흐름: 새 게임 → `/events` 인트로 씬 표시 → 완료 → `/dashboard` 진입
  - 트리거: 조건(호감도 임계) 충족 시 이벤트 화면, 저장/로드 후 재재생 없음 (seen 기록)
  - 메타데이터: 원본/UI보기 전환, 필드 수정 후 저장·로드 반영
- **회귀**: `npx tsc --noEmit`, `npm run build`, `npx playwright test --workers=1` (기존 전체 + 신규)
  - `tests/start-screen.spec.ts:46`(자동저장 불러오기 → `/dashboard`): 기존 슬롯엔 pending이 없어 통과 유지 예상 — 실패 시 해당 시나리오를 pending 없음 상태로 보정
- **DB**: 기존 `data/emily.db` 대상 `ensureUserStateColumns` ALTER 경로 검증 (dev 서버 기동으로 확인)

## 7. 리스크 및 제약

- **기존 DB ALTER**: `pending_events`/`seen_events`는 NULL 허용 컬럼으로 추가 → `getPendingEvents`에서 NULL/손상 시 `[]` 폴백 필수.
- **리다이렉트 사이클**: `/events` 완료 → `/dashboard` → `(game)/layout` 게이트 재진입 시 대기열이 비어 있어 사이클 없음 (07_01 §7).
- **`user_state` DDL copy 보정**: 기존 `week_number`/`weekly_plan` 누락 보정 포함 — 테이블 재생성 경로 안전성 확보.
- **이미지 자산 없음**: 포트레이트/배경 경로만 문자열로 저장, 재생 시 이니셜/아이콘 폴백.
- **액션 배선 누락 위험**: `refreshPendingEvents`를 빠뜨리면 액션 트리거가 동작하지 않음 — 액션 핸들러 전수 확인.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-06 ~ 2026-08-07 |
| 작업자 | opencode |
| 수행 명령어 | ① 구현: DB 마이그레이션(`schema.ts`/`db/index.ts`) → `events.ts` → `actions.ts` 배선 → 재생 화면 → 클라이언트 연결 → 메타데이터 UI 편집기 순서로 코드 수정. ② 검증: `npx playwright test tests/event-scenes.spec.ts`(단독 반복), `npx playwright test tests/schedule-execution.spec.ts`, `npx playwright test`(전체 44건), `npx tsc --noEmit`, `npx eslint src/components/schedule-planner.tsx src/lib/metadata.ts tests/helpers/turn-reset.ts playwright.config.ts` |
| 산출물 경로 | DB: `src/db/schema.ts`(pending/seen 컬럼), `src/db/index.ts`(DDL·ALTER·copy 보정·seed) / 로직: `src/lib/game/events.ts`(신규) / 액션: `src/app/actions.ts`(`pendingEventId`·`getPendingEvent`·`completeEvent`·`newGame`/`loadGame`·액션 배선) / 화면: `src/app/events/page.tsx`(신규), `src/components/event-scene.tsx`(신규) / 연결: `src/components/start-screen.tsx`, `src/app/(game)/layout.tsx`, 액션 호출 클라이언트 5종 / 편집기: `src/components/json-tree-editor.tsx`(신규), `src/components/metadata-editor.tsx` / 캐시: `src/lib/metadata.ts`(mtime 무효화) / 테스트: `tests/event-scenes.spec.ts`(신규), `tests/schedule-execution.spec.ts`(신규), `tests/helpers/turn-reset.ts` / config: `playwright.config.ts` |
| 핵심 수치 | 이벤트/메타데이터 E2E **7건** (제작 화면 4 · 재생 파이프라인 2 · 메타데이터 편집기 1). 전체 회귀 **44 passed (3.7m, workers=1, 2회 연속 그린)**. `tsc --noEmit` 통과, eslint 에러 0 (경고 1건은 기존 `currentDay` 미사용). |
| 수행 중 교정 | ① 시드 `affection=85`가 조건 트리거(EVT_COND_001 ≥50)를 매 활동마다 발동시켜 스케줄 실행 8건 연쇄 실패 → `turn-reset.ts`에 `affection=30` 리셋 + `action_logs` 정리. ② `runSingle`/`runWeekly`가 `pendingEventId` 시 활동 커밋 전 `/events`로 이동해 실행 결과 유실 → weekly 갱신·`syncProgress` 커밋 후 push로 수정. ③ `metadata.ts` 캐시가 파일 직접 수정(테스트 복원) 미감지 → `mtime` 기반 무효화(dev 서버 재기동 반영). ④ Playwright 기본 타임아웃(30s)이 event-scenes 실제 소요(~50s)보다 짧음 → test 90s / expect 10s 설정. ⑤ `\| Select-String` 파이프가 진행 출력을 버퍼링해 "행"으로 오인 → 파이프 없이 `line` reporter 실행으로 확정. |
