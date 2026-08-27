# 계획서 — 1차 도시 구성 (소도시 + 대도시, 시설 기능 연동)

> 상태: Todo | 작성일: 2026-08-12
> 작업 유형: C (콘텐츠·UI 중심) — 길드(퀘스트) 연동 포함 시 B
> 선행: `C:\dev\emily\plans\2026\08\11_01_emily-adventure\11_01_emily-adventure.md`, `C:\dev\emily\plans\2026\08\10_01_emily-admin-hub\10_01_emily-admin-hub.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-12 | 전체 | 최초 작성 |

---

## 요구사항 원자화

> 사용자 원문: 1차 도시 구성(지역 도시 등의 상세 1차 구성)에 대한 계획서를 앞(모험) 내용과 연계해 작성해줘.
>
> 사용자 확정(질문 답변): ①규모 = **대도시 1개 + 소도시 1개** (기존 마을과 함께 도시 계층 구성). ②시설 = **실제 기능 연동** (여관=에너지 회복, 상점=구매 연동, 길드=의뢰/퀘스트 등). ③맵 구조 = **기존 모험맵 확장** (`adventure_metadata.json`의 `locations`에 도시/시설 노드 추가, 11_01 시스템 재사용).

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 기존 마을 시드맵에 소도시 1개·대도시 1개가 추가로 연결되는가? | Y | |
| 1.2 | 도시·시설이 `LocationDef`(11_01)에 `city`/`facility_type` 필드로 확장 정의되는가? | Y | |
| 1.3 | 여관에서 골드 소비 + 에너지 회복이 동작하는가? | Y | |
| 1.4 | 상점(도시 전용 카탈로그)이 기존 `/shop` 구매와 연동되는가? | Y | |
| 1.5 | 길드에서 퀘스트 수령·진행·완료가 추적되는가? | Y | |
| 1.6 | 모험 UI에서 도시·시설 진입/이동이 가능한가? | Y | |
| 2.1 | 시드 도시 콘텐츠(소도시/대도시 시설 구성)가 기본 제공되는가? | Y | |
| 2.2 | 전투 지역(고탑/숲)으로의 진입 루트가 도시를 경유해 완성되는가? | Y | |
| 2.3 | E2E로 도시 이동·여관·상점·길드 동작이 검증되는가? | Y | |

---

## 1. 배경 및 목적

- 11_01에서 모험 시스템의 뼈대(맵 이동 + 인카운터 + 보상 연동)가 완성됐으나, 시드 맵은 **마을 단위**다. 세계가 "마을 → 도시"로 확장됨에 따라 **도시 내부의 기능 시설**이 실제 게임 시스템과 연동되어야 세계관이 살아난다.
- 이번 작업의 목표:
  1. **도시 계층 추가**: 기존 마을(11_01)에 **소도시 1개 + 대도시 1개**를 연결해 "마을 → 소도시 → 대도시" 3단계 구성.
  2. **시설 기능 연동**: 여관(휴식/회복), 상점(구매), 길드(퀘스트) 등 도시 내 시설이 기존 게임 시스템(restEmily·buyObject·quest_metadata)과 연결.
  3. **전투 진입 루트 완성**: 대도시↔고탑/숲 연결로 12_02(전투 시스템)가 만든 전투 지역으로 자연스럽게 진입 가능.
  4. **시드 콘텐츠**: 소도시·대도시의 시설 구성을 기본 제공.

---

## 2. 현재 시스템 분석 (실측)

- **모험 시스템 (11_01, 작성 완료)**:
  - `data/metadata/adventure_metadata.json` — `world.locations`(지역 노드: id/name/description/region/connections/encounters) + `world.encounters`.
  - `src/lib/game/adventure-defs.ts` — LocationDef/EncounterDef/AdventureChoice/AdventureCheck/AdventureReward 타입.
  - `src/lib/game/adventure.ts` — `getAdventureState`/`moveTo`/`resolveEncounter`(+ActiveSlot 래퍼).
  - `src/lib/metadata.ts` — `METADATA_CATEGORIES`에 `"adventure"` 추가, `getAdventureWorld`/`getLocation`/`getEncounter` 접근자.
  - `src/app/(game)/adventure/page.tsx` + `src/components/adventure-view.tsx` — 맵 이동/인카운터 UI.
  - `src/app/actions.ts` — `moveTo`/`resolveEncounter` 서버 액션.
- **재사용 자산**:
  - `restEmily`(actions.ts:212-227): 에너지 +25/호감도 +1 회복 패턴 — **여관 로직 재사용**.
  - `buyObject`(actions.ts:231-269): 카탈로그 검증→재화 차감→inventory insert — **도시 상점 연동**.
  - `quest_metadata.json`(현재 **게임 미연동**): Main/Side/Daily 퀘스트 정의 존재 — **길드 연동의 대상**. step type(Dialogue/Collection/Delivery/Exploration/Puzzle/Combat)이 11_01 인카운터와 자연스럽게 이어질 수 있음.
  - `getSpace`/하우징, `logAction`/`checkBadges`, `autoSave`, `refreshPendingEventsForActiveSlot`.
- **시드 맵 현황 (11_01)**: home, village_square(마을 광장), library(마을 도서관), forest_edge(입구의 숲), old_tower_entrance(고탑 입구). 인카운터 4종(ENC_WOLF_01/ENC_LIB_01/ENC_TOWER_01/ENC_TRAVEL_01).
- **UI 프리미티브**: card/badge/button/progress/select 등. toast(sonner) + router.refresh() 패턴.

---

## 3. 구현 상세

### 3.1 메타데이터 확장 — `data/metadata/adventure_metadata.json` (수정)

`LocationDef`에 도시/시설 필드 추가, 시드 맵 확장:

```jsonc
{
  "world": {
    "locations": [
      // (11_01 기존 5지역 유지)
      {
        "id": "small_town",               // 신규: 소도시
        "name": "호숫가 마을",
        "description": "호수를 끼고 있는 작은 도시.",
        "region": "town",
        "city": true,                     // 신규 필드
        "facilities": ["INN_SMALL", "SHOP_SMALL", "GUILD_SMALL"],   // 신규 필드
        "connections": ["village_square", "capital_city", "forest_edge"],
        "encounters": []
      },
      {
        "id": "capital_city",             // 신규: 대도시
        "name": "왕도 세렌디아",
        "description": "왕국의 중심지. 화려한 대도시.",
        "region": "city",
        "city": true,
        "facilities": ["INN_CITY", "SHOP_CITY", "GUILD_CITY", "GRAND_LIBRARY"],
        "connections": ["small_town", "old_tower_entrance"],
        "encounters": ["ENC_CITY_01"]
      }
    ]
  }
}
```

- **`LocationDef` 확장** (adventure-defs.ts):
  - `city?: boolean` — 도시 여부.
  - `facilities?: string[]` — 시설 id 배열(빈 배열/미정의 허용).
  - 기존 필드(`id/name/description/region/connections/encounters`)는 그대로.
- **시설 정의 구조**: 별도 `world.facilities` 배열 신설(권장):
  ```jsonc
  "facilities": [
    {
      "facility_id": "INN_SMALL",
      "name": "호숫가 여관",
      "type": "inn",                       // inn | shop | guild | library | ...
      "location_id": "small_town",
      "price_gold": 50,                    // inn: 회복 비용
      "energy_recovery": 30,               // inn: 회복량
      "shop_category": "town_shop"         // shop: 카탈로그 카테고리 id
    }
  ]
  ```
  - `FacilityDef { facility_id: string; name: string; type: string; location_id: string; price_gold?: number; energy_recovery?: number; shop_category?: string; description?: string }`
  - **유형 확장성**: 1차는 `inn/shop/guild/library` 4종. 이후(여관 업그레이드, 경매장 등)는 `type` 추가로 확장.

### 3.2 타입/로더 확장 — `src/lib/game/adventure-defs.ts` + `src/lib/metadata.ts`

- `adventure-defs.ts`:
  - `LocationDef`에 `city?`/`facilities?` 추가.
  - `FacilityDef` 타입 + `ADVENTURE_FACILITY_TYPES` 상수(`["inn","shop","guild","library"]`).
  - `AdventureWorld`에 `facilities?: FacilityDef[]` 추가.
- `metadata.ts`:
  - `getFacility(facilityId)` 접근자 추가 (cached() 패턴).
  - `getFacilitiesByLocation(locationId)` — 특정 지역의 시설 목록.
  - (카테고리는 11_01에서 이미 `"adventure"` 추가됨 — 추가 불필요)

### 3.3 여관 기능 — `restAtInn` 액션 (신규)

- `src/app/actions.ts`에 `restAtInn(facilityId)` 서버 액션 추가:
  1. `getFacility(facilityId)` + `type === "inn"` 확인.
  2. 현재 위치(`getAdventureState().currentLocation`) === `facility.location_id` 검증.
  3. `user.gold >= price_gold` 확인 → 차감.
  4. `emily.energy + energy_recovery`를 `clamp(0,100)`으로 갱신 (restEmily 패턴 재사용).
  5. `logAction("inn_rested", {...})` → `checkBadges` → `autoSave` → `refreshPendingEventsForActiveSlot`.
  6. `ActionResponse` 반환 (`ok/message/newBadges/pendingEventId`).

### 3.4 상점 연동 — 도시 전용 카탈로그

- **방식**: 기존 `/shop`(shop-catalog)을 그대로 사용하되, 도시/시설 진입 시 **카테고리 필터**를 적용하는 옵션.
  - 1안(최소): 도시 상점 시설 버튼이 `/shop?category=<shop_category>` 링크로 이동 (기존 buyObject 무변경).
  - 2안(확장): `adventure-view`의 시설 패널 안에 상점 목록을 인라인 렌더 + `buyObject` 호출.
- **권장**: 1안(링크)으로 1차 구현하고, 상점 시설의 `shop_category`를 `data/metadata/object_metadata.json`의 실제 카테고리 id와 매칭해 **도시 전용 상품군** 노출.

### 3.5 길드 연동 — 퀘스트 (quest_metadata.json)

- `quest_metadata.json`은 데이터만 있고 **게임 미연동** 상태. 1차 범위에서 길드는:
  - **의뢰 목록 표시**: `getQuests()`(metadata.ts에 접근자 추가)로 퀘스트 목록 노출.
  - **수령/진행**: `activeQuests` 상태를 `user_state` JSON 컬럼(또는 adventure_state)에 저장.
  - **완료 추적**: `quest_metadata.json`의 `steps`와 11_01 인카운터를 매핑해 완료 판정(예: 길드 의뢰 퀘스트의 특정 지역 인카운터 클리어 시 진행).
  - **보상**: `quest_metadata.json`의 `rewards`(gold/ether/items)를 `buyObject`와 동일한 보상 파이프라인으로 지급.
- **유의**: 퀘스트 전용 마이그레이션(active_quests 컬럼 등)은 후속 계획서로 유보 가능. 1차는 **"길드에서 의뢰 목록 확인 + 일부 퀘스트는 인카운터 클리어로 완료"** 수준의 최소 연동을 목표로 하되, 계획서에서는 full 파이프라인 설계를 문서화한다.

### 3.6 도시 UI — `src/components/adventure-view.tsx` (수정)

- 현재 지역이 `city`인 경우 **시설 패널** 추가 렌더:
  - **여관**: "휴식하기 (+30 에너지, 50 골드)" 버튼 → `restAtInn` 호출 → toast + router.refresh().
  - **상점**: `/shop?category=<id>` 이동 링크.
  - **길드**: 의뢰 목록 표시 + 수령/완료 버튼.
  - **대도서관**: 지식/지혜 성장 인카운터 노드(11_01 인카운터 재사용, ENC_CITY_01 등).
- 지역 카드에 `city` 배지 + `facilities` 아이콘/버튼 렌더.

### 3.7 시드 콘텐츠

- **소도시(호숫가 마을)**: `INN_SMALL`(50골드/30에너지), `SHOP_SMALL`(town_shop), `GUILD_SMALL`.
- **대도시(왕도 세렌디아)**: `INN_CITY`(100골드/50에너지), `SHOP_CITY`(city_shop), `GUILD_CITY`, `GRAND_LIBRARY`.
- **인카운터**: `ENC_CITY_01`(왕도 수상한 상인 — 판정형, 보상 gold/ether) 추가. 길드 의뢰용 연계 인카운터는 quest 진행과 매핑.

### 3.8 문서 갱신

- `plans/2026/08/_index.md`에 `12_01_emily-adventure-city` 행 추가(상태 Todo).

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | `adventure_metadata.json`: 소도시/대도시 locations + facilities + ENC_CITY_01 | - |
| 2 | `adventure-defs.ts`: LocationDef(city/facilities) + FacilityDef + 상수 | 1 |
| 3 | `metadata.ts`: getFacility/getFacilitiesByLocation | 2 |
| 4 | `restAtInn` 액션 + `logAction("inn_rested")` | 3 |
| 5 | 상점 연동(/shop 카테고리 링크) | 3 |
| 6 | 길드(퀘스트) 최소 연동 — getQuests 접근자 + 수령/완료 | 3 |
| 7 | adventure-view 시설 패널 + city 배지 | 4,5,6 |
| 8 | E2E (tests/adventure-city.spec.ts) | 7 |
| 9 | 계획서/인덱스 + 전체 회귀 | 8 |

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `data/metadata/adventure_metadata.json` | TO_MODIFY | 도시/시설 시드 콘텐츠 |
| `src/lib/game/adventure-defs.ts` | TO_MODIFY | LocationDef/FacilityDef 확장 |
| `src/lib/metadata.ts` | TO_MODIFY | 시설 접근자 추가 |
| `src/app/actions.ts` | TO_MODIFY | restAtInn + 길드 액션 |
| `src/components/adventure-view.tsx` | TO_MODIFY | 시설 패널 |
| `src/components/dashboard-view.tsx` | TO_MODIFY | inn_rested 라벨(선택) |
| `tests/adventure-city.spec.ts` | CREATE | E2E |
| `plans/2026/08/_index.md` | TO_MODIFY | 인덱스 행 추가 |

**무변경**: `adventure.ts` 이동/판정 로직(11_01 그대로 재사용), `buyObject`, `restEmily`, `copySlotData`/`autoSave`, `script.ts`/`event-defs.ts`.

## 6. 테스트/검증 계획

- **신규 `tests/adventure-city.spec.ts`**:
  - 소도시·대도시 이동 성공(연결 검증).
  - 여관: 골드 부족 시 에러 / 보유 시 에너지 회복 확인(getActiveUserRow/getDbClient).
  - 상점: `/shop?category=<id>` 진입 시 도시 카탈로그 노출.
  - 길드: 의뢰 목록 표시 + 인카운터 클리어로 완료 추적.
  - E2E는 11_01 `tests/adventure.spec.ts` 패턴(backupMetadata/restoreMetadata + db-state 헬퍼) 재사용.
- **회귀**: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npx playwright test --workers=1` 전체.

## 7. 리스크 및 제약

- **시설 id 참조 무결성**: `facilities`가 존재하지 않는 시설 id를 참조하면 패널이 깨짐 → `validateMetadataStructure("adventure")`에 시설 참조 검증 추가.
- **상점 카탈로그**: `shop_category`가 `object_metadata.json`의 실제 카테고리와 불일치하면 상품이 안 보임 → 시드 검증으로 카테고리 존재 확인.
- **퀘스트 연동 범위**: quest_metadata.json은 게임 미연동 → 1차는 최소 연동(의뢰 목록+인카운터 클리어 완료), full 파이프라인은 후속 유보. 계획서에는 full 설계 문서화.
- **자동저장**: 여관/길드 액션 성공 시 `autoSave()` 반드시 호출.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-12 |
| 작업자 | opencode |
| 수행 명령어 | (수행 후 기록) |
| 산출물 경로 | (수행 후 기록) |
| 핵심 수치 | (수행 후 기록 — 도시 E2E 건수, 전체 회귀 결과 등) |
