# 계획서 — 이벤트 씬 시스템 (라인 기반 DSL + 제작 화면 + 트리거 연출)

> 상태: Todo | 작성일: 2026-08-06
> 작업 유형: B (E 포함 — DB 마이그레이션)
> 선행: `plans/2026/08/05_01_emily-prd/05_01_emily-prd.md`, `plans/2026/08/05_02_emily-functional-spec/05_02_emily-functional-spec.md`, `plans/2026/08/06_01_auto-save-slot/06_01_auto-save-slot.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-06 | 최초 작성 | - |
| 2026-08-06 | §3.1, §3.2, §3.3, §3.6, §3.8, §4, §5, §6 | NPC 카테고리 분류 + 에밀리 수준 특성(소속/직업/MBTI/성격/특성) + 고정 스텟 목록(7종) + 등급 C~SSS 최대치 결정 + 랜덤 버튼, 배경 레지스트리 카테고리 분류 추가 |

---

## 요구사항 원자화

> 사용자 원문: ①게임을 진행하는 화면만 있고 게임을 관리하는 화면이 없다. 새로 시작하면 이벤트 화면을 거쳐 게임에 접속하게 만들고, 특정 조건에 따른 이벤트 화면으로 접속하게 만드는 화면이 필요하다. ②이벤트는 라인 단위 스크립트(DSL)로 작성한다. `/배경 /fade @img`, `/delay 200`, `/대사 @김군 안녕`, `/대사 @박군 할로우` 같은 명령을 순차 실행한다. ③캐릭터 사진은 향후 관리자 페이지의 NPC 등록란에 기록하며, 해당 값을 기반으로 자동 완성(@) 호출 기능을 사용한다.

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 이벤트 씬을 **별도의 제작 화면**(`/admin/events`)에서 만들 수 있는가? (이벤트 CRUD) | Y | |
| 1.2 | 제작 화면의 구성에 기본 정보 / 트리거 / NPC 레지스트리 / 배경 레지스트리 / 라인 스크립트 / 미리보기 탭이 포함되는가? | Y | |
| 2.1 | 이벤트 본문이 **라인 단위 DSL**로 작성되고 `/배경 /fade`·`/delay`·`/대사 @NPC`·`/독백`·`/설명` 명령을 순차 실행하는가? | Y | |
| 2.2 | 스크립트 에디터에서 `@` 입력 시 NPC 레지스트리 기반 **자동 완성**이 동작하는가? | Y | |
| 2.3 | 저장 시 DSL **문법 검증**(미지 명령·없는 NPC·잘못된 delay)으로 오류를 거부하는가? | Y | |
| 2.4 | 재생 화면(`/events`)이 배경 전환(페이드)·딜레이·대화(이름+이미지)·독백·설명을 연출하는가? | Y | |
| 3.1 | 새 게임 시작 시 인트로 이벤트가 자동으로 대기열에 올라가고, 재생 후 대시보드에 진입하는가? | Y | |
| 3.2 | 조건(레벨/호감도/주차 등) 또는 액션(action_logs 횟수) 기반 이벤트가 트리거되는가? | Y | |
| 3.3 | 이벤트 재생 기록이 **슬롯별**로 저장되어 재재생되지 않고, 저장/로드/자동저장에 포함되는가? | Y | |
| 3.4 | 게임 페이지 진입 시 미재생 이벤트가 있으면 `/events`로 리다이렉트되는가? | Y | |

---

## 1. 배경 및 목적

- 현재 게임은 시작 화면 → `/dashboard`로 직행하며, **스토리/연출을 보여줄 계층이 없다**. 새 게임 인트로, 특정 조건(레벨·호감도·주차) 달성, 특정 액션(첫 구매·첫 배치·주차 전환) 이후 이벤트를 보여줄 수 있는 **이벤트 씬 시스템**이 필요하다.
- 사용자가 요구한 형태:
  1. **별도의 제작 화면**에서 이벤트를 만든다 (JSON 직접 편집이 아니라 구조화된 에디터).
  2. 이벤트 본문은 **라인 단위 DSL**로 작성한다 — `/배경 /fade @room.png`, `/delay 300`, `/대사 @에밀리 안녕`, `/독백 @에밀리 (속마음)`, `/설명 ~` 를 한 줄씩 순차 실행.
  3. 대화·독백의 캐릭터는 **NPC 레지스트리**(이름 + 포트레이트 이미지)를 참조하며, 제작 화면에서 `@` 입력 시 **자동 완성**으로 호출.
- 재생 정책: **슬롯별 재생 기록**을 저장해 같은 이벤트는 슬롯당 1회만 재생하고, 저장/로드/자동 저장에도 포함되게 한다.

---

## 2. 현재 시스템 분석 (실측)

- **라우팅**: `src/app/page.tsx`(항상 StartScreen) → `newGame()`/`loadGame()` 성공 시 `router.push("/dashboard")`. `(game)/layout.tsx:12`가 활성 슬롯 없으면 `/`로 리다이렉트.
- **서버 액션** (`src/app/actions.ts`): `newGame:61-104`(슬롯 생성+`autoSave`+`refresh`), `loadGame:122-131`, `saveGame:106-120`, `resetGame:462-496`. 각 액션 성공 시 `autoSave()` → 자동 슬롯(id 0) 미러링.
- **슬롯** (`src/lib/game/slot.ts`): `autoSave:181-188`(`copySlotData(activeId, 0)`+touch), `copySlotData:136-177`(7개 테이블 스냅샷 복사, `user_state`는 전체 행 복사 → 새 컬럼 자동 포함), `clearSlotData:113-122`, `seed()`.
- **DB** (`src/db/schema.ts`, `src/db/index.ts`): `userState` 스키마(16-37행), DDL(42-61행), `ensureUserStateColumns:220-228`(기존 DB ALTER 마이그레이션 패턴), `seed:377-413`.
- **메타데이터** (`src/lib/metadata.ts`): `METADATA_CATEGORIES:7-22`(14종 화이트리스트), `readMetadata/writeMetadata:34-43`, `invalidateMetadataCache:124-126`, 접근자 패턴(`getBadgeDefs` 등). 관리자 편집기 `src/components/metadata-editor.tsx`(JSON 편집) + `src/app/(game)/admin/metadata/page.tsx`.
- **사이드바** (`src/components/app-sidebar.tsx:18-27`): NAV_ITEMS 배열에 `/admin/metadata` "메타데이터" 있음 → 이벤트 제작 항목 추가 위치.
- **설정** (`src/lib/game/settings.ts`): `textSpeed`/`skipDialogue` localStorage 설정 — 재생 씬 연출에 활용.
- **액션 로그 타입** (`src/lib/game/log.ts` `logAction`): `emily_rested`/`object_purchased`/`object_placed`/`object_removed`/`schedule_executed`/`space_upgraded`/`space_moved` 등 — `action` 트리거 카운팅 소스.
- **UI 프리미티브** (`src/components/ui/`): button/card/dialog/select/input/textarea/tabs/badge/checkbox 사용 가능.
- **E2E**: `tests/start-screen.spec.ts`(5), `tests/auto-save-slot.spec.ts`(3), 스케줄 4파일(29) → 총 37개. `tests/helpers/turn-reset.ts`(활성 슬롯 리셋).

---

## 3. 구현 상세

### 3.1 NPC 레지스트리 (신규 `data/metadata/npc_metadata.json`)

- **카테고리 분류**: NPC가 많아질 수 있으므로 `object_metadata.json:124`의 `categories` 패턴(카테고리 + `name`/`description`/목록)을 미러링. 카테고리 자체를 추가/이름변경/삭제 가능.

```json
{
  "categories": {
    "main": {
      "name": "주요 등장인물",
      "description": "스토리 핵심 인물",
      "npcs": [
        {
          "id": "emily",
          "name": "에밀리",
          "grade": "S",
          "job": "견습 용사",
          "affiliation": "용사 길드",
          "mbti_dimensions": { "introversion_extroversion": -80, "intuition_sensing": 60, "thinking_feeling": -40, "judging_perceiving": 30 },
          "personality": "중재자",
          "style": "조용하고 사색적",
          "traits": ["성실함", "약골", "심미안"],
          "stats": {
            "energy":         { "current": 70, "max": 80 },
            "self_control":   { "current": 60, "max": 80 },
            "knowledge":      { "current": 45, "max": 80 },
            "wisdom":         { "current": 55, "max": 80 },
            "strength":       { "current": 20, "max": 80 },
            "ether_sensitivity": { "current": 65, "max": 80 },
            "affection":      { "current": 85, "max": 80 }
          },
          "image": "/portraits/emily.png",
          "color": "#8b5cf6",
          "description": "견습 용사"
        }
      ]
    },
    "support": { "name": "조연", "description": "조연급 인물", "npcs": [] }
  }
}
```

- **에밀리 수준 특성**: 소속(affiliation)·이름·직업(job)·MBTI(4차원 `mbti_dimensions`)·성격(personality)·특성(traits·배열)·스텟(stats) — `emily_metadata.json` 프로필과 동일 구조.
- **고정 스텟 목록**(화이트리스트): `energy`·`self_control`·`knowledge`·`wisdom`·`strength`·`ether_sensitivity`·`affection`. `sensitivity`(감성 0.0~1.0)는 에밀리 전용 AI 대사 밀도값이라 **제외**(추후 필요 시 추가). 이 외 키는 저장 거부.
- **등급(grade) C~SSS — 최대치 결정**: 등급이 스텟 `max` 상한을 결정하며, 모든 스텟이 등급 상한을 공유.

| 등급 | 최대 스텟 상한 (`max`) | 비고 |
|------|------------------------|------|
| `C` | 50 | 하급 |
| `B` | 60 | 중급 |
| `A` | 70 | 상급 |
| `S` | 80 | 정예 |
| `SS` | 90 | 희귀 |
| `SSS` | 100 | 최고등급 |

  - `max`는 **등급 상한을 초과할 수 없음**(등급 내에서 낮추기만 허용, 올릴 수 없음).
  - 등급 변경 시 전체 스텟 `max`를 해당 상한으로 재조정하고, `current`가 새 상한을 넘으면 자동 클램프(등급 상한으로 하향).
  - 검증: `grade ∈ {C..SSS}`, `max <= 등급 상한`, `0 <= current <= max`, 스텟 키 ∈ 고정 목록.
- **랜덤 설정**: 폼 상단 **"전체 랜덤" 버튼**(모든 스텟 일괄 `0~max` 랜덤) + 각 스텟 행의 **🎲 랜덤 버튼**(해당 스텟만 랜덤 재설정). `max`는 등급 상한으로 유지.
- `image`는 `public/` 하위 경로 또는 URL 문자열. **이미지 자산이 없으면** 재생/미리보기에서 이름 이니셜 또는 아이콘으로 폴백(에러 없음).
- `src/lib/metadata.ts`에 `METADATA_CATEGORIES`에 `"npc"` 추가 + `NpcDef`/`NpcCategory` 타입 + `getNpcCategories()`/`getNpcs()`(flatten, `@` 자동완성용) + `findNpc(name|id)`.

### 3.2 배경 레지스트리 (신규 `data/metadata/bg_metadata.json`)

- **카테고리 분류**: 배경도 많아질 수 있으므로 동일한 `categories` 패턴 적용. 카테고리 자체 관리 가능.

```json
{
  "categories": {
    "indoor": {
      "name": "실내",
      "description": "방 내부 공간",
      "backgrounds": [
        { "id": "bg_emily_room", "name": "에밀리의 방", "image": "/bg/emily-room.png", "tags": ["room", "warm"] }
      ]
    },
    "outdoor": { "name": "야외", "description": "실외 공간", "backgrounds": [] }
  }
}
```

- 배경 폼: id·이름·이미지 경로·태그(배열)·카테고리 선택.
- `metadata.ts`: `"bg"` 카테고리 + `BackgroundDef`/`BgCategory` 타입 + `getBgCategories()`/`getBackgrounds()`(flatten) + `findBackground(id)`.

### 3.2 이벤트 메타데이터 (신규 `data/metadata/events_metadata.json`)

```json
{
  "events": [
    {
      "event_id": "EVT_INTRO_001",
      "name": "첫 만남",
      "trigger": { "type": "new_game" },
      "script": [
        "# 인트로",
        "/배경 /fade @room.png",
        "/delay 300",
        "/설명 에밀리의 방이다.",
        "/대사 @에밀리 안녕하세요, 새 디렉터님!",
        "/대사 @플레이어 반가워, 에밀리.",
        "/독백 @에밀리 (첫인상이 괜찮네…)"
      ]
    },
    {
      "event_id": "EVT_COND_001",
      "name": "호감도 50 달성",
      "trigger": { "type": "condition", "condition": { "target": "emily.affection", "op": ">=", "value": 50 } },
      "script": ["/대사 @에밀리 점점 친해지는 것 같아요."]
    },
    {
      "event_id": "EVT_ACT_001",
      "name": "첫 구매",
      "trigger": { "type": "action", "action_type": "object_purchased", "action_count": 1 },
      "script": ["/대사 @에밀리 첫 가구가 생겼어요!"]
    }
  ]
}
```

- `trigger.type`: `new_game` | `condition` | `action`
  - `condition`: `{ target: "emily.affection"|"emily.level"|"emily.energy"|"user.level"|"user.week_number"|"user.gold"|"user.ether"|"user.trust_level"|..., op: ">="|"<="|">"|"<", value: number }`
  - `action`: `{ action_type: string, action_count: number }` — action_logs에서 해당 type 행 수 카운팅
- `src/lib/metadata.ts`에 `"events"` 카테고리 + `EventDef`/`TriggerDef` 타입 + `getEvents()`.

### 3.3 DSL 파서 (신규 `src/lib/game/script.ts`)

- `parseScript(lines: string[]): ScriptLine[]` — 각 라인을 명령 객체로 변환:
  - `{ type: "background", image: string, fade: boolean }`
  - `{ type: "delay", ms: number }`
  - `{ type: "dialogue" | "monologue", npcId: string, text: string }` — `@NPC명`을 NPC 레지스트리에서 해석(`npc.name` 매칭)
  - `{ type: "narration", text: string }`
  - `#` → 주석(무시)
