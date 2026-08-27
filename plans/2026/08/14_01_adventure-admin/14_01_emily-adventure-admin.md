# 계획서 — 모험/사냥터 관리자 편집 (지도 · 몬스터 · 스킬 · 아이템)

> 상태: 완료 | 작성일: 2026-08-13
> 작업 유형: B (관리자 UI + 데이터 모델 + 메타데이터 검증)
> 선행: `C:\dev\emily\plans\2026\08\13_01_emily-adventure-ground\13_01_emily-adventure-ground.md`, `C:\dev\emily\plans\2026\08\12_02_emily-adventure-battle\12_02_emily-adventure-battle.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-13 | 전체 | 최초 작성 |
| 2026-08-13 | 1,3.1-1,3.7,4,5,6,7 | 추가 요구(진행 게이지/버튼 UX) 원자화·통합 — 활동 버튼 '시작', 게이지(100%=요청턴), 예상 소요시간 공식, 실행 중 전체 비활성, 피로도 부족 비활성, 횟수 제한. 구현 순서를 8단계로 재편 |
| 2026-08-13 | 전체 | 전 작업 완료 — 실행 로그 기재, 원자화 답 확정, 상태 완료 |

---

## 요구사항 원자화

> 사용자 원문: ①관리자 설정에 지도를 만드는 항목 필요. ②지도마다 채집·사냥 등의 활동 가능 여부와 채집 아이템 종류(백과사전), 출연 몬스터와 기본 조우 확률 정보를 입력 가능해야 함. ③몬스터를 관리할 수 있는 페이지 필요 — 기본 스탯/레벨/스킬/주는 아이템 정보와 확률 입력 가능해야 함. ④스킬을 관리하는 창 필요 — 스킬 레벨체계와 효과(공격/보조/회복/저주) 선정 가능해야 함. ⑤몬스터·아이템 등을 관리하는 페이지 필요 — 지도는 몬스터·아이템과, 몬스터는 아이템·스킬과 연동되어야 함.
>
> 사용자 확정(질문 답변): ①게임플레이 연동(몬스터 드롭/스킬 실행)은 **이번 작업 범위 외** — 관리 편집 + 데이터 모델 + 검증만 구축하고, 실제 전투/스킬 실행은 12_02 전투 계획서에서 구현. ②몬스터는 **별도 `monster_metadata.json` 분리**(adventure 파일의 `encounters[]` 이주). ③관리자 진입 **탭 4개를 기존 탭에 추가**(총 7개 탭).

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 관리자 설정에 지도(지역)를 만드는 항목이 존재하는가? | Y | Y — `/admin/adventure` AdventureEditor: 지역 CRUD + 연결 다중체크 + 사냥터(ground) 토글 |
| 1.2 | 지도마다 활동(채집/사냥/탐험) 가능 여부와 채집 아이템(백과사전), 출연 몬스터·기본 조우 확률을 입력할 수 있는가? | Y | Y — 활동 3종별 드롭테이블(아이템/몬스터 참조 피커)·조우확률·피로도, 백과사전 항목(type/ref/reveal), 숨겨진 던전 편집 |
| 2.1 | 몬스터 관리 페이지에서 기본 스탯·레벨·스킬·주는 아이템과 확률을 입력할 수 있는가? | Y | Y — `/admin/monsters` MonsterEditor: 스탯 5종(hp/attack/defense/magic/speed)·레벨·보유 스킬 체크박스·rewards(exp/gold)+drops(item+weight+min/max) |
| 2.2 | 스킬 관리 창에서 스킬 레벨체계와 효과(공격/보조/회복/저주)를 선정할 수 있는가? | Y | Y — `/admin/skills` SkillEditor: type(attack/heal/buff/debuff)·target·max_level·base_damage/heal(rank 배열)·effects(stat+value+unit+duration)·stat_scaling |
| 2.3 | 몬스터·아이템 관리 페이지가 존재하고, 지도↔몬스터↔아이템↔스킬 참조가 연동되는가? | Y | Y — `/admin/items` ItemEditor 카테고리별 오브젝트 CRUD. 지도 드롭테이블↔object, 지도 bestiary↔monster, 몬스터 skills↔skill, drops.item↔object 참조 피커 제공 |
| 2.4 | 메타데이터 저장 시 참조 무결성(아이템/스킬/몬스터 id)이 검증되는가? | Y | Y — validateAdventureFile: drop_table.item→object 카탈로그·bestiary→monster 존재 검증, validateMonsterFile: drops.item→object 검증, validateSkillFile: max_level/rank 배열 길이 일치 |
| 3.1 | 활동 버튼 명칭에 '시작'이 붙는가? (채집 시작/사냥 시작/탐험 시작) | Y | Y — ACTION_LABELS 변경, 임시 Playwright로 버튼명 검증 |
| 3.2 | 활동 실행 시 하단에 진행률 게이지와 %가 표시되는가? | Y | Y — running 상태 + requestAnimationFrame 0→100% 애니메이션, 서버 응답 시 실제 턴수/요청턴수×100 확정 |
| 3.3 | 지도에서 진행률에 영향을 주는 스탯/레벨/스킬을 선정할 수 있고, 100%(요청 턴 완료)까지 예상 소요시간 공식이 존재해 버튼에 표시되는가? | Y | Y — ground.progress(progress 설정 편집): base_seconds_per_turn/stat_weights(7스탯)/level_weight/skill_ids/skill_bonus. 공식 multiplier=1−Σ(stat_weight×stat/100)−level_weight×level−보유스킬수×skill_bonus, clamp 0.2~1. 버튼에 '1턴 예상 X초 · 총 Y초' 표시(임시 테스트 검증) |
| 3.4 | 실행 중(게이지 미완) 모든 이동·활동 버튼이 비활성화되는가? | Y | Y — disabled={pending‖running} 이동·활동·횟수·자동배틀 전부, 서버 액션 지연 주입 Playwright로 검증 |
| 3.5 | 피로도가 부족하면 해당 사냥터 활동 버튼이 비활성화되는가? | Y | Y — 피로도 < effectiveCost(최소1,round(cost×(1−이해도/100×0.5)))면 disabled+'피로도 부족' 라벨, E2E 5번째 테스트로 검증 |
| 3.6 | 횟수(턴) 선정이 최저 피로도 소모 활동을 기준으로 제한되는가? | Y | Y — minCost 기준 maxTurns=floor(fatigue/minCost)로 옵션 필터, '피로도 소진까지' 상시 유지, E2E 5번째 테스트로 검증 |

---

## 1. 배경 및 목적

- 13_01(사냥터)까지 지도/몬스터 데이터는 `adventure_metadata.json` 한 파일에 인라인으로 존재하고, 몬스터(`encounters[]`)는 `hp/attack/defense + exp/gold` 범위만 가진 **평면 구조**다. **레벨·스킬·드롭 테이블이 없어** 사용자가 원하는 "몬스터가 주는 아이템과 확률", "몬스터가 쓰는 스킬" 데이터를 담을 자리가 없다.
- 사용자는 관리자 화면에서 **지도 → 몬스터 → 아이템 → 스킬이 서로 연동된 데이터**를 손으로 관리하길 원한다. 현재는 원본 JSON 편집(메타데이터 편집기)으로만 가능해 위험하고, 12_02(전투)가 완성되면 몬스터/스킬 데이터가 실제 게임플레이를 좌우하게 된다.
- 이번 작업의 목표:
  1. **지도 편집** `/admin/adventure` — 지역 CRUD + 연결 + 사냥터(ground) 활동·드롭테이블·조우확률·백과사전·숨겨진 던전.
  2. **몬스터 편집** `/admin/monsters` — 스탯/레벨/스킬/드롭(확률).
  3. **스킬 편집** `/admin/skills` — 레벨체계(rank 1~max)와 효과 유형(공격/회복/버프/디버프).
  4. **아이템 편집** `/admin/items` — `object_metadata.json` 카테고리별 오브젝트 CRUD.
  5. **데이터 모델 정비** — 몬스터를 `monster_metadata.json`으로 분리(13_01 `encounters[]` 이주), 스킬은 `skill_metadata.json` 신규. **게임플레이 실행 로직은 무변경**(12_02에서 소비 예정).
  6. **사냥터 활동 UX 개선** — 활동 버튼 '시작' 명칭, 진행률 게이지(클라이언트 애니메이션), 지도별 진행률 영향 스탯/레벨/스킬 설정과 예상 소요시간 공식, 실행 중 버튼 전체 비활성, 피로도 부족 시 활동 버튼 비활성, 횟수 선정을 최저 피로도 소모 기준으로 제한.

---

## 2. 현재 시스템 분석 (실측)

- **지도/사냥터 (13_01, 완료)**: `adventure_metadata.json` — `ground_settings` + `locations[]`(각각 `ground.actions[collect|hunt|explore]`, `drop_table`, `encounter_rate`, `bestiary`, `hidden_dungeon`) + `encounters[]`(평면 몬스터).
  - `LocationDef`(adventure-defs.ts:57-64) / `GroundDef`(43-54) / `GroundDropEntry`(11-20) / `EncounterDef`(67-78).
  - `getGroundSettings/getLocations/getEncounters`(metadata.ts:248-266). `ground.ts`의 `runBattle`(116-138)이 `getEncounter`로 몬스터를 읽어 단순 자동배틀(HP 교환) + `grantRewards`(exp/gold) 처리.
- **타입/접근자**: `adventure-defs.ts`(서버·클라 공용, fs 비의존) — `AdventureMetadataFile`(80-91)에 `encounters: EncounterDef[]`.
- **메타데이터 파이프라인**: `METADATA_CATEGORIES`(metadata.ts:23-42) 화이트리스트 + `readMetadata/writeMetadata`(54-63) + mtime 캐시(136-154). `actions.ts`의 `loadMetadataJson/saveMetadataJson`(637-660)이 제네릭으로 동작하고, `validateMetadataStructure`(662-726)가 카테고리별 검증 후 저장.
- **관리자 UI**: `/admin`(7개 페이지 예정 중 3개 — events/characters/metadata) + `admin-nav.tsx` 탭 + `admin/page.tsx` 섹션 카드. 편집기 패턴: `event-editor.tsx`(목록+폼, `loadAll`에서 `Promise.all` 병렬 로드, toast+저장), `metadata-editor.tsx`(원본/UI 트리).
- **아이템**: `object_metadata.json` `categories[].objects[]` — `materials`(전리품) 카테고리 존재(13_01). `findCatalogObject`(metadata.ts:172-179).
- **스킬**: **없음** — `skill_metadata.json` 미존재, 스킬 관련 코드 없음. 12_02 계획서(전투/스킬/SPD)는 **Todo** 상태.
- **E2E**: `tests/adventure-ground.spec.ts` — `adventure_metadata.json`의 `locations`만 패치(encounter_rate)하고 `encounters[]`는 직접 만지지 않음 → 몬스터 이주 시 **테스트 수정 불필요** 예상.
- **사냥터 UI (adventure-view.tsx)**: 활동 버튼은 `ACTION_LABELS`(`채집/사냥/탐험`)을 표기하고 `disabled={pending}`로 전환 중만 비활성. **진행률 게이지·진행률 영향 설정·예상 소요시간 공식 없음.** 지도(ground)에 진행률 관련 필드 없음. 에밀리 7스탯/레벨은 `emilyState`에 존재하지만 `adventure/page.tsx`가 `AdventureView`에 전달하지 않음(공식 계산 시 전달 필요).

---

## 3. 구현 상세

### 3.1 데이터 모델 — 몬스터/스킬 타입 (`adventure-defs.ts`)

```ts
/** 몬스터가 주는 아이템 1건. object_metadata.json object_id 참조. */
interface MonsterDrop {
  item: string;        // findCatalogObject 존재 검증
  weight: number;      // 상대 확률 가중치 (0 < weight)
  min: number;         // 드롭 최소 개수
  max: number;         // 드롭 최대 개수
}

