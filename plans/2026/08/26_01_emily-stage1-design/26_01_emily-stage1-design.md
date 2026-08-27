# 계획서 — 에밀리 스테이지1 로컬 지역 설계 (에밀리 마을 중심 FF3식 확장형)

> 상태: Doing | 작성일: 2026-08-26
> 작업 유형: C (설계/아키텍처/데이터셋)
> 선행: plans/2026/08/13_01_emily-adventure-ground/ (사냥터 시스템), plans/2026/08/24_02_hunt-dq-battle/ (턴제 배틀 + 동적 조우)
> 템플릿: clinerules/core/00-core/03-plan-mode/type-c-design.md 준수

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-26 | - | 초기 작성 |
| 2026-08-26 | 실행 로그 | P0~P2 구현 완료 (메타데이터 7종 + 코드 확장 + 어드민). P3(밸런스 시뮬레이터) 잔여 |

---

## 요구사항 원자화

사용자 요구를 원자 질문으로 분해하고, 2026-08-26 대화에서 선택지 기반으로 **재확인·확정**한 값이다. `기대`는 사용자가 확정한 값이며, `설계 반영 근거`는 본 문서 내 섹션이다. 구현(P1~P3) 완료 후 각 행의 실측 검증이 끝나야 Done 승격 가능하다.

| # | 원자 질문 | 기대(사용자 확정) | 설계 반영 근거 |
|---|-----------|------------------|----------------|
| 1.1 | 80시간 플레이타임은 메인+사이드+수집 전량 소화하는 "완주" 기준인가? | Y (완주 기준) | §4.9 예산표 — 비전투 활동 36h 포함 |
| 1.2 | 스테이지1 최종 레벨 캡은 Lv30인가? (레벨 커브 공식 `(Lv+1)×100` 유지) | Y (Lv30) | §4.9 누적 EXP 46,400 산식 |
| 1.3 | 최종 보스는 기존 `ENC_LAKE_KING`의 각성형 이원화(Lv16 중간보스 / Lv28 최종보스)인가? | Y (각성형) | §4.4 몬스터 표 11·20번 |
| 1.4 | 신규 몬스터 속성 5종(slime/plant/spirit/construct/shadow) 등 소규모 코드 확장을 허용하는가? | Y (허용) | §4.2, §5 P2 |
| 1.5 | 특수 스테이지는 5종 전부(히든/열쇠/복합/주간 한정/도전) 설계 대상인가? | Y (5종 전부) | §4.3 특수 스테이지 정의표 |
| 1.6 | 도전 스테이지 「늑대의 시련」은 연속 보스전(3연전) 형식인가? | Y (연속 보스전) | §4.3 5번 행 |
| 1.7 | 미해금 지역은 맵에 흐릿하게 노출되고 부족 조건이 미리보기 되는가? | Y (조건 미리보기) | §4.2 게이트 평가·미리보기 명세 |
| 1.8 | 신규 메타데이터 전체(몬스터/스킬/아이템/퀘스트/NPC/해금게이트)를 어드민에서 관리·추가 가능한 구조인가? | Y (어드민 전수 관리) | §4.11 어드민 관리 구조 |
| 1.9 | 본 작업의 산출물은 설계 문서 우선이며 JSON/코드 적용은 별도 수행인가? | Y (문서 먼저) | §5 로드맵 P0/P1 분리 |

---

## 1. 배경 및 목적

### 배경

- 현재 게임에는 에밀리 마을을 중심으로 한 모험 시스템(`data/metadata/adventure_metadata.json`)과 사냥터 루프(collect/hunt/explore + 피로도 + 이해도), DQ식 턴제 배틀이 구현되어 있다.
- 그러나 콘텐츠 볼륨은 **몬스터 4종(Lv3~12), 스킬 6종, 퀘스트 3개, 지역 9개** 수준으로, 장기 플레이(80시간급)를 지탱할 스테이지 설계가 없다.
- 사용자는 FF3(파이널판타지 3)처럼 **모험 구역이 점차 넓어지는** 1차 스테이지(에밀리 마을 로컬 지역)와, 그에 맞춘 몬스터·아이템·스킬 등 기본 메타데이터 전체의 설계, 그리고 특수 스테이지 해금·퀘스트 연계·어드민 운영 확장성을 요구했다.

### 목적

1. 에밀리 마을을 핵(Hub)으로 하는 1차 스테이지 월드 구조(링 확장형)를 정의한다.
2. 구역별 몬스터 20종 / 스킬 14종 / 아이템 / 퀘스트 / NPC의 기본 메타데이터 값을 설계한다.
3. Lv30 캡 · 80시간 완주 기준의 레벨·경험치 경제를 산식과 함께 정의한다.
4. 통합 해금 게이트 스키마로 특수 스테이지 5종과 퀘스트 연계를 구조화한다.
5. 신규 데이터를 어드민에서 운영자가 직접 추가·수정 가능한 데이터 주도 구조로 정의한다.

---

## 2. 현황 실측 (코드/데이터 확인 완료)

아래 수치는 2026-08-26 코드베이스 직접 확인 결과다. 추측 없음.

