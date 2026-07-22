import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import path from "path";
import * as schema from "./schema";
import { deriveMbti, getEmilySeed, getUserSeed } from "@/lib/metadata";

const DDL = `
CREATE TABLE IF NOT EXISTS user_state (
  id INTEGER PRIMARY KEY,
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
  last_interaction TEXT
);
CREATE TABLE IF NOT EXISTS emily_state (
  id INTEGER PRIMARY KEY,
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
  sensitivity REAL NOT NULL DEFAULT 0.9
);
CREATE TABLE IF NOT EXISTS owned_spaces (space_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
CREATE TABLE IF NOT EXISTS action_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action_type TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS earned_badges (
  badge_id TEXT PRIMARY KEY,
  earned_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

type DB = LibSQLDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __emilyDb?: { client: Client; db: DB; ready: Promise<void> };
};

async function initialize(client: Client, db: DB): Promise<void> {
  for (const stmt of DDL.split(";").map((s) => s.trim()).filter(Boolean)) {
    await client.execute(stmt);
  }
  const existing = await db.select().from(schema.userState).limit(1);
  if (existing.length > 0) return;
  await seed(db);
}

export async function seed(db: DB): Promise<void> {
  const user = getUserSeed();
  const emily = getEmilySeed();
  const stat = (key: string, fallback: number) =>
    Math.round(emily.stats[key]?.current ?? fallback);

  await db.insert(schema.userState).values({
    id: 1,
    name: user.name,
    level: user.level,
    experience: user.experience,
    energy: user.energy.current,
    gold: user.resources.gold,
    ether: user.resources.ether,
    crystal: user.resources.crystal,
    currentSpace: user.housing.current_space,
  });
  await db.insert(schema.emilyState).values({
    id: 1,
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
    .values(user.housing.owned_spaces.map((spaceId) => ({ spaceId })));
}

export async function getDb(): Promise<DB> {
  if (!globalForDb.__emilyDb) {
    const client = createClient({
      url: `file:${path.join(process.cwd(), "data", "emily.db").replace(/\\/g, "/")}`,
    });
    const db = drizzle(client, { schema });
    globalForDb.__emilyDb = { client, db, ready: initialize(client, db) };
  }
  await globalForDb.__emilyDb.ready;
  return globalForDb.__emilyDb.db;
}