- `validateScript(lines, npcs): string[]` — 오류 메시지 배열 반환 (미지 명령, 없는 NPC, 잘못된 `/delay`, `@` 누락 등). 제작 화면 저장 시 사용.
- `/배경 @room.png`의 `@`는 **배경 id 또는 이미지 경로**(`findBackground(id)` 우선 해석, 미등록 경로도 직접 허용), `/대사 @에밀리`의 `@`는 **NPC 이름**(`findNpc`로 해석) — 명령 컨텍스트로 구분.

### 3.4 DB 마이그레이션 (type-e)

`src/db/schema.ts` `userState`에 컬럼 2개 추가 (`:16-37`):

```ts
pendingEvents: text("pending_events"),  // JSON 배열(대기열)
seenEvents: text("seen_events"),        // JSON 배열(재생 기록)
```

`src/db/index.ts`:
- user_state DDL(`:42-61`)에 `pending_events TEXT`, `seen_events TEXT` 추가
- `ensureUserStateColumns`(`:220-228`)에 ALTER 2문 추가 (기존 DB 보정)
- `seed()`(`:383-395`)에 `pendingEvents: "[]", seenEvents: "[]"` 명시
- `copySlotData`/`clearSlotData`/`autoSave`는 `user_state` 전체 행을 다루므로 **무변경** — 컬럼 자동 포함

