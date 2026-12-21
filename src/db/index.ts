import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { and, eq } from "drizzle-orm";
import path from "path";
import * as schema from "./schema";
import { deriveMbti, getEmilySeed, getUserSeed } from "@/lib/metadata";
import { AUTO_SLOT_ID } from "@/lib/game/slot-constants";

type DB = LibSQLDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __emilyDb?: { client: Client; db: DB; ready: Promise<void> };
};

// ---------- 신규(멀티 슬롯) 스키마 DDL ----------

const CREATE_SAVE_SLOTS = `
CREATE TABLE IF NOT EXISTS save_slots (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_auto_save INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  active INTEGER NOT NULL DEFAULT 0,
  slot_type TEXT NOT NULL DEFAULT 'manual'
);
`;

interface TableDef {
  table: string;
  create: string;
  indexes?: string[];
  /** 레거시 → 신규 복사 SQL. slotId는 1로 백필한다. */
  copy?: string;
}

const TABLE_DEFS: TableDef[] = [
  {
    table: "user_state",
    create: `
CREATE TABLE IF NOT EXISTS user_state (
  id INTEGER NOT NULL,
  slot_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  experience INTEGER NOT NULL DEFAULT 0,
  energy INTEGER NOT NULL DEFAULT 100,
  gold INTEGER NOT NULL DEFAULT 1000,
  ether INTEGER NOT NULL DEFAULT 50,
  crystal INTEGER NOT NULL DEFAULT 0,
  current_space TEXT NOT NULL,
  trust_level INTEGER NOT NULL DEFAULT 50,
  understanding_score INTEGER NOT NULL DEFAULT 50,
  compatibility_index INTEGER NOT NULL DEFAULT 50,
  last_interaction TEXT,
  week_number INTEGER NOT NULL DEFAULT 1,
  weekly_plan TEXT,
  pending_events TEXT,
  seen_events TEXT,
  fatigue INTEGER NOT NULL DEFAULT 0,
  fatigue_updated_at TEXT,
  adventure_state TEXT,
  PRIMARY KEY (slot_id, id)
);
`,
    copy: `
INSERT INTO user_state_new (id, slot_id, name, level, experience, energy, gold, ether, crystal, current_space, trust_level, understanding_score, compatibility_index, last_interaction, week_number, weekly_plan, pending_events, seen_events, fatigue, fatigue_updated_at, adventure_state)
SELECT id, 1, name, level, experience, energy, gold, ether, crystal, current_space, trust_level, understanding_score, compatibility_index, last_interaction, week_number, weekly_plan, pending_events, seen_events, fatigue, fatigue_updated_at, adventure_state FROM user_state;
`,
  },
  {
    table: "emily_state",
    create: `
CREATE TABLE IF NOT EXISTS emily_state (
  id INTEGER NOT NULL,
  slot_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  mbti TEXT NOT NULL,
  energy INTEGER NOT NULL DEFAULT 85,
  affection INTEGER NOT NULL DEFAULT 75,
  knowledge INTEGER NOT NULL DEFAULT 45,
  wisdom INTEGER NOT NULL DEFAULT 72,
  strength INTEGER NOT NULL DEFAULT 20,
  ether_sensitivity INTEGER NOT NULL DEFAULT 65,
  self_control INTEGER NOT NULL DEFAULT 85,
  sensitivity REAL NOT NULL DEFAULT 0.9,
  skill_points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (slot_id, id)
);
`,
    copy: `
INSERT INTO emily_state_new (id, slot_id, name, level, mbti, energy, affection, knowledge, wisdom, strength, ether_sensitivity, self_control, sensitivity, skill_points)
SELECT id, 1, name, level, mbti, energy, affection, knowledge, wisdom, strength, ether_sensitivity, self_control, sensitivity, 0 FROM emily_state;
`,
  },
  {
    table: "owned_spaces",
    create: `
CREATE TABLE IF NOT EXISTS owned_spaces (
  slot_id INTEGER NOT NULL,
  space_id TEXT NOT NULL,
  PRIMARY KEY (slot_id, space_id)
);
`,
    copy: `
INSERT INTO owned_spaces_new (slot_id, space_id) SELECT 1, space_id FROM owned_spaces;
`,
  },
  {
    table: "inventory_items",
    create: `
CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_id INTEGER NOT NULL,
  object_id TEXT NOT NULL,
  name TEXT NOT NULL,
  tier TEXT NOT NULL,
  category TEXT NOT NULL,
  spatial_volume INTEGER NOT NULL,
  placed INTEGER NOT NULL DEFAULT 0,
  x INTEGER,
  y INTEGER,
  rotation INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
`,
    indexes: ["CREATE INDEX IF NOT EXISTS inventory_slot_idx ON inventory_items (slot_id);"],
    copy: `
INSERT INTO inventory_items_new (id, slot_id, object_id, name, tier, category, spatial_volume, placed, x, y, rotation, created_at)
SELECT id, 1, object_id, name, tier, category, spatial_volume, placed, x, y, rotation, created_at FROM inventory_items;
`,
  },
  {
    table: "action_logs",
    create: `
CREATE TABLE IF NOT EXISTS action_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_id INTEGER NOT NULL,
  action_type TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);
`,
    indexes: ["CREATE INDEX IF NOT EXISTS action_logs_slot_idx ON action_logs (slot_id);"],
    copy: `
INSERT INTO action_logs_new (id, slot_id, action_type, details, created_at)
SELECT id, 1, action_type, details, created_at FROM action_logs;
`,
  },
  {
    table: "earned_badges",
    create: `
CREATE TABLE IF NOT EXISTS earned_badges (
  slot_id INTEGER NOT NULL,
  badge_id TEXT NOT NULL,
  earned_at TEXT NOT NULL,
  PRIMARY KEY (slot_id, badge_id)
);
`,
    copy: `
INSERT INTO earned_badges_new (slot_id, badge_id, earned_at) SELECT 1, badge_id, earned_at FROM earned_badges;
`,
  },
  {
    table: "notifications",
    create: `
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`,
    indexes: ["CREATE INDEX IF NOT EXISTS notifications_slot_idx ON notifications (slot_id);"],
    copy: `
INSERT INTO notifications_new (id, slot_id, type, message, created_at)
SELECT id, 1, type, message, created_at FROM notifications;
`,
  },
  {
    table: "ground_jobs",
    create: `
CREATE TABLE IF NOT EXISTS ground_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  auto_battle INTEGER NOT NULL DEFAULT 1,
  stop_at_understanding_max INTEGER NOT NULL DEFAULT 0,
  total_turns INTEGER NOT NULL,
  executed_turns INTEGER NOT NULL DEFAULT 0,
  fatigue_used INTEGER NOT NULL DEFAULT 0,
  understanding_gain INTEGER NOT NULL DEFAULT 0,
  seconds_per_turn REAL NOT NULL,
  next_turn_at TEXT NOT NULL,
  stopped_reason TEXT,
  items_json TEXT NOT NULL DEFAULT '[]',
  battles_json TEXT NOT NULL DEFAULT '[]',
  log_json TEXT NOT NULL DEFAULT '[]',
  result_json TEXT,
  finalized INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`,
    indexes: ["CREATE INDEX IF NOT EXISTS ground_jobs_slot_idx ON ground_jobs (slot_id);"],
  },
];

