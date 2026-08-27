# 계획서 — 텍스트 RPG 「에밀리의 모험」 (맵 이동 + 스탯 판정 + 보상 연동)

> 상태: Todo | 작성일: 2026-08-12
> 작업 유형: B (E 포함 — DB 마이그레이션)
> 선행: `C:\dev\emily\plans\2026\08\07_01_emily-event-scenes\07_01_emily-event-scenes.md`, `C:\dev\emily\plans\2026\08\07_02_emily-event-playback\07_02_emily-event-playback.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-12 | 전체 | 최초 작성 |

---

## 요구사항 원자화

> 사용자 원문: ①텍스트 RPG의 기본 개념을 활용해 「에밀리의 모험」이라는 칸을 통해 모험 개념을 텍스트 RPG로 넣고 싶다. ②진입은 사이드바 내비 아이템. ③진행 방식은 텍스트 던전/맵을 선택으로 이동 — 집을 기반으로 마을의 상점/도서관 등 지역, 도시 밖의 다양한 지대를 이동할 수 있고, 세계관이 확장되면 다른 마을/도시/던전으로 이동 가능. ④특정 지역에서는 선택지+스탯 판정(성공/실패)을 수행. ⑤모험 결과가 기존 게임 시스템(스탯/재화/아이템)에 연동.
>
> 사용자 확정(질문 답변): ①진입 방식 = **사이드바 내비 아이템**. ②진행 방식 = **맵/던전 이동형** — 집(홈베이스) → 마을(광장/도서관 등) → 도시 밖(숲 등) → (확장) 다른 마을/던전. ③판정 방식 = **스탯 판정형**(선택지마다 스탯 조건으로 성공/실패, 전투 미니게임 없음). ④보상 = **스탯/재화/아이템 연동**. ⑤첫 배포 범위 = **시스템 전체 + 손으로 만든 시드 맵**(집→마을→숲 3~4지역, 인카운터 3~5개). ⑥관리자 편집기 = **다음 단계 유보**(메타데이터 JSON으로 우선 관리).

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 사이드바에 '모험'(`/adventure`) 항목이 추가되고 전용 페이지로 진입하는가? | Y | |
| 1.2 | 맵이 지역 노드(집/마을/숲 등) + `connections`로 정의되어 선택 이동이 가능한가? | Y | |
| 1.3 | 각 지역에서 인카운터가 발생하고, 선택지 + 스탯 판정으로 성공/실패가 결정되는가? | Y | |
| 1.4 | 판정 결과에 따라 보상(에밀리 스탯 ±/골드/에테르/아이템)이 `emily_state`/`user_state`/`inventory_items`에 실제 반영되는가? | Y | |
| 2.1 | 모험 상태(현재 위치/발견 지역/완료 인카운터)가 슬롯별로 저장되고 저장/로드/자동저장에 포함되는가? | Y | |
| 2.2 | 완료된 인카운터는 재발생하지 않는가? | Y | |
| 2.3 | 모험 진행이 액션 로그(`adventure_cleared`)와 배지 판정, 이벤트 트리거(`refreshPendingEvents`)와 연동되는가? | Y | |
| 2.4 | 시드 맵(집→마을→숲→탑 입구, 인카운터 4종)이 기본 제공되는가? | Y | |

---

## 1. 배경 및 목적

- 현재 게임은 하우징/상점/스케줄/배지 중심의 **육성 시뮬레이션**이며, 세계를 탐험하고 선택에 따라 결과가 달라지는 **스토리/모험 계층**이 없다. `quest_metadata.json`에 탐험/전투 퀘스트 정의가 있으나 게임 로직과 연결되지 않은 정적 데이터다.
- 사용자는 텍스트 RPG 장르의 핵심 요소(스토리 노드, 선택지, 스탯 판정, 보상)를 활용해 「에밀리의 모험」이라는 **맵 이동형 텍스트 RPG**를 원한다.
- 이번 작업의 목표:
  1. **맵 이동**: 지역 노드(`locations`)와 인접 연결(`connections`)로 구성된 월드를 정의하고, 사이드바 '모험' 페이지에서 지역을 선택 이동.
  2. **스탯 판정 인카운터**: 지역별 인카운터에서 서사(기존 이벤트 DSL 재사용) → 선택지 → 스탯 조건 판정 → 성공/실패 결과와 보상.
  3. **보상 연동**: 보상이 기존 상태 테이블(emily 스탯/유저 재화/인벤토리)에 반영되고, 액션 로그·배지·이벤트 트리거와 연결.
  4. **시드 맵**: 손으로 만든 초기 월드(집 → 마을 광장/도서관 → 숲 → 고탑 입구)와 인카운터 4종을 기본 제공.

---

## 2. 현재 시스템 분석 (실측)

- **라우팅/내비**: `src/components/app-sidebar.tsx:17-25` NAV_ITEMS(대시보드/하우징/상점/인벤토리/스케줄/배지/설정) — '모험' 추가 위치. `(game)/layout.tsx:13-15`가 활성 슬롯·미재생 이벤트 게이트 수행. 게임 페이지는 server component + client 뷰 컴포넌트 패턴(`schedule/page.tsx` + `schedule-planner.tsx`).
- **이벤트 씬 시스템** (재사용 자산):
  - `src/lib/game/script.ts`: `parseScript`/`validateScript` — `/배경`·`/delay`·`/대사 @NPC`·`/독백`·`/설명` DSL. 인카운터 서사 라인 렌더에 재사용.
  - `src/lib/game/event-defs.ts`: `CONDITION_TARGETS`(emily.xxx/user.xxx), `CONDITION_OPS`(>=,<=,>,<) — 판정 조건 정의 재사용.
  - `src/lib/game/events.ts:88-98` `resolveConditionValue`: target 문자열을 userState/emilyState 값으로 해석 — 판정 평가 로직 재사용.
- **메타데이터 로더** (`src/lib/metadata.ts`): `METADATA_CATEGORIES:18-36`(17종 화이트리스트), `readMetadata/writeMetadata:34-57`, `cached()` mtime 캐시, 접근자 패턴(`getEvents` 등). 카테고리만 추가하면 편집기·저장·검증에 자동 포함.
- **DB** (`src/db/schema.ts`, `src/db/index.ts`): `userState`(16-39행)에 이벤트 컬럼(`pending_events`/`seen_events`) 존재. 마이그레이션은 `ensureUserStateColumns:220-236`의 ALTER 패턴. `copySlotData`/`autoSave`(slot.ts:136-188)는 user_state **전체 행 복사** → 컬럼 추가 시 자동 포함.
- **보상/상태 처리** (재사용 자산):
  - `src/lib/game/state.ts`: `clamp`(83-84).
  - `src/app/actions.ts:252-260` `buyObject`: inventory_items insert 필드(objectId/name/tier/category/spatialVolume/createdAt) — 아이템 보상 insert에 동일 사용.
  - `src/lib/game/log.ts` `logAction`: 액션 로그 기록 + 배지 판정(`checkBadges`).
  - `src/lib/game/badges.ts` `checkBadges`, `src/lib/game/slot.ts` `autoSave`, `src/lib/game/events.ts` `refreshPendingEventsForActiveSlot`.
- **카탈로그**: `data/metadata/object_metadata.json` — `categories[].objects[]`(metadata.ts 로더 일치) + 레거시 `objects` 병행. 아이템 보상은 카탈로그 `object_id`를 참조.
- **E2E**: `tests/event-scenes.spec.ts` — `backupMetadata`/`restoreMetadata`(13-24행, JSON 파일 백업/복원), `tests/helpers/db-state.ts`(DB 직접 조회/조작), `tests/helpers/turn-reset.ts`. 총 46건.
- **UI 프리미티브** (`src/components/ui/`): button/card/badge/progress/select/tabs/dialog 등 사용 가능. `toast`(sonner), `startTransition`+`router.refresh()` 패턴(shop-catalog.tsx:82-95).

---

## 3. 구현 상세

### 3.1 모험 메타데이터 — 신규 `data/metadata/adventure_metadata.json`

`world.locations`(지역 노드) + `world.encounters`(인카운터) 2분류:

```json
{
  "world": {
    "locations": [
      {
        "id": "home",
        "name": "에밀리의 집",
        "description": "마을 끝자락에 있는 낡고 아늑한 집.",
        "region": "village",
        "connections": ["village_square", "forest_edge"],
        "encounters": []
      },
      {
        "id": "village_square",
        "name": "마을 광장",
        "description": "사람들의 왕래가 잦은 광장.",
        "region": "village",
        "connections": ["home", "library", "forest_edge"],
        "encounters": ["ENC_TRAVEL_01"]
      },
      {
        "id": "library",
        "name": "마을 도서관",
        "description": "오래된 책 냄새가 배어 있는 도서관.",
        "region": "village",
        "connections": ["village_square"],
        "encounters": ["ENC_LIB_01"]
      },
      {
        "id": "forest_edge",
        "name": "입구의 숲",
        "description": "마을을 둘러싼 어두운 숲.",
        "region": "wilds",
        "connections": ["home", "village_square", "old_tower_entrance"],
        "encounters": ["ENC_WOLF_01"]
      },
      {
        "id": "old_tower_entrance",
        "name": "고탑 입구",
        "description": "폐허가 된 고탑의 입구.",
        "region": "wilds",
        "connections": ["forest_edge"],
        "encounters": ["ENC_TOWER_01"]
      }
    ],
    "encounters": [
      {
        "encounter_id": "ENC_WOLF_01",
        "name": "숲속의 늑대",
        "intro": [
          "/설명 어두운 숲길에서 늑대가 길을 막아선다.",
          "/대사 @에밀리 뒤로 물러서요, 디렉터님!"
        ],
        "choices": [
          {
            "label": "검을 뽑아 맞선다",
            "check": { "target": "emily.strength", "op": ">=", "value": 30 },
            "success": { "text": "에밀리가 단칼에 늑대를 쫓아냈다.", "rewards": { "gold": 100, "emily": { "strength": 3, "energy": -10 } } },
            "failure": { "text": "아직 힘이 부족하다. 늑대에게 물려 후퇴했다.", "rewards": { "emily": { "energy": -20 } } }
          }
        ]
      }
    ]
  }
}
```

- **지역(`LocationDef`)**: `id`(영문/숫자/밑줄, 고유)·`name`·`description`·`region`(지역 분류 라벨)·`connections`(인접 지역 id 배열)·`encounters`(인카운터 id 배열, 빈 배열 허용).
- **인카운터(`EncounterDef`)**: `encounter_id`·`name`·`intro`(DSL 라인 배열, `script.ts`로 파싱)·`choices`(선택지 배열).
- **선택지(`AdventureChoice`)**: `label`·`check`(판정 조건: `{target, op, value}`)·`success`·`failure`(`{text, rewards}`).
- **보상(`AdventureReward`)**: `gold`/`ether`(유저 재화, 선택)·`emily`(에밀리 스탯 델타 객체, 선택)·`items`(카탈로그 `object_id[]`, 선택).
  - `emily` 키 화이트리스트: `energy`·`affection`·`knowledge`·`wisdom`·`strength`·`ether_sensitivity`·`self_control` (emily_state 컬럼 매핑).
- **시드 맵**: 위 5개 지역(집/마을 광장/도서관/입구의 숲/고탑 입구) + 인카운터 4종(숲속 늑대 `ENC_WOLF_01`, 마을 여행자 `ENC_TRAVEL_01`, 도서관 고서 `ENC_LIB_01`, 탑 수호령 `ENC_TOWER_01`).
- **메타데이터 검증**(후속 관리자 편집기 대비): `validateMetadataStructure`에 `adventure` 케이스 추가 — 참조 무결성(연결 지역 존재, 인카운터 존재), `emily` 보상 키 화이트리스트, `check.op` ∈ `CONDITION_OPS`.

### 3.2 타입/로더 — 신규 `src/lib/game/adventure-defs.ts` + `src/lib/metadata.ts` 수정

- **`adventure-defs.ts`** (fs 비의존, event-defs.ts 스타일):
  - `AdventureCheck { target: string; op: ConditionOp; value: number }`
  - `AdventureReward { gold?: number; ether?: number; emily?: Partial<Record<AdventureEmilyStatKey, number>>; items?: string[] }`
  - `AdventureChoice { label: string; check?: AdventureCheck; success: { text: string; rewards?: AdventureReward }; failure: { text: string; rewards?: AdventureReward } }`
  - `EncounterDef { encounter_id: string; name: string; intro: string[]; choices: AdventureChoice[] }`
  - `LocationDef { id: string; name: string; description: string; region: string; connections: string[]; encounters: string[] }`
  - `AdventureWorld { locations: LocationDef[]; encounters: EncounterDef[] }`
  - `AdventureMetadataFile { world: AdventureWorld }`
  - `ADVENTURE_EMILY_STAT_KEYS` 상수 + `ADVENTURE_EMILY_STAT_LABELS`(에밀리 스탯 키 → 한글 라벨)
- **`metadata.ts`**:
  - `METADATA_CATEGORIES`에 `"adventure"` 추가(17종 → 18종).
  - 접근자: `getAdventureWorld()` / `getLocation(id)` / `getEncounter(id)` (기존 `cached()` mtime 패턴).
  - `readMetadata`/`writeMetadata`는 카테고리 기반이므로 **무변경**.

### 3.3 DB 마이그레이션 (type-e) — `src/db/schema.ts` + `src/db/index.ts`

`userState`에 컬럼 1개 추가:

```ts
adventureState: text("adventure_state"),  // JSON { currentLocation, discoveredLocations, completedEncounters }
```

- `src/db/index.ts`:
  - user_state DDL(`:42-62`)에 `adventure_state TEXT` 추가.
  - user_state copy INSERT/SELECT 목록(`:65-66`)에 `adventure_state` 반영.
  - `ensureUserStateColumns`(`:220-236`)에 `ALTER TABLE user_state ADD COLUMN adventure_state TEXT` 추가 (기존 DB 보정).
  - `seed()`의 userState insert는 `adventureState` 명시 불필요(NULL → 로직 폴백).
- `copySlotData`/`autoSave`/`clearSlotData`는 user_state **전체 행** 처리 → **무변경** (컬럼 자동 포함).

### 3.4 모험 로직 — 신규 `src/lib/game/adventure.ts`

- `getAdventureState(slotId)`: user_state에서 JSON 파싱. 손상/누락 시 폴백 `{ currentLocation: "home", discoveredLocations: [], completedEncounters: [] }`.
- `setAdventureState(slotId, state)`: JSON 저장.
- `moveTo(slotId, locationId)`:
  - 대상 지역 존재 확인 + **현재 지역 `connections`에 포함** 검증 → 아니면 `{ ok: false }`.
  - `currentLocation` 갱신 + `discoveredLocations`에 추가(중복 방지).
  - 반환 `{ ok, message, state }`.
- `resolveEncounter(slotId, encounterId, choiceIndex)`:
  - 인카운터 존재·현재 지역 소속 확인.
  - 이미 `completedEncounters`에 있으면 `{ ok: false }` (재발생 방지).
  - 선택지 `check` 평가 — `resolveConditionValue`(events.ts:88-98) 로직 재사용(에밀리/유저 상태 값 해석).
  - 성공/실패 결정 → 결과 `rewards` 적용:
    - `emily` 델타: `emilyState` 갱신(`clamp` 0~100), 키는 DB 컬럼 매핑(`ether_sensitivity`→`etherSensitivity`).
    - `gold`/`ether`: `userState` 덧셈(음수 클램프).
    - `items`: `findCatalogObject`로 검증 후 `inventory_items` insert(`buyObject`와 동일 필드).
  - `completedEncounters`에 추가.
  - `logAction("adventure_cleared", { encounter_id, name, outcome, rewards })` → `checkBadges`.
  - `autoSave()` + `refreshPendingEventsForActiveSlot()`(새 이벤트 있으면 `pendingEventId`).
  - 반환 `{ ok, message, outcome, rewards, newBadges, pendingEventId }`.
- **편의 래퍼**: `getAdventureStateForActiveSlot()` / `moveToForActiveSlot()` / `resolveEncounterForActiveSlot()`.

### 3.5 서버 액션 — `src/app/actions.ts`

- `moveTo(locationId)`: `moveToForActiveSlot` 호출 → `refresh()` → `ActionResponse`.
- `resolveEncounter(encounterId, choiceIndex)`: `resolveEncounterForActiveSlot` 호출 → `refresh()`. 성공 시 `newBadges`/`pendingEventId` 포함.
- `ActionResponse`에 모험용 필드 확장은 불필요(기존 `ok/message/newBadges/pendingEventId`로 충분) — 보상 상세는 클라이언트가 `message` + 로그로 표시.
- `withEventRefresh`는 adventure.ts 내부에서 이미 `refreshPendingEvents` 처리하므로 **이중 호출 방지**(액션에서 별도 호출하지 않음).

### 3.6 모험 UI — 신규 페이지/뷰 + 사이드바/대시보드

- **`src/app/(game)/adventure/page.tsx`** (server component):
  - `getGameState()` + `getAdventureStateForActiveSlot()` + `getAdventureWorld()` 로드.
  - 현재 지역·인접 지역·인카운터·완료 목록·모험 로그를 `AdventureView`에 props 전달.
- **`src/components/adventure-view.tsx`** (client):
  - **현재 지역 카드**: 이름·설명·`region` 배지.
  - **이동 영역**: 인접 지역 버튼 목록(`moveTo` 호출 → `toast` + `router.refresh()`). 발견한 지역만 또는 연결 지역 표시(발견 마크).
  - **인카운터 패널**: 현재 지역의 미완료 인카운터를 `parseScript`로 파싱해 서사(대화/설명) 렌더 → 선택지 버튼 → `resolveEncounter` 호출 → 결과 텍스트 + 보상 요약(토스트). 완료 인카운터는 '완료' 배지 + 재시도 없음.
  - **모험 로그**: `adventure_cleared` 액션 로그 목록 표시(최근 N건).
  - 진행 중 상태는 `useState` + `useTransition`, 완료 후 `router.refresh()`로 서버 재렌더.
- **`src/components/app-sidebar.tsx`**: `NAV_ITEMS`에 `{ href: "/adventure", label: "모험", icon: Map }` 추가(대시보드 다음).
- **`src/components/dashboard-view.tsx`**: `ACTION_LABELS:23-31`에 `adventure_cleared: "모험 완료"` 추가. 바로가기 카드에 모험 항목 추가(선택).

### 3.7 관리자 편집기 (다음 단계 유보)

- 이번 범위에서 제외. `adventure_metadata.json`은 JSON 직접 편집 또는 기존 메타데이터 편집기(`/admin/metadata`)의 카테고리로 접근 가능(화이트리스트에 추가되므로 자동 노출). 전용 제작 화면(맵/인카운터 폼)은 후속 계획서로 처리.

### 3.8 문서 갱신

- `plans/2026/08/_index.md`에 `11_01_emily-adventure` 행 추가(상태 Todo).
- `docs/README` 또는 프로젝트 구조 설명에 모험 페이지 반영(선택).

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | `adventure_metadata.json` 생성 (지역 5 + 인카운터 4) | - |
| 2 | `adventure-defs.ts` 타입 + `metadata.ts` 카테고리/접근자 | 1 |
| 3 | DB: `schema.ts` 컬럼 + `db/index.ts` DDL/copy/ALTER | - |
| 4 | `adventure.ts` 로직 (상태/이동/판정/보상) | 2,3 |
| 5 | `actions.ts`: `moveTo`/`resolveEncounter` | 4 |
| 6 | UI: `/adventure` 페이지 + `adventure-view.tsx` + 사이드바/대시보드 | 4,5 |
| 7 | E2E `tests/adventure.spec.ts` | 6 |
| 8 | 계획서/인덱스 + 전체 회귀 (tsc/lint/build/playwright) | 7 |

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `data/metadata/adventure_metadata.json` | CREATE | 콘텐츠 (시드 맵) |
| `src/lib/game/adventure-defs.ts` | CREATE | 모험 타입/상수 |
| `src/lib/metadata.ts` | TO_MODIFY | 카테고리 18종 + 접근자 |
| `src/db/schema.ts`, `src/db/index.ts` | TO_MODIFY | 컬럼 1개 마이그레이션 |
| `src/lib/game/adventure.ts` | CREATE | 상태/이동/판정/보상 |
| `src/app/actions.ts` | TO_MODIFY | `moveTo`/`resolveEncounter` |
| `src/app/(game)/adventure/page.tsx` | CREATE | 모험 페이지 |
| `src/components/adventure-view.tsx` | CREATE | 모험 뷰 |
| `src/components/app-sidebar.tsx` | TO_MODIFY | 내비 항목 |
| `src/components/dashboard-view.tsx` | TO_MODIFY | 로그 라벨/바로가기 |
| `tests/adventure.spec.ts` | CREATE | E2E |
| `plans/2026/08/_index.md` | TO_MODIFY | 인덱스 |

**무변경**: `copySlotData`/`autoSave`/`clearSlotData`(전체 행 복사), `script.ts`/`event-defs.ts`/`events.ts`(재사용), `effect_metadata.json`(보상은 에밀리 스탯 직접 갱신 — 효과 엔진 경유 불필요).

## 6. 테스트/검증 계획

- **신규 `tests/adventure.spec.ts`**:
  - 사이드바 '모험' 항목 → `/adventure` 진입 → 홈 지역 렌더.
  - 이동: 마을 광장 이동 성공(현재 지역 변경), 연결 안 된 지역(고탑 입구) 직접 이동 시 에러 메시지.
  - 인카운터 판정: 근력 부족 → 실패 결과 표시, DB에서 근력 상향 후 재시도 → 성공 + 보상(골드 증가/스탯 변화)을 `getActiveUserRow`/`getDbClient`로 검증.
  - 완료 인카운터 재발생 안 함(완료 배지).
  - 저장/로드 후 `adventure_state` 유지.
- **회귀**: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npx playwright test tests/adventure.spec.ts`(단독), `npx playwright test --workers=1`(전체 46 + 신규).