### 3.5 이벤트 로직 (신규 `src/lib/game/events.ts`)

- `getSeenEvents(slotId): string[]` / `getPendingEvents(slotId): string[]` — JSON 파싱, 손상 시 `[]` 폴백
- `seedIntroEvents(slotId)`: 새 게임 시 `seenEvents=[]` + `pendingEvents`에 `new_game` 트리거 이벤트 id 적재 (우선순위: `events_metadata.json` 정의 순서)
- `evaluateCondition(cond, user, emily): boolean`
- `evaluateActionTrigger(trigger, slotId): boolean` — action_logs 카운트
- `refreshPendingEvents(slotId)`: 미재생 `condition`/`action` 이벤트 재평가 → 대기열에 추가 (중복 방지)
- `getFirstPendingEvent(slotId)`: `{ event?: EventDef, hasMore: boolean }`
- `completeEvent(slotId, eventId)`: pending에서 제거 + seen에 추가

### 3.6 서버 액션 (`src/app/actions.ts`)

- **신규**: `getPendingEvent()`, `completeEvent(eventId)`, `loadEventsJson()`, `saveEventsJson(events)`, `loadNpcsJson()`, `saveNpcsJson(npcs)`, `loadBgsJson()`, `saveBgsJson(bgs)`
- `saveEventsJson`/`saveNpcsJson`/`saveBgsJson`: `validateMetadataStructure`(`:529-573`)에 `events`/`npc`/`bg` 케이스 추가 → `writeMetadata` → `invalidateMetadataCache`
- **`ActionResponse` 확장**(`45-49`): `pendingEventId?: string`
- **`newGame()`**(`61-104`): 슬롯 생성 후 `seedIntroEvents` 호출 → 인트로 `pendingEventId` 반환
- **액션 핸들러**: `restEmily`/`buyObject`/`placeItem`/`removeItem`/`upgradeSpace`/`executeActivity`/`executeWeekly` 성공 시 `refreshPendingEvents` → 새 이벤트가 있으면 `pendingEventId` 반환

