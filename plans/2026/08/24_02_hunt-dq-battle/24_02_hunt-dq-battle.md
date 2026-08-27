# 계획서 — 사냥터 DQ 턴제 배틀 + 동적 조우 확률

> 상태: Done | 작성일: 2026-08-24
> 작업 유형: B (기능) + E (emily_state.skill_points 마이그레이션)
> 선행: `C:\dev\emily\plans\2026\08\12_02_emily-adventure-battle\12_02_emily-adventure-battle.md` (Todo — 본 계획서가 데이터 레이어 현실을 반영해 재설계·부분 흡수)

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-24 | 전체 | 최초 작성 (사용자 확정: 수동+자동 겸용, 몬스터별 개별 출현확률, 12_02 전체 선행, 잡 일시정지→재개) |
| 2026-08-24 | §3.2 MP 설계 | 사용자 지시 반영: MP는 knowledge(INT)+wisdom(WIS) 파생, D&D 5e 모디파이어 이식. 성장원 = 스탯+장비훅+소비성 아이템 |
| 2026-08-24 | §3 구현/검증 | 구현 완료. 사용자 버그 보고 3건(게이지·피로도·전투 미표시) 조치: E2E 환경 오염 정리, parseAdventureState 필드 보존, 락 데드락 제거, 차단 시 오버레이 즉시 복원, 고아 전투 자가 치료, 일시정지 게이지 고정. 실환자 시나리오 검증 7/7 PASS |

---

## 요구사항 원자화

> 사용자 원문: "배틀이 특정 확률로 맵과 몬스터 속성, 그리고 캐릭터 속성에 따라 출현 확률이 변경되며 발생해야 한다. 화면은 드래곤퀘스트 느낌으로."
>
> 사용자 확정: ①수동+자동 겸용(자동배틀 OFF=커맨드 직접 선택, ON=관전) ②몬스터별 발생 확률이 별도 존재하고 사용자 특성·스킬·레벨로 증감 ③12_02 턴제 엔진 전체 선행 ④조우 시 잡 일시정지→승리 후 재개 ⑤MP는 별도 스탯(knowledge+wisdom) 파생, D&D 룰 준용 ⑥적 스킬은 적 설정(monster_metadata.json)에서 use_rate/cooldown 구성

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 같은 사냥터에서 서로 다른 몬스터가 다른 출현 확률을 가지는가? | Y | |
| 1.2 | 같은 몬스터라도 에밀리 레벨이 변하면 출현 확률이 달라지는가? | Y | |
| 1.3 | 에밀리 스탯(knowledge/wisdom/strength/ether_sensitivity)에 따라 출현 확률이 달라지는가? | Y | |
| 1.4 | 보유 스킬(SK_STEALTH 등 encounter_mult)이 출현 확률을 감소시키는가? | Y | |
| 1.5 | 지역(location.danger)마다 조우율 배율이 다른가? | Y | |
| 2.1 | 자동배틀 OFF 시 오버레이에서 공격/스킬/방어/도망/아이템 커맨드를 직접 선택하는가? | Y | |
| 2.2 | SPD가 높은 쪽이 선턴을 가지며 speedRatio ≥ 1.5에서 2연속 행동하는가 (라운드당 1회)? | Y | |
| 2.3 | 스킬 피해 = base[rank-1] + Σ(stat_scaling×stat) + level_scaling×level − defense×0.5 인가? | Y | |
| 2.4 | maxMp = clamp(12 + statMod(knowledge)×3 + statMod(wisdom)×3, 5, 80) 으로 계산되는가? | Y | |
| 2.5 | 적 스킬 발동이 monster_metadata.json의 use_rate/cooldown에 따르는가? | Y | |
| 3.1 | 조우 시 잡이 paused 되고 승리/도망 후 남은 턴이 자동 실행되는가? | Y | |
| 3.2 | 패배 시 stoppedReason=battle_lost로 활동이 중단되는가? | Y | |
| 3.3 | 전투 중 새로고침하면 active_battle이 복원되는가? | Y | |
| 4.1 | 레벨업 시 skill_points가 지급되고 upgradeSkill로 rank 상승하는가? | Y | |
| 4.2 | 들풀(MAT_HERB_001)을 전투 중 사용해 MP+8 회복되는가? | Y | |

