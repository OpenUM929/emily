import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionLogs,
  earnedBadges,
  emilyState,
  inventoryItems,
  notifications,
  ownedSpaces,
  userState,
} from "@/db/schema";
import { getSpace, type HousingSpace } from "@/lib/metadata";

export type UserRow = typeof userState.$inferSelect;
export type EmilyRow = typeof emilyState.$inferSelect;
export type InventoryItem = typeof inventoryItems.$inferSelect;
export type ActionLog = typeof actionLogs.$inferSelect;

export interface GameState {
  user: UserRow;
  emily: EmilyRow;
  inventory: InventoryItem[];
  ownedSpaceIds: string[];
  currentSpace: HousingSpace;
  earnedBadgeIds: string[];
  usedSlots: number;
}

export async function getGameState(): Promise<GameState> {
  const db = await getDb();
  const [user] = await db.select().from(userState).where(eq(userState.id, 1));
  const [emily] = await db.select().from(emilyState).where(eq(emilyState.id, 1));
  const inventory = await db.select().from(inventoryItems);
  const spaces = await db.select().from(ownedSpaces);
  const badges = await db.select().from(earnedBadges);

  const currentSpace = getSpace(user.currentSpace);
  if (!currentSpace) {
    throw new Error(`하우징 메타데이터에 없는 공간입니다: ${user.currentSpace}`);
  }
  const usedSlots = inventory
    .filter((i) => i.placed)
    .reduce((sum, i) => sum + i.spatialVolume, 0);

  return {
    user,
    emily,
    inventory,
    ownedSpaceIds: spaces.map((s) => s.spaceId),
    currentSpace,
    earnedBadgeIds: badges.map((b) => b.badgeId),
    usedSlots,
  };
}

export async function getRecentLogs(limit = 20): Promise<ActionLog[]> {
  const db = await getDb();
  return db.select().from(actionLogs).orderBy(desc(actionLogs.id)).limit(limit);
}

export async function getNotifications(limit = 10) {
  const db = await getDb();
  return db.select().from(notifications).orderBy(desc(notifications.id)).limit(limit);
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