### 3.7 재생 화면 (신규 `src/app/events/page.tsx` + `src/components/event-scene.tsx`)

- `/events` (라우트 가드: 활성 슬롯 없으면 `/`): `getFirstPendingEvent` → 없으면 `redirect("/dashboard")`, 있으면 `<EventScene />` 렌더
- `EventScene` (client): `parseScript`로 라인 배열 구성, 순차 재생
  - **배경**: `/배경` → 이미지 교체, `/fade`면 opacity 전환(300ms)
  - **딜레이**: `/delay` → 자동 대기(ms)
  - **대화**: 하단 대화창 — 화자 이름 + 포트레이트(`npc.image`, 없으면 이니셜 폴백) + 텍스트
  - **독백**: 이탤릭/생각 연출 (화자 이미지 + 구분 스타일)
  - **설명**: 중앙 내레이션 (화자 없음)
  - **진행**: [다음] 버튼/클릭으로 라인 진행, 라인 표시(`i/N`), [스킵] 버튼. `loadSettings()`의 `textSpeed`(타자 효과)·`skipDialogue` 반영 (F018 연동)
  - **완료**: `completeEvent` → `hasMore`면 재조회(자동 진행), 아니면 `router.push("/dashboard")`

### 3.8 제작 화면 (신규 `src/app/(game)/admin/events/page.tsx` + `src/components/event-editor.tsx`)