interface MonsterStats {
  hp: number;
  attack: number;
  defense: number;
  magic: number;
  speed: number;
}

interface MonsterRewards {
  exp_min: number;
  exp_max: number;
  gold_min: number;
  gold_max: number;
  drops?: MonsterDrop[];
}

/** 몬스터 정의 (13_01 encounters[]의 확장형). */
interface MonsterDef {
  id: string;          // 기존 ENC_* 유지 (bestiary ref 하위호환)
  name: string;
  tier: string;
  level: number;
  stats: MonsterStats;
  skills?: string[];   // skill_metadata.json skill_id 참조
  rewards: MonsterRewards;
  description?: string;
}

type SkillType = "attack" | "heal" | "buff" | "debuff";

/** 스킬 지속 효과 (buff/debuff). value는 rank 1~max_level별 배열. */
interface SkillEffect {
  stat: string;                       // defense/attack/speed 등
  value: number[];                    // rank별 수치 (길이 === max_level)
  unit: "flat" | "percent";
  duration?: number;                  // 지속 라운드
}

/** 스킬 정의 (12_02 SkillDef 설계와 필드명 일치). */
interface SkillDef {
  skill_id: string;
  name: string;
  type: SkillType;
  target: "enemy" | "self" | "ally";
  max_level: number;                  // 1~5 (LoL 랭크 구조)
  base_damage?: number[];             // attack: rank별 고정 데미지
  stat_scaling?: Record<string, number>;  // 스탯 계수 (LoL식)
  level_scaling?: number;             // 캐릭터 레벨 계수
  heal?: number[];                    // heal: rank별 회복량
  effects?: SkillEffect[];            // buff/debuff: 지속 효과
  cost?: { energy?: number };         // 사용 비용
  cooldown?: number;                  // 대기 라운드
  description?: string;
}
```

- `AdventureMetadataFile`에서 `encounters: EncounterDef[]` **제거** (이주 대상).

### 3.1-1 진행률 설정 타입 — `GroundDef.progress` (사냥터 활동 UX)

```ts
/** 지도별 진행률 영향 설정. 공식의 계수/영향 요인을 지도에서 선정한다. */
interface GroundProgressConfig {
  /** 1턴 기본 소요시간(초) — 영향 요인이 전부 0일 때 기준 */
  base_seconds_per_turn: number;
  /** 영향 스탯 목록 + 가중치. emily 7스탯 키(energy/affection/knowledge/wisdom/strength/ether_sensitivity/self_control). 값이 높을수록 단축 */
  stat_weights: Record<string, number>;
  /** 레벨당 단축률 (예: 0.02 = 레벨 1당 2% 단축) */
  level_weight: number;
  /** 영향 스킬 목록 (보유 시 단축). 에밀리 스킬 시스템은 12_02에서 구현 → 그 전까지 보유 0으로 평가 */
  skill_ids: string[];
  /** 스킬 1개 보유당 단축률 (예: 0.15 = 15%) */
  skill_bonus: number;
}
```

- `GroundDef`에 `progress?: GroundProgressConfig` 추가(선택 — 없으면 게이지/예상시간 미표시, 기존 지역 하위호환).
- **예상 소요시간 공식 (1턴)**:
  ```
  multiplier = 1 − Σ(stat_weight × stat_value / 100) − level_weight × emilyLevel − 보유영향스킬수 × skill_bonus
  seconds_per_turn = base_seconds_per_turn × clamp(multiplier, 0.2, 1)
  total_seconds    = seconds_per_turn × 요청 턴 수
  ```
  - **100% = 요청한 전체 턴 완료**. 게이지는 `100/N%`씩 채워지고 N턴째에 100%.
  - 추정값만 사용(서버 딜레이 없음). 버튼에 "1턴 예상 소요: X초" 및 "총 예상: Y초" 표시 + 게이지 애니메이션에 동일 공식 사용.

### 3.2 데이터 파일 — 신규/이주

- **신규 `data/metadata/skill_metadata.json`** — `{ "skills": SkillDef[] }`. 시드 4종:
  - `SK_POWER_STRIKE`(attack, `stat_scaling.strength`, `base_damage` 5칸), `SK_MAGIC_ARROW`(attack, `ether_sensitivity`), `SK_SELF_HEAL`(heal, `wisdom`, `heal` 5칸), `SK_GUARD`(buff, `effects[{stat:"defense", unit:"percent", duration:1}]`), `SK_WEAKEN`(debuff).
- **신규 `data/metadata/monster_metadata.json`** — `{ "monsters": MonsterDef[] }`. 13_01 `encounters[]` 4종(`ENC_FOREST_WOLF/ENC_LAKE_MONSTER/ENC_TOWER_GHOST/ENC_LAKE_KING`)을 **id/스탯 수치 동일하게** 이주하고, `rewards.drops`는 기존 지도 드롭테이블의 아이템으로 구성. `magic/speed`는 시드 값 추가, `skills` 1~2종 배정.
- **`adventure_metadata.json`** — `encounters[]` 제거. `locations`/`ground`는 **무변경** 단, 사냥터 4개(forest_edge/lake_front/old_tower_entrance/lake_cave) ground에 `progress` 시드 추가(예: `base_seconds_per_turn: 10`, `stat_weights: { wisdom: 0.05, energy: 0.03 }`, `level_weight: 0.02`, `skill_ids: []`, `skill_bonus: 0.1`).

### 3.3 접근자 (`metadata.ts`)

- `METADATA_CATEGORIES`에 `"monster"`, `"skill"` 추가(`fileFor`의 `${category}_metadata.json` 규칙으로 자동 매핑).
- `getMonsters()/getMonster(id)` — `cached<MonsterMetadataFile>("monster").monsters`.
- `getSkills()/getSkill(id)` — `cached<SkillMetadataFile>("skill").skills`.
- `getEncounters()/getEncounter()` **삭제**, 호출부(`ground.ts`)는 `getMonster`로 교체.

### 3.4 검증 (`actions.ts`)

- `validateAdventureFile`(826-855)에서 `encounters` 필수 체크 **제거** — `ground_settings` + `locations`만.
- 신규 `validateMonsterFile`: id/name 문자열 + id 고유, `stats` 5종 숫자, `rewards` 범위, `drops[].item`은 `findCatalogObject` 존재, `skills[]`는 `getSkill` 존재.
- 신규 `validateSkillFile`: `skill_id/name` 고유, `type/target` 화이트리스트, `max_level` 1~5 정수, `base_damage`/`heal`/`effects[].value` 길이 === `max_level`, `stat_scaling` 키 화이트리스트.
- `validateMetadataStructure` switch에 `case "monster"`/`case "skill"` 등록 → 제네릭 `saveMetadataJson`이 자동 적용.
- `validateAdventureFile`에 **진행률 검증 추가**: `ground.progress`(있으면) `base_seconds_per_turn > 0` 숫자, `stat_weights` 키는 emily 7스탯 화이트리스트, `level_weight`/`skill_bonus` 숫자(0~1), `skill_ids[]`는 `getSkill` 존재 확인.

### 3.5 관리자 UI — 4개 페이지

| 경로 | 컴포넌트 | 편집 내용 |
|------|----------|-----------|
| `/admin/adventure` | `AdventureEditor` | 지역 목록+폼(기본정보/connections 다중선택), ground 토글, 액션별(채집/사냥/탐험) 활성화·`fatigue_cost`·드롭테이블(아이템 Select + weight/min/max/min_understanding/tier)·`encounter_rate`(사냥), `understanding_gain`, bestiary(타입 Select + ref 피커 — monster/item/location + reveal/name/description), `hidden_dungeon` Select, **진행률(`progress`) 설정**(base_seconds_per_turn, stat_weights 7스탯 Select+계수, level_weight, skill_ids 다중선택, skill_bonus) |
| `/admin/monsters` | `MonsterEditor` | 몬스터 목록+폼: tier/level/description, stats 5종, skills 다중선택(skill 파일), rewards(exp/gold 범위 + drops: 아이템 Select+weight/min/max) |
| `/admin/skills` | `SkillEditor` | 스킬 목록+폼: type/target Select, max_level, 랭크 배열(base_damage/heal 콤마 입력), effects(stat+value+unit+duration), stat_scaling/level_scaling, cost/cooldown/description |
| `/admin/items` | `ItemEditor` | `object_metadata.json` 카테고리 목록 + 오브젝트 배지 + 폼(object_id/name/tier/metadata) — `BgRegistryEditor` 패턴 |

- 편집기 공통: `loadMetadataJson`(+필요 보조 파일)를 `Promise.all` 병렬 로드, 로컬 state 편집 → `saveMetadataJson` → toast. `event-editor` 레이아웃(`lg:grid-cols-[260px_1fr]`) 재사용.
- **내비게이션**: `admin-nav.tsx`에 지도(Map)/몬스터(Skull)/스킬(Zap)/아이템(Package) 탭 추가(총 7개). `admin/page.tsx` SECTIONS 카드 4개 추가.

### 3.6 게임플레이 실행 로직 — **무변경 (범위 외)**

- `ground.ts` `runBattle`은 **접근자 교체만**(`getEncounter` → `getMonster`, `stats.hp/attack/defense`·`rewards.exp/gold` 사용) — **동작 수치는 동일**하게 유지.
- 몬스터 `drops`/`skills`의 **실제 전투·드롭 소비는 12_02 전투 계획서**에서 구현 예정. 이번 작업에서는 데이터만 정의·검증·편집.

### 3.7 사냥터 활동 UX — 진행 게이지/버튼 (`adventure-view.tsx`, `adventure/page.tsx`)

- **버튼 명칭**: `ACTION_LABELS`를 `채집 시작/사냥 시작/탐험 시작`으로 변경.
- **예상 소요시간 표시**: `ground.progress`가 있으면 각 활동 버튼 하단에 "1턴 예상 소요: X초 · 총 예상: Y초" 표시(공식 3.1-1). 공식 입력값(에밀리 7스탯·레벨)은 `adventure/page.tsx`가 `getEmilyState`에서 읽어 `AdventureView`로 전달(신규 props). 영향 스킬은 12_02 전까지 보유 0으로 평가.
- **진행률 게이지**: 활동 버튼 클릭 → 하단 Progress 바(0→100%)가 예상 총시간 동안 클라이언트 애니메이션(요청 턴 N 기준 `100/N%`씩). 서버 응답 도착 시 실제 결과(`turnsExecuted / 요청턴수 × 100`, 조기 중단·피로도 소진 시 해당 %)로 확정하고 진행률 % 텍스트 표기. `running` 상태로 클릭부터 게이지 완료까지 **이동·활동 버튼 전부 비활성**(기존 `pending`과 결합).
- **피로도 부족 비활성 (요구 3)**: 활동별 `effectiveCost = max(1, round(fatigue_cost × (1 − understanding/100 × 0.5)))`(ground.ts `costFor`와 동일 계산)를 클라이언트에서 계산, `fatigue.current < effectiveCost`면 해당 활동 버튼 `disabled`.
- **횟수 선정 (요구 4)**: 활성 활동 중 **최저 피로도 비용** `minCost` 기준으로 `maxTurns = floor(fatigue / minCost)` 산출 → 턴 Select 옵션(1/3/5/10)을 `≤ maxTurns`로 필터("피로도 소진까지"는 항상 유지). "피로도 소진까지" 실행 시 게이지 목표턴을 `maxTurns`로 추정해 예상시간 계산.

### 3.8 문서 갱신

- `plans/2026/08/_index.md`에 `14_01_emily-adventure-admin` 행 추가(상태 Todo).

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | 계획서 작성 + 인덱스 갱신 | - |
| 2 | 타입 정의(MonsterDef/SkillDef + GroundProgressConfig) + metadata 접근자 | - |
| 3 | 데이터 시드: skill_metadata.json + monster_metadata.json 이주 + adventure encounters 제거 + ground progress 시드 | 2 |
| 4 | ground.ts 접근자 교체 + actions.ts 검증(monster/skill/progress) | 2,3 |
| 5 | 관리자 인프라: nav 탭 + 홈 카드 + 라우트 4개 | - |
| 6 | AdventureEditor (지도/사냥터 + 진행률 설정) | 3,5 |
| 7 | MonsterEditor + SkillEditor | 3,5 |
| 8 | 사냥터 활동 UX: 버튼 '시작' 명칭 + 진행 게이지 + 비활성/횟수 로직 + adventure page 에밀리 스탯 전달 | 4,5 |
| 9 | ItemEditor + 전체 회귀 + 실행 로그 | 4,6,7,8 |

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `data/metadata/skill_metadata.json` | CREATE | 스킬 정의 (시드 4~5종) |
| `data/metadata/monster_metadata.json` | CREATE | 몬스터 정의 (13_01 encounters 4종 이주) |
| `data/metadata/adventure_metadata.json` | TO_MODIFY | `encounters[]` 제거 (이주) |
| `src/lib/game/adventure-defs.ts` | TO_MODIFY | MonsterDef/SkillDef 타입, AdventureMetadataFile.encounters 제거 |
| `src/lib/metadata.ts` | TO_MODIFY | 카테고리 monster/skill + getMonsters/getMonster/getSkills/getSkill, getEncounter(s) 삭제 |
| `src/lib/game/ground.ts` | TO_MODIFY | runBattle getMonster 교체 (동작 수치 동일) |
| `src/app/actions.ts` | TO_MODIFY | validateAdventureFile encounters 제거 + validateMonsterFile/validateSkillFile |
| `src/components/adventure-editor.tsx` | CREATE | 지도/사냥터 편집기 (+ 진행률 설정) |
| `src/components/monster-editor.tsx` | CREATE | 몬스터 편집기 |
| `src/components/skill-editor.tsx` | CREATE | 스킬 편집기 |
| `src/components/item-editor.tsx` | CREATE | 아이템 편집기 |
| `src/components/adventure-view.tsx` | TO_MODIFY | 활동 버튼 '시작' 명칭 + 진행 게이지 + 피로도 비활성/횟수 로직 |
| `src/app/(game)/adventure/page.tsx` | TO_MODIFY | 에밀리 7스탯·레벨 전달 (진행률 공식 입력) |
| `src/app/admin/adventure/page.tsx` 외 3개 | CREATE | 관리자 라우트 |
| `src/components/admin-nav.tsx` | TO_MODIFY | 탭 4개 추가 (총 7개) |
| `src/app/admin/page.tsx` | TO_MODIFY | 섹션 카드 4개 추가 |
| `tests/adventure-ground.spec.ts` | TO_MODIFY | backupMetadata FILES에 monster_metadata.json 추가 (방어) |
| `plans/2026/08/_index.md` | TO_MODIFY | 인덱스 행 추가 |

**무변경**: `ground.ts` 전투/드롭 로직(접근자만 교체), `events.ts`/`event-defs.ts`, `battle.ts`(12_02에서 생성 예정), DB 스키마/마이그레이션.

## 6. 테스트/검증 계획

- **편집기 수동 검증**: 4개 관리 페이지에서 항목 추가/수정/삭제 → 저장 → 재로드 시 유지. 잘못된 참조(아이템/몬스터/스킬 id) 저장 시 오류 토스트.
- **사냥터 UX 검증**: 활동 버튼 '시작' 명칭 노출, 클릭 시 하단 게이지+% 표기, 예상 소요시간 표기, 실행 중 이동·활동 버튼 비활성, 피로도 부족 시 해당 버튼 비활성, 턴 옵션이 최저 비용 기준으로 제한.
- **회귀**: `npx tsc --noEmit`, `npm run lint`(선존 오류만 허용), `npm run build`, `npx playwright test`(전체 52건 전후 비교).
- **기존 E2E 영향 확인**: `tests/adventure-ground.spec.ts` 6건 — 몬스터 이주 후에도 통과해야 함(접근자 교체로 동작 수치 동일 보장). 버튼명 '시작' 변경은 `getByRole(name)` substring 매칭으로 호환 예상이나 확인 후 필요 시 셀렉터 갱신. backupMetadata FILES에 `monster_metadata.json` 추가.
- **데이터 검증**: `node -e`로 3개 JSON 파싱, 몬스터 id/스탯이 기존 encounters와 일치.

## 7. 리스크 및 제약

- **이주 무결성**: 몬스터 id(`ENC_*`)·스탯 수치를 그대로 유지하지 않으면 bestiary ref/E2E가 깨짐 → 이주 후 `adventure-ground.spec.ts`로 검증.
- **스킬/몬스터는 미사용 데이터**: 12_02 구현 전까지 게임플레이에 반영되지 않으므로, 관리자 편집만 가능하도록 범위 명확화(사용자 확정).
- **검증 강도**: 드롭/스킬 참조 무결성을 저장 시 검증해 잘못된 데이터 유입 차단. 배열 길이(max_level) 불일치도 저장 차단.
- **관리자 탭 밀집**: 탭 7개로 증가 — 기존 3개 편집기와 동일 패턴 유지로 일관성 보장.
- **게이지/공식 가정**: 게이지는 클라이언트 애니메이션(추정값)이고 "100% = 요청 턴 전체 완료" 모델. 서버 배치 응답은 유지되므로 실제 진행과 추정 시간이 다르면 최종 %를 실제 결과로 확정해 보정.
- **에밀리 스탯 전달**: 진행률 공식에 `adventure/page.tsx`의 에밀리 7스탯·레벨 전달 추가 필요 — 페이지 서버 컴포넌트에서 `getEmilyState` 읽어 props로 주입.
- **스킬 영향 미평가**: 에밀리 스킬 시스템 미구현(12_02)이라 `skill_ids`/`skill_bonus`는 0으로 평가됨 — 필드·편집만 제공하고 실제 반영은 12_02에서.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-13 |
| 작업자 | opencode |
| 수행 명령어 | `npx tsc --noEmit` (통과) · `npm run lint` (선존 오류 3건만: kill-stale-dev.js 1 + event-scenes.spec.ts require 2) · `npm run build` (통과) · `npx playwright test --reporter=line` (전체 52건) |
| 산출물 경로 | `src/lib/game/adventure-defs.ts`, `src/lib/metadata.ts`, `src/app/actions.ts`, `src/lib/game/{adventure,ground}.ts`, `src/components/{adventure,monster,skill,item}-editor.tsx`, `src/components/adventure-view.tsx`, `src/app/(game)/adventure/page.tsx`, `src/app/admin/{page,adventure,monsters,skills,items}/page.tsx`, `src/components/admin-nav.tsx`, `data/metadata/{monster,skill}_metadata.json`, `data/metadata/adventure_metadata.json`(encounters→4개 ground progress 시드), `tests/adventure-ground.spec.ts` |
| 핵심 수치 | 관리자 탭 7개(신규 4개), 편집기 4종(전체 구현), monster 4종 이주(ENC_* id·스탯 유지)+skill 5종 시드, adventure-ground 6/6×3회 통과, **전체 Playwright 52/52 통과**(콜드 서버 재시작 후 재검증), E2E 테스트 5·6 개선(피로도 부족 UX 검증·스킵 콜드 컴파일 대기 추가) |