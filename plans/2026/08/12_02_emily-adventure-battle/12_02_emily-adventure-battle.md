# 계획서 — 1차 전투 시스템 구성 (턴제 전투 + 속도 2연타 + LoL식 스킬/스탯/레벨)

> 상태: Todo | 작성일: 2026-08-12
> 작업 유형: E (DB 마이그레이션 — emily_state에 스킬/경험치/스킬포인트 연동) + B
> 선행: `C:\dev\emily\plans\2026\08\11_01_emily-adventure\11_01_emily-adventure.md`, `C:\dev\emily\plans\2026\08\12_01_emily-adventure-city\12_01_emily-adventure-city.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-12 | 전체 | 최초 작성 |

---

## 요구사항 원자화

> 사용자 원문: 1차 전투 시스템 구성(스텟과 스킬의 영향과 턴제 속도의 차이 등 상세 구성)에 대한 계획서를 앞(모험) 내용과 연계해 작성해줘.
>
> 사용자 추가 확정: ①속도 = **선턴 + 속도 차이로 2연속 공격(double action)** 가능해야 함. ②스킬 = **스탯·스킬 레벨·사용자(캐릭터) 레벨의 영향을 받는 LoL식 스케일링**이어야 함.
>
> 사용자 확정(질문 답변): ①전투 통합 = **전투형 인카운터 신설**(`type: "battle"`, 스탯 판정형과 공존). ②전투 스탯 = **기존 7스탯 파생**(DB 전투 전용 컬럼 추가 지양). ③스킬 = **skill_metadata.json 신규** + 에밀리 기본 스킬 3~5종. ④적 = **NPC 레지스트리 확장**(enemy 카테고리). ⑤보상 = **골드/아이템/경험치**.

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 인카운터에 `type: "stat_check" | "battle"`이 구분되고, 전투형이 배틀 플로우로 이어지는가? | Y | |
| 1.2 | 전투 스탯(HP/ATK/MAG/DEF/SPD)이 기존 에밀리 7스탯에서 파생 계산되는가? | Y | |
| 1.3 | SPD 높은 쪽이 선턴을 잡고, SPD 비율 임계값 이상이면 2연속 공격하는가? | Y | |
| 1.4 | 스킬 피해가 `base[rank] + stat_ratio×스탯 + level_scaling×레벨`로 계산되는가? | Y | |
| 1.5 | 스킬 레벨(rank 1~5)이 존재하고, 레벨업 시 스킬 포인트로 투자 가능한가? | Y | |
| 1.6 | 전투 승리 시 골드/아이템/경험치를 획득하고, 경험치가 레벨업으로 이어지는가? | Y | |
| 2.1 | 적(enemy)이 NPC 레지스트리 enemy 카테고리에 정의되고 검증되는가? | Y | |
| 2.2 | 전투 상태(체력/행동/라운드)가 슬롯별로 영속화·복원되는가? | Y | |
| 2.3 | 배틀 UI(HP/SPD/스킬 버튼/턴 로그)가 모험 화면에 렌더되는가? | Y | |
| 2.4 | E2E로 선턴·2연타·스킬 데미지·승리 보상이 검증되는가? | Y | |

---

## 1. 배경 및 목적

- 11_01의 인카운터는 **스탯 판정형**(선택지 1회로 성공/실패 결정)이다. 세계에 전투가 필요해지는 지점(야생/던전/몬스터)에서 **턴제 전투**를 제공해야 긴장감과 성장 재미가 생긴다.
- 사용자는 **LoL의 전투 공식**을 모델로 삼았다:
  1. **스탯**: 데미지의 계수(ratio)로 작용.
  2. **스킬 레벨**: 스킬마다 랭크(1~5)가 있어 랭크가 오를수록 base 데미지 증가 (LoL Q/W/E 랭크 구조).
  3. **캐릭터 레벨**: 레벨이 오를수록 전반적인 성장(scaling) — LoL 챔피언 레벨 구조.
- **속도 차이**는 단순 선턴을 넘어, 빠른 캐릭터가 **연속으로 행동**할 수 있는 장치로 설계.
- 이번 작업의 목표:
  1. **전투형 인카운터**: 인카운터에 `battle` 타입을 신설하고, 턴제 전투 파이프라인(시작→라운드→승패→보상) 구현.
  2. **전투 스탯 파생**: 기존 에밀리 스탯에서 HP/ATK/MAG/DEF/SPD를 계산(DB 전투 컬럼 최소화).
  3. **속도 시스템**: SPD 내림차순 선턴 + SPD 비율 ≥ 임계값 시 2연속 공격(double action).
  4. **스킬 시스템**: `skill_metadata.json` + rank 1~5 + 스킬 포인트 + LoL식 데미지 공식.
  5. **적 정의**: NPC 레지스트리 `enemy` 카테고리 확장 + 전투 스탯/스킬/경험치/보상.
  6. **경험치/레벨업**: 전투 경험치 → `emily_state.level` 성장 + 스킬 포인트 지급.

---

## 2. 현재 시스템 분석 (실측)

- **모험 시스템 (11_01)**:
  - `resolveEncounter`(`src/lib/game/adventure.ts`): `check` 평가 → 성공/실패 → rewards 적용(emily 스탯 clamp, gold/ether, items=findCatalogObject 검증) → completedEncounters → logAction("adventure_cleared") → autoSave → refreshPendingEvents.
  - `EncounterDef`: `encounter_id/name/intro(DSL)/choices[{label, check, success, failure}]`.
- **에밀리 스탯** (`emily_state`): `energy(기본 85)/affection(75)/knowledge(45)/wisdom(72)/strength(20)/etherSensitivity(65)/selfControl(85)` + `level(1)` + `sensitivity(0.9)`.
  - **레벨 컬럼은 존재하나 경험치 컬럼 없음** → 경험치 누적 방식 설계 필요.
- **NPC 레지스트리** (`npc_metadata.json`, `event-defs.ts`):
  - `NPC_GRADES = C~SSS`, `NPC_GRADE_MAX = {C:50,...,SSS:100}`, `NPC_STAT_KEYS` 7종.
  - `NpcDef.stats: Partial<Record<NpcStatKey, NpcStat>>` (`{current, max}`).
  - `validateNpc`(actions.ts:678-702) — grade/스탯 화이트리스트·상한 검증.
- **효과/보상 처리**: `EMILY_STAT_COLUMNS`(effects.ts:22-31) — 스탯 매핑 테이블 재사용. `clamp`(state.ts). `logAction`/`checkBadges`(log.ts). `autoSave`(slot.ts). `refreshPendingEventsForActiveSlot`(events.ts).
- **경제**: gold/ether(+crystal). **카탈로그**: `object_metadata.json` `categories[].objects[]` — 아이템 보상에 `findCatalogObject` 재사용.
- **UI**: adventure-view.tsx(모험 화면), card/badge/button/progress/select, toast+router.refresh 패턴.
- **전투/스킬/속도 관련 기존 코드 없음** (신규 설계).

---

## 3. 구현 상세

### 3.1 전투 정의 — EncounterDef 확장 + battle 메타

`adventure_metadata.json`의 인카운터에 `type` 필드 추가:

```jsonc
{
  "encounter_id": "ENC_WOLF_BATTLE_01",
  "name": "늑대 무리",
  "type": "battle",                          // 신규: "stat_check"(기본) | "battle"
  "intro": ["/설명 어두운 숲에서 늑대 무리가 에밀리를 둘러쌌다."],
  "battle": {                                 // type === "battle" 시 필수
    "enemy_ids": ["ENEMY_WOLF_01"],
    "on_win": { "gold": 120, "ether": 10, "items": ["OBJ_LOOT_01"], "experience": 40 },
    "on_lose": { "emily": { "energy": -20 } }
  }
}
```

- `adventure-defs.ts`에 타입 추가:
  - `BattleRewards { gold?: number; ether?: number; items?: string[]; experience?: number }` (기존 `AdventureReward`와 별도 — experience 포함).
  - `BattleEncounter { enemy_ids: string[]; on_win: BattleRewards; on_lose?: Partial<AdventureReward> }`.
  - `EncounterDef`에 `type?: "stat_check" | "battle"`(기본 "stat_check") + `battle?: BattleEncounter`.
- **기존 판정형 인카운터는 무변경**(type 생략 시 stat_check).
- `resolveEncounter`는 `type === "battle"`이면 배틀 시작 함수로 분기.

### 3.2 전투 스탯 파생 (기존 7스탯 기반)

```ts
// src/lib/game/battle.ts
function deriveCombatStats(emily): CombatStats {
  return {
    maxHp: 50 + emily.energy * 2,        // 100~250 (기존 스탯 파생)
    hp: 50 + emily.energy * 2,           // 전투 시작 시 max
    atk: emily.strength,                  // 물리 공격력
    mag: emily.etherSensitivity,          // 마법 공격력 (AP)
    def: emily.wisdom,                    // 물리 방어력
    spd: emily.energy / 3 + emily.wisdom / 4 + emily.selfControl / 4,  // 파생 SPD
  };
}
```

- **최대 HP**: `50 + energy × 2` (권장안 확정 — energy(0~100)를 그대로 HP로 쓰면 전투가 지나치게 짧아짐). 현재 HP는 전투 상태에서 별도 관리.
- **에밀리 파생**: HP/ATK/MAG/DEF/SPD를 위 공식으로 계산. **DB 컬럼 추가 없음** (마이그레이션은 스킬/경험치 연동 부분만).
- **적(enemy) 파생**: NPC 레지스트리 enemy 카테고리에 **전투 스탯을 명시**하는 대신, grade 기반 자동 파생 허용:
  - `enemyHp = 40 + gradeBase`, `enemyAtk = gradeBase × 1.2`, `enemySpd = gradeBase` 등.
  - 단, 개별 적은 `stats`(기존 필드)로 스탯을 **오버라이드**할 수 있음 (NPC 검증 로직 재사용).

### 3.3 속도(SPD) 시스템 — 선턴 + 2연속 공격

```
speedRatio = mySPD / enemySPD
spd > enemySpd   → 선턴 (동률이면 에밀리 우선)
speedRatio >= 1.5 → 나의 턴 직후 즉시 1회 추가 행동 (double action)
```

- **턴 진행 규칙**:
  1. 각 라운드 시작 시 SPD 내림차순으로 행동 순서 결정.
  2. 빠른 쪽이 `speedRatio >= 1.5`(기본값)이면 **행동을 한 번 더** 수행 후 상대 턴.
  3. **1라운드당 추가 행동 최대 1회** 제한 (무한 연속 공격 방지).
- **임계값 상수**: `battle_metadata.json`(신규, 또는 adventure 메타 내 `battle_settings`)로 `double_action_ratio`(기본 1.5)·`max_double_action_per_round`(기본 1) 관리 — 밸런스 조정 용이.
- **검증**: E2E에서 SPD를 임시 조작해 "선턴 + 2연타" 시나리오 확인.

### 3.4 스킬 시스템 — `skill_metadata.json` + LoL식 데미지 공식

#### 메타데이터

```jsonc
{
  "skills": [
    {
      "skill_id": "SK_POWER_STRIKE",
      "name": "파워 스트라이크",
      "type": "attack",                     // attack | heal | buff | debuff
      "target": "enemy",                    // enemy | self
      "max_level": 5,                       // LoL Q/W/E 랭크 구조
      "base_damage": [20, 40, 60, 80, 100], // rank 1~5별 base (혹은 "base" + "per_level")
      "stat_scaling": { "strength": 0.8 },  // 스탯 계수 (물리)
      "level_scaling": 2.0,                 // 캐릭터 레벨 계수
      "cost": { "energy": 5 },              // 스킬 사용 비용 (에밀리 에너지/전투 마나)
      "cooldown": 0,                        // 사용 후 대기 라운드 (0 = 없음)
      "description": "힘을 실은 일격"
    }
  ]
}
```

- `METADATA_CATEGORIES`에 `"skill"` 추가 (actions.ts `validateMetadataStructure`에 `validateSkillFile` 추가).
- `SkillDef` 타입: `skill_id/name/type/target/max_level/base_damage(배열)/stat_scaling(Record<스탯키, 계수>)/level_scaling/cost{energy?}/cooldown/description`.

#### 데미지 공식 (LoL식)

```
피해량 = base[rank-1]
       + Σ(stat_ratio × 해당 스탯)     // stat_scaling: { strength: 0.8 } → 0.8 × strength
       + level_scaling × 캐릭터 레벨
