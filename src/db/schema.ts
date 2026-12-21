import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** 저장 슬롯. active=1인 슬롯이 현재 게임 상태를 가리킨다. id는 1~3으로 재사용되며, 자동 저장 슬롯은 id 0을 고정 사용한다. */
export const saveSlots = sqliteTable("save_slots", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  isAutoSave: integer("is_auto_save", { mode: "boolean" }).notNull().default(false),
  summary: text("summary"),
  active: integer("active", { mode: "boolean" }).notNull().default(false),
  slotType: text("slot_type").notNull().default("manual"),
});

/** 사용자 상태 (슬롯별 한 행, id는 슬롯 내부 식별자로 항상 1) */
export const userState = sqliteTable(
  "user_state",
  {
    id: integer("id").notNull(),
    slotId: integer("slot_id").notNull(),
    name: text("name").notNull(),
    level: integer("level").notNull().default(1),
    experience: integer("experience").notNull().default(0),
    energy: integer("energy").notNull().default(100),
    gold: integer("gold").notNull().default(1000),
    ether: integer("ether").notNull().default(50),
    crystal: integer("crystal").notNull().default(0),
    currentSpace: text("current_space").notNull(),
    trustLevel: integer("trust_level").notNull().default(50),
    understandingScore: integer("understanding_score").notNull().default(50),
    compatibilityIndex: integer("compatibility_index").notNull().default(50),
    lastInteraction: text("last_interaction"),
    weekNumber: integer("week_number").notNull().default(1),
    weeklyPlan: text("weekly_plan"),
    pendingEvents: text("pending_events"),
    seenEvents: text("seen_events"),
    fatigue: integer("fatigue").notNull().default(0),
    fatigueUpdatedAt: text("fatigue_updated_at"),
    adventureState: text("adventure_state"),
  },
  (t) => [primaryKey({ columns: [t.slotId, t.id] })]
);

/** 에밀리 상태 (슬롯별 한 행, id는 슬롯 내부 식별자로 항상 1) */
export const emilyState = sqliteTable(
  "emily_state",
  {
    id: integer("id").notNull(),
    slotId: integer("slot_id").notNull(),
    name: text("name").notNull(),
    level: integer("level").notNull().default(1),
    mbti: text("mbti").notNull(),
    energy: integer("energy").notNull().default(85),
    affection: integer("affection").notNull().default(75),
    knowledge: integer("knowledge").notNull().default(45),
    wisdom: integer("wisdom").notNull().default(72),
    strength: integer("strength").notNull().default(20),
    etherSensitivity: integer("ether_sensitivity").notNull().default(65),
    selfControl: integer("self_control").notNull().default(85),
    sensitivity: real("sensitivity").notNull().default(0.9),
    /** 스킬 포인트 — 레벨업 시 1씩 지급, upgradeSkill로 소모 */
    skillPoints: integer("skill_points").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.slotId, t.id] })]
);

export const ownedSpaces = sqliteTable(
  "owned_spaces",
  {
    slotId: integer("slot_id").notNull(),
    spaceId: text("space_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.slotId, t.spaceId] })]
);

/** 구매한 오브젝트. placed=true면 x/y에 배치됨 */
export const inventoryItems = sqliteTable(
  "inventory_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slotId: integer("slot_id").notNull(),
    objectId: text("object_id").notNull(),
    name: text("name").notNull(),
    tier: text("tier").notNull(),
    category: text("category").notNull(),
    spatialVolume: integer("spatial_volume").notNull(),
    placed: integer("placed", { mode: "boolean" }).notNull().default(false),
    x: integer("x"),
    y: integer("y"),
    rotation: integer("rotation").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("inventory_slot_idx").on(t.slotId)]
);

export const actionLogs = sqliteTable(
  "action_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slotId: integer("slot_id").notNull(),
    actionType: text("action_type").notNull(),
    details: text("details"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("action_logs_slot_idx").on(t.slotId)]
);

export const earnedBadges = sqliteTable(
  "earned_badges",
  {
    slotId: integer("slot_id").notNull(),
    badgeId: text("badge_id").notNull(),
    earnedAt: text("earned_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.slotId, t.badgeId] })]
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slotId: integer("slot_id").notNull(),
    type: text("type").notNull(),
    message: text("message").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("notifications_slot_idx").on(t.slotId)]
);

/** 사냥터 페이싱 잡 (진행률 설정이 있는 지역에서 턴을 시간 간격으로 순차 실행). */
export const groundJobs = sqliteTable(
  "ground_jobs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slotId: integer("slot_id").notNull(),
    locationId: text("location_id").notNull(),
    action: text("action").notNull(),
    status: text("status").notNull().default("running"),
    /** 조우 시 자동 배틀 여부 (false면 paused로 멈추고 수동 전투 대기) */
    autoBattle: integer("auto_battle", { mode: "boolean" }).notNull().default(true),
    /** 이해도 최대치에 도달하면 활동을 완료할지 여부 */
    stopAtUnderstandingMax: integer("stop_at_understanding_max", { mode: "boolean" }).notNull().default(false),
    totalTurns: integer("total_turns").notNull(),
    executedTurns: integer("executed_turns").notNull().default(0),
    fatigueUsed: integer("fatigue_used").notNull().default(0),
    understandingGain: integer("understanding_gain").notNull().default(0),
    secondsPerTurn: real("seconds_per_turn").notNull(),
    nextTurnAt: text("next_turn_at").notNull(),
    stoppedReason: text("stopped_reason"),
    itemsJson: text("items_json").notNull().default("[]"),
    battlesJson: text("battles_json").notNull().default("[]"),
    logJson: text("log_json").notNull().default("[]"),
    resultJson: text("result_json"),
    finalized: integer("finalized", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("ground_jobs_slot_idx").on(t.slotId)]
);
