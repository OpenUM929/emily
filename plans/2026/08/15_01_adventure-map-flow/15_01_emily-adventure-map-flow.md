# 계획서 — 관리자 지도 흐름도 + 사냥터 활동 시간 미리보기 + 다중 맵 관리

> 상태: 진행 중 | 작성일: 2026-08-14
> 작업 유형: B (관리자 UI 개선)
> 선행: `C:\dev\emily\plans\2026\08\14_01_adventure-admin\14_01_emily-adventure-admin.md` (완료)

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-14 | 전체 | 최초 작성 |
| 2026-08-19 | 요구사항/구현 상세/실행 로그 | 다중 맵 그룹 관리(맵 생성/이름변경/삭제) + 맵 전환 기능 추가, 데이터 구조 `maps[]` 확장 반영 |

---

## 요구사항 원자화

> 사용자 원문: ①관리자모드의 지도에서 **어디를 통해서 어느 곳을 갈 수 있는지를 흐름도 형태로 직관적으로 볼 수 있어야** 함. ②사냥터의 **활동 시간 정보가 없음** — 스탯·레벨에 따라 빠르게 할 수 있는 메리트를 요구했는데 적용되지 않음. ③이런 지도들을 **그룹 관리해서 또다른 새로운 지도도 만들 수 있어야** 함.

> 사용자 확정(질문 답변):
> - ② 원인은 **게임 사냥터 활동이 서버에서 즉시 처리**되어 예상시간은 표시만 되고 실제 대기 시간이 없기 때문 → **관리자 미리보기 표시만** 요구(게임 실행은 현재처럼 즉시 처리 유지).
> - ① 흐름도 형태: **옵션 A (전체 그래프)** — 모든 지역을 노드로, 연결을 화살표로 표시. 노드 클릭 시 편집 대상 선택. 사냥터/던전/숨겨진 던전 구분 표시.
> - ③ 다중 맵: **플레이어가 맵을 전환해 선택** + **어드민에서 맵 목록(생성/이름변경/삭제)과 개별 맵 편집** 제공.

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 관리자 지도 화면에서 지역 간 연결 관계를 그래프(노드+엣지)로 직관적으로 볼 수 있는가? | Y | Y — 시작 지점(home) 루트 BFS 계층 배치 + SVG 엣지 |
| 1.2 | 그래프에서 노드를 클릭하면 해당 지역이 편집 대상으로 선택되는가? | Y | Y — 노드 클릭 시 `setSelectedIdx` |
| 1.3 | 사냥터/던전/숨겨진 던전이 시각적으로 구분 표시되는가? | Y | Y — 배지/점선 표시 |
| 2.1 | 사냥터 편집 시 활동 시간(1턴/총 시간) 정보가 표시되는가? | Y |  |
| 2.2 | 스탯·레벨·스킬에 따른 단축 효과(메리트)가 미리보기로 계산·표시되는가? | Y |  |
| 3.1 | 어드민에서 맵을 생성/이름변경/삭제할 수 있는가? | Y | Y — 맵 목록 패널(새 맵/인라인 이름/id 편집/삭제, 최소 1개 유지) |
| 3.2 | 플레이어가 모험 화면에서 맵을 전환할 수 있는가? | Y | Y — 맵 전환 Select + `switchMap` 액션 |
| 3.3 | 맵별 지역·설정이 게임 로직에서 분리되어 적용되는가? | Y | Y — `currentMap` 기준 조회, `ground_state` 플랫 구조 |

---

## 1. 배경 및 목적

