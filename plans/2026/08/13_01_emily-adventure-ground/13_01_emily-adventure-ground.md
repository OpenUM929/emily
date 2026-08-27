# 계획서 — 1차 사냥터 구성 (피로도 자동 사냥/채집/탐험 + 이해도 + 백과사전 + 조건부 이벤트)

> 상태: 완료 | 작성일: 2026-08-12
> 작업 유형: E (DB 마이그레이션 — user_state fatigue) + B (이벤트 시스템 확장 포함)
> 선행: `C:\dev\emily\plans\2026\08\11_01_emily-adventure\11_01_emily-adventure.md`, `C:\dev\emily\plans\2026\08\12_01_emily-adventure-city\12_01_emily-adventure-city.md`, `C:\dev\emily\plans\2026\08\12_02_emily-adventure-battle\12_02_emily-adventure-battle.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-12 | 전체 | 최초 작성 |
| 2026-08-13 | 전체 | 구현 완료 — E2E 작성·디버깅 및 전체 회귀 통과, 실행 로그 기록 |

---

## 요구사항 원자화

> 사용자 원문: ①사냥터는 사용자가 **자동으로 자신의 피로도를 사용해** 사냥. ②도시나 마을이 아닌 지역은 **채집/사냥/모험 등의 복합 장소**(예: '마을 앞 호수'). ③채집·사냥 선택 시 **지역별 한 턴당 피로도 비용**이 존재하고 자동으로 해당 동작을 수행하며 한 턴 끝나면 결과물 획득. ④도중 **몬스터 조우 시 전투 시작**, 전투는 **자동 사냥(오토 배틀) 가능**. ⑤채집·사냥은 **지정 횟수 또는 피로도 소진까지 자동 반복**. ⑥**탐험** 시 해당 지역 **이해도** 상승, 100% 달성 시 채집/사냥으로 얻을 수 있는 것 증가. ⑥-1 탐험은 **모든 동작(사냥+채집)을 한번에** 수행하되 **적은 수량**. ⑥-2 탐험을 특정 이상 반복 시 **숨겨진 던전·지역 서식 몬스터 종류·습득 가능 아이템** 해금(백과사전). **백과사전에 존재하는 것만** 채집/사냥 시 획득 가능. ⑥-3 탐험 중 **특정 이벤트** 발생 — 이벤트 정보에 **지역 이해도** 필요. ⑥-4 특정 **아이템을 소지해야 발생하는 이벤트**도 존재 — 이벤트에 **다양한 조건** 필요. ⑦이해도가 오르면 **소모 피로도 감소**, 100% 시 **고급 아이템 습득 확률 상승 + 턴당 습득 개수 증가**.
>
> 사용자 확정(질문 답변): ①피로도 자원 = **신규 `fatigue` 풀(0~100) + 자연 회복**(시간 경과 회복 + 여관/휴식 회복, 기존 user.energy와 분리). ②탐험 이벤트 = **기존 이벤트 씬 시스템 확장**(조건 target에 지역 이해도·아이템 소지 추가 + 이벤트 완료 보상 지원). ③사냥 보상 아이템 = **object_metadata.json에 신규 카테고리(materials) 추가**(기존 inventory 파이프라인 재사용).

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 도시/마을이 아닌 지역이 `ground`(사냥터)로 정의되고 채집/사냥/탐험 액션이 제공되는가? | Y | Y — `adventure_metadata.json` lake_front/forest_edge/old_tower_entrance에 `ground.actions`(collect/hunt/explore) 정의, adventure-view에 채집/사냥/탐험 버튼 렌더 |
| 1.2 | 각 지역·액션별 턴당 피로도 비용이 존재하고, 사용자가 횟수/피로도 소진을 지정해 자동 반복되는가? | Y | Y — `GroundActionDef.fatigue_cost`, 횟수 select(1/3/5/10/피로도 소진까지), `ground.ts` 자동 반복 루프 |
| 1.3 | 피로도가 신규 풀(자연 회복 + 여관 회복)로 관리되는가? | Y | Y — `user_state.fatigue/fatigue_updated_at`(0~100), `getFatigue` 자연 회복(clamp), `recoverFatigue`(여관/휴식용 헬퍼) |
| 1.4 | 한 턴 완료 시 드롭 결과물(재료/전리품)이 inventory_items에 실제 반영되는가? | Y | Y — `object_metadata.json` materials 카테고리(MAT_*) + 턴 루프 드롭 insert + 골드 반영(E2E로 확인) |
| 1.5 | 사냥 도중 몬스터 조우 시 전투가 시작되고, 자동 배틀(오토)이 동작하는가? | Y | Y — `encounter_rate` 조우 → `battle.ts` 자동 배틀(토글), 승리 시 사냥 계속·패배 시 중단, 확정 승리 시나리오 E2E 통과 |
| 2.1 | 탐험 시 지역 이해도가 상승하고 100% 시 혜택(피로도 감소/고급 드랍률/턴당 개수)이 적용되는가? | Y | Y — `understanding_gain`, 피로도 비용 `×(1-이해도/100×0.5)` 감소, 100% 시 티어 가중치/개수 보너스, 숨겨진 던전 해금 |
| 2.2 | 탐험이 채집+사냥 통합 + 적은 수량으로 동작하는가? | Y | Y — explore 액션은 사냥터 드롭+조우를 통합 수행, 턴당 적은 수량 |
| 2.3 | 이해도 임계 달성 시 숨겨진 던전·몬스터·아이템이 백과사전에 해금되고, 미해금 항목은 드랍되지 않는가? | Y | Y — bestiary `reveal` 임계 해금(`discovered[]`), 드롭 게이팅(미해금 제외), 숨겨진 던전(lake_cave) 100% 해금 |
| 2.4 | 탐험 중 이벤트가 발생하고, 지역 이해도·아이템 소지 조건을 평가하는가? | Y | Y — `explore` 트리거 + `region.<id>.understanding`/`user.item.<id>` 조건 확장, `refreshPendingEvents` 재평가, 완료 보상 적용 |
| 2.5 | E2E로 피로도/자동 반복/이해도/백과사전/조우 전투/조건 이벤트가 검증되는가? | Y | Y — `tests/adventure-ground.spec.ts` 6건 모두 통과(전체 스위트 52건 통과) |

---

## 1. 배경 및 목적

- 11_01(모험)은 지역 이동 + 1회성 스탯 판정 인카운터로 끝난다. 12_01(도시)은 시설 연동, 12_02(전투)는 턴제 전투를 추가하지만, **"비도시 지역에서 반복적으로 자원을 채집하고 사냥하는 성장 루프"** 는 아직 없다.
- 사용자는 "도시/마을이 아닌 지역 = 복합 장소"로 두고, **피로도를 소모하는 자동 사냥/채집**을 원한다. 이는 수집·성장·도감 완성이라는 **장기적인 플레이 루프**의 핵심이다.
- 이번 작업의 목표:
  1. **사냥터(ground)**: 도시/마을 외 지역을 채집/사냥/탐험 가능한 사냥터로 확장 — 턴당 피로도 비용 + 자동 반복(지정 횟수 or 피로도 소진까지) + 턴별 결과물.
  2. **피로도**: 신규 `user_state.fatigue` 풀 + 자연 회복 + 여관/휴식 회복(12_01 연동).
  3. **이해도/백과사전**: 탐험으로 지역 이해도 성장 → 100% 혜택 + 이해도 임계로 몬스터/아이템/숨겨진 던전 해금. **해금된 백과사전 항목만 드랍**되는 게이팅.
  4. **조건부 이벤트**: 이벤트 씬 시스템 확장 — 지역 이해도·아이템 소지 조건 + 이벤트 완료 보상 + 탐험 트리거.
  5. **전투 연동**: 사냥 중 몬스터 조우 → 12_02 전투 + **자동 배틀(오토) 모드**.

---

## 2. 현재 시스템 분석 (실측)

- **모험 시스템 (11_01, 계획 Todo)**: `adventure_metadata.json`(locations/encounters) + `adventure.ts`(이동/판정/보상) + `adventure-view.tsx`. **아직 미구현** — 사냥터는 이 계획서의 `LocationDef` 확장으로 통합 설계.
- **도시 시스템 (12_01, 계획 Todo)**: `LocationDef.city?`/`facilities?` + 여관(`restAtInn`)/상점/길드. **여관에서 피로도 회복 추가 예정**.
- **전투 시스템 (12_02, 계획 Todo)**: `EncounterDef.type = "battle"` + `battle.ts`(턴제/SPD 2연타/LoL 스킬). **자동 배틀(오토) 모드 추가 예정**.
- **이벤트 시스템 (구현 완료)**:
  - `event-defs.ts:96-102` — `EventTrigger` = `new_game | condition | action`. `condition`은 `{target, op, value}` **숫자 비교만**.
  - `event-defs.ts:117-131` — `CONDITION_TARGETS`(emily.xxx/user.xxx 목록).
  - `events.ts:88-98` — `resolveConditionValue`: `scope.key` 문자열을 userState/emilyState 값으로 해석. **지역 이해도·아이템 소지 미지원** → 확장 필요.
  - `events.ts` — 대기열(pending/seen) + `refreshPendingEvents` + `completeEvent`. **완료 보상 로직 없음** → EventDef에 rewards 추가 필요.
- **DB** (`src/db/schema.ts`, `src/db/index.ts`):
  - `userState`(16-39행): energy/gold/ether/level/experience 등. **fatigue 컬럼 없음**.
  - `emilyState`(42-60행): 7스탯 + level.
  - 마이그레이션: `ensureUserStateColumns`(index.ts:222-236) ALTER 패턴. `copySlotData`/`autoSave`(slot.ts)는 user_state **전체 행 복사** → 컬럼 추가 시 자동 포함.
- **아이템**: `object_metadata.json` `categories[].objects[]` — 현재 가구(furniture) 중심. `findCatalogObject`(metadata.ts:166-173), `inventory_items` insert는 `buyObject`(actions.ts) 패턴. **materials(전리품) 카테고리 없음** → 추가.
- **E2E**: `tests/event-scenes.spec.ts` — `backupMetadata`/`restoreMetadata`(JSON 백업/복원), `tests/helpers/db-state.ts`(DB 직접 조회/조작), `tests/helpers/turn-reset.ts`.
- **UI**: `adventure-view.tsx`(모험 화면), card/badge/button/progress/select, `toast`(sonner) + `startTransition` + `router.refresh()` 패턴.

---

## 3. 구현 상세

### 3.1 피로도 자원 — DB 마이그레이션 (type-e)

`userState`에 컬럼 2개 추가:

```ts
fatigue: integer("fatigue").notNull().default(100),          // 피로도 풀 0~100
fatigueUpdatedAt: text("fatigue_updated_at"),                 // 자연 회복 기준 시각
```

- `src/db/index.ts`:
  - user_state DDL(`:42-62`)에 `fatigue INTEGER NOT NULL DEFAULT 100`, `fatigue_updated_at TEXT` 추가.
  - user_state copy INSERT/SELECT 목록(`:65-66`)에 반영.
  - `ensureUserStateColumns`에 ALTER 2건 추가(기존 DB 보정: `fatigue` DEFAULT 100, `fatigue_updated_at` NULL).
  - `seed()`(index.ts:391-405)는 fatigue 기본값 사용(명시 불필요).
- **자연 회복**: 회복률 상수(`fatigue_regen_per_minute`, 기본 예: 1/10분)를 hunting 메타의 `ground_settings`로 관리.
  - `getFatigue(slotId)`: DB의 `fatigue` + `fatigue_updated_at`을 기반으로 경과 시간만큼 회복량 계산 후 `clamp(0,100)` 저장(지연 쓰기).
  - `spendFatigue(slotId, amount)`: `applyFatigueRegen` 선행 → 차감 → `fatigue_updated_at` = now.
- **회복 수단**: 자연 회복 + 여관 휴식(12_01 `restAtInn`에서 `fatigue` 회복 추가: 여관 회복량 = `100 - fatigue` 또는 일정량).
- **무변경**: `copySlotData`/`autoSave`/`clearSlotData`(전체 행 복사 → 컬럼 자동 포함).

### 3.2 지역(LocationDef) 확장 — 사냥터(ground) 필드

`adventure-defs.ts`의 `LocationDef`에 ground 정의 추가:

```ts
interface GroundDropEntry {
  item: string;          // object_metadata.json materials 카탈로그 object_id
  weight: number;        // 상대 확률 가중치
  min: number;           // 턴당 최소 획득 개수
  max: number;           // 턴당 최대 획득 개수
  min_understanding?: number; // 백과사전 해금용 이해도 임계 (미해금 시 드랍 안 됨)
  tier?: string;         // 고급 아이템 여부 (이해도 100% 드랍률 보너스 대상)
}