| 자산 | 실측 내용 | 근거 |
|------|----------|------|
| 맵 | 1개 맵 `main`, 지역 9개 — village(home/village_square/library/village_shop/village_general_shop), wilds(forest_edge danger 1, lake_front danger 1.15), ruins(old_tower_entrance danger 1.3), dungeon(lake_cave danger 1.4, 히든) | data/metadata/adventure_metadata.json L23~L534 |
| 몬스터 | 4종: ENC_FOREST_WOLF(Lv3/D/beast, exp 15~25), ENC_LAKE_MONSTER(Lv5/C/aquatic), ENC_TOWER_GHOST(Lv8/B/undead), ENC_LAKE_KING(Lv12/A/aquatic). 속성 3종(beast/aquatic/undead) | data/metadata/monster_metadata.json |
| 스킬 | 6종(SK_POWER_STRIKE/SK_MAGIC_ARROW/SK_SELF_HEAL/SK_GUARD/SK_WEAKEN/SK_STEALTH), max_level 5, 랭크 배열형 | data/metadata/skill_metadata.json |
| 레벨 커브 | 다음 레벨 필요 EXP = `(level+1)×100`, 다중 레벨업, 레벨업당 스킬포인트+1 | src/lib/game/ground.ts:103-108 |
| 피로도 | max 100, 자연 회복 분당 1 | adventure_metadata.json ground_settings; src/lib/game/adventure.ts:136-155 |
| 피로도 비용 | `cost = round(base × (1 − 이해도/100 × 0.5))` — 이해도 100%에서 기본비용의 50%로 감소 | src/lib/game/ground.ts:76-78 (`costFor`) |
| 이해도 | 지역별 0~100, explore 시 3~6 상승, 드롭/도감/히든던전 게이팅 | ground.ts:62-73, 253-258 |
| 히든 던전 개방 | 이해도 100% 도달 시 `discoveredLocations` 등록 → 입장 허용 (**현재 유일한 동작 해금 게이트**) | ground.ts:372-375, adventure.ts:117-125 |
| 이동 규칙 | `connections` 인접 지역 or 발견済 지역만 이동 가능 | adventure.ts:103-133 (`moveTo`) |
| 몬스터 속성 | **코드 하드코딩 상수** `MONSTER_ATTRIBUTES = ["beast","aquatic","undead"]` — 어드민에서 속성 추가 불가 | src/lib/game/adventure-defs.ts:241 |
| 기본 스킬 | `DEFAULT_EMILY_SKILLS = [SK_POWER_STRIKE, SK_MAGIC_ARROW, SK_SELF_HEAL]` | adventure-defs.ts:390 |
| 스킬 강화 | `upgradeSkill` 액션 존재, **습득 레벨 제약 필드 없음** | src/app/actions.ts:747 |
| 퀘스트 | 3개(Q_LIBRARIAN_01/Q_LEGENDARY_01/Q_DAILY_001), rewards에 `unlock_features` 문자열 배열 존재 | data/metadata/quest_metadata.json |
| unlock_features 소비 | **런타임 소비 코드 없음(데드 필드)** — src 전체 grep 매칭 0건 | grep 결과 (2026-08-26) |
| 열쇠 아이템 | MAT_TOWER_KEY는 단순 드롭 아이템 — **입장 게이트 로직 없음** | monster_metadata.json 드롭 정의 |
| 이벤트 트리거 | 3종: new_game / condition(emily.affection>=X) / action(object_purchased count) | data/metadata/events_metadata.json |
| 화폐 | gold/ether 2종 | data/metadata/economy_metadata.json |
| 어드민 | 8개 페이지(/admin/adventure·monsters·skills·items·shops·characters·events·metadata), 저장 파이프라인 `saveMetadataJson`→`writeMetadata`(원자적 tmp+rename)→`invalidateMetadataCache()` | src/app/admin/**; src/lib/metadata.ts:29-71,163 |
| 퀘스트 전용 에디터 | **부재** — quest는 METADATA_CATEGORIES 포함되나 원시 JSON 편집만 가능 | src/lib/metadata.ts:29-50; src/components/*-editor.tsx 목록 |

### 결론

- 무엇이 가능: 기존 스키마(SkillDef/MonsterDef/GroundDef/ShopConfig)는 확정 여지를 남김 — 순수 데이터 추가만으로 몬스터/스킬/드롭/상점 확장 가능.
- 무엇이 불가능(코드 변경 필요): ① 퀘스트 완료·열쇠 보유·호감도·레벨 조건의 지역 해금 ② 연속 전투(보스 러시) ③ 속성 추가(하드코딩) ④ 스킬 습득 레벨 제약 ⑤ 주간 한정 판정.

---

## 3. 설계 원칙

1. **링 확장형(Ring Expansion)**: 마을(R0)을 안전 핵으로 두고 R1→R5로 위험도(danger)·권장 레벨이 단조 증가하는 링 구조. 각 링 진입은 ①메인 챕터 ②이해도 ③열쇠/특수조건의 게이트로 통제한다 (FF3식 점진적 세계 확장).
2. **기존 ID 하위호환**: 기존 지역 ID(forest_edge 등), 몬스터 ID(ENC_* 4종), 스킬 ID(SK_* 6종)는 폐기하지 않고 리밸런스하여 재배치한다. 기존 세이브(discoveredLocations 등)와 호환을 유지한다.
3. **커브 불변, 데이터 보정**: 레벨 커브 `(Lv+1)×100`(ground.ts:103)과 피로도 경제 코드는 수정하지 않고, 몬스터 EXP·조우율·피로도 비용 등 **메타데이터 값만** 조정해 80h 타깃에 수렴시킨다.
4. **데이터 주도(Data-Driven) 열거형**: 신규로 늘어나는 선택지 값(몬스터 속성 등)은 코드 상수가 아닌 메타데이터 정의부로 관리해, 운영자가 어드민에서 무코드 확장 가능하게 한다.
5. **게이트 통합**: 산발적인 해금 조건(hidden_dungeon 하나뿐인 현실)을 `UnlockCondition[]` 단일 스키마로 통합하고, 미해금 지역은 조건을 미리보기로 노출해 탐험 동기를 부여한다.

---

## 4. 구조/스키마

> 축약 규약: `ADV = C:\dev\emily\data\metadata\adventure_metadata.json`, `MON = C:\dev\emily\data\metadata\monster_metadata.json`, `SKL = C:\dev\emily\data\metadata\skill_metadata.json`, `OBJ = C:\dev\emily\data\metadata\object_metadata.json`

### 4.1 월드 링 구조 (R0~R5)

| 링 | 지역 ID | 신규/기존 | region | 권장 Lv | danger | 해금 게이트 |
|----|---------|----------|--------|---------|--------|------------|
| R0 | home, village_square, library, village_shop, village_general_shop | 기존 | village | 1+ | — | 없음(안전지대) |
| R1 | meadow_path (들꽃 초원) | 🆕 | wilds | 1~4 | 0.8 | M1 완료 |
| R2a | forest_edge (입구의 숲) | 기존 리밸런스 | wilds | 4~7 | 1.0 | meadow_path 이해도 50 |
| R2b | deep_forest (깊은 숲) | 🆕 | wilds | 7~9 | 1.2 | forest_edge 이해도 60 |
| R3a | lake_front (마을 앞 호수) | 기존 리밸런스 | wilds | 9~13 | 1.15 | Q_MAIN_03 완료 |
| R3b | lake_cave (호수 비밀 동굴) | 기존(히든) | dungeon | 14~16 | 1.7 | lake_front 이해도 100 (기존 방식 유지) |
| R4a | old_tower_entrance (고탑 입구) | 기존 리밸런스 | ruins | 13~17 | 1.3 | Q_MAIN_04 완료 |
| R4b | old_tower_upper (고탑 상층) | 🆕 | ruins | 17~20 | 1.5 | key_item MAT_TOWER_KEY + level 15 |
| R5a | cave_depths (동굴 심층) | 🆕 | dungeon | 21~28 | 1.9 | key_item KEY_AWAKENING + Q_MAIN_10 완료 |
| S1 | moonlit_grove (달빛 숲) | 🆕 특수 | wilds | 19~23 | 1.6 | Q_SIDE_MOON_01 완료 + 주간 한정(주말) |
| S2 | trial_of_the_wolf (늑대의 시련) | 🆕 특수 | ruins | 20+ | — | level 20 도달 |

연결 그래프(신규 엣지만): village_square—meadow_path—forest_edge—deep_forest / lake_front—lake_cave(기존) / forest_edge—old_tower_entrance(기존) / old_tower_entrance—old_tower_upper / lake_cave—cave_depths / deep_forest—moonlit_grove / village_square—trial_of_the_wolf

신규 지역 JSON 스니펫 예시(ADV의 locations[] 요소, 기존 LocationDef 필드 준수):

```json
{
  "id": "meadow_path",
  "name": "들꽃 초원",
  "description": "마을 북쪽으로 펼쳐진 잔잔한 초원. 첫 사냥터로 초보 모험가에게 알맞다.",
  "region": "wilds",
  "danger": 0.8,
  "connections": ["village_square", "forest_edge"],
  "unlock": [{ "type": "quest_complete", "ref": "Q_MAIN_01" }],
  "ground": {
    "actions": {
      "collect": { "fatigue_cost": 5, "drop_table": [
        { "item": "MAT_HERB_001", "weight": 70, "min": 1, "max": 3, "min_understanding": 0, "tier": "D" },
        { "item": "MAT_RABBIT_FUR", "weight": 30, "min": 1, "max": 1, "min_understanding": 40, "tier": "D" }
      ]},
      "hunt": { "fatigue_cost": 6, "encounter_rate": 0.5, "drop_table": [
        { "item": "MAT_HERB_001", "weight": 50, "min": 1, "max": 2, "min_understanding": 0, "tier": "D" },
        { "item": "MAT_SLIME_CORE", "weight": 50, "min": 1, "max": 1, "min_understanding": 30, "tier": "D" }
      ]},
      "explore": { "fatigue_cost": 6, "drop_table": [] }
    },
    "understanding_gain": { "min": 3, "max": 6 },
    "bestiary": { "unlock_threshold": 0, "entries": [
      { "id": "BES_SLIME", "type": "monster", "ref": "ENC_MEADOW_SLIME", "reveal": 0, "name": "들판 슬라임", "description": "초원에 흔한 젤리 같은 마물." },
      { "id": "BES_MOUSE", "type": "monster", "ref": "ENC_FIELD_MOUSE", "reveal": 15, "name": "큰들쥐", "description": "풀숲에 숨어 사는 커다란 쥐." }
    ]},
    "progress": { "base_seconds_per_turn": 10, "stat_weights": { "wisdom": 0.05, "energy": 0.03 }, "level_weight": 0.02, "skill_ids": [], "skill_bonus": 0.1 }
  }
}
```

deep_forest / old_tower_upper / cave_depths / moonlit_grove / trial_of_the_wolf도 동일 스키마로 작성한다(드롭테이블은 §4.6 재료 매핑 참조). `unlock` 필드는 §4.2 스키마 신설이다.

### 4.2 통합 해금 게이트 스키마 (신설)

```ts
// src/lib/game/adventure-defs.ts 에 추가
export type UnlockType =
  | "understanding"   // ref=location_id, value=0~100 : 해당 지역 이해도
  | "key_item"        // ref=object_id               : 인벤 보유
  | "quest_complete"  // ref=quest_id                : 퀘스트 완료
  | "affection"       // value=수치                  : 에밀리 호감도
  | "level"           // value=레벨                  : 에밀리 레벨
  | "weekday";        // value=["sat","sun"] 등      : 게임 내 주간 한정

export interface UnlockCondition {
  type: UnlockType;
  ref?: string;
  value?: number | string[];
}

// LocationDef 에 추가 (선택 필드 — 기존 지역 무정의로 하위호환)
// unlock?: UnlockCondition[]   // 배열 = AND 조건 (모두 충족 시 입장)
```

- **평가 위치**: `moveTo()`(src/lib/game/adventure.ts:103) — 기존 hidden_dungeon 판정(adventure.ts:119-125)은 `understanding` 게이트로 흡수 마이그레이션하되 기존 필드도 병행 지원(양쪽 OR)해 기존 데이터 호환.
- **조건 미리보기**(확정 #1.7): moveTo 실패 시 반환 message에 부족 조건 나열(예: `입장 조건: 고탑의 열쇠 보유, 레벨 15 (현재 12)`). UI(adventure-view.tsx)는 미해금 지역을 흐릿 노출 + 조건 툴팁 표시.
- `weekday` 판정 기준: user_state.week_number 기반 **게임 내 주차** 기준(주말 턴). 실시간 달력 아님.

### 4.3 특수 스테이지 5종 정의

| # | ID | 이름 | 유형 | 해금 조건(unlock[]) | 클리어 보상 / 역할 |
|---|-----|------|------|--------------------|--------------------|
| 1 | lake_cave | 호수 비밀 동굴 | 히든 | lake_front 이해도 100 (기존 방식) | 중간보스 ENC_LAKE_KING(Lv16), MAT_KING_SCALE |
| 2 | old_tower_upper | 고탑 상층 | 열쇠 | MAT_TOWER_KEY + Lv15 | R4 후반 사냥터, 룬 기사·파수꾼 |
| 3 | cave_depths | 동굴 심층 | 복합 | KEY_AWAKENING(M9 보상) + Q_MAIN_10 완료 | **최종보스 ENC_AWAKENED_KING(Lv28)** |
| 4 | moonlit_grove | 달빛 숲 | 주간 한정 | Q_SIDE_MOON_01 완료 + weekday ["sat","sun"] | 정령 몬스터(달빛 정령), MAT_MOONDEW — M10 재료 |
| 5 | trial_of_the_wolf | 늑대의 시련 | 도전(연속 보스전) | Lv20 도달 | 3연전: 숲의 알파늑대(강화)→룬 기사→각성형. 중간 회복 1회 허용. 클리어 시 칭호「숲의 계승자」+ WOLF_TRIAL_BLADE(고유 장비) |

**연속 보스전 구현 요구**(P2): BattleState(src/lib/game/adventure-defs.ts:352)는 단일 적 가정 → `chain?: string[]`(다음 몬스터 ID 큐) 필드 추가. 승리 시 chain 비었으면 최종 승리, 아니면 다른 적으로 이어서 MP/HP 일부 유지. 체이닝 중 패배 시 스테이지 입구로 복귀.

### 4.4 몬스터 20종 스탯표 + EXP 리스케일

생성 가이드 공식(밸런스 조정 기준선): `hp = round(7.2×Lv)+10` (보스 ×1.6~1.9), `atk = round(2.2×Lv)+4`, `def = round(1.5×Lv)+3`, speed는 아키타입 5~18. gold ≈ exp×0.35~0.45.

| # | ID | 이름 | Tier | Lv | 속성 | HP | ATK | DEF | SPD | EXP(평균) | Gold | 주요 드롭 | 배치 |
|---|-----|------|------|----|------|----|----|----|-----|-----------|------|----------|------|
| 1 | ENC_MEADOW_SLIME | 들판 슬라임 | D | 1 | slime 🆕속성 | 17 | 6 | 5 | 6 | 27 | 8~15 | MAT_SLIME_CORE | R1 |
| 2 | ENC_FIELD_MOUSE | 큰들쥐 | D | 2 | beast | 24 | 8 | 6 | 12 | 34 | 10~18 | MAT_RABBIT_FUR | R1 |
| 3 | ENC_FOREST_WOLF ★기존 | 숲 늑대 | D | 4 | beast | 39 | 13 | 9 | 10 | 72 | 25~40 | MAT_HERB_001/MAT_WOLF_PELT | R2a |
| 4 | ENC_WILD_BOAR | 굳은멧돼지 | C | 6 | beast | 53 | 17 | 12 | 9 | 82 | 30~50 | MAT_BOAR_TUSK | R2b |
| 5 | ENC_POISON_MUSH | 독머슬룸 | C | 8 | plant 🆕 | 68 | 22 | 15 | 5 | 97 | 35~55 | MAT_MUSH_SPORE(공격에 독 부여) | R2b |
| 6 | ENC_FOREST_ALPHA | 숲의 알파늑대 | B | 9 | beast | 105 | 26 | 17 | 13 | 190 | 80~120 | MAT_ALPHA_FANG | R2b 중보스(M3) |
| 7 | ENC_MARSH_FROG | 늪 개구리 | C | 10 | aquatic | 82 | 26 | 18 | 14 | 132 | 40~65 | MAT_FROG_OIL | R3a |
| 8 | ENC_LAKE_MONSTER ★기존 | 호수 물괴 | C | 11 | aquatic | 89 | 28 | 20 | 8 | 152 | 50~75 | MAT_FISH_001/MAT_SLIME_GEL | R3a |
| 9 | ENC_WATER_SPIRIT | 물 정령 | B | 13 | spirit 🆕 | 104 | 33 | 23 | 15 | 187 | 60~95 | MAT_SPIRIT_DUST(마법 공격) | R3a |
| 10 | ENC_CAVE_BAT | 동굴 박쥐 | C | 14 | beast | 111 | 35 | 24 | 18 | 165 | 65~100 | MAT_WOLF_PELT(변형)/골드 위주 | R3b |
| 11 | ENC_LAKE_KING ★기존 | 호수의 지배자 | A | 16 | aquatic | 216 | 43 | 30 | 14 | 480 | 200~320 | MAT_CRYSTAL_SHARD/MAT_KING_SCALE(첫 격파 100%) | R3b 보스(M6) |
| 12 | ENC_TOWER_GHOST ★기존 | 탑의 망령 | B | 15 | undead | 118 | 37 | 26 | 12 | 255 | 70~105 | MAT_CRYSTAL_SHARD | R4a |
| 13 | ENC_CRYSTAL_GOLEM | 석수 골렘 | B | 16 | construct 🆕 | 125 | 39 | 34 | 6 | 292 | 90~140 | MAT_GOLEM_CORE | R4b |
| 14 | ENC_RUNE_KNIGHT | 룬 기사 | A | 19 | undead | 147 | 46 | 32 | 13 | 330 | 120~180 | MAT_KNIGHT_EMBLEM | R4b (M8) |
| 15 | ENC_TOWER_WARDEN | 탑의 파수꾼 | A | 19 | construct | 192 | 50 | 36 | 11 | 430 | 150~220 | MAT_WARDEN_SIGIL | R4b 중보스(M9) |
| 16 | ENC_MOON_SPIRIT | 달빛 정령 | A | 21 | spirit | 161 | 50 | 27 | 17 | 375 | 130~190 | MAT_MOONDEW | S1 (M10) |
| 17 | ENC_SHADOW_WRAITH | 암영 망령 | A | 22 | shadow 🆕 | 168 | 52 | 29 | 16 | 405 | 140~210 | MAT_SHADOW_ESSENCE | R5a |
| 18 | ENC_DEEP_LURKER | 심연 잠복자 | A | 24 | aquatic | 183 | 57 | 32 | 13 | 470 | 160~235 | MAT_LURKER_FANG | R5a |
| 19 | ENC_ANCIENT_GUARDIAN | 고대 수호상 | S | 26 | construct | 197 | 61 | 42 | 9 | 540 | 190~280 | MAT_ANCIENT_RELIC | R5a (M11) |
| 20 | ENC_AWAKENED_KING | 각성한 호수의 지배자 | S | 28 | aquatic | 403 | 74 | 45 | 15 | 1050 | 500~800 | MAT_KING_HEART + 스테이지1 클리어 플래그 | R5a 최종보스(M12) |

★기존 4종은 리밸런스(레벨/스탯/EXP 상향) — 예: 늑대 Lv3→4, exp 15~25→60~85. 기존 ID·스키마 필드 유지.

**EXP 리스케일 필요성 산식**: 현재 늑대 exp 15~25, 조우율 0.4 기준 시간당 획득 ≈ 60÷8(피로도비용)×0.4×20exp ≈ 60exp/h → Lv30 누적 46,400 달성에 700h+. 목표 44h 전투 창(§4.9) 대비 **약 ×6~12 리스케일**이며, 위 표 EXP 열이 그 결과값이다.

몬스터 신규 스키마 필드: 없음(기존 MonsterDef 유지). 단 MON의 최상단에 `attribute_defs` 정의부 신설(§4.11).

### 4.5 스킬 14종 습득 트리

기존 6종 유지 + 신규 8종. 신규 필드: `required_level`(습득 최소 레벨 — upgradeSkill(actions.ts:747)에서 검증 추가), 옵션 `attribute_bonus`(속성별 배율), `drain_ratio`(피해 흡수율).

| 습득 Lv | skill_id | 이름 | type | 수치(max_level 5 기준) | cost/cd |
|---------|----------|------|------|------------------------|---------|
| 초기 | SK_POWER_STRIKE | 강력한 일격 | attack | dmg 12→26, strength×0.8 (기존) | 10/1 |
| 초기 | SK_MAGIC_ARROW | 마력 화살 | attack | dmg 10→24, ether×0.9 (기존) | 12/1 |
| 초기 | SK_SELF_HEAL | 자기 회복 | heal | heal 15→52, wisdom×0.7 (기존) | 15/2 |
| 3 | SK_GUARD | 방어 태세 | buff | def+[8..16]% 1턴 (기존) | 8/2 |
| 3 | SK_WEAKEN | 약화 | debuff | atk−[6..14]% 2턴 (기존) | 10/2 |
| 5 | SK_STEALTH | 은신의 인장 | buff | 조우율 ×0.85→0.6 (기존) | 0/0 |
| 7 | SK_FIRE_BOLT 🆕 | 화염볼트 | attack | dmg [18,24,30,37,45], ether_sensitivity×0.9 | 14/1 |
| 10 | SK_HEAL_WAVE 🆕 | 치유의 파동 | heal | heal [30,42,56,72,90], wisdom×0.8 | 22/3 |
| 13 | SK_TAUNT 🆕 | 도발 | buff | taunt:true + def+[10..18]% 2턴 | 12/3 |
| 16 | SK_MAGIC_BARRIER 🆕 | 마법 장벽 | buff | def+[15..28]% 2턴 | 16/3 |
| 19 | SK_HOLY_SMITE 🆕 | 성스러운 스마이트 | attack | dmg [40,50,61,73,86], attribute_bonus {undead:1.5}, strength×0.6+ether×0.6 | 24/2 |
| 22 | SK_BLOOD_STEAL 🆕 | 흡혈 검격 | attack | dmg [48,60,73,87,102], drain_ratio 0.5, strength×1.0 | 26/3 |
| 25 | SK_THUNDER_RUIN 🆕 | 뇌전 격파 | attack | dmg [58,72,87,103,120], ether×1.1 | 30/2 |
| 28 | SK_METEOR_CALL 🆕 | 유성 소환 | attack | dmg [90,110,131,153,176], ether×1.2+strength×0.8 (궁극기) | 45/5 |

JSON 스니펫 예시(SKL skills[] 요소):

```json
{
  "skill_id": "SK_HOLY_SMITE",
  "name": "성스러운 스마이트",
  "type": "attack",
  "target": "enemy",
  "max_level": 5,
  "required_level": 19,
  "base_damage": [40, 50, 61, 73, 86],
  "stat_scaling": { "strength": 0.6, "ether_sensitivity": 0.6 },
  "attribute_bonus": { "undead": 1.5 },
  "cost": { "energy": 24 },
  "cooldown": 2,
  "description": "성스러운 빛으로 내려친다. 언데드에게 큰 피해."
}
```

습득 흐름: 레벨업 시 스킬포인트+1(기존) → 습득/강화는 어드민·게임 양쪽에서 required_level 게이트 적용.

### 4.6 아이템

**신규 재료 13종** (OBJ catalog에 category "material"로 등록 — 기존 재료 6종 MAT_HERB_001/WOLF_PELT/FISH_001/SLIME_GEL/CRYSTAL_SHARD/TOWER_KEY 유지):

| object_id | 이름 | Tier | 획득처 | 용도 |
|-----------|------|------|--------|------|
| MAT_SLIME_CORE | 슬라임 핵 | D | R1 슬라임 | 잡화점 판매, CON 제작 |
| MAT_RABBIT_FUR | 들토끼 털 | D | R1/채집 | 방어구 재료 |
| MAT_BOAR_TUSK | 멧돼지 엄니 | C | R2b | 무기 재료 |
| MAT_MUSH_SPORE | 독버섯 포자 | C | R2b | CON_ANTIDOTE 역재료, 판매 |
| MAT_ALPHA_FANG | 알파늑대 송곳니 | B | 중보스#6 | WPN 재료, 칭호 증표 |
| MAT_FROG_OIL | 개구리 기름 | C | R3a | 소모품 재료 |
| MAT_SPIRIT_DUST | 정령 가루 | B | R3a 정령 | ether 관련 제작 |
| MAT_KING_SCALE | 왕의 비늘 | A | 보스#11 첫격파 | ARM 재료, M7 관련 |
| MAT_GOLEM_CORE | 골렘 핵 | B | R4b | 무기 재료 |
| MAT_KNIGHT_EMBLEM | 기사단 문장 | A | R4b 룬기사 | M8 증표 |
| MAT_SHADOW_ESSENCE | 암영 정수 | A | R5a | 최고급 제작 |
| MAT_MOONDEW | 달빛 이슬 | A | S1 달빛 정령 | M10 의식 재료(3개) |
| MAT_KING_HEART | 왕의 심장 | S | 최종보스#20 | 스테이지2 연결 아이템 |
| KEY_AWAKENING | 각성의 열쇠 | A | M9 보상(제작) | cave_depths 입장 게이트 |

**소모품 6종** (category "consumable"):

| object_id | 이름 | 효과 | 가격(gold) |
|-----------|------|------|-----------|
| CON_HERB_TEA | 허브 차 | HP+30 | 30 |
| CON_POTION_MID | 회복 물약(중) | HP+80 | 90 |
| CON_POTION_LARGE | 회복 물약(대) | HP+180 | 220 |
| CON_MP_TEA | 정령 차 | MP+40 | 120 |
| CON_ANTIDOTE | 해독제 | 독 해제 | 60 |
| CON_FATIGUE_TEA | 피로회복 차 | 피로도−30 | 150 |

소모품 사용은 기존 `useFatiguePotion`(actions.ts:758) 경로를 consumable 범용으로 확장(P2).

**에밀리 장비 6종** (category "equipment" — 데이터 선설계, 착용 효과 반영은 P3 옵션 과제):

| object_id | 이름 | 효과(설계값) | 획득 |
|-----------|------|--------------|------|
| WPN_TRAVELER_SWORD | 여행자의 검 | atk+5 | 대장장이 판매 |
| WPN_KNIGHT_SWORD | 기사단 장검 | atk+12 | MAT_BOAR_TUSK+GOLD 제작 |
| WOLF_TRIAL_BLADE | 숲의 계승자 검 | atk+20, spd+3 | 시련 S2 클리어 고유 |
| ARM_TRAVELER_COAT | 여행자 외투 | def+4 | 잡화점 |
| ARM_IRON_PLATE | 철제 흉갑 | def+10 | 제작 |
| ARM_MYSTIC_ROBE | 신비의 로브 | def+8, ether+10 | MAT_SPIRIT_DUST 제작 |

### 4.7 퀘스트 — 연계 매트릭스

**메인 12챕터** (Q_MAIN_01~12, quest_metadata.json quest_system.types "Main" 준수):

| 챕터 | 제목 | 권장 Lv | 완료 조건(=역방향 연계) | 정방향 해금(rewards.unlock_locations 신설) |
|------|------|---------|--------------------------|---------------------------------------------|
| M1 | 마을의 소리 | 1 | 주민 3인 대화(도서관/잡화점/광장) | meadow_path 오픈 |
| M2 | 초원의 첫 사냥 | 2 | 슬라임 5마리 처치 | forest_edge 길 안내(이해도 게이트 병행) |
| M3 | 숲의 수호자 | 6 | ENC_FOREST_ALPHA 격파 | lake_front 오픈 |
| M4 | 사서의 고서 | 8 | 도서관 고서 조사(Q_LIBRARIAN_01 연계) | old_tower_entrance 오픈 |
| M5 | 호수의 비밀 | 11 | lake_front 이해도 100 | lake_cave 발견 연출(EVT) |
| M6 | 동굴의 왕 | 14 | ENC_LAKE_KING(Lv16) 격파 | 각성 예고 이벤트 + R4 심화 |
| M7 | 열쇠의 파편 | 15 | MAT_TOWER_KEY 입수(사냥 드롭 or 대장장이 의뢰) | old_tower_upper 오픈 |
| M8 | 상층의 기사 | 18 | ENC_RUNE_KNIGHT 격파 | 파수꾼 조우 |
| M9 | 파수꾼의 인장 | 19 | MAT_WARDEN_SIGIL 획득 → KEY_AWAKENING 제작 | — |
| M10 | 달빛의 계시 | 21 | moonlit_grove에서 MAT_MOONDEW 3개 | cave_depths 오픈 |
| M11 | 심연의 문 | 24 | ENC_ANCIENT_GUARDIAN 격파 | 최종 심층 도달 |
| M12 | 각성 | 28 | ENC_AWAKENED_KING 격파 | 스테이지1 완료 + 2차 스테이지 티저 |

**사이드 24개**: 구역당 4개 (마을 4 / 초원 4 / 숲 4 / 호수 4 / 고탑 4 / 특수·심층 4). 예: 대장장이 가론의 무기 의뢰(무기 제작 해금), 사서 로렌의 서고 정리(TOWER_KEY 위치 암시 — 힌트 체인), 달빛 숲 발견 의뢰(Q_SIDE_MOON_01 — S1 해금 트리거).
**데일리 5종**: 허브 채집 의뢰 / 물고기 납품 / 늑대 토벌 / 도서관 정리 / 에밀리와 차 마시기(Q_DAILY_001 유지).

**연계 구현 필드(신설)**: quests[].rewards에 `unlock_locations: string[]`(LocationDef.unlock의 quest_complete과 짝), steps[].type에 "Hunt"(처치 수) 추가. 기존 `unlock_features`는 데드 필드이므로 문서화용으로 유지하되 런타임은 unlock_locations만 소비한다.

### 4.8 이벤트 트리거 확장

events_metadata.json trigger.condition.target에 신규 대상 추가:

| target | 의미 | 예시 |
|--------|------|------|
| quest.completed | 퀘스트 완료 감지 | {"target":"quest.completed","op":"==","value":"Q_MAIN_06"} → 각성 예고 이벤트 |
| location.understanding | 지역 이해도 도달 | value:"lake_front", op:">=", value:100 → 동굴 발견 연출 |
| stage.cleared | 특수 스테이지 클리어 | value:"trial_of_the_wolf" → 칭호 수여 연출 |
| user.level | 레벨 도달 | value:20 → 시련 안내 이벤트 |

기존 3종(new_game/condition/action)과 병행 — EventEditor에서 target 드롭다운 확장(P2).

### 4.9 레벨 체계 — 80시간 플레이타임 설계 (완주 기준)

**레벨 커브(코드 무수정)**: 다음 레벨 필요 EXP = `(Lv+1)×100`. 누적 EXP(Lv1→L) = `100×(L(L+1)/2 − 1)`.

| Lv | 5 | 9 | 10 | 14 | 15 | 20 | 21 | 25 | **30** |
|----|---|---|----|----|----|----|----|----|--------|
| 누적 EXP | 1,400 | 4,400 | 5,400 | 10,400 | 11,900 | 20,900 | 23,000 | 32,400 | **46,400** |

**시간 예산 (80h = 완주)**:

| 활동 | 시간 | EXP 생성 여부 |
|------|------|---------------|
| 메인 퀘스트 체인(12챕터, 대화·이동·조사 포함) | 15h | O |
| 구역 사냥/채집/탐험 루프 | 34h | O (사냥만) |
| 던전 공략 & 보스(재)도전 | 10h | O (일부) |
| 일상 퀘스트·스케줄 활동 | 10h | O (데일리 EXP) |
| 하우징·도감·수집 | 8h | X |
| 버퍼(패배 복귀·상점 왕복) | 3h | X |

**EXP 수지 (총 46,400 수렴 검산)**:

출처별 배분:

| 출처 | EXP | 산식 |
|------|-----|------|
| 메인 12개 | 8,400 | 평균 700/개 (Hard 500 기준 + 챕터 보너스) |
| 사이드 24개 | 6,000 | 평균 250/개 (Normal 200 기준) |
| 데일리·이벤트·업적 | 3,200 | 데일리 ~100/회 × 반복 + 이벤트 보너스 |
| **퀘스트 소계** | **17,600** | |
| 전투(사냥+던전) | **28,800** | 46,400 − 17,600 |

전투 EXP 28,800의 링별 분해(누적 게이트 기준):

| 구간 | 누적 요구 | 퀘스트 분 | 전투 분 | 전투 시간 | 시간당 EXP 목표 |
|------|-----------|-----------|---------|-----------|-----------------|
| R1+R2 (Lv1→9) | 4,400 | 3,000 | 1,400 | ~4h | ~350/h |
| R3 (Lv9→14) | 6,000 | 2,800 | 3,200 | ~4.5h | ~700/h |
| R4 (Lv14→21) | 12,600 | 4,000 | 8,600 | ~8.5h | ~1,000/h |
| R5+S (Lv21→30) | 23,400 | 7,800 | 15,600 | ~12.5h | ~1,250/h |
| **합계** | **46,400** | **17,600** | **28,800** | **~29.5h 전투** | — |

(전투 시간 29.5h + 채집·탐험·던전 탐색 등 비전투 체류 ≈ 34h+10h 예산과 정합)

**피로도 경제 검산** (ground.ts:76-78 공식 사용): 지속 플레이 시 피로도 공급 60/hour. 이해도 80%+ 구간에서 hunt 비용 ≈ base×0.6.

| 구역 | base cost | 실효 cost | actions/h | 조우율 | battles/h | 몬스터 평균EXP | EXP/h |
|------|-----------|-----------|-----------|--------|-----------|----------------|-------|
| R1 | 6 | ~4 | 15 | 0.50 | 7.5→5(초기) | ~30 | 150~240 |
| R2 | 8 | ~5 | 12 | 0.45 | 5~5.5 | ~75 | 380~420 |
| R3 | 9 | ~5.5 | 11 | 0.40 | 4.4 | ~145 | ~640 |
| R4 | 10 | ~6 | 10 | 0.35 | 3.5 | ~280 | ~980 |
| R5 | 12 | ~7 | 8.5 | 0.30 | 2.6 | ~450 | ~1,170 |

→ 링별 목표(350/700/1,000/1,250)와 ±20% 이내 정합. **P3에서 시뮬레이터로 재검증**하며 조우율·EXP·피로도 비용 3개 레버로 미세 보정한다. Lv30 도달 시점 설계 타깃 = M12 직전(플레이 ~75h).

### 4.10 NPC 신규 4인

npc_metadata.json `categories.support.npcs`(현재 빈 배열)에 추가. 기존 NpcDef 스키마 준수.

| id | 이름 | grade | job | 역할/연계 |
|----|------|-------|-----|-----------|
| NPC_LIBRARIAN_LOREN | 사서 로렌 | B | 도서관 사서 | M4 고서 조사, TOWER_KEY 힌트 체인, 데일리 도서관 정리 |
| NPC_MERCHANT_PERO | 잡화상 페로 | C | 행상 | 소모품 판매(village_general_shop 연동), 재료 매입 |
| NPC_BLACKSMITH_GARON | 대장장이 가론 | B | 대장장이 | 무기·방어구 제작, M7/M9 열쇠 제작 |
| NPC_GUILD_CLERK_MIA | 길드 접수원 미아 | C | 접수원 | 토벌 의뢰(데일리) 수령, 시련 S2 안내 |

### 4.11 어드민 관리 구조 (운영자 무코드 확장 보장)

**① 데이터 주도 속성 정의부** — MON 최상단 신설:

```json
{
  "attribute_defs": [
    { "id": "beast",     "name": "야수",     "color": "#8a5a44" },
    { "id": "aquatic",   "name": "수생",     "color": "#3b82f6" },
    { "id": "undead",    "name": "언데드",   "color": "#a78bfa" },
    { "id": "slime",     "name": "슬라임",   "color": "#34d399" },
    { "id": "plant",     "name": "식물",     "color": "#84cc16" },
    { "id": "spirit",    "name": "정령",     "color": "#67e8f9" },
    { "id": "construct", "name": "구조체",   "color": "#94a3b8" },
    { "id": "shadow",    "name": "그림자",   "color": "#64748b" }
  ],
  "monsters": [ ... ]
}
```

- 런타임: `getMonsters()` 계열 조회 시 attribute_defs를 읽고, 코드 상수 `MONSTER_ATTRIBUTES`(adventure-defs.ts:241)는 **폴백**으로만 유지. 속성 추가는 어드민에서 attribute_defs에 행 추가 → 즉시 게임 반영(writeMetadata → invalidateMetadataCache, metadata.ts:66-71/163).

**② 에디터 변경 매트릭스**

| 에디터(기존 8종) | 변경 내용 |
|------------------|-----------|
| MonsterEditor(monster-editor.tsx) | 속성 드롭다운을 attribute_defs 데이터 주도로 교체 + "+ 속성 추가" 인라인 폼 |
| AdventureEditor(adventure-editor.tsx) | `unlock[]` 게이트 빌더(타입 선택→필드 폼→AND 행 추가), 미해금 미리보기 문구 자동생성 확인창, 특수 스테이지 유형 플래그 |
| SkillEditor(skill-editor.tsx) | `required_level` 입력 필드 + attribute_bonus/drain_ratio 고급 필드 |
| ItemEditor(item-editor.tsx) | material/consumable/equipment 카테고리 폼 지원 |
| EventEditor(event-editor.tsx) | condition target 4종 확장(§4.8) |
| NpcRegistryEditor(npc-registry-editor.tsx) | support.npcs 편집 지원 확인(기존 기능) |
| ShopAdminEditor / MetadataEditor | 변경 없음 |
| **QuestEditor 🆕 (/admin/quests)** | 메인/사이드/데일리 CRUD, steps 편집(Hunt 타입 포함), rewards(unlock_locations 포함) 편집, **연계 매트릭스 뷰**(챕터↔지역↔특수스테이지 대응표 표시) |

**③ 운영자 자기확장 보장 장치**

1. ID 네이밍 검증: 저장 시 접두어 강제(경고) — ENC_/SK_/MAT_/CON_/WPN_/ARM_/KEY_/Q_MAIN_/Q_SIDE_/Q_DAILY_/NPC_/EVT_/BES_
2. 참조 무결성 경고: unlock.ref·drops.item·steps 대상이 다른 메타데이터에 존재하는지 교차 검증, 미존재 시 경고 표시(저장 차단은 아님)
3. 신규 항목 마법사: 각 에디터 "+ 추가" → 기본값 템플릿 복제 생성 → 수치만 수정. 본 설계의 20종 몬스터·14종 스킬·신규 지역도 전부 이 흐름으로 등록 가능해야 함(검증 기준)

---

## 5. 단계별 로드맵

| 단계 | 내용 | 산출물 | 의존 |
|------|------|--------|------|
| P0 | 본 설계 합의 (요구사항 원자화 9항목 확정 완료) | 본 설계 DN | - |
| P1 | 메타데이터 7종 적용 — ADV(신규 지역 6+unlock), MON(20종+attribute_defs), SKL(14종+required_level), OBJ(재료13/소모품6/장비6), npc(4인), quest(메인12/사이드24/데일리5), events(트리거 확장 예시) | 갱신된 data/metadata/*.json 7종 | P0 |
| P2 | 코드 확장 — ①UnlockCondition 타입+moveTo 게이트 평가+미리보기(adventure-defs.ts/adventure.ts) ②MONSTER_ATTRIBUTES 폴백화 ③required_level 검증(upgradeSkill, actions.ts:747) ④consumable 범용 사용(actions.ts:758 확장) ⑤연속 보스전 체이닝(BattleState.chain) ⑥weekday 게이트(week_number 기준) ⑦이벤트 condition target 확장 ⑧QuestEditor 신설(/admin/quests) ⑨에디터 5종 확장(§4.11②) | 빌드 성공 + 기능 동작 | P1 |
| P3 | 밸런스 검증 — Lv1→30 EXP 시뮬레이터(피로도 경제 포함)로 80h±15% 수렴 확인, E2E(지역 해금 플로우/연속 보스전/어드민 추가→게임 반영), 미달 시 조우율·EXP·피로도비용 레버 보정 | 시뮬 결과 리포트 + E2E PASS | P2 |

---

## 6. 영향도 분석

**데이터(7종)**: data/metadata/{adventure,monster,skill,object,npc,quest,events}_metadata.json — 전부 additive 위주, 기존 4종 몬스터/6종 스킬/9개 지역은 리밸런스(값 변경)만.

**코드**:

| 파일 | 변경 |
|------|------|
| src/lib/game/adventure-defs.ts | UnlockCondition/UnlockType 타입, LocationDef.unlock?, BattleState.chain?, MONSTER_ATTRIBUTES 폴백화 |
| src/lib/game/adventure.ts | moveTo() 게이트 평가 + 미리보기 메시지(adventure.ts:103~) |
| src/lib/game/ground.ts | unlock 평가 헬퍼, weekday 판정 |
| src/lib/game/battle.ts / battle-service.ts | 연속 전투 체이닝 |
| src/app/actions.ts | upgradeSkill required_level 검증(:747), consumable 사용(:758 확장) |
| src/lib/metadata.ts | attribute_defs 접근자 |
| src/components/{monster,adventure,skill,item,event}-editor.tsx | §4.11② |
| src/app/admin/quests/page.tsx 🆕 + admin-nav.tsx | QuestEditor 라우트/네비 |
| src/components/adventure-view.tsx | 미해금 지역 흐릿 표시 + 조건 툴팁 |

**영향 없음**: DB 스키마(user_state/emily_state 컬럼 불변), 레벨 커브 공식, 피로도 회복 로직, 하우징/스케줄 시스템.

## 7. 테스트/검증 계획

1. **밸런스 시뮬레이션**(P3): 시뮬 스크립트가 §4.9 파라미터로 Lv1→30 몬테카를로(조우 랜덤 반영 1,000회) 실행 → 총 플레이시간 80h±15%, Lv30 도달 시점 75h±5h 검증. 스크립트는 본 작업 폴더 test/에 저장.
2. **E2E**: ①M1 완료→meadow_path 이동 성공 ②게이트 미충족 이동 거부 + 부족 조건 메시지 노출 ③MAT_TOWER_KEY 획득→old_tower_upper 입장 ④시련 3연전 클리어/중도 패배 복귀 ⑤주말 외 moonlit_grove 입장 거부 ⑥어드민에서 몬스터 신규 추가→게임 조우 풀 반영.
3. **회귀**: 기존 9개 지역 이동/사냥 루프/E2E 59건(16_01 계획서 실적) 재통과.

## 8. 리스크 및 제약

1. **EXP 밸런스 편차**: §4.9 수치는 설계 타깃. 실제 플레이 패턴(수동 배틀 관전 시간 등)에 따라 ±20% 오차 가능 → P3 시뮬레이터로 보정 필수.
2. **연속 보스전**: BattleState가 단일 적 전제(battle.ts) — chain 필드 확장 시 carry_mp/active_battle 저장 경로(ground.ts:304-315) 회귀 주의.
3. **주간 한정 판정 기준**: user_state.week_number(게임 내 주차) 기준으로 설계 — 실시간 달력 아님. 운영자 안내 필요.
4. **unlock_features 데드 필드**: 기존 퀘스트 3개가 보유 — 런타임 미소비 확인됨. 신규 unlock_locations로 대체하되 구필드 삭제하지 않음(호환).
5. **장비 시스템 미구현**: §4.6 장비 6종은 데이터 선설계이며 착용 효과(deriveEmilyCombat 반영)는 P3 옵션 과제 — 미구현 시 판매용 골드 가치로만 존재.
6. **어드민 검증 한계**: 참조 무결성은 경고 수준(차단 아님) — 잘못된 ref 저장 시 런타임 안전 폴백(조회 실패 시 조우 풀 제외) 필요.

---

## 실행 로그(수행일·작업자)

| 수행일 | 작업자 | 내용 |
|--------|--------|------|
| 2026-08-26 | ox-alpha | 설계 문서 초기 작성 (P0 완료) |
| 2026-08-26 | ox-alpha | **P1 완료** — 메타데이터 7종 적용: monster(20종+attribute_defs 8속성), skill(14종+required_level/attribute_bonus/drain_ratio), adventure(지역 15개=기존9+신규6, unlock 게이트 8개 지역, trial 체인), object(재료 23/소모품 6/장비 6 카테고리 신설), npc(4인), quest(43개: 메인14·사이드24·데일리5, 메인 EXP 합계 9,000), events(5종, quest.completed 트리거 포함) |
| 2026-08-26 | ox-alpha | **P2 완료** — 코드: adventure-defs(UnlockCondition/TrialDef/SkillDef 확장/BattleState.chain/completedQuests), unlock.ts 신설(6종 게이트 평가+게임내요일 판정), moveTo 게이트 평가+미리보기, battle-service 연속보스전 체이닝+startTrialService, actions(startTrial/completeQuest/useConsumable/previewLocationGates), events.ts quest.completed 해석, metadata.ts(getQuests/getQuestDef/getMonsterAttributeDefs), QuestEditor(/admin/quests) 신설, 에디터 확장(스킬 required_level·몬스터 attribute_defs 시드·지도 unlock 빌더·게임화면 잠금 미리보기) |
| 2026-08-26 | ox-alpha | **검증** — tsc 오류 0(src), next build 성공(/admin/quests 라우트 포함). E2E 클린 리셋 실행: adventure-ground+battle+admin-layout 26건 중 **24 통과**, 실패 2건은 기존 결함·타이밍 flaky로 분리 확인(battle:290 자동배틀 — git stash 재현으로 선존재 입증 / ground:381 이벤트 스킵 — 콜드컴파일 타이밍, 재실행 시 통과 이력 있음). 테스트 갱신 3건: ground 지역이동(Q_MAIN_03 게이트 반영), 채집(1/4→1/5 해금), 사냥(물괴 리밸런스 반영 패치) |

### P3 잔여 (다음 수행 대상)

- Lv1→30 EXP 몬테카를로 시뮬레이터(80h±15% 수렴 검증)
- 이벤트 스킵 flaky 원인 제거(콜드컴파일 대기 로직)
- 자동배틀 관전 결과 패널 미갱신 선존재 결함 추적