- 14_01(관리자 지도 편집)까지 `/admin/adventure` `AdventureEditor`는 **지역 목록(텍스트) + 연결 다중체크**로만 연결 관계를 편집·확인한다. 지역이 많아지면 어느 지역에서 어디로 갈 수 있는지 **한눈에 파악이 어렵다**.
- 사냥터의 **활동 시간 정보**는 14_01에서 `ground.progress`(`base_seconds_per_turn`/`stat_weights`/`level_weight`/`skill_ids`/`skill_bonus`) 설정과 예상 소요시간 공식(3.1-1)을 게임 화면(`adventure-view.tsx`)에만 적용했다. **관리자 편집 화면에는 미리보기가 없어** 설정값이 실제로 어떤 시간/단축 효과를 만드는지 확인할 수 없다.
- 이번 작업의 목표:
  1. **지도 흐름도(전체 그래프)** — 관리자 지도 화면에 모든 지역을 노드로, 연결(connections)을 양방향 화살표 엣지로 그려 '어디를 통해서 어느 곳을 갈 수 있는지'를 직관적으로 표시. 노드 클릭 시 편집 대상 선택. 사냥터/던전/숨겨진 던전 배지 구분.
  2. **사냥터 활동 시간 미리보기** — `progress` 설정 아래에 1턴/총 예상 시간과 스탯·레벨·스킬별 단축 요인을 실시간 미리보기로 표시(게임 공식과 동일). 사용자 확정에 따라 **게임 실행 로직은 무변경**(표시 전용).
  3. **다중 맵 그룹 관리** — 어드민에서 맵을 생성/이름변경/삭제하고 각 맵을 독립적으로 편집하며, 플레이어는 모험 화면에서 맵을 전환해 탐험할 수 있도록 `adventure_metadata.json`을 `maps[]` 구조로 확장. 게임 로직(이동/활동/이벤트)은 `AdventureState.currentMap` 기준으로 조회.

---

## 2. 현재 시스템 분석 (실측)

- **관리자 지도 편집기** (`src/components/adventure-editor.tsx`):
  - 레이아웃: `lg:grid-cols-[280px_1fr]` — 좌측 지역 목록(Card), 우측 선택 지역 폼. (다중 맵 반영 후: 좌측 맵 목록 Card + 우측에 흐름도/지역 목록/편집 폼.)
  - 지역 목록: `currentLocations.map` 텍스트 행(`loc.name`/`loc.id` + `사냥터` Badge + 삭제 버튼), 클릭 시 `setSelectedIdx(idx)`.
  - 연결 편집: 우측 "연결 지역 (connections)"에서 `Checkbox` 다중 선택(`toggleConnection`) — 그래프 표시 없음.
  - 사냥터(ground): `ground` 토글 → 액션(채집/사냥/탐험)별 피로도·드롭테이블·조우확률, 백과사전, 숨겨진 던전, **진행률 설정(progress)**(`base_seconds_per_turn`/`level_weight`/`skill_bonus`/`stat_weights` 7스탯/`skill_ids`) — **활동 시간 미리보기 없음**.
  - 데이터 로드: `loadMetadataJson("adventure"/"object"/"monster"/"skill")` `Promise.all` 병렬 로드 → 로컬 state 편집 → `saveMetadataJson("adventure")`.
- **지도 데이터** (`data/metadata/adventure_metadata.json`): 다중 맵 반영 후 `{ maps: [{ id:'main', name:'메인 월드', ground_settings, locations }] }`. `main` 맵에 locations 7개(`home`/`village_square`/`library`/`forest_edge`/`lake_front`/`old_tower_entrance`/`lake_cave`). 사냥터 4개에 `progress` 시드 존재(`base_seconds_per_turn:10`, `stat_weights:{wisdom:0.05,energy:0.03}`, `level_weight:0.02`, `skill_bonus:0.1`). 숨겨진 던전: `lake_front` → `lake_cave`(`hidden_dungeon`).
- **타입** (`src/lib/game/adventure-defs.ts`): `AdventureMapDef{id,name,ground_settings,locations}` / `AdventureMetadataFile{maps:AdventureMapDef[]}` / `AdventureState{currentMap,currentLocation,discoveredLocations,ground_state}` / `LocationDef{id,name,description?,region,connections:string[],ground?}` / `GroundDef{...progress?}` / `GroundProgressConfig`(43-54).
- **게임 공식** (`src/components/adventure-view.tsx:89-102`): `multiplier = 1 − Σ(stat_weight × stat/100) − level_weight × level − 보유영향스킬수 × skill_bonus`, `clamp(multiplier, 0.2, 1)`, `seconds_per_turn = base × multiplier`. 스킬 영향은 12_02 전까지 **0으로 평가**.
- **에밀리 기본 스탯** (`src/lib/game/adventure.ts:160-185 getEmilyState`): energy 85, affection 75, knowledge 45, wisdom 72, strength 20, ether_sensitivity 65, self_control 85, level 1.
- **관리자 탭**: `/admin` 7개(events/characters/metadata/adventure/monsters/skills/items). 지도 = `/admin/adventure`.
- **테스트**: `tests/adventure-ground.spec.ts`(게임 화면 E2E) — 관리자 화면 테스트 없음.