interface GroundActionDef {
  fatigue_cost: number;                 // 기본 턴당 피로도 (이해도로 감소)
  drop_table: GroundDropEntry[];        // 드롭 테이블
  encounter_rate?: number;              // 사냥 전용: 몬스터 조우 확률 (0~1)
}

interface GroundDef {
  actions: Partial<Record<"collect" | "hunt" | "explore", GroundActionDef>>;
  understanding_gain: { min: number; max: number };  // 탐험 1회당 이해도 상승 (예: 3~6)
  bestiary: {
    unlock_threshold: number;           // 백과사전 해금 시작 이해도 임계 (예: 30)
    entries: BestiaryEntry[];
  };
  hidden_dungeon?: string;              // 숨겨진 던전 지역 id (이해도 100% 해금)
}

interface BestiaryEntry {
  id: string;                           // 도감 항목 id (예: BES_WOLF_01)
  type: "monster" | "item" | "dungeon";
  ref: string;                          // ENEMY_WOLF_01 / MAT_... / LOC_HIDDEN_...
  reveal: number;                       // 해금 이해도 임계 (0~100)
  name: string;
  description?: string;
}
```

- `LocationDef`에 `ground?: GroundDef` 추가. **`ground`가 없으면 기존 지역(도시/마을/일반)과 동일** — 11_01/12_01 무영향.
- `ground` 정의는 `adventure_metadata.json`의 각 location에 인라인으로 기술(또는 파일 분리 시 `ground_metadata.json` — 1차는 인라인 권장).

### 3.3 시드 콘텐츠 — 사냥터 지역/전리품/백과사전

- **'마을 앞 호수'(`lake_front`)** 신규 지역: `village_square`·`small_town`(12_01)에 연결.
  - 채집(물고기/수초), 사냥(호수 물괴), 탐험 — 각 액션별 드롭 테이블 + 피로도 비용.
- **11_01 기존 지역 ground 전환**: `forest_edge`(입구의 숲 — 채집/사냥), `old_tower_entrance`(고탑 입구 — 사냥/탐험)에 ground 정의 부여.
- **전리품 카탈로그**: `object_metadata.json`에 `categories["materials"]` 추가:
  - `MAT_FISH_001`(호수 물고기), `MAT_HERB_001`(들풀), `MAT_WOLF_PELT`(늑대 가죽), `MAT_SLIME_GEL`(슬라임 젤) 등 C~S 티어.
  - 기존 `findCatalogObject`/`inventory_items` insert 파이프라인 그대로 재사용.
- **백과사전 시드**: 각 사냥터 지역에 `bestiary.entries` — 몬스터(적 npc ref)/아이템(전리품 ref)/숨겨진 던전(지역 ref, 예: `lake_cave`).

### 3.4 자동 반복 로직 — 신규 `src/lib/game/ground.ts`

```ts
interface GroundRunResult {
  turnsExecuted: number;
  fatigueUsed: number;
  understandingGain: number;
  items: { object_id: string; name: string; tier: string; count: number }[];
  battles: { encounterId: string; result: "win" | "lose"; auto: boolean }[];
  eventsTriggered: string[];
  stoppedReason: "turns_done" | "fatigue_out" | "battle_lost" | "user_stop";
  log: string[];                         // 턴별 로그 (간결)
}
```

- `startGroundAction(slotId, locationId, action, opts: { turns?: number; autoBattle: boolean })`:
  1. 지역 존재·`ground.actions[action]` 존재 확인. 현재 위치 === locationId 검증.
  2. `turns` 지정 시 `min(turns, 피로도로 실행 가능한 횟수)`로 반복 한도 계산. 미지정 시 **피로도 소진까지**.
  3. 턴 루프:
     - `spendFatigue(cost)` — cost = `fatigue_cost × (1 - understanding/100 × 0.5)` (이해도 혜택). 피로도 부족 시 중단.
     - **드롭 생성**: `drop_table`을 weight 기반으로 샘플링(개수 min~max). 이해도 100% 시 고급 티어(`tier` 지정) 가중치 ×2 + 턴당 개수 +1(또는 max+1).
     - **게이팅**: 백과사전 미해금 엔트리의 아이템은 드롭에서 제외(해금된 `discovered[]`만 허용).
     - **조우(사냥)**: `encounter_rate` 확률로 몬스터 선택(지역 베스티어 중 해금된 몬스터) → 12_02 전투 시작(`startBattle`).
       - `autoBattle` true: `autoBattleTurn` 루프로 자동 진행(아래 3.5).
       - 승리: 사냥 계속. 패배: 사냥 중단(`battle_lost`).
     - **탐험**: 이해도 상승(`understanding_gain` 랜덤) → 임계 달성 시 베스티어 엔트리·숨겨진 던전 해금(`discovered[]` 추가) + `refreshPendingEvents`(탐험 이벤트).
  4. 획득 아이템 일괄 `inventory_items` insert + `user.gold`(드롭에 금전 포함 시).
  5. `logAction("ground_action", { location_id, action, turns, ... })` → `checkBadges` → `autoSave` → `refreshPendingEventsForActiveSlot`.
  6. 반환 `GroundRunResult`.
- `stopGroundAction(slotId)`: 진행 중 상태 중단(UX용 — 서버 루프는 배치 처리하므로, 결과가 나온 후 UI 표시 중단).
- **진행 중 전투 상태**: `adventure_state.active_battle`(12_02)에 전투 저장. 자동 사냥 중 조우 시 배치 루프 안에서 즉시 처리.
- 편의 래퍼: `startGroundActionForActiveSlot(...)`.

### 3.5 전투 연동 + 자동 배틀 (12_02 확장)

- `battle.ts`에 **자동 배틀 모드** 추가:
  - `autoBattleUntilDone(slotId)`: 전투 상태에서 에밀리가 항상 **가장 강한 공격 스킬**(보유 스킬 중 base+스탯+레벨 기대 데미지 최대) 또는 기본 공격 사용, 반복. SPD 2연타 규칙(12_02) 그대로 적용.
  - 패배 가능 시 중단(체력 부족) — 오토라도 전멸 방지 플래그.
- 조우 인카운터: `startGroundAction` 내부에서 `startBattle` 호출(12_02 API) → 자동 배틀 → 결과 반영.

### 3.6 이해도/백과사전 상태 — `adventure_state` 확장

`userState.adventure_state` JSON 확장(11_01의 `currentLocation/discoveredLocations/completedEncounters`에 추가):

```jsonc
{
  "currentLocation": "forest_edge",
  "discoveredLocations": [...],
  "completedEncounters": [...],
  "ground_state": {
    "forest_edge": {
      "understanding": 45,
      "discovered": ["BES_WOLF_01", "BES_HERB_01"]   // 해금된 백과사전 항목 id
    }
  },
  "active_battle": null                                 // 12_02 전투 상태
}
```

- `getGroundState(slotId, locationId)` / `setGroundState(...)` — 폴백 `{ understanding: 0, discovered: [] }`.
- **이해도 혜택** (ground.ts 내에서 계산):
  - 피로도 비용 감소: `cost = base × (1 - understanding/100 × 0.5)`.
  - 100%: 고급 티어 드랍 가중치 ×2 + 턴당 획득 개수 증가(예: min/max +1) + 숨겨진 던전 연결 해금.
  - 임계(베스티어 `reveal`) 달성 시 해당 엔트리 자동 해금.
- **백과사전 UI**: 지역 도감 화면 — 해금/미해금 항목(몬스터·아이템·던전) 표시 + 이해도 게이지 + "미해금 항목은 채집/사냥 드랍에서 제외" 안내.

### 3.7 이벤트 시스템 확장 (1.3/1.4)

`event-defs.ts`:
- `CONDITION_TARGETS`에 확장:
  - `region.<locationId>.understanding` — 지역 이해도(숫자, `>=` 등 비교). 1.3.
  - `user.item.<objectId>` — 아이템 소지 여부(boolean). 1.4. op는 `>= 1`/`>= 0`으로 해석(소지/미소지).
- `EventTrigger`에 `{ type: "explore"; location_id: string; understanding_min?: number }` 추가(탐험 액션 시점 평가).
- `EventDef`에 `rewards?: EventRewards` 추가:
  ```ts
  interface EventRewards {
    understanding?: Record<string, number>;   // 지역 이해도 델타 (탐험 이벤트 보상)
    items?: string[];                          // 전리품/아이템
    gold?: number;
    ether?: number;
  }
  ```
- `events.ts`:
  - `resolveConditionValue` 확장: `region.<id>.understanding` → `adventure_state.ground_state[id].understanding` 조회. `user.item.<id>` → `inventory_items` 소지 여부(1/0).
  - `refreshPendingEvents`에 `explore` 트리거 평가 추가(조건: location_id 일치 + understanding_min 충족).
  - `completeEvent`/재생 완료 시 `rewards` 적용 로직 추가(이해도 반영 + 아이템/재화 insert — adventure.ts 보상 파이프라인 재사용). `logAction("event_rewarded", ...)` → `autoSave`.
- **하위 호환**: 기존 이벤트(condition/action/new_game)는 그대로 동작. `CONDITION_TARGETS` 추가만으로 편집기 드롭다운 확장.

### 3.8 서버 액션 — `src/app/actions.ts`

- `groundAction(action: "collect" | "hunt" | "explore", opts: { turns?: number; autoBattle: boolean })`:
  - 현재 위치의 ground 액션 실행(`startGroundActionForActiveSlot`) → `refresh()` → `ActionResponse`에 `result`(GroundRunResult) 포함.
- 반환 확장: `ActionResponse`에 `groundResult?` 추가(기존 필드 유지).
- 이벤트 보상 적용은 events.ts 내부 처리 → 액션에서 이중 호출 방지.

### 3.9 사냥터 UI — `adventure-view.tsx` 확장

- 현재 지역이 `ground`인 경우 **사냥터 패널** 렌더:
  - **상단 정보**: 피로도(현재/최대 + 자연 회복 안내), 지역 이해도 게이지.
  - **액션 영역**: 채집/사냥/탐험 버튼 + **횟수 선택**(1/5/10/「피로도 소진까지」) + **자동 배틀 토글**(사냥 시).
  - **실행**: `groundAction` 호출 → `startTransition` + `router.refresh()` + 토스트. 결과는 턴 로그 목록(간결: "3턴 실행, 물고기×2 획득, 이해도 +5") + 획득 아이템 요약.
  - **백과사전(도감)**: 지역 도감 토글 — 해금 몬스터/아이템/던전 목록, 미해금 항목 "???" 표시, 이해도 임계 안내.
  - **조우/전투 알림**: 자동 배틀 승/패 결과 + 피로도 소진 시 중단 안내.
- **대시보드**: `ACTION_LABELS`에 `ground_action: "사냥터 활동"`, `event_rewarded: "이벤트 보상"` 추가(선택).

### 3.10 문서 갱신

- `plans/2026/08/_index.md`에 `13_01_emily-adventure-ground` 행 추가(상태 Todo).
- 12_01/12_02 계획서에 반영(참조만): `restAtInn` 피로도 회복, `battle.ts` autoBattle 모드.

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | DB: user_state fatigue/fatigue_updated_at + 자연 회복 헬퍼 + 마이그레이션 | - |
| 2 | object_metadata.json: materials 카테고리 + 시드 전리품 | - |
| 3 | adventure_metadata.json: ground 정의 + lake_front 지역 + 11_01 숲/탑 ground 전환 + 백과사전 시드 | 2 |
| 4 | adventure-defs.ts: GroundDef/BestiaryEntry 타입 + LocationDef.ground | 3 |
| 5 | adventure_state 확장: ground_state 읽기/쓰기 + 이해도/백과사전 게이팅 | 1,4 |
| 6 | `ground.ts`: 자동 반복 루프(피로도/드롭/조우/이해도/이벤트) | 4,5 |
| 7 | 이벤트 시스템 확장: region/item 조건 + explore 트리거 + 이벤트 보상 | 5 |
| 8 | 전투 연동: battle.ts autoBattle 모드(12_02) + 조우 연결 | 6 |
| 9 | 서버 액션 `groundAction` + UI(사냥터 패널/도감) | 6,7,8 |
| 10 | E2E (tests/adventure-ground.spec.ts) | 9 |
| 11 | 계획서/인덱스 + 전체 회귀 | 10 |

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `data/metadata/adventure_metadata.json` | TO_MODIFY | ground 정의 + lake_front + 백과사전 시드 |
| `data/metadata/object_metadata.json` | TO_MODIFY | materials(전리품) 카테고리 |
| `src/lib/game/adventure-defs.ts` | TO_MODIFY | GroundDef/BestiaryEntry + LocationDef.ground |
| `src/lib/game/ground.ts` | CREATE | 자동 반복/드롭/이해도/조우 |
| `src/lib/game/events.ts` | TO_MODIFY | region/item 조건 + explore 트리거 + 보상 |
| `src/lib/game/event-defs.ts` | TO_MODIFY | CONDITION_TARGETS/EventTrigger/EventRewards |
| `src/db/schema.ts` | TO_MODIFY | userState fatigue/fatigueUpdatedAt |
| `src/db/index.ts` | TO_MODIFY | DDL/copy/ALTER + seed |
| `src/app/actions.ts` | TO_MODIFY | `groundAction` + ActionResponse.groundResult |
| `src/components/adventure-view.tsx` | TO_MODIFY | 사냥터 패널 + 도감 |
| `src/lib/game/battle.ts` | TO_MODIFY | autoBattle 모드 (12_02 확장) |
| `src/lib/game/adventure.ts` | TO_MODIFY | adventure_state ground_state 보존 |
| `tests/adventure-ground.spec.ts` | CREATE | E2E |
| `plans/2026/08/_index.md` | TO_MODIFY | 인덱스 행 추가 |

**무변경**: `copySlotData`/`autoSave`/`clearSlotData`(전체 행 복사), `buyObject`/`findCatalogObject`(전리품 insert 재사용), `script.ts`(이벤트 DSL), `logAction`/`checkBadges`, `refreshPendingEvents` 구조.

## 6. 테스트/검증 계획

- **신규 `tests/adventure-ground.spec.ts`**:
  - 사냥터 지역 이동 → 채집/사냥/탐험 버튼 렌더.
  - **피로도**: 기본값 100, 1턴 실행 후 감소 확인(`getActiveUserRow`). 자연 회복: `fatigue_updated_at` 과거로 조작 → 회복 반영. 여관(12_01)에서 회복 확인(해당 플랜 구현 후).
  - **자동 반복**: 지정 횟수(예: 3) → 3턴 실행 후 정확히 횟수만큼 피로도 차감·결과 집계. 피로도 부족 시 'fatigue_out'으로 중단.
  - **이해도**: 탐험 → 이해도 상승 + adventure_state 반영. 100% 조작 → 피로도 비용 감소 + 턴당 개수 증가 + 고급 티어 드랍 확인.
  - **백과사전 게이팅**: 미해금 항목 아이템은 드랍되지 않고, 이해도 임계 달성 후 해금 확인(`discovered[]`).
  - **조우/자동 배틀**: 사냥 중 조우 확률 강제 → 배틀 시작 + autoBattle 결과(승리 시 사냥 계속/패배 시 중단).
  - **조건 이벤트**: `region.<id>.understanding`·`user.item.<id>` 조건 이벤트가 탐험/아이템 획득 시 대기열에 추가되고, 완료 시 보상(이해도/아이템) 적용되는지 확인.
  - 저장/로드 후 `ground_state`/fatigue 유지.
- **회귀**: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npx playwright test tests/adventure-ground.spec.ts`(단독), `npx playwright test --workers=1`(전체).
- **드롭 샘플러 단위 테스트**: weight 기반 샘플링·게이팅·이해도 보너스는 순수 함수로 분리해 검증.