## 7. 리스크 및 제약

- **기존 DB ALTER**: `adventure_state`는 NULL 허용 컬럼으로 추가 → `getAdventureState`에서 NULL/손상 시 폴백 필수.
- **참조 무결성**: `connections`/`encounters`가 존재하지 않는 id를 참조하면 이동/판정이 실패 → 시드 JSON 검증 + `validateMetadataStructure`에 `adventure` 케이스 추가.
- **보상 스탯 키**: `emily` 보상 키가 DB 컬럼과 다르면 무시됨 → `ADVENTURE_EMILY_STAT_KEYS` 화이트리스트 + 매핑 테이블.
- **인카운터 재발생**: `completedEncounters`에 추가 후 재시도 방지 — 실패한 인카운터도 완료 처리(선택지 결과 확정). 재시도 설계는 후속 개선.
- **이미지 자산 없음**: 인카운터 서사는 텍스트(대사/설명) 위주라 이미지 불필요. NPC 포트레이트는 기존 폴백 사용 가능.
- **액션 로그/배지**: `adventure_cleared` 신규 액션 타입이 배지 criteria에서 미사용이어도 기존 배지에 영향 없음(미평가 타입은 통과).

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-12 |
| 작업자 | opencode |
| 수행 명령어 | (수행 후 기록) |
| 산출물 경로 | (수행 후 기록) |
| 핵심 수치 | (수행 후 기록 — 모험 E2E 건수, 전체 회귀 결과 등) |