---

## 1. 실측 기반 현황 (2026-08-24 검증)

**이미 존재 (재활용):**
- `skill_metadata.json` 5종(rank 배열·stat_scaling·cost.energy·cooldown·effects) + `SkillDef`(src/lib/game/adventure-defs.ts:183) + `getSkills/getSkill`(src/lib/metadata.ts:383-388) + METADATA_CATEGORIES "skill"/"monster"(:29-50)
- `MonsterDef` 전투 스탯 hp/attack/defense/magic/speed + skills[] + rewards(adventure-defs.ts:134-161), 몬스터→스킬 참조 검증(src/app/actions.ts:1091)
- `user_state.experience` 컬럼(src/db/schema.ts:23) + grantRewards 단일 레벨업(src/lib/game/ground.ts:66-98, threshold `(level+1)*100`)
- 즉시모드 startGroundAction(ground.ts:271) / 잡모드 ground-job.ts(withSlotLock 직렬화 :33, tick :129, finalize :292)

**누락분:** magic/speed/mp 파생, 턴제 엔진, emily_state.skill_points, 동적 조우 확률(spawn_weight/danger/encounter_mult/battle_settings), active_battle 영속화, 잡 paused, DQ 오버레이, battleAction/upgradeSkill 액션.

## 2. 설계 결정 (사용자 확정 포함)

### 2.1 D&D 5e 준용 능력치 변환
```ts
// 0~100 스탯 → D&D −5~+5 수정치 밴드 (D&D floor((score-10)/2) 동형)
statMod(v) = Math.floor((v - 50) / 10)
```
- knowledge=INT, wisdom=WIS, strength=STR(물리), ether_sensitivity=주문 위력 주계수

### 2.2 MP (사용자 확정: 지식+지혜 파생 / 성장원 스탯+장비+소비성 아이템)
```
maxMp = clamp(12 + statMod(knowledge)×3 + statMod(wisdom)×3 + equipBonus, 5, 80)
equipBonus = 0 (장비 시스템 미구현 — 훅만 확보)
기본값 예: 12 + (-1)×3 + (+2)×3 = 15 MP (스킬 cost 8~15와 균형)
```
- 이월 규칙: 활동(잡) 시작 시 full → 전투 간 잔여 유지(`AdventureState.battle_mp`) → 물약 의미 부여
- 소비성 아이템: MAT_HERB_001(들풀) 전투 중 사용 시 MP+8. 신규 메타데이터 없음
- 디버프 판정(D&D Spell DC 감각): 성공률 = clamp(0.7 + statMod(wisdom)×0.05, 0.3, 0.95). 적 디버프는 monster.magic 기준

### 2.3 SPD 규칙 (12_02 §3.3 계승)
선턴 = speed 비교(동률 에밀리 우선). speedRatio ≥ double_action_ratio(기본 1.5) → 행동 후 즉시 1회 추가, 라운드당 최대 1회.

### 2.4 데미지 (12_02 §3.4 계승)
```
물리 = base[rank-1] + Σ(stat_scaling×STR) + level_scaling×level − target.defense×0.5
마법 = base[rank-1] + Σ(stat_scaling×ether_sensitivity) + level_scaling×level − target.magic×0.5
min 1. 회복 = heal[rank-1] + Σ(stat_scaling×wisdom) + level_scaling×level
buff/debuff = effects[].value[rank-1], unit flat/percent, duration 라운드 관리
```