**좌측 패널** — 이벤트 목록: event_id + 이름 + 트리거 배지(`new_game`/`condition`/`action`), 선택 시 폼 로드, [삭제]. 상단 [＋ 새 이벤트].

**우측 패널 — 탭 구성 (6탭):**

| 탭 | 내용 |
|----|------|
| **기본 정보** | event_id(영문/숫자/`_` 형식·고유 검증), 이름 |
| **트리거** | type Select → `new_game`(필드 없음) / `condition`(대상 Select·연산자 Select·값 number) / `action`(액션타입 Select·횟수 number) |
| **NPC** | 카테고리 목록(추가/이름변경/삭제) + NPC CRUD — 등급 Select(C~SSS), 이름, 소속, 직업, MBTI 4차원, 성격, 특성(traits 배열), 고정 스텟 7종(수동 입력 + 🎲 개별 랜덤 + 전체 랜덤 버튼), 이미지, 색상, 설명. `@` 자동 완성 소스 |
| **배경** | 카테고리 목록(추가/이름변경/삭제) + 배경 CRUD — id, 이름, 이미지, 태그 |
| **스크립트** | 멀티라인 textarea + **`@` 자동 완성 드롭다운**(`/대사·/독백`은 NPC 목록, `/배경`은 배경 id/이미지 목록) + 명령 도움말(DSL 표) + 저장 시 `validateScript` 문법 검증 에러 표시 |
| **미리보기** | 현재 스크립트를 `parseScript`로 파싱해 `EventScene`을 Dialog로 재생 (저장 불필요) |