---

## 3. 구현 상세

### 3.1 지도 흐름도 (전체 그래프) — `adventure-editor.tsx`

- **위치**: 좌측 지역 목록 Card 하단에 "지도 흐름도" 섹션(또는 우측 상단에 Card) — **지역 목록 Card 안에 그래프 영역을 추가**해 목록↔그래프가 같은 공간에서 연동되도록 함.
- **레이아웃 계산**: 외부 라이브러리 없이 **수동 force-directed 레이아웃**(간단한 spring/repulsion) 또는 **계층형 배치**.
  - 실측 데이터(7개, tree-like) 기준 **결정적(deterministic) 계층 배치**가 안전: `home`을 루트로 BFS(연결 그래프)로 레벨 계산 → 레벨별 세로 배치, 형제 간 가로 배치. 사이클 방지를 위해 이미 방문한 노드는 다시 배치하지 않음.
  - 연결이 끊긴(도달 불가) 지역은 별도 행에 나란히 배치.
  - 순수 결정적 계산이라 **렌더마다 동일한 배치**가 보장됨(useMemo 캐시).
- **SVG 엣지**: 각 연결(무방향)을 화살표 선으로 표시. `marker-end`(또는 `marker-start`)로 방향 화살표. `connections`는 양쪽 모두에 정의될 수 있으므로 **무방향 한 쌍으로 중복 제거** 후 화살표 처리. 숨겨진 던전(`ground.hidden_dungeon`)은 **점선**으로 별도 표시.
- **노드**: 지역 이름(`loc.name`) + Badge(사냥터/던전(region=dungeon)/숨겨진 던전 대상). 클릭 시 `setSelectedIdx(idx)`. 선택된 노드는 `border-primary` 강조.
- **배치 좌표계**: 카드 내 고정 높이(예: 260~320px)의 상대 좌표로 노드를 `absolute` 배치하고, 엣지는 동일 좌표계의 SVG 오버레이로 그림.

### 3.2 사냥터 활동 시간 미리보기 — `adventure-editor.tsx`

- **위치**: "진행률 설정 (progress)" Card 하단에 "활동 시간 미리보기" 블록 추가. `progress`가 꺼져 있으면 힌트("진행률 설정을 켜면 예상 시간이 표시됩니다")만 표시.
- **공식 (게임과 동일)**: `adventure-view.tsx:89-102` 로직을 로컬 함수로 복제.
  ```
  multiplier = 1 − Σ(stat_weight × stat/100) − level_weight × level − 보유영향스킬수 × skill_bonus
  multiplier = clamp(multiplier, 0.2, 1)
  seconds_per_turn = base_seconds_per_turn × multiplier
  ```
- **입력값**: 에밀리 7스탯/레벨을 **관리자 화면에서 수정 가능한 샘플 입력**으로 제공(기본값: `getEmilyState` 기본 스탯 energy 85, affection 75, knowledge 45, wisdom 72, strength 20, ether_sensitivity 65, self_control 85, level 1). 샘플 입력 변경 시 미리보기 실시간 갱신.
- **출력**:
  - 요인별 단축 기여: 각 스탯 `stat_weight × stat/100`, `level_weight × level`, 스킬(12_02 전 0) 기여를 `%`로 표기.
  - 결과: `1턴 예상 X.X초` + `3/5/10턴 총 예상`.
  - 스킬 영향이 0으로 평가됨을 안내 문구로 명시(게임과 동일한 상태).
- **게임 로직 무변경**: `ground.ts`/`adventure-view.tsx` 서버 실행·애니메이션은 그대로 둠(사용자 확정).

### 3.3 다중 맵 그룹 관리