### 2.5 동적 조우 확률 (사용자 확정: 몬스터별 개별 확률 × 캐릭터 특성/스킬/레벨)
```
w_m = spawn_weight_m × danger(loc) × levelGap × affinity × Π(보유 encounter_mult)
levelGap = clamp(1 − (emilyLv − m.level)×gap_factor, min_gap, max_gap)   [0.07 / 0.35 / 1.9]
affinity = 1 + (주스탯−50)/affinity_div   [야수→strength, 수생·언데드→ether_sensitivity, div=200]
P(조우) = clamp(encounter_rate(action) × (Σw_m / Σ(spawn_weight×danger))^damp, cap_min, cap_max)   [damp 0.5 / 0.05 / 0.95]
P(m|조우) = w_m / Σw_m   ← ground.ts:215 균등 랜덤 대체
```
hunt는 rate 전체, explore는 ×0.3 (기존 ground.ts:210 유지). 이해도 reveal 게이팅 유지.

### 2.6 적 AI (사용자 확정: 적 설정에서 구성)
```jsonc
"skills": [{ "skill_id": "SK_POWER_STRIKE", "use_rate": 0.35, "cooldown": 2 }]
// 문자열 배열 호환: "skills": ["SK_X"] → {skill_id:"SK_X", use_rate:1, cooldown:0}
```
적 턴: cooldown 중이면 기본공격 → 사용 가능 스킬 weight(use_rate) 선택 → 주사위 실패 시 기본공격.

## 3. 구현 상세

### 3.1 타입 확장 (src/lib/game/adventure-defs.ts)
- `MonsterSkillAI { skill_id; use_rate?: number; cooldown?: number }`, `MonsterDef.skills?: (string | MonsterSkillAI)[]`, `MonsterDef.spawn_weight?: number`(기본 30), `MonsterDef.attribute?: "beast"|"aquatic"|"undead"`(친화도 분류)
- `LocationDef.danger?: number`(기본 1.0)
- `GroundSettings.battle_settings`: gap_factor/min/max, affinity_div, damp, caps, double_action_ratio, flee_base_rate, herb_mp_restore
- `BattleState`/`CombatantState`(hp/mp/spd/guard/effects[]/enemy skill cooldowns)/`BattleLogLine`
- `AdventureState.active_battle?: BattleState`, `AdventureState.battle_mp?: number`, `AdventureState.skills?: Record<string, number>`(id→rank)
- `GroundJobSnapshot.activeBattle?`

### 3.2 엔진 (신규 src/lib/game/battle.ts)
순수 함수: `deriveEmilyCombat(emily, level)`, `makeBattleState(...)`, `playerAction(state, action, ctx)` → { state, logs }, `runRoundAuto(...)`(헤드리스), 적 AI `pickEnemyAction`. 영속 함수(별도): save/load active_battle, 보상 적용, mp 이월.

### 3.3 DB 마이그레이션 (type-e)
- `emily_state.skill_points INTEGER NOT NULL DEFAULT 0` — db/index.ts ensure-columns ALTER 패턴 추가. copySlotData/autoSave는 emily_state 전체 행 복사라 무변경(실행 시 재확인).

### 3.4 executeGroundTurn 통합 (ground.ts:175)
- 조우 판정을 §2.5 공식으로 교체. autoBattle=true → 헤드리스 runRoundAuto로 즉시 해결(로그에 피해 라인 추가). false → makeBattleState 생성 후 adventure_state.active_battle 저장, `stoppedReason: "battle_encountered"` 반환 → 호출자(잡) pause.
- grantRewards 확장: while 다중 레벨업 + 레벨업당 skill_points+1.

### 3.5 잡 연동 (ground-job.ts)
- status "paused" 추가(text 컬럼이라 DDL 불필요). tickGroundJob: battle_encountered 시 status=paused 저장, 스냅샷에 activeBattle 포함.
- `resumeGroundJob(slotId)`: active_battle 정리 → status running, nextTurnAt=now → 폴링 재개. battleAction 내 승리/도망 시 호출.
- 새로고침 복원: 폴링 스냅샷의 activeBattle로 오버레이 재오픈.

