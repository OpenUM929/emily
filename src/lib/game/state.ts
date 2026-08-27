import { cache } from "react";
import { and, desc, eq } from "drizzle-orm";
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
import { getActiveSlotId } from "@/lib/game/slot";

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

export const getGameState = cache(async (): Promise<GameState> => {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [[user], [emily], inventory, spaces, badges] = await Promise.all([
    db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1))),
    db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1))),
    db.select().from(inventoryItems).where(eq(inventoryItems.slotId, slotId)),
    db.select().from(ownedSpaces).where(eq(ownedSpaces.slotId, slotId)),
    db.select().from(earnedBadges).where(eq(earnedBadges.slotId, slotId)),
  ]);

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
});

export async function getRecentLogs(limit = 20): Promise<ActionLog[]> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  return db
    .select()
    .from(actionLogs)
    .where(eq(actionLogs.slotId, slotId))
    .orderBy(desc(actionLogs.id))
    .limit(limit);
}

export async function getNotifications(limit = 10) {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.slotId, slotId))
    .orderBy(desc(notifications.id))
    .limit(limit);
}

/** 특정 아이템의 보유 개수 (행 1개 = 아이템 1개). */
export async function countInventoryItem(slotId: number, objectId: string): Promise<number> {
  const db = await getDb();
  const rows = await db
    .select({ id: inventoryItems.id })
    .from(inventoryItems)
    .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.objectId, objectId)));
  return rows.length;
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