- **데이터 구조**: `AdventureMetadataFile = { maps: AdventureMapDef[] }`, `AdventureMapDef = { id, name, ground_settings, locations }`. `ground_state`는 **플랫 구조(지역 id 키) 유지** — 지역 id가 전역 고유하면 맵별 격리가 충분하고 기존 세이브와 호환된다(계획 단계의 맵별 네임스페이스 중첩 구조는 채택하지 않음).
- **호환 폴백**: `metadata.ts`의 `normalizeAdventureFile`이 구형 단일 맵 형식(최상위 `ground_settings`/`locations`)을 `{ maps:[{id:'main',name:'메인 월드',...}] }`로 감싸 메모리상 변환. 저장 시엔 항상 `maps` 형식.
- **맵 스코프 리더**: `getAdventureMaps()` / `getMap(mapId)` / `getMapLocations(mapId)` / `getMapGroundSettings(mapId)` / `getMapLocation(mapId, locationId)` 추가. 기존 `getLocations()/getGroundSettings()/getLocation()`은 `main` 맵 기준으로 동작 유지.
- **게임 로직**: `AdventureState.currentMap`으로 활성 맵을 추적. `parseAdventureState` 폴백(`maps[0]` 또는 `'main'`, currentLocation `home` 우선). `moveTo`/`getFatigue`/`startGroundAction`/`applyEventRewards`/`adventure/page.tsx`가 활성 맵의 locations/ground_settings를 사용.
- **맵 전환 액션**: `switchMap(mapId)` — `currentMap` 갱신 + `currentLocation`을 대상 맵 첫 지역으로 초기화, `discoveredLocations`는 대상 맵에 존재하는 지역만 유지, 빈 맵이면 `currentLocation=''` 처리.
- **어드민 UI**: 좌측 **맵 목록 패널**(새 맵 생성 자동 id `new_map_N` / 인라인 이름·id 편집 / 삭제(최소 1개 맵 유지)) + 우측에 선택 맵의 흐름도·지역 목록·지역 편집 폼. 모든 지역 편집 헬퍼가 현재 맵(`file.maps[selectedMapIdx].locations`) 기준.
- **모험 화면**: 상단 모험 카드에 **맵 전환 Select**(`maps.length > 1`일 때 표시). 변경 시 `switchMap` 호출 → `router.refresh()`.
- **검증**: `validateAdventureFile`이 `maps[]` 구조 검증(맵 id 중복/지역 id 중복 포함) + 구형 단일 맵 형식 허용.

### 3.4 부수 작업

- 노드 클릭·배지 등은 기존 `Badge`/`cn` 유틸 재사용. 새 의존성 추가 없음.

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | 계획서 작성 + 인덱스 갱신 | - |
| 2 | 지도 흐름도: 계층 배치 계산(BFS) + SVG 엣지 + 노드(클릭/배지/선택 강조) | - |
| 3 | 활동 시간 미리보기: 샘플 스탯 입력 + 공식 계산 + 요인별/총 시간 표기 | - |
| 4 | (다중 맵) 타입·데이터 모델 확장 + JSON 마이그레이션 | - |
| 5 | (다중 맵) metadata.ts 맵 스코프 리더 + 호환 폴백 | 4 |
| 6 | (다중 맵) 게임 로직 맵 스코프화 | 4,5 |
| 7 | (다중 맵) switchMap 액션 + validateAdventureFile 갱신 | 6 |
| 8 | (다중 맵) 모험 화면 맵 전환 UI | 7 |
| 9 | (다중 맵) 어드민 맵 목록 + 개별 맵 편집 | 4,5 |
| 10 | 계획서·E2E 갱신 + 회귀 검증 (tsc/lint/E2E 전체) | 2,3,8,9 |