### 3.6 서버 액션 (actions.ts)
- `battleAction(input)`: attack/skill/guard/flee/item — withSlotLock 직렬화, 플레이어 1행동+적 반격 처리, 완료 시 보상/레벨업/잡 재개 또는 battle_lost finalize.
- `upgradeSkill(skillId)`: skill_points 소모 rank+1(최대 max_level).
- 몬스터 파일 검증: spawn_weight/danger/use_rate/cooldown 범위 체크.

### 3.7 UI (src/components/adventure/battle-overlay.tsx 신규 + adventure-view.tsx 연결)
- 목업(adventure-battle-dq-mockup.tsx)의 dq-window 레이아웃 이식: HP/MP 바, 몬스터 HP, 로그, ▶커서 커맨드(공격/스킬×보유분/방어/아이템/도망).
- 폴링 pollTick(adventure-view.tsx:184)에서 snapshot.activeBattle 감지 → 오버레이. 승리 시 보상 카드 → 잔여 턴 자동 재개. 자동배틀 ON은 오버레이 없이 로그 강화.

### 3.8 어드민
monster-editor: spawn_weight/attribute/skills AI 필드. adventure-editor: location danger. skill-editor: encounter_mult.

### 3.9 테스트
- 단위(tests/battle-engine.spec.ts 방식 or playwright 내 인라인): 데미지 공식/선턴/2연타/statMod/MP/디버프 판정/조우 가중치.
- E2E tests/adventure-battle.spec.ts: 조우→오버레이, 수동 공격 피해 로그, 승리→executedTurns 재개, 패배→battle_lost, 도망, upgradeSkill, 새로고침 복원. EMILY_DB_PATH/EMILY_METADATA_DIR 격리 준수.
- 회귀: npx tsc --noEmit / npm run lint / npm run build(eslint 우회 필요 시 임시 ignoreDuringBuilds 후 복원) / npx playwright test --workers=1.

## 4. 영향도 분석