## 7. 리스크 및 제약

- **밸런스(불확실성)**: 피로도 비용·자연 회복률·이해도 임계·조우율·드랍 가중치는 시행착오 필요 → `ground_settings`(또는 economy_metadata) 상수로 추출해 조정 용이하게 설계.
- **자동 반복 비용**: 배치 루프로 많은 턴을 실행할 경우 DB/응답 시간 증가 → 최대 턴 상한(예: 50) + 한 번에 처리, 턴 로그는 요약 유지.
- **게이팅 역방향(과거 설계 충돌)**: 백과사전 미해금 아이템을 드롭에 포함한 기존 시드가 없도록 검증(베스티어와 드롭 테이블 일치).
- **자연 회복 타이머**: 서버 재시작·시간 역행 시 오버/언더 플로 방지(`clamp` + `max(0, 경과)`).
- **이벤트 확장 하위 호환**: 기존 이벤트(condition/action/new_game) 트리거와 `resolveConditionValue` 로직 유지 — 추가만 수행.
- **조우 중 상태 손실**: 자동 사냥 도중 새로고침 → `active_battle`이 adventure_state에 저장되어 복원(12_02). 사냥 반복 자체는 배치 완료 후 결과 반환이라 중간 이탈 무해.
- **전리품 카탈로그 충돌**: `materials` 카테고리는 기존 가구 카탈로그와 분리 — 상점 카테고리 노출은 의도대로 분리(사냥터 전용 소비는 후속).
- **무한 루프 방지**: 반복 한도에 피로도 0 시 중단 + 최대 턴 상한 보장.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-13 |
| 작업자 | opencode |
| 수행 명령어 | `npx tsc --noEmit`, `npm run build`, `npm run lint`, `npx playwright test tests/adventure-ground.spec.ts`(6건, 연속 2회 통과), `npx playwright test --workers=1`(전체 52건) |
| 산출물 경로 | `tests/adventure-ground.spec.ts`, `tests/helpers/adventure-state.ts`, `src/lib/game/ground.ts`, `src/lib/game/events.ts`, `src/app/actions.ts`, `src/components/adventure-view.tsx`, `src/db/schema.ts`, `src/db/index.ts`, `data/metadata/adventure_metadata.json`, `data/metadata/object_metadata.json` |
| 핵심 수치 | E2E 6/6 통과(지역 이동·채집 게이팅·탐험 이해도·사냥 전투+던전 해금·피로도 소진·조건 이벤트), 전체 회귀 52/52 통과, 빌드 통과. lint는 선존 3건만(`tests/event-scenes.spec.ts`의 `require()` import) |
| 트러블슈팅 | ①dev 서버가 `ensureUserStateColumns` 재실행을 안 해 `no such column: fatigue` → 임시 스크립트로 DB 수동 ALTER. ②strict-mode 중복 매칭(`N턴 실행`/`피로도`/`???`) → `.first()`/정밀 셀렉터. ③테스트 6 순서 의존 실패: `events_metadata.json` 오염(미복원) + top-center toast가 스킵 버튼 오버레이 → `beforeAll`에서 `EVT_E2E_*` 자가 치유 + `[data-sonner-toast]` count 0 폴링 후 클릭 |