방어 반영 = max(0, 피해량 - (enemyDef × 0.5))    // 방어율: def/(def+100) 형태로 완만화 선택
```

- **base[rank-1]**: 스킬 레벨(rank)에 따른 고정 데미지 — **스킬 레벨의 영향**.
- **stat_ratio × 스탯**: 스탯 계수 — **스탯의 영향**.
- **level_scaling × 레벨**: 캐릭터 레벨 보정 — **레벨의 영향**.
- 예: `SK_POWER_STRIKE` rank 3, strength 60, level 5 → `60 + 0.8×60 + 2.0×5 = 118` (방어 반영 전).

#### 스킬 레벨/스킬 포인트

- **스킬 레벨(rank)**: 스킬별 독립 레벨 1~`max_level`. rank가 오를수록 `base_damage`/효과 증가 (LoL Q/W/E 5랭크).
- **스킬 포인트 획득**: **캐릭터 레벨업 시 +1** (예: 2레벨부터 매 레벨업마다). `emily_state`에 `skill_points` 컬럼으로 저장.
- **투자**: 플레이어가 스킬 선택 후 "강화" 시 rank 상승 (`upgradeSkill` 액션).
- **에밀리 기본 스킬 (3~5종)**:
  - `SK_POWER_STRIKE` — 물리 공격 (stat_scaling: strength).
  - `SK_MAGIC_ARROW` — 마법 공격 (stat_scaling: ether_sensitivity, cost energy).
  - `SK_SELF_HEAL` — 회복 (stat_scaling: wisdom, 자신 HP 회복).
  - `SK_GUARD` — 방어 버프 (다음 피해 감소, cost energy).
  - `SK_FOCUS` — SPD 버프 (speedRatio/연타 확률 보조, 선택).

### 3.5 적(enemy) 정의 — NPC 레지스트리 확장

`npc_metadata.json`에 `enemy` 카테고리 추가 (기존 `main`/`support`와 병렬):

```jsonc
{
  "categories": {
    "enemy": {
      "name": "몬스터/적",
      "description": "전투 인카운터의 적",
      "npcs": [
        {
          "id": "ENEMY_WOLF_01",
          "name": "숲의 늑대",
          "grade": "B",
          "job": "야수",
          "affiliation": "입구의 숲",
          "stats": {
            "energy": { "current": 40, "max": 40 },   // 적 HP
            "strength": { "current": 22, "max": 60 },  // 적 ATK
            "wisdom": { "current": 10, "max": 60 },    // 적 DEF
            "ether_sensitivity": { "current": 0, "max": 60 }
          },
          "skills": ["ENEMY_BITE_01"],
          "experience": 30,
          "description": "마을 외곽 숲을 배회하는 늑대"
        }
      ]
    }
  }
}
```

- **전투 필드 확장** (`NpcDef`에 선택 필드): `skills?: string[]`(skill_metadata 참조), `experience?: number`.
- `validateNpc`에 `skills`/`experience` 선택 필드 검증 추가 (skills는 skill_metadata에 존재해야 함).
- **적 전투 스탯**: grade 기반 자동 파생 OR `stats` 오버라이드 (위 3.2).
- **보스/던전 몬스터**는 후속(12_03 던전 계획서 등)으로 확장.

### 3.6 전투 로직 — 신규 `src/lib/game/battle.ts`

```ts
export interface BattleState {
  battleId: string;
  encounterId: string;
  emily: { hp: number; maxHp: number; atk: number; mag: number; def: number; spd: number };
  enemies: EnemyCombatant[];        // { id, name, hp, maxHp, atk, def, spd, skills }
  round: number;
  turnQueue: ("emily" | string)[];  // SPD 내림차순 (적 id)
  doubleActionUsed: boolean;        // 라운드당 추가 행동 1회 제한
  done: boolean;
  result?: "win" | "lose" | "flee";
}
```

- **함수**:
  - `startBattle(slotId, encounterId)`: 적 로드(NPC enemy), `deriveCombatStats`, turnQueue 계산(SPD 내림차순), 전투 상태 저장.
  - `emilyAction(slotId, { type: "attack" | "skill", skillId? })`: 데미지 계산(3.4 공식)→적 HP 감소→적 사망 판정→턴 전환(2연타 확인).
  - `enemyTurn(slotId, enemyId, skillId?)`: 적 공격(기본 공격/등록 스킬)→에밀리 HP 감소→패배 판정.
  - `flee(slotId)`: 도망 성공률(SPD 비율 기반, 기본 70%)→실패 시 턴 전환.
  - `endBattle(slotId)`: 승리 시 `on_win` 보상 적용(골드/아이템/경험치→`adventure_state` 누적)→`logAction("battle_won")`→`checkBadges`→`autoSave`→`refreshPendingEventsForActiveSlot`. 패배 시 `on_lose` 보상 + 상태 반영.
  - `getActiveBattle(slotId)`/`clearActiveBattle(slotId)`.
- **전투 상태 영속화**: `adventure_state` JSON 내 `active_battle: BattleState` 필드로 저장(진행 중 전투 복원 가능). 전투 완료 시 제거. (전투 중 이탈 시 복원: 재진입 시 `active_battle` 있으면 재개.)

### 3.7 경험치/레벨업 — `emily_state` 마이그레이션

- **컬럼 추가** (`schema.ts` emilyState):
  - `experience: integer("experience").notNull().default(0)`.
  - `skillPoints: integer("skill_points").notNull().default(0)`.
- **레벨업 공식**: `requiredExp = 100 + (level - 1) * 50` (누적). 레벨업 시:
  - `emilyState.level +1`.
  - `skillPoints +1` (스킬 투자용).
  - (선택) 스탯 소폭 성장 — 1차는 레벨 자체가 데미지 scaling에 반영되므로 추가 스탯 보정 불필요.
- **마이그레이션**: `ensureEmilyStateColumns`(db/index.ts)에 ALTER 2건 추가 (type-e). `copySlotData`/`autoSave`는 emily_state 전체 행 복사 → 무변경.

### 3.8 서버 액션 — `src/app/actions.ts`

- `startBattle(encounterId)`: 현재 지역 소속·미완료 검증→`startBattleForActiveSlot`.
- `emilyBattleAction(action: "attack" | "skill", skillId?)`: `emilyActionForActiveSlot`.
- `fleeBattle()`: `fleeForActiveSlot`.
- 반환 `ActionResponse` + `battleState?`/`result?`(승패)/`rewards?`/`newBadges?`/`pendingEventId?`.
- battle.ts 내부에서 `refreshPendingEvents` 처리 → 액션에서 이중 호출 방지.

### 3.9 배틀 UI — `adventure-view.tsx` 확장

- 전투형 인카운터 선택 시 **배틀 패널**로 전환:
  - 상단: 라운드/적 HP 바(progress) + 에밀리 HP 바 + SPD 표시(누가 선턴인지 표기).
  - 행동 버튼: **공격**(기본 ATK), **스킬**(스킬 버튼 — 비용/쿨다운 표시, 스킬 레벨·스탯·레벨 기반 예상 데미지), **도망**.
  - 턴 로그: 공격/스킬/피해/2연타 메시지 목록 (스크롤).
  - 승리/패배 화면: 결과 텍스트 + 보상 요약(골드/아이템/경험치, 레벨업 시 안내).
- `useState`+`useTransition`+`router.refresh()` 패턴, toast(sonner) 사용.

### 3.10 문서 갱신

- `plans/2026/08/_index.md`에 `12_02_emily-adventure-battle` 행 추가(상태 Todo).

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | `skill_metadata.json` + SkillDef 타입 + METADATA_CATEGORIES "skill" + 검증 | - |
| 2 | npc_metadata.json enemy 카테고리 + NpcDef 전투 필드 + validateNpc 확장 | 1 |
| 3 | EncounterDef `type: "battle"` + BattleEncounter 타입 + adventure_metadata 시드 전투 | 2 |
| 4 | `battle.ts`: 전투 스탯 파생 + SPD/2연타 + 데미지 공식 + 라운드 루프 | 3 |
| 5 | emily_state `experience`/`skill_points` 마이그레이션 + 레벨업 로직 | 4 |
| 6 | 서버 액션: startBattle/emilyBattleAction/fleeBattle | 4,5 |
| 7 | `upgradeSkill` 액션 + 스킬 포인트 투자 | 5 |
| 8 | 배틀 UI (adventure-view 확장) | 6,7 |
| 9 | E2E (tests/adventure-battle.spec.ts) | 8 |
| 10 | 계획서/인덱스 + 전체 회귀 | 9 |

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `data/metadata/skill_metadata.json` | CREATE | 스킬 정의 (에밀리 기본 3~5종) |
| `data/metadata/adventure_metadata.json` | TO_MODIFY | 전투형 인카운터 시드 |
| `data/metadata/npc_metadata.json` | TO_MODIFY | enemy 카테고리 (몬스터) |
| `src/lib/game/adventure-defs.ts` | TO_MODIFY | EncounterDef(battle) + SkillDef 연동 |
| `src/lib/game/battle.ts` | CREATE | 전투 파생/SPD/데미지/라운드 |
| `src/lib/metadata.ts` | TO_MODIFY | skill 카테고리 + getSkills/getSkill |
| `src/db/schema.ts` | TO_MODIFY | emilyState experience/skillPoints |
| `src/db/index.ts` | TO_MODIFY | emily_state DDL/copy/ALTER |
| `src/app/actions.ts` | TO_MODIFY | startBattle/emilyBattleAction/fleeBattle/upgradeSkill |
| `src/lib/game/adventure.ts` | TO_MODIFY | resolveEncounter 배틀 분기 |
| `src/components/adventure-view.tsx` | TO_MODIFY | 배틀 패널 |
| `tests/adventure-battle.spec.ts` | CREATE | E2E |
| `plans/2026/08/_index.md` | TO_MODIFY | 인덱스 행 추가 |

**무변경**: `copySlotData`/`autoSave`(emily_state 전체 행 복사), `effects.ts` EMILY_STAT_COLUMNS(재사용), `script.ts`/`event-defs.ts`, 11_01 `moveTo`.

## 6. 테스트/검증 계획

- **신규 `tests/adventure-battle.spec.ts`**:
  - 전투형 인카운터 시작 → 배틀 패널 렌더.
  - 선턴: SPD 임시 조작 → 에밀리 선턴 확인 / 적 선턴 시나리오.
  - **2연타**: speedRatio ≥ 1.5로 SPD 조작 → 에밀리가 연속 2회 행동하는지 확인.
  - 스킬 데미지: rank/스탯/레벨 기대값 대비 피해 계산 검증 (공식 단위 테스트 포함).
  - 스킬 레벨업: 경험치 누적 → 레벨업 → skillPoints 지급 → upgradeSkill로 rank 상승.
  - 승리: 골드/아이템/경험치 반영, 패배: on_lose 반영, 도망: 위치 유지.
  - 저장/로드 후 `active_battle` 복원.
- **회귀**: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npx playwright test --workers=1` 전체.
- **공식 단위 테스트**: battle.ts 데미지 계산은 순수 함수로 분리해 단위 테스트(add 파일 또는 테스트 내 인라인 검증).