| 파일 | 변경 |
|------|------|
| src/lib/game/adventure-defs.ts | 타입 확장 |
| src/lib/game/battle.ts | CREATE |
| src/lib/game/adventure.ts | getEmilyCombatStats 확장(magic/speed/mp) |
| src/lib/game/ground.ts | 조우 공식 교체 + 배틀 분기 + grantRewards 확장 |
| src/lib/game/ground-job.ts | paused/resume + 스냅샷 |
| src/app/actions.ts | battleAction/upgradeSkill/검증 |
| src/db/schema.ts, src/db/index.ts | skill_points 마이그레이션 |
| data/metadata/{monster,adventure,skill}_metadata.json | 시드 |
| src/components/adventure-view.tsx, adventure/battle-overlay.tsx | UI |
| src/components/{monster,adventure,skill}-editor.tsx | 어드민 필드 |
| tests/* | 신규/회귀 |

## 5. 리스크
- executeGroundTurn 시그니처 파급 → ctx 필드 추가로 최소 침습
- active_battle×잡 동시성 → withSlotLock 재사용
- 밸런스 상수 전부 battle_settings 메타데이터화
- 즉시모드(progress 없는 지역)는 종전 자동해결 유지(현재 4개 사냥터 전부 progress 보유)

## 6. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-24 ~ 2026-08-26 |
| 작업자 | opencode |
| 수행 명령어 | `npx tsc --noEmit` / `npx eslint <변경파일>` / `npm run build`(eslint 임시 우회 후 복원) / `npx playwright test tests/adventure-battle.spec.ts --workers=1` |
| 산출물 경로 | src/lib/game/{battle,battle-service}.ts 신설, tests/adventure-battle.spec.ts, 실환자 검증 스크린샷 plans/2026/08/24_02_hunt-dq-battle/test/s1~s4*.png |
| 핵심 수치 | **E2E 11/11 PASS(--workers=1, 1.2분)** + 단위 5종 PASS + 실환자 검증 S1~S4c 7/7 PASS. tsc 0 오류(사전 존재 plans/2026 제외), 변경 파일 eslint 0 오류, 프로덕션 빌드 성공 |

### 최종 사용자 보고 반영 (2026-08-25~26)
8. **자동 배틀 ON 시 전투 화면 미출력** — auto 모드도 조우 시 paused+오버레이 관전으로 전환(ground.ts encounterMode, ground-job.ts pause), 뷰에 관전 자동진행 useEffect(950ms 박자, HP<35% 자기회복), 오버레이는 커맨드 대신 "자동 진행 중 — 관전" 배지
9. **턴 주고받는 모습이 안 보임** — 응답 로그가 한 번에 도착하는 문제 → 오버레이에 인터베이스 기반 순차 공개(420ms/줄, ▶ 인디케이터), 승리/패배 패널은 로그 공개 완료 후 전환. 새 조우는 enemy.id 기준 리셋(절대 멈추지 않음)
10. **오버레이 전투 승리가 실행 결과에 누락** — 헤드리스 시절과 달리 승리 기록이 잡 battlesJson에 누적되지 않았음 → recordBattleResult 신설(ground-job.ts), battle-service 승리 시 기록
11. **서버액션 응답 지연 시 UI 영구 잠김** — battling이 풀리지 않아 커맨드 버튼 disabled 고정 → 클라이언트 15초 타임아웃 복원(adventure-view.tsx), 폴링 상태로 회귀
12. **테스트 결함 2건** — 패배 테스트가 에밀리 연속행동(선공) 상황을 가정하지 않아 단발 클릭 후 방치 → enabled 가드 루프로 수정, SP 해금 버튼 라벨을 id(SK_GUARD)에서 한글명(방어 태세)으로 수정

### 검증 결함 추적 요약 (전부 해결)
1. **parseAdventureState 화이트리스트 누락** — skills/battle_mp/active_battle 필드가 모든 읽기 경로에서 소실 → 보존 수정 (src/lib/game/adventure.ts:36-48)
2. **슬롯 락 데드락** — battleService가 락 보유 중 resume/finalize가 동일 락 재획득 → Internal(락프리) 함수 분리 (ground-job.ts)
3. **최종 결과 스냅샷 단발 손실** — finalized 잡은 폴링에서 조회 불가 → battleAction 응답의 job.result를 lastResult로 반영 (adventure-view.tsx)
4. **차단 토스트만 출력** — groundAction이 전투 차단 시 active_battle을 응답에 포함하고 뷰가 즉시 오버레이 복원 (actions.ts:646-657, adventure-view.tsx else-branch)
5. **고아 전투 영구 차단** — active_battle만 남고 paused 잡이 없으면 자가 치료 후 진행 (ground-job.ts:85-99)
6. **조우 시 게이지 100% 질주** — 일시정지 전환 시 낙관 애니메이션 취소 + 실제 진행분 고정 (adventure-view.tsx handleAction/mount)
7. **E2E 환경 오염(사용자 버그 3건의 직접 원인)** — 중단된 테스트 실행이 남긴 metadata-e2e(0.05s/턴·조우율 100%)·emily-e2edb(피로도 조작·고아 전투)를 사용자 서버가 재사용 → 아티팩트 삭제 + global-setup에 DB 베이스라인 복제 추가(tests/global-setup.ts)

### 사용자 데이터 영향 공개
실환자 검증 과정에서 slot 0/1에 (a) 위치가 lake_front로 복원됨, (b) 검증 전투로 인한 경험치/골드/재료 소량 가산, (c) 기본 스킬 3종 rank1 지급 — 메타데이터·진행 이해도는 원상 유지. 초기화를 원하면 타이틀 > 새 게임(백업 JSON 자동 생성) 이용 가능.