---

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `src/components/adventure-editor.tsx` | TO_MODIFY | 지도 흐름도(그래프) + 활동 시간 미리보기 + 맵 목록/개별 맵 편집 |
| `src/components/adventure-map-flowchart.tsx` | TO_MODIFY | 공용 흐름도 컴포넌트(시작 지점 추가/하위 지역 추가/빈 배열 가드) |
| `src/components/adventure-map-mockup.tsx` | TO_MODIFY | 흐름도 목업을 maps 구조로 갱신 |
| `src/components/adventure-view.tsx` | TO_MODIFY | 맵 전환 Select 추가 |
| `src/app/(game)/adventure/page.tsx` | TO_MODIFY | 맵 목록/currentMap 전달 |
| `src/lib/game/adventure-defs.ts` | TO_MODIFY | `AdventureMapDef`, `AdventureMetadataFile{maps}`, `currentMap` |
| `src/lib/metadata.ts` | TO_MODIFY | 맵 스코프 리더 + 구형 형식 호환 폴백 |
| `src/lib/game/adventure.ts`, `ground.ts`, `events.ts` | TO_MODIFY | 활성 맵 기준 조회 |
| `src/app/actions.ts` | TO_MODIFY | `switchMap` + `validateAdventureFile` maps 검증 |
| `data/metadata/adventure_metadata.json` | TO_MODIFY | `{ maps:[{id:'main',...}] }` 마이그레이션 |
| `tests/adventure-ground.spec.ts` | TO_MODIFY | maps 구조 기준 + 맵 전환 시나리오 추가 |
| `plans/2026/08/_index.md` | TO_MODIFY | `15_01_emily-adventure-map-flow` 행 추가 |

**무변경**: `ground.ts`/`adventure-view.tsx`의 게임 실행 공식(표시 전용 미리보기), 기타 관리자 페이지.

---

## 6. 테스트/검증 계획

- **수동 검증** (`/admin/adventure`):
  - 지역 목록 + 그래프가 동시 표시되고, 그래프 노드 클릭 시 우측 폼이 해당 지역으로 전환.
  - 사냥터 4개 + 일반 지역(home/village_square/library) + 숨겨진 던전(lake_cave)이 배지로 구분됨.
  - 연결(connections) 추가/삭제 시 그래프 엣지가 실시간 반영.
  - `progress` 값 변경·샘플 스탯 입력 시 미리보기(1턴/총 시간) 실시간 갱신.
  - 맵 목록에서 새 맵 생성 → 이름/id 편집 → 저장 시 `adventure_metadata.json`의 `maps`가 2개가 됨. 삭제 시 최소 1개 맵 유지.
  - 모험 화면에서 맵 전환 Select로 맵 변경 시 해당 맵의 현재 위치/연결이 표시되고, `currentLocation`이 대상 맵 첫 지역으로 초기화됨.
- **회귀**: `npx tsc --noEmit`, `npm run lint`(선존 오류만 허용), `npm run build`.
- **E2E**: `tests/adventure-ground.spec.ts`(게임 화면) — 단일 맵 `main` 기준 동작 유지 + **맵 전환 시나리오 테스트 추가**(어드민에서 새 맵 생성 → 저장 → 모험 화면에서 전환 → currentLocation 초기화 확인). 검증 과정에서 사용한 임시 테스트 `zz-map-switch.spec.ts`/`zz-editor-hierarchy.spec.ts`/`zz-mockup-hierarchy.spec.ts`는 검증 완료 후 삭제(관리자 흐름도 동작은 adventure-ground의 맵 전환 테스트로 회귀 커버).

---

## 7. 리스크 및 제약

- **그래프 레이아웃 복잡도**: 지역 수가 많아지면 계층 배치에 겹침 가능 → 높이를 넉넉히 잡고, 도달 불가 지역은 별도 영역 처리로 완화. tree-like 실데이터(7개) 기준으로는 안정적.
- **양방향 엣지 중복**: `connections`가 양쪽 정의될 수 있으므로 무방향 한 쌍으로 통합해 화살표 중복 방지.
- **관리자 화면 표시 전용**: 게임 실행 시간은 현재처럼 즉시 처리(서버 딜레이 없음) — 미리보기는 어디까지나 설정값의 효과를 보여주는 참고용임을 UI에 명확히 안내.
- **공식 동기화**: 미리보기 공식은 게임(`adventure-view.tsx`)과 동일해야 하므로, 향후 공식 변경 시 두 곳을 함께 갱신해야 함(주석으로 명시).

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-14 ~ 2026-08-19 |
| 작업자 | opencode |
| 수행 명령어 | `npx tsc --noEmit`, `npm run lint`, `npx playwright test ...` |
| 산출물 경로 | `src/components/adventure-map-flowchart.tsx`, `src/components/adventure-editor.tsx`, `src/lib/game/adventure-defs.ts`, `src/lib/metadata.ts`, `src/lib/game/adventure.ts`, `src/lib/game/ground.ts`, `src/lib/game/events.ts`, `src/app/actions.ts`, `src/app/(game)/adventure/page.tsx`, `src/components/adventure-view.tsx`, `data/metadata/adventure_metadata.json` |
| 핵심 수치 | 흐름도(계층 배치 + SVG 엣지 + 노드 삭제/자식 추가) 구현, `maps` 1개('main') 마이그레이션, 맵 전환 액션·UI·어드민 맵 목록 완료, **활동 시간 미리보기 완료**. E2E: `zz-map-switch` 1 passed, `zz-editor-hierarchy`/`zz-mockup-hierarchy` 통과(검증 후 삭제), `adventure-ground.spec.ts` 맵 전환 시나리오 포함 전체 회귀 확인. |