**상단 툴바**: [＋ 새 이벤트] [미리보기] [저장] (`saveEventsJson`)

### 3.9 사이드바/연결

- `src/components/app-sidebar.tsx` NAV_ITEMS에 `/admin/events` "이벤트 제작" 추가 (아이콘: `Clapperboard` 또는 `BookOpenText`)
- `src/components/start-screen.tsx`: `newGame()`/`loadGame()` 성공 시 `pendingEventId` 있으면 `router.push("/events")`, 없으면 `/dashboard`
- `src/app/(game)/layout.tsx`: 활성 슬롯 존재 확인 후 `getPendingEvents` 존재 시 `redirect("/events")` — 게임 진입 게이트
- 액션 호출 클라이언트(`dashboard-actions.tsx`/`housing-board.tsx`/`shop-catalog.tsx`/`schedule-planner.tsx`/`settings-client.tsx`): `pendingEventId`가 있으면 `/events`로 이동

### 3.10 문서 갱신

- `plans/2026/08/05_01_emily-prd/05_01_emily-prd.md`: F020(이벤트 씬 시스템) 추가, 사용자 여정에 이벤트 씬 반영
- `plans/2026/08/05_01_emily-prd/05_02_emily-functional-spec.md`: F020 상세 (DSL 명령/트리거/재생 정책/NPC 레지스트리/제작 화면)
- `plans/2026/08/_index.md`에 `07_01_emily-event-scenes` 행 추가

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | NPC/배경/이벤트 메타데이터 JSON 생성 (`npc_metadata.json` 카테고리 2종 + 등급 상한, `bg_metadata.json` 카테고리 2종, `events_metadata.json` 예시 3종) | - |
| 2 | `metadata.ts`: `npc`/`bg`/`events` 카테고리 + 타입 + `getNpcs()`/`getBackgrounds()`/`getEvents()` + 등급 상한 테이블 | 1 |
| 3 | `script.ts`: `parseScript`/`validateScript` | 2 |
| 4 | DB: `schema.ts` 컬럼 2개 + `db/index.ts` DDL/ALTER/seed | - |
| 5 | `events.ts`: 대기열/재생 기록/트리거 평가 | 2,4 |
| 6 | `actions.ts`: `getPendingEvent`/`completeEvent`/`load&save Events/Npcs/Bgs` + `newGame`/액션 배선 | 3,5 |
| 7 | 재생: `event-scene.tsx` + `/events` 라우트 | 3,6 |
| 8 | 제작: `event-editor.tsx`(6탭+자동완성+랜덤+미리보기) + `/admin/events` + 사이드바 | 3,6 |
| 9 | 클라이언트 연결: start-screen/layout/액션 호출부 | 7,8 |
| 10 | 테스트 + 문서 | 9 |

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `data/metadata/npc_metadata.json`, `bg_metadata.json`, `events_metadata.json` | CREATE | 콘텐츠 |
| `src/lib/metadata.ts` | TO_MODIFY | 카테고리 3종 + 접근자 + 등급 상한 |
| `src/lib/game/script.ts` | CREATE | DSL 파서 |
| `src/lib/game/events.ts` | CREATE | 대기열/재생 기록/트리거 |
| `src/db/schema.ts`, `src/db/index.ts` | TO_MODIFY | 컬럼 2개 마이그레이션 |
| `src/app/actions.ts` | TO_MODIFY | 신규 액션 + 배선 |
| `src/app/events/page.tsx`, `src/components/event-scene.tsx` | CREATE | 재생 |
| `src/app/(game)/admin/events/page.tsx`, `src/components/event-editor.tsx` | CREATE | 제작 화면 |
| `src/components/app-sidebar.tsx` | TO_MODIFY | 내비게이션 항목 |
| `src/components/start-screen.tsx`, `src/app/(game)/layout.tsx` | TO_MODIFY | 게이트/리다이렉트 |
| 액션 호출 클라이언트 5종 | TO_MODIFY | `pendingEventId` 처리 |
| `tests/event-scenes.spec.ts` | CREATE | E2E |
| PRD/기능스펙/`_index.md` | TO_MODIFY | 문서 |