async function tableExists(client: Client, table: string): Promise<boolean> {
  const res = await client.execute(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='${table}'`
  );
  return res.rows.length > 0;
}

async function columnNames(client: Client, table: string): Promise<string[]> {
  const res = await client.execute(`PRAGMA table_info(${table})`);
  return res.rows.map((r) => String(r.name));
}

async function exec(client: Client, sql: string | string[]): Promise<void> {
  const statements = Array.isArray(sql) ? sql : [sql];
  for (const stmt of statements) {
    for (const s of stmt.split(";").map((x) => x.trim()).filter(Boolean)) {
      try {
        await client.execute(s);
      } catch (e) {
        console.error("[migration] FAILED SQL:", s);
        throw e;
      }
    }
  }
}

/** 레거시(단일 플레이어, slot_id 없음) 테이블을 신규 스키마로 재구축한다. */
async function rebuildTable(client: Client, def: TableDef): Promise<void> {
  const table = def.table;
  const newName = `${table}_new`;
  const rename = (sql: string) => sql.split(table).join(newName);
  await exec(client, `DROP TABLE IF EXISTS ${newName}`);
  await client.execute(rename(def.create));
  await exec(client, def.copy ?? []);
  await exec(client, (def.indexes ?? []).map((idx) => rename(idx)));
  await client.execute(`DROP TABLE IF EXISTS ${table}`);
  await client.execute(`ALTER TABLE ${newName} RENAME TO ${table}`);
  await exec(client, def.indexes ?? []);
}

/** user_state에 턴 상태(주차/주간 계획) 컬럼이 없으면 추가한다. 기존 데이터는 기본값으로 채워진다. */
async function ensureUserStateColumns(client: Client): Promise<void> {
  const cols = await columnNames(client, "user_state");
  if (!cols.includes("week_number")) {
    await client.execute("ALTER TABLE user_state ADD COLUMN week_number INTEGER NOT NULL DEFAULT 1");
  }
  if (!cols.includes("weekly_plan")) {
    await client.execute("ALTER TABLE user_state ADD COLUMN weekly_plan TEXT");
  }
  if (!cols.includes("pending_events")) {
    await client.execute("ALTER TABLE user_state ADD COLUMN pending_events TEXT");
  }
  if (!cols.includes("seen_events")) {
    await client.execute("ALTER TABLE user_state ADD COLUMN seen_events TEXT");
  }
  if (!cols.includes("fatigue")) {
    await client.execute("ALTER TABLE user_state ADD COLUMN fatigue INTEGER NOT NULL DEFAULT 0");
  }
  if (!cols.includes("fatigue_updated_at")) {
    await client.execute("ALTER TABLE user_state ADD COLUMN fatigue_updated_at TEXT");
  }
  if (!cols.includes("adventure_state")) {
    await client.execute("ALTER TABLE user_state ADD COLUMN adventure_state TEXT");
  }
}

/** save_slots에 slot_type(자동/수동) 컬럼이 없으면 추가한다. 기존 행은 'manual'로 채워진다. */
async function ensureSaveSlotColumns(client: Client): Promise<void> {
  const cols = await columnNames(client, "save_slots");
  if (!cols.includes("slot_type")) {
    await client.execute("ALTER TABLE save_slots ADD COLUMN slot_type TEXT NOT NULL DEFAULT 'manual'");
  }
}

/** emily_state에 스킬 포인트 컬럼이 없으면 추가한다 (24_02 전투 시스템). */
async function ensureEmilyStateColumns(client: Client): Promise<void> {
  const cols = await columnNames(client, "emily_state");
  if (!cols.includes("skill_points")) {
    await client.execute("ALTER TABLE emily_state ADD COLUMN skill_points INTEGER NOT NULL DEFAULT 0");
  }
}

/** ground_jobs에 새 실행 옵션 컬럼이 없으면 추가한다. */
async function ensureGroundJobColumns(client: Client): Promise<void> {
  const cols = await columnNames(client, "ground_jobs");
  if (!cols.includes("auto_battle")) {
    await client.execute("ALTER TABLE ground_jobs ADD COLUMN auto_battle INTEGER NOT NULL DEFAULT 1");
  }
  if (!cols.includes("stop_at_understanding_max")) {
    await client.execute("ALTER TABLE ground_jobs ADD COLUMN stop_at_understanding_max INTEGER NOT NULL DEFAULT 0");
  }
}

/** 자동 저장 슬롯(고정 id 0). slot-constants에서 정의됨. */

/** 소스 슬롯의 스냅샷을 대상 슬롯에 복사 (initialize의 자동 슬롯 최초 동기화용 — slot.ts 의존 방지). */
async function copySlotSnapshot(db: DB, fromSlotId: number, toSlotId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(schema.notifications).where(eq(schema.notifications.slotId, toSlotId));
    await tx.delete(schema.actionLogs).where(eq(schema.actionLogs.slotId, toSlotId));
    await tx.delete(schema.earnedBadges).where(eq(schema.earnedBadges.slotId, toSlotId));
    await tx.delete(schema.inventoryItems).where(eq(schema.inventoryItems.slotId, toSlotId));
    await tx.delete(schema.ownedSpaces).where(eq(schema.ownedSpaces.slotId, toSlotId));
    await tx.delete(schema.groundJobs).where(eq(schema.groundJobs.slotId, toSlotId));
    await tx.delete(schema.emilyState).where(and(eq(schema.emilyState.slotId, toSlotId), eq(schema.emilyState.id, 1)));
    await tx.delete(schema.userState).where(and(eq(schema.userState.slotId, toSlotId), eq(schema.userState.id, 1)));

    const users = await tx.select().from(schema.userState).where(eq(schema.userState.slotId, fromSlotId));
    for (const u of users) await tx.insert(schema.userState).values({ ...u, slotId: toSlotId });

    const emilys = await tx.select().from(schema.emilyState).where(eq(schema.emilyState.slotId, fromSlotId));
    for (const e of emilys) await tx.insert(schema.emilyState).values({ ...e, slotId: toSlotId });

    const spaces = await tx.select().from(schema.ownedSpaces).where(eq(schema.ownedSpaces.slotId, fromSlotId));
    for (const s of spaces) await tx.insert(schema.ownedSpaces).values({ ...s, slotId: toSlotId });

    const items = await tx.select().from(schema.inventoryItems).where(eq(schema.inventoryItems.slotId, fromSlotId));
    for (const i of items) {
      const { id: _id, ...rest } = i;
      await tx.insert(schema.inventoryItems).values({ ...rest, slotId: toSlotId });
    }

    const badges = await tx.select().from(schema.earnedBadges).where(eq(schema.earnedBadges.slotId, fromSlotId));
    for (const b of badges) await tx.insert(schema.earnedBadges).values({ ...b, slotId: toSlotId });

    const logs = await tx.select().from(schema.actionLogs).where(eq(schema.actionLogs.slotId, fromSlotId));
    for (const l of logs) {
      const { id: _id, ...rest } = l;
      await tx.insert(schema.actionLogs).values({ ...rest, slotId: toSlotId });
    }

    const notes = await tx.select().from(schema.notifications).where(eq(schema.notifications.slotId, fromSlotId));
    for (const n of notes) {
      const { id: _id, ...rest } = n;
      await tx.insert(schema.notifications).values({ ...rest, slotId: toSlotId });
    }
  });
}

async function initialize(client: Client, db: DB): Promise<void> {
  // 동시 쓰기(dev 서버 + 테스트/검증 스크립트) 시 SQLITE_BUSY를 줄이기 위해
  // WAL 모드 + busy_timeout을 설정한다.
  await exec(client, [
    "PRAGMA journal_mode = WAL",
    "PRAGMA busy_timeout = 5000",
    "PRAGMA synchronous = NORMAL",
  ]);
  await exec(client, CREATE_SAVE_SLOTS);

  // save_slots에 slot_type(자동/수동) 컬럼 추가 (기존 DB 보정)
  await ensureSaveSlotColumns(client);

  const hasUserTable = await tableExists(client, "user_state");
  if (hasUserTable) {
    const cols = await columnNames(client, "user_state");
    if (!cols.includes("slot_id")) {
      // 레거시 DB → 전체 테이블 재구축 (기존 데이터 slot_id=1로 백필)
      for (const def of TABLE_DEFS) {
        if (await tableExists(client, def.table)) await rebuildTable(client, def);
      }
    }
  }

  // 신규 테이블 생성 (재구축 후에도 존재하지 않는 테이블만 생성)
  for (const def of TABLE_DEFS) {
    if (!(await tableExists(client, def.table))) {
      await exec(client, def.create);
      await exec(client, def.indexes ?? []);
    }
  }

  // 기존 DB 마이그레이션: user_state에 턴 상태 컬럼 추가 (재구축/생성 후에도 실행 — 기존 스키마 보정)
  if (await tableExists(client, "user_state")) {
    await ensureUserStateColumns(client);
  }

  // 기존 DB 마이그레이션: emily_state에 스킬 포인트 컬럼 추가 (24_02 전투 시스템)
  if (await tableExists(client, "emily_state")) {
    await ensureEmilyStateColumns(client);
  }
  if (await tableExists(client, "ground_jobs")) {
    await ensureGroundJobColumns(client);
  }

  // 저장 슬롯이 없으면: 마이그레이션으로 이전된 데이터가 있는 경우에만 기본 슬롯 생성.
  // 완전히 새로운 DB는 슬롯을 만들지 않아 시작 화면(새 게임/로드)이 표시된다.
  const slots = await db.select().from(schema.saveSlots).limit(1);
  if (slots.length === 0) {
    const existing = await db.select().from(schema.userState).limit(1);
    if (existing.length > 0) {
      const now = new Date().toISOString();
      await db
        .insert(schema.saveSlots)
        .values({ id: 1, name: "슬롯 1", createdAt: now, updatedAt: now, isAutoSave: true, active: true });
    }
  }

  // 자동 저장 슬롯(고정 id 0) 생성: 시스템 전용, 수동 저장 불가.
  const autoSlots = await db.select().from(schema.saveSlots).where(eq(schema.saveSlots.id, AUTO_SLOT_ID)).limit(1);
  if (autoSlots.length === 0) {
    const now = new Date().toISOString();
    await db.insert(schema.saveSlots).values({
      id: AUTO_SLOT_ID,
      name: "자동 저장",
      createdAt: now,
      updatedAt: now,
      isAutoSave: true,
      active: false,
      slotType: "auto",
    });
  }

  // 기존 DB 보정: 자동 슬롯 스냅샷이 불완전하면(데이터 없거나 일부 누락) 수동 슬롯에서 재동기화.
  // - 활성 수동 슬롯이 있으면 그것을 소스로 사용
  // - 활성이 자동 슬롯이거나 없으면, 데이터가 있는 수동 슬롯 중 최신 갱신분을 소스로 사용
  const manualSlots = await db
    .select()
    .from(schema.saveSlots)
    .where(eq(schema.saveSlots.slotType, "manual"));
  const activeSlot = (await db.select().from(schema.saveSlots).where(eq(schema.saveSlots.active, true)).limit(1))[0];
  const [autoUser] = await db.select().from(schema.userState).where(eq(schema.userState.slotId, AUTO_SLOT_ID)).limit(1);
  const [autoEmily] = await db.select().from(schema.emilyState).where(eq(schema.emilyState.slotId, AUTO_SLOT_ID)).limit(1);
  const autoIncomplete = !autoUser || !autoEmily;

  if (autoIncomplete) {
    const source =
      activeSlot && activeSlot.id !== AUTO_SLOT_ID
        ? activeSlot
        : manualSlots.sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          )[0];
    if (source) {
      await copySlotSnapshot(db, source.id, AUTO_SLOT_ID);
      await db
        .update(schema.saveSlots)
        .set({ updatedAt: new Date().toISOString(), summary: source.summary, isAutoSave: true })
        .where(eq(schema.saveSlots.id, AUTO_SLOT_ID));
    }
  }

  // 기존 DB 보정: 활성 슬롯이 자동 슬롯(고정 id 0)인 경우 수동 슬롯으로 복구 (버그 수정: 타이틀 자동저장 불러오기 비활성화)
  const currentActive = (await db.select().from(schema.saveSlots).where(eq(schema.saveSlots.active, true)).limit(1))[0];
  if (currentActive && currentActive.id === AUTO_SLOT_ID) {
    let target = manualSlots.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
    if (!target) {
      const now = new Date().toISOString();
      const used = (await db.select({ id: schema.saveSlots.id }).from(schema.saveSlots)).map((s) => s.id);
      let nid = 1;
      for (; nid <= 3; nid++) if (!used.includes(nid)) break;
      if (nid > 3) nid = Math.max(0, ...used) + 1;
      const [created] = await db
        .insert(schema.saveSlots)
        .values({
          id: nid,
          name: `슬롯 ${nid}`,
          createdAt: now,
          updatedAt: now,
          isAutoSave: false,
          active: false,
          slotType: "manual",
        })
        .returning();
      await seed(db, nid);
      target = created;
    }
    await copySlotSnapshot(db, AUTO_SLOT_ID, target.id);
    await db.update(schema.saveSlots).set({ active: false }).where(eq(schema.saveSlots.active, true));
    await db.update(schema.saveSlots).set({ active: true, updatedAt: new Date().toISOString() }).where(eq(schema.saveSlots.id, target.id));
    const [srcSlot] = await db.select().from(schema.saveSlots).where(eq(schema.saveSlots.id, AUTO_SLOT_ID)).limit(1);
    if (srcSlot?.summary) {
      await db.update(schema.saveSlots).set({ summary: srcSlot.summary, updatedAt: new Date().toISOString() }).where(eq(schema.saveSlots.id, target.id));
    }
  }
}

export async function seed(db: DB, slotId: number): Promise<void> {
  const user = getUserSeed();
  const emily = getEmilySeed();
  const stat = (key: string, fallback: number) =>
    Math.round(emily.stats[key]?.current ?? fallback);

  await db.insert(schema.userState).values({
    id: 1,
    slotId,
    name: user.name,
    level: user.level,
    experience: user.experience,
    energy: user.energy.current,
    gold: user.resources.gold,
    ether: user.resources.ether,
    crystal: user.resources.crystal,
    currentSpace: user.housing.current_space,
    weekNumber: 1,
    pendingEvents: "[]",
    seenEvents: "[]",
  });
  await db.insert(schema.emilyState).values({
    id: 1,
    slotId,
    name: emily.profile.name,
    mbti: deriveMbti(emily.profile.mbti_dimensions),
    energy: stat("energy", 85),
    affection: stat("affection", 75),
    knowledge: stat("knowledge", 45),
    wisdom: stat("wisdom", 72),
    strength: stat("strength", 20),
    etherSensitivity: stat("ether_sensitivity", 65),
    selfControl: stat("self_control", 85),
    sensitivity: emily.stats.sensitivity?.current ?? 0.9,
  });
  await db
    .insert(schema.ownedSpaces)
    .values(user.housing.owned_spaces.map((spaceId) => ({ slotId, spaceId })));

  // 신규 시작 보급품: 피로 회복 물약 10개
  const now = new Date().toISOString();
  for (let i = 0; i < 10; i++) {
    await db.insert(schema.inventoryItems).values({
      slotId,
      objectId: "ITM_FATIGUE_POTION",
      name: "피로 회복 물약",
      tier: "C",
      category: "consumable",
      spatialVolume: 1,
      createdAt: now,
    });
  }
}

export async function getDb(): Promise<DB> {
  if (!globalForDb.__emilyDb) {
    const dbFile =
      process.env.EMILY_DB_PATH ?? path.join(process.cwd(), "data", "emily.db");
    const client = createClient({
      url: `file:${dbFile.replace(/\\/g, "/")}`,
    });
    const db = drizzle(client, { schema });
    globalForDb.__emilyDb = { client, db, ready: initialize(client, db) };
  }
  const { client, db, ready } = globalForDb.__emilyDb;
  await ready;
  // Next 개발 서버의 Fast Refresh는 DB 클라이언트를 전역으로 유지한다. 새 열을 추가한
  // 뒤에도 기존 ready Promise가 재실행되지 않으므로, 스키마를 사용하는 모든 요청 전에
  // 멱등 마이그레이션을 한 번 더 보장한다.
  await ensureGroundJobColumns(client);
  return db;
}