## 7. 리스크 및 제약

- **밸런스(불확실성)**: 2연타 임계값(1.5)·스킬 계수·레벨 스케일링은 시행착오 필요 → 모든 수치를 메타데이터/상수(`battle_settings`)로 추출해 조정 용이하게 설계.
- **마이그레이션**: `experience`/`skill_points`는 DEFAULT 0으로 추가 → 기존 슬롯 자동 보정(ensureEmilyStateColumns ALTER). NULL 처리 포함.
- **전투 상태 손실**: 전투 중 이탈/새로고침 → `active_battle`을 adventure_state에 영속화해 복원. 활성 전투 중 다른 인카운터 시작 차단.
- **적 참조 무결성**: `enemy_ids`가 NPC enemy 카테고리에 없으면 전투 시작 실패 → validateMetadataStructure("adventure")에 참조 검증.
- **스킬 참조 무결성**: 적 스킬/보상 스킬이 skill_metadata에 없으면 무시 + 경고 (배틀 중 예외 방지).
- **레벨업 연속**: 경험치가 크게 쌓이면 다중 레벨업 → while 루프로 연속 처리하고 스킬포인트 누적 지급.
- **동률 SPD**: 에밀리 우선 규칙 명시.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-12 |
| 작업자 | opencode |
| 수행 명령어 | (수행 후 기록) |
| 산출물 경로 | (수행 후 기록) |
| 핵심 수치 | (수행 후 기록 — 전투 E2E 건수, 전체 회귀 결과 등) |