## 6. 테스트/검증 계획

- **신규 `tests/event-scenes.spec.ts`**:
  - 제작 화면: `/admin/events`에서 이벤트 생성/수정/삭제, 트리거 저장, 스크립트 저장
  - DSL 검증: 미지 명령/없는 NPC/잘못된 delay → 저장 거부 에러
  - `@` 자동 완성: `/대사`에 NPC 이름, `/배경`에 배경 id 드롭다운 노출
  - NPC 탭: 카테고리 추가/이름변경/삭제, NPC 등급 선택 → 스텟 `max` 상한 재조정, `max`가 등급 상한 초과 시 저장 거부, 🎲 개별 랜덤/전체 랜덤 동작, 미지 스텟 키 저장 거부
  - 배경 탭: 카테고리 + 배경 CRUD
  - 미리보기: `EventScene` Dialog 재생
  - 재생 흐름: 새 게임 → 인트로 씬 표시 → 완료 → 대시보드
  - 트리거: 조건(호감도 임계) 충족 시 이벤트 화면, 저장/로드 후 재재생 없음
  - 스킵/텍스트 속도 반영
- **회귀**: `npx playwright test --workers=1` (기존 37 + 신규), `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run verify:game`, `npm run verify:shop`

## 7. 리스크 및 제약

- **이미지 자산 없음**: 포트레이트/배경은 경로 문자열로 저장, 재생 시 이니셜/아이콘 폴백. 자산 추가는 `public/`에 파일 넣는 것만으로 동작.
- **`(game)/layout.tsx` 리다이렉트**: `/events`는 `(game)` 그룹 밖(`src/app/events/`)이므로 사이드바/StatusBar 없이 전체 화면 연출. 활성 슬롯 가드 필요.
- **무한 리다이렉트**: `/events` 재생 완료 시 대기열이 비면 `/dashboard`로, `(game)/layout` 게이트는 대기열 존재 시에만 리다이렉트하므로 사이클 없음.
- **모듈 상태 보존**: `EventScene`은 props 기반 순수 컴포넌트 — 페이지 재조회/새로고침 안전.
- **슬롯 복사**: 새 컬럼은 `user_state` 전체 행 복사로 자동 포함 — 별도 처리 불필요.
- **DSL 파싱 실패**: 재생 시 파서 오류 라인은 건너뛰고 계속 진행(크래시 없음), 제작 화면에서 사전 검증.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-06 |
| 작업자 | opencode |
| 수행 명령어 | (수행 후 기록) |
| 산출물 경로 | (수행 후 기록) |
| 핵심 수치 | (수행 후 기록 — 이벤트 E2E 건수, 전체 회귀 결과 등) |
