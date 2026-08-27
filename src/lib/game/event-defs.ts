/**
 * 이벤트 씬 시스템 공용 타입/상수.
 * 클라이언트(제작 화면)와 서버(액션/재생)가 함께 사용하므로 fs 등 서버 전용 모듈에 의존하지 않는다.
 */
import type { EventRewards } from "./adventure-defs";

// ---------- NPC 등급 ----------

export const NPC_GRADES = ["C", "B", "A", "S", "SS", "SSS"] as const;
export type NpcGrade = (typeof NPC_GRADES)[number];

/** 등급별 최대 스텟 상한. max는 이 값을 초과할 수 없다. */
export const NPC_GRADE_MAX: Record<NpcGrade, number> = {
  C: 50,
  B: 60,
  A: 70,
  S: 80,
  SS: 90,
  SSS: 100,
};

/** NPC 고정 스텟 목록 (화이트리스트). sensitivity는 에밀리 전용이라 제외. */
export const NPC_STAT_KEYS = [
  "energy",
  "self_control",
  "knowledge",
  "wisdom",
  "strength",
  "ether_sensitivity",
  "affection",
] as const;
export type NpcStatKey = (typeof NPC_STAT_KEYS)[number];

export const NPC_STAT_LABELS: Record<NpcStatKey, string> = {
  energy: "체력",
  self_control: "자기 통제력",
  knowledge: "지식",
  wisdom: "지혜/판단력",
  strength: "힘",
  ether_sensitivity: "마력 감응",
  affection: "호감도",
};

export interface NpcStat {
  current: number;
  max: number;
}

export interface NpcDef {
  id: string;
  name: string;
  grade: NpcGrade;
  job?: string;
  affiliation?: string;
  mbti_dimensions?: Partial<Record<MbtiDimensionKey, number>>;
  personality?: string;
  style?: string;
  traits?: string[];
  stats: Partial<Record<NpcStatKey, NpcStat>>;
  image?: string;
  color?: string;
  description?: string;
}

export interface NpcCategory {
  name: string;
  description?: string;
  npcs: NpcDef[];
}

export interface NpcMetadataFile {
  categories: Record<string, NpcCategory>;
}

// ---------- 배경 ----------

export interface BackgroundDef {
  id: string;
  name: string;
  image: string;
  tags?: string[];
  description?: string;
}

export interface BgCategory {
  name: string;
  description?: string;
  backgrounds: BackgroundDef[];
}

export interface BgMetadataFile {
  categories: Record<string, BgCategory>;
}

// ---------- 이벤트 ----------

export const CONDITION_OPS = [">=", "<=", ">", "<"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export type EventTrigger =
  | { type: "new_game" }
  | { type: "condition"; condition: { target: string; op: ConditionOp; value: number } }
  | { type: "action"; action_type: string; action_count: number }
  | { type: "explore"; location_id: string; understanding_min?: number };

export interface EventDef {
  event_id: string;
  name: string;
  trigger: EventTrigger;
  script: string[];
  /** 이벤트 완료 시 적용되는 보상 (선택) */
  rewards?: EventRewards;
}

export interface EventsMetadataFile {
  events: EventDef[];
}

// ---------- 조건/액션 트리거 후보 목록 (제작 화면 드롭다운) ----------

export const CONDITION_TARGETS = [
  "emily.affection",
  "emily.level",
  "emily.energy",
  "emily.knowledge",
  "emily.wisdom",
  "emily.strength",
  "user.level",
  "user.week_number",
  "user.gold",
  "user.ether",
  "user.trust_level",
  "user.understanding_score",
  "user.compatibility_index",
  "user.item.MAT_FISH_001",
  "region.lake_front.understanding",
  "region.forest_edge.understanding",
  "quest.completed.Q_MAIN_01",
  "quest.completed.Q_MAIN_06",
] as const;

export const ACTION_TYPES = [
  "emily_rested",
  "object_purchased",
  "object_placed",
  "object_removed",
  "schedule_executed",
  "space_upgraded",
  "space_moved",
  "ground_action",
  "adventure_moved",
] as const;

export const TRIGGER_LABELS: Record<EventTrigger["type"], string> = {
  new_game: "새 게임",
  condition: "조건",
  action: "액션",
  explore: "탐험",
};

// ---------- MBTI ----------

export const MBTI_DIMENSION_KEYS = [
  "introversion_extroversion",
  "intuition_sensing",
  "thinking_feeling",
  "judging_perceiving",
] as const;
export type MbtiDimensionKey = (typeof MBTI_DIMENSION_KEYS)[number];

export const MBTI_DIMENSION_LABELS: Record<MbtiDimensionKey, string> = {
  introversion_extroversion: "내향(I) ↔ 외향(E)",
  intuition_sensing: "직관(N) ↔ 감각(S)",
  thinking_feeling: "사고(T) ↔ 감정(F)",
  judging_perceiving: "판단(J) ↔ 인식(P)",
};

// ---------- DSL 명령 ----------

export const SCRIPT_COMMANDS = [
  { command: "/배경 /fade @id", description: "배경 전환. /fade는 페이드, @ 뒤에는 배경 id 또는 이미지 경로" },
  { command: "/delay 200", description: "지연(ms). 배경 전환 후 잠시 멈춤" },
  { command: "/대사 @에밀리 안녕", description: "대화. @ 뒤에 NPC 이름" },
  { command: "/독백 @에밀리 (생각)", description: "독백/속마음. @ 뒤에 NPC 이름" },
  { command: "/설명 이벤트 설명", description: "화자 없는 내레이션" },
  { command: "# 주석", description: "주석 (실행 무시)" },
] as const;
