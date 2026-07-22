import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** 단일 플레이어 상태 (항상 id=1 한 행) */
export const userState = sqliteTable("user_state", {
  id: integer("id").primaryKey(),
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
});

/** 에밀리 상태 (항상 id=1 한 행) */
export const emilyState = sqliteTable("emily_state", {
  id: integer("id").primaryKey(),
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
});

export const ownedSpaces = sqliteTable("owned_spaces", {
  spaceId: text("space_id").primaryKey(),
});

/** 구매한 오브젝트. placed=true면 x/y에 배치됨 (단일 인벤토리 — Flask의 이중 상태 모델 통합) */
export const inventoryItems = sqliteTable("inventory_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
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
});

export const actionLogs = sqliteTable("action_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  actionType: text("action_type").notNull(),
  details: text("details"),
  createdAt: text("created_at").notNull(),
});

export const earnedBadges = sqliteTable("earned_badges", {
  badgeId: text("badge_id").primaryKey(),
  earnedAt: text("earned_at").notNull(),
});

export const notifications = sqliteTable("notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type").notNull(),
  message: text("message").notNull(),
  createdAt: text("created_at").notNull(),
});