### 2026-08-19 작업 기록 (다중 맵 관리)

1. **타입·데이터 모델** (`adventure-defs.ts`): `AdventureMapDef` 추가, `AdventureMetadataFile={maps}` 재정의, `AdventureState.currentMap` 추가, `DEFAULT_ADVENTURE_STATE.currentMap='main'`. node 스크립트로 `adventure_metadata.json`을 `{maps:[{id:'main',name:'메인 월드',...}]}`로 마이그레이션(지역 7개).
2. **맵 스코프 리더** (`metadata.ts`): `normalizeAdventureFile`/`getAdventureMaps`/`getMap`/`getMapLocations`/`getMapGroundSettings`/`getMapLocation` 추가, 기존 리더는 `main` 맵 기준 유지. 구형 형식 폴백 검증.
3. **게임 로직 맵 스코프화** (`adventure.ts`/`ground.ts`/`events.ts`/`page.tsx`): `parseAdventureState` currentMap/currentLocation 폴백, `moveTo`/`getFatigue`/`startGroundAction`/`applyEventRewards`를 활성 맵 기준으로 변경. `ground_state`는 플랫 유지.
4. **switchMap + 검증** (`actions.ts`): `switchMap(mapId)` 액션 추가(currentMap 갱신 + 첫 지역 초기화 + discovered 필터). `validateAdventureFile`을 `maps[]` 검증으로 리팩터링(구형 단일 맵 형식 허용, 맵/지역 id 중복 검증).
5. **모험 화면 맵 전환 UI** (`adventure-view.tsx`): 맵 전환 Select(`maps.length>1` 표시) + `handleSwitchMap`.
6. **어드민 맵 목록 + 개별 편집** (`adventure-editor.tsx`): `{maps}` 상태 + `selectedMapIdx`, 새 맵/이름·id 인라인 편집/삭제(최소 1개 유지), 모든 지역 편집 헬퍼를 현재 맵 기준으로. `adventure-map-flowchart.tsx` 빈 배열 크래시 가드, `adventure-map-mockup.tsx` maps 구조 갱신.
7. **E2E 검증**: `zz-map-switch.spec.ts`(새 맵 생성→이름변경→저장→모험 화면 전환) 1 passed. `zz-editor-hierarchy.spec.ts`/`zz-mockup-hierarchy.spec.ts` maps 형식에서 통과 확인.
8. **활동 시간 미리보기** (`adventure-editor.tsx`): progress Card 하단에 "활동 시간 미리보기" 블록 추가. progress 꺼짐 시 힌트만, 켜짐 시 샘플 스탯(기본값 `getEmilyState`: energy 85/affection 75/knowledge 45/wisdom 72/strength 20/ether_sensitivity 65/self_control 85/level 1) 입력과 요인별 단축 기여 %·1턴/3/5/10턴 예상 시간 실시간 표시. 공식은 게임 `adventure-view.tsx` `secondsPerTurn`과 동일(스킬 0 평가, 12_02 전). `timePreview` useMemo는 `selected` 선언 뒤에 배치(선언 순서 오류 해결). 브라우저 검증: forest_edge 지혜 3.6%/체력 2.5%/레벨 2.0% 기여, 1턴 9.2초, 레벨 1→10 변경 시 9.2→7.4초 실시간 갱신, 진행률 끄면 힌트 표시. 게임 로직(`ground.ts`/`adventure-view.tsx`) 무변경.