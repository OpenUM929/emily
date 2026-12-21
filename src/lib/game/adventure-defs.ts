/**
 * 모험/사냥터 시스템 공용 타입/상수.
 * 클라이언트(UI)와 서버(액션/로직)가 함께 사용하므로 fs 등 서버 전용 모듈에 의존하지 않는다.
 */

/** 사냥터 액션 종류 */
export const GROUND_ACTIONS = ["collect", "hunt", "explore"] as const;
export type GroundActionType = (typeof GROUND_ACTIONS)[number];

/** 드롭 테이블 항목. item은 object_metadata.json의 object_id를 가리킨다. */
export interface GroundDropEntry {
  item: string;
  weight: number;
  min: number;
  max: number;
  /** 백과사전 해금용 이해도 임계. 미해금(미발견) 시 드롭되지 않는다. */
  min_understanding?: number;
  /** 고급 아이템 여부 (이해도 100% 드롭률 보너스 대상) */
  tier?: string;
}

/** 사냥터 액션 정의. fatigue_cost는 기본 턴당 피로도(이해도로 감소). */
export interface GroundActionDef {
  fatigue_cost: number;
  drop_table?: GroundDropEntry[];
  /** 사냥 전용: 몬스터 조우 확률 (0~1) */
  encounter_rate?: number;
}

/** 백과사전(도감) 항목 */
export interface BestiaryEntry {
  id: string;
  type: "monster" | "item" | "dungeon";
  /** 몬스터 → encounter id, 아이템 → object_id, 던전 → location id */
  ref: string;
  /** 해금 이해도 임계 (0~100) */
  reveal: number;
  name: string;
  description?: string;
}

/** 진행률(예상 소요시간)에 영향을 주는 지도별 설정. 계수/영향 요인을 지도에서 선정한다. */
export interface GroundProgressConfig {
  /** 1턴 기본 소요시간(초) — 영향 요인이 전부 0일 때 기준 */
  base_seconds_per_turn: number;
  /** 영향 스탯 목록 + 가중치. emily 7스탯 키(energy/affection/knowledge/wisdom/strength/ether_sensitivity/self_control). 값이 높을수록 단축 */
  stat_weights: Record<string, number>;
  /** 레벨당 단축률 (예: 0.02 = 레벨 1당 2% 단축) */
  level_weight: number;
  /** 영향 스킬 목록 (보유 시 단축) */
  skill_ids: string[];
  /** 스킬 1개 보유당 단축률 (예: 0.15 = 15%) */
  skill_bonus: number;
}

/**
 * 진행률 공식 (클라이언트/서버/관리자 미리보기 공용).
 * multiplier = 1 − Σ(stat_weight × stat/100) − level_weight × level − 스킬수 × skill_bonus,
 * clamp(multiplier, 0.2, 1), seconds_per_turn = base × multiplier.
 * 에밀리 스킬 시스템(12_02) 전까지 skill_ids/skill_bonus는 0으로 평가된다.
 */
export function computeSecondsPerTurn(
  progress: GroundProgressConfig,
  emily: Record<string, number>,
  level: number
): number {
  let multiplier = 1;
  for (const [key, w] of Object.entries(progress.stat_weights ?? {})) {
    const val = emily[key] ?? 0;
    multiplier -= w * (val / 100);
  }
  multiplier -= (progress.level_weight ?? 0) * level;
  multiplier = Math.min(1, Math.max(0.2, multiplier));
  return progress.base_seconds_per_turn * multiplier;
}

/** 사냥터(ground) 정의. 도시/마을 등 일반 지역은 ground가 없다. */
export interface GroundDef {
  actions: Partial<Record<GroundActionType, GroundActionDef>>;
  /** 탐험 1회당 이해도 상승 범위 */
  understanding_gain: { min: number; max: number };
  bestiary: {
    /** 백과사전 해금 시작 이해도 임계 */
    unlock_threshold: number;
    entries: BestiaryEntry[];
  };
  /** 숨겨진 던전 지역 id (이해도 100% 달성 시 연결 해금) */
  hidden_dungeon?: string;
  /** 진행률(예상 소요시간) 설정. 없으면 게이지/예상시간 미표시 */
  progress?: GroundProgressConfig;
}

/** 상점 판매 제한 설정 — 카테고리·등급·Lv·지역·개별 아이템으로 판매 품목을 제한한다. */
export interface ShopConfig {
  /** 활성화 여부. false/미정의면 상점 아님 */
  enabled?: boolean;
  /** 표시용 상점 이름 */
  name?: string;
  /** 판매 허용 카테고리 키 목록. 빈 배열/미정의면 전체 허용 */
  allowedCategories?: string[];
  /** 판매 허용 등급 목록. 빈 배열/미정의면 전체 허용. 예: ["S","A","B"] */
  allowedTiers?: string[];
  /** 판매 허용 Lv 범위. 미정의면 전체 허용 */
  levelRange?: { min?: number; max?: number };
  /** 판매 허용 지역 목록. 빈 배열/미정의면 전체 허용 */
  allowedRegions?: string[];
  /** 개별 선정 화이트리스트 (object_id). 비어있으면 카테고리·등급·Lv·지역 필터만 적용, 있으면 교집합 */
  itemIds?: string[];
}

export const SHOP_TIERS = ["S", "A", "B", "C", "D", "F"] as const;
export type ShopTier = (typeof SHOP_TIERS)[number];

/** 통합 해금 게이트 조건 유형 */
export type UnlockType =
  | "understanding" // ref=location_id, value=0~100 : 해당 지역 이해도
  | "key_item" // ref=object_id : 인벤 보유
  | "quest_complete" // ref=quest_id : 퀘스트 완료
  | "affection" // value=수치 : 에밀리 호감도
  | "level" // value=레벨 : 에밀리 레벨
  | "weekday"; // value=["sat","sun"] 등 : 게임 내 요일 한정

/**
 * 지역 해금 게이트 단일 조건. LocationDef.unlock 배열 = AND(전부 충족).
 * 어드민 지도 편집기에서 편집하며, moveTo()에서 평가한다.
 */
export interface UnlockCondition {
  type: UnlockType;
  /** understanding: location_id / key_item: object_id / quest_complete: quest_id */
  ref?: string;
  /** understanding·level·affection: 숫자 임계 / weekday: 허용 요일 목록 */
  value?: number | string[];
}

/** 미충족 조건 요약 — moveTo 거부 메시지와 UI 미리보기에 사용된다. */
export interface UnmetCondition {
  type: UnlockType;
  label: string;
}

/** 특수 스테이지(연속 보스전) 정의 — 체인의 몬스터를 순서대로 연속 전투한다. */
export interface TrialDef {
  /** 연속 등장하는 몬스터 id 목록 (순서대로) */
  chain: string[];
  rewards?: {
    item?: string;
    title?: string;
  };
}

/** 몬스터 속성 정의 — attribute_defs 데이터 주도 관리 (어드민에서 추가 가능). 코드 상수 MONSTER_ATTRIBUTES는 폴백. */
export interface MonsterAttributeDef {
  id: string;
  name: string;
  color?: string;
  description?: string;
}

/** 지역 정의. ground가 없으면 일반/도시/마을 지역. */
export interface LocationDef {
  id: string;
  name: string;
  description?: string;
  region: string;
  connections: string[];
  ground?: GroundDef;
  shop?: ShopConfig;
  /** 위험도 배율 — 동적 조우 확률의 지역 계수 (기본 1.0) */
  danger?: number;
  /**
   * 통합 해금 게이트 (배열 = AND 조건). 미정의면 무조건 입장 가능.
   * 기존 hidden_dungeon(이해도 100%)과 병행 지원 — 어느 쪽이든 충족 시 개방.
   */
  unlock?: UnlockCondition[];
  /** 특수 스테이지(연속 보스전). 정의 시 지도에서 "시련 도전" 액션이 노출된다. */
  trial?: TrialDef;
}

/** 몬스터 드롭 항목. item은 object_metadata.json의 object_id를 가리킨다. */
export interface MonsterDrop {
  item: string;
  weight: number;
  min: number;
  max: number;
}

/** 몬스터 기본 스탯 */
export interface MonsterStats {
  hp: number;
  attack: number;
  defense: number;
  magic: number;
  speed: number;
}

/** 몬스터 전투 보상 */
export interface MonsterRewards {
  exp_min: number;
  exp_max: number;
  gold_min: number;
  gold_max: number;
  drops?: MonsterDrop[];
}

/** 몬스터 정의. 사냥터 bestiary의 monster 항목은 이 id를 가리킨다. */
export interface MonsterDef {
  id: string;
  name: string;
  tier: string;
  level: number;
  stats: MonsterStats;
  /** 문자열 또는 AI 설정(use_rate/cooldown) 형태. 런타임에는 monsterSkills()로 정규화해 사용. */
  skills?: (string | MonsterSkillAI)[];
  rewards: MonsterRewards;
  description?: string;
  /** 조우 가중치 (동적 조우 확률의 기본값). 미정의 시 30. */
  spawn_weight?: number;
  /** 속성(프리셋) 키 — 어드민 커스텀 프리셋도 가리킬 수 있어 임의 문자열 허용. 런타임은 "beast" 여부만 구분한다. */
  attribute?: string;
}

/** 속성 프리셋 — 어드민 몬스터 편집기의 자동완성 원천 데이터. 런타임 전투 로직은 사용하지 않는다. */
export interface MonsterAttributePreset {
  key: string;
  label: string;
  hint?: string;
  /** 상한 자동 계산의 기준 등급 (기본 "C") */
  base_grade?: string;
  /** 등급별(F~S) 스탯 상한표 */
  tier_caps: Record<string, MonsterStats>;
  /** 특화 보정 배율 (상한값에 곱해짐, 기본 1) */
  flavor?: Partial<MonsterStats>;
  /** 이 프리셋으로 새 몬스터 추가 시 자동 체크되는 기본 스킬 id */
  skills?: string[];
  /** 이 프리셋으로 새 몬스터 추가 시 자동 등록되는 기본 드롭 */
  drops?: MonsterDrop[];
}

/** 몬스터 메타데이터 파일 구조 */
export interface MonsterMetadataFile {
  monsters: MonsterDef[];
  /** 속성 정의부 — 데이터 주도 관리(어드민에서 추가). 미정의면 MONSTER_ATTRIBUTES 폴백 사용 */
  attribute_defs?: MonsterAttributeDef[];
  /** 어드민 전용 속성 프리셋 (런타임 무시) */
  presets?: MonsterAttributePreset[];
}

/** 스킬 효과 유형 */
export type SkillType = "attack" | "heal" | "buff" | "debuff";

/** 스킬 대상 */
export type SkillTarget = "enemy" | "self" | "ally";

/** 랭크별 상태 이상/보조 효과 */
export interface SkillEffect {
  stat: string;
  value: number[];
  unit: "flat" | "percent";
  duration?: number;
}

/** 스킬 정의. 랭크 배열(base_damage/heal/effects[].value) 길이는 max_level과 동일. */
export interface SkillDef {
  skill_id: string;
  name: string;
  type: SkillType;
  target: SkillTarget;
  max_level: number;
  /** 습득 최소 레벨 (미정의면 제한 없음 — upgradeSkill에서 검증) */
  required_level?: number;
  base_damage?: number[];
  stat_scaling?: Record<string, number>;
  level_scaling?: number;
  heal?: number[];
  effects?: SkillEffect[];
  /** 속성별 피해 배율 (예: { undead: 1.5 } — 언데드에게 1.5배) */
  attribute_bonus?: Record<string, number>;
  /** 준 피해 중 흡수율 (0~1, 예: 0.5 = 절반 HP 회복) */
  drain_ratio?: number;
  /** 도발 플래그 — 적의 공격 대상을 에밀리로 고정 */
  taunt?: boolean;
  cost?: { energy?: number };
  cooldown?: number;
  description?: string;
  /** 보유 시 동적 조우 확률 배율 (rank별, 예: [0.85,0.78,...] — 1 미만이면 감소). 미정의면 영향 없음 */
  encounter_mult?: number[];
}

/** 스킬 보유 rank 기준 조우율 배율. 미보유/미정의면 1 */
export function skillEncounterMult(skill: SkillDef | undefined, rank: number | undefined): number {
  if (!skill?.encounter_mult?.length || !rank || rank < 1) return 1;
  return skill.encounter_mult[Math.min(rank, skill.encounter_mult.length) - 1] ?? 1;
}

/** 스킬 메타데이터 파일 구조 */
export interface SkillMetadataFile {
  skills: SkillDef[];
}

// ---------- 전투 시스템 (24_02 hunt-dq-battle) ----------

/** 몬스터 속성 분류. affinity 주스탯 매핑에 사용된다 (beast→strength, 나머지→ether_sensitivity). */
export const MONSTER_ATTRIBUTES = ["beast", "aquatic", "undead"] as const;
export type MonsterAttribute = (typeof MONSTER_ATTRIBUTES)[number];

/** 적 스킬 AI 설정 — 몬스터별 발동 확률과 재사용 대기시간을 monster_metadata.json에서 구성한다. */
export interface MonsterSkillAI {
  skill_id: string;
  /** 매 적 턴마다 이 스킬을 선택했을 때 실제 발동할 확률 (0~1). 미정의 시 0.3 */
  use_rate?: number;
  /** 발동 후 재사용 대기 라운드 수. 0이면 제한 없음 */
  cooldown?: number;
}

/** MonsterDef.skills를 런타임 형태(MonsterSkillAI[])로 정규화한다. 문자열은 use_rate 0.3/cooldown 0 기본. */
export function monsterSkills(mon: Pick<MonsterDef, "skills">): MonsterSkillAI[] {
  return (mon.skills ?? []).map((s) =>
    typeof s === "string" ? { skill_id: s, use_rate: 0.3, cooldown: 0 } : { ...s }
  );
}

/**
 * 동적 조우 확률/전투 튜닝 상수 (지도 ground_settings.battle_settings에서 부분 오버라이드 가능).
 * D&D 5e 모디파이어 밴드(−5~+5)와 LoL식 스케일링 계수를 한곳에서 관리한다.
 */
export interface BattleTuning {
  /** 조우: levelGap = clamp(1 − (emilyLv − m.level)×factor, min, max) */
  level_gap_factor: number;
  level_gap_min: number;
  level_gap_max: number;
  /** 조우: affinity = 1 + (주스탯−50)/div */
  affinity_div: number;
  /** 조우: P = rate × (Σw/Σ기본w)^damp */
  damp: number;
  rate_cap_min: number;
  rate_cap_max: number;
  /** SPD 비율 ≥ ratio → 연속 행동 */
  double_action_ratio: number;
  flee_base_rate: number;
  /** 에밀리 디버프 성공률 = clamp(base + statMod(wisdom)×per_mod, cap_min, cap_max) */
  debuff_base_rate: number;
  debuff_per_mod: number;
  debuff_cap_min: number;
  debuff_cap_max: number;
  /** 적 디버프 성공률 (고정) */
  enemy_debuff_rate: number;
  /** 전투 중 MP 회복 아이템 (object_id → 회복량) */
  mp_items: Record<string, number>;
  /** 방어 시 받는 피해 배율 */
  guard_multiplier: number;
}

export const DEFAULT_BATTLE_TUNING: BattleTuning = {
  level_gap_factor: 0.07,
  level_gap_min: 0.35,
  level_gap_max: 1.9,
  affinity_div: 200,
  damp: 0.5,
  rate_cap_min: 0.05,
  rate_cap_max: 0.95,
  double_action_ratio: 1.5,
  flee_base_rate: 0.7,
  debuff_base_rate: 0.7,
  debuff_per_mod: 0.05,
  debuff_cap_min: 0.3,
  debuff_cap_max: 0.95,
  enemy_debuff_rate: 0.75,
  mp_items: { MAT_HERB_001: 8 },
  guard_multiplier: 0.45,
};

/** D&D 5e 능력치 수정치 동형 변환: 0~100 스탯 → −5~+5 (50=±0, 10당 ±1) */
export function statMod(v: number): number {
  return Math.floor((v - 50) / 10);
}

/** 전투 중 지속 효과 (buff/debuff) */
export interface ActiveEffect {
  stat: "attack" | "defense" | "magic" | "speed";
  value: number;
  unit: "flat" | "percent";
  roundsLeft: number;
  label: string;
}

/** 에밀리 전투 컴배턴트 */
export interface EmilyCombatant {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  attack: number;
  magic: number;
  defense: number;
  speed: number;
}

/** 적 전투 컴배턴트 (단일 몬스터) */
export interface EnemyCombatant {
  id: string;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  attack: number;
  magic: number;
  defense: number;
  speed: number;
  skills: MonsterSkillAI[];
  cooldowns: Record<string, number>;
}

/** 활성 전투 상태 — user_state.adventure_state JSON의 active_battle로 영속화된다. */
export interface BattleState {
  locationId: string;
  action: GroundActionType;
  round: number;
  turn: "emily" | "enemy";
  /** 이번 라운드에서 이미 연속 행동을 사용했는지 */
  emilyDoubleUsed: boolean;
  guarding: boolean;
  emily: EmilyCombatant;
  enemy: EnemyCombatant;
  effectsOnEmily: ActiveEffect[];
  effectsOnEnemy: ActiveEffect[];
  logs: string[];
  finished: boolean;
  /** 자동 진행(관전) 전투 — 클라이언트가 커맨드를 대신 수행한다 */
  auto?: boolean;
  result?: "win" | "lose" | "flee";
  rewards?: BattleRewardsSummary;
  /**
   * 연속 보스전(시련) 잔여 몬스터 큐. 승리 시 비어있지 않으면 다음 몬스터로 이어서 전투.
   * trialTitle: 시련 완료 보상 칭호, trialItem: 시련 완료 보상 아이템 object_id
   */
  chain?: string[];
  trialTitle?: string;
  trialItem?: string;
}

export interface BattleRewardsSummary {
  exp: number;
  gold: number;
  items: { object_id: string; name: string; count: number }[];
  expGained?: number;
  leveledUp?: boolean;
  newLevel?: number;
  skillPointsGained?: number;
}

export type BattleCommand =
  | { type: "attack" }
  | { type: "skill"; skillId: string }
  | { type: "guard" }
  | { type: "flee" }
  | { type: "item"; objectId: string };

/** 에밀리 기본 보유 스킬 (rank 1 자동 지급). GUARD/WEAKEN은 스킬 포인트로 해금. */
export const DEFAULT_EMILY_SKILLS = ["SK_POWER_STRIKE", "SK_MAGIC_ARROW", "SK_SELF_HEAL"] as const;

/** 모험/사냥터 지도(맵) 정의. 각 맵은 고유한 지역·설정을 가진다. */
export interface AdventureMapDef {
  id: string;
  name: string;
  ground_settings: AdventureGroundSettings;
  locations: LocationDef[];
}

export interface AdventureGroundSettings {
  fatigue_max: number;
  /** 분당 자연 회복량 */
  fatigue_regen_per_minute: number;
  understanding_max: number;
  /** 자동 반복 최대 턴 상한 (응답 시간 보호) */
  max_turns: number;
  /** 전투/조우 튜닝. 부분 정의 시 DEFAULT_BATTLE_TUNING과 병합 */
  battle_settings?: Partial<BattleTuning>;
}

/** 지도 battle_settings를 기본값과 병합해 완전한 튜닝을 반환한다. */
export function resolveBattleTuning(settings?: Partial<BattleTuning> | null): BattleTuning {
  return { ...DEFAULT_BATTLE_TUNING, ...(settings ?? {}) };
}

export interface AdventureMetadataFile {
  maps: AdventureMapDef[];
}

/** 지역별 사냥터 진행 상태 */
export interface GroundState {
  understanding: number;
  /** 해금된 백과사전 항목 id 목록 */
  discovered: string[];
  completed_hunts: number;
}

/** 모험 진행 상태 (user_state.adventure_state JSON) */
export interface AdventureState {
  /** 활성 맵 id (adventure_metadata.json의 maps[].id) */
  currentMap: string;
  currentLocation: string;
  discoveredLocations: string[];
  ground_state: Record<string, GroundState>;
  /** 에밀리 보유 스킬 (skill_id → rank). undefined면 ensureEmilySkills가 기본 3종을 채운다. */
  skills?: Record<string, number>;
  /** 장착 장비 (object_id). weapon/armor 각 1개 — equipment.ts가 해석한다. */
  equipment?: { weapon?: string; armor?: string };
  /** 전투 MP 잔여량 — 활동 시작 시 full, 전투 간 유지. 없으면 maxMp */
  battle_mp?: number;
  /** 진행 중 전투 (수동 배틀). 종료 시 제거 */
  active_battle?: BattleState;
  /** 완료한 퀘스트 id 목록 — unlock 게이트(quest_complete)와 이벤트 트리거가 참조한다 */
  completedQuests?: string[];
}

/** 보유 스킬 기본값 보장: skills가 없으면 기본 3종 rank 1로 초기화한다. */
export function ensureEmilySkills(adv: Pick<AdventureState, "skills">): Record<string, number> {
  if (adv.skills && Object.keys(adv.skills).length > 0) return adv.skills;
  const next: Record<string, number> = {};
  for (const id of DEFAULT_EMILY_SKILLS) next[id] = 1;
  return next;
}

/** 기본 모험 상태 (현재 위치: home, 기본 맵: main) */
export const DEFAULT_ADVENTURE_STATE: AdventureState = {
  currentMap: "main",
  currentLocation: "home",
  discoveredLocations: ["home"],
  ground_state: {},
};

/** 사냥터 자동 반복 실행 결과 */
export interface GroundRunResult {
  ok: boolean;
  message: string;
  locationId: string;
  action: GroundActionType;
  turnsExecuted: number;
  fatigueUsed: number;
  fatigueRemaining: number;
  understandingGain: number;
  items: { object_id: string; name: string; tier: string; count: number }[];
  battles: { encounterId: string; encounterName: string; result: "win" | "lose" }[];
  eventsTriggered: string[];
  stoppedReason: "turns_done" | "fatigue_out" | "understanding_max" | "battle_lost" | "cancelled" | "not_started";
  log: string[];
}

/** 사냥터 페이싱 잡 스냅샷 (폴링 API/클라이언트 표시용). */
export interface GroundJobSnapshot {
  jobId: number;
  status: "running" | "paused" | "done" | "cancelled";
  locationId: string;
  action: GroundActionType;
  totalTurns: number;
  executedTurns: number;
  fatigueUsed: number;
  fatigueRemaining: number;
  understandingGain: number;
  items: { object_id: string; name: string; tier: string; count: number }[];
  battles: { encounterId: string; encounterName: string; result: "win" | "lose" }[];
  log: string[];
  stoppedReason?: GroundRunResult["stoppedReason"];
  /** done/cancelled 확정 시 최종 결과 */
  result?: GroundRunResult;
  /** 잡 완료 시 새로 발동된 이벤트 id (있으면 /events 이동) */
  pendingEventId?: string;
  /** status=paused — 수동 배틀 대기 중인 활성 전투 */
  activeBattle?: BattleState;
}

/** 이벤트 보상 (이벤트 완료 시 적용) */
export interface EventRewards {
  /** 지역 이해도 델타 (지역 id → 증가량) */
  understanding?: Record<string, number>;
  /** object_metadata.json object_id 목록 */
  items?: string[];
  gold?: number;
  ether?: number;
  /** 경험치 (퀘스트 보상과 동일하게 레벨 곡선 적용) */
  exp?: number;
}
