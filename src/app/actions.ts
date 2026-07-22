"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, seed } from "@/db";
import {
  actionLogs,
  earnedBadges,
  emilyState,
  inventoryItems,
  notifications,
  ownedSpaces,
  userState,
} from "@/db/schema";
import {
  METADATA_CATEGORIES,
  findCatalogObject,
  getHousingSpaces,
  getSpace,
  invalidateMetadataCache,
  readMetadata,
  writeMetadata,
  type MetadataCategory,
} from "@/lib/metadata";
import { clamp } from "@/lib/game/state";
import { logAction } from "@/lib/game/log";
import { runActivity, type ActivityResult } from "@/lib/game/effects";

export interface ActionResponse {
  ok: boolean;
  message: string;
  newBadges?: string[];
}

function refresh() {
  try {
    revalidatePath("/", "layout");
  } catch {
    // 요청 컨텍스트 밖(검증 스크립트 등)에서는 재검증을 건너뜀
  }
}

// ---------- 에밀리 상호작용 ----------

export async function restEmily(): Promise<ActionResponse> {
  const db = await getDb();
  const [emily] = await db.select().from(emilyState).where(eq(emilyState.id, 1));
  await db
    .update(emilyState)
    .set({
      energy: clamp(emily.energy + 25, 0, 100),
      affection: clamp(emily.affection + 1, 0, 100),
    })
    .where(eq(emilyState.id, 1));
  const newBadges = await logAction("emily_rested", { energy_change: 25 });
  refresh();
  return { ok: true, message: "에밀리가 휴식을 취했습니다. (+25 에너지)", newBadges };
}

// ---------- 상점 / 인벤토리 ----------

export async function buyObject(objectId: string): Promise<ActionResponse> {
  const obj = findCatalogObject(objectId);
  if (!obj) return { ok: false, message: "존재하지 않는 오브젝트입니다." };

  const db = await getDb();
  const [user] = await db.select().from(userState).where(eq(userState.id, 1));
  const price = obj.metadata.price;
  const etherCost = price.ether ?? 0;
  if (user.gold < price.gold || user.ether < etherCost) {
    return { ok: false, message: `재화가 부족합니다. (골드 ${price.gold}, 에테르 ${etherCost} 필요)` };
  }

  await db
    .update(userState)
    .set({
      gold: user.gold - price.gold,
      ether: user.ether - etherCost,
      energy: clamp(user.energy - 2, 0, 100),
    })
    .where(eq(userState.id, 1));
  await db.insert(inventoryItems).values({
    objectId: obj.object_id,
    name: obj.name,
    tier: obj.tier,
    category: obj.metadata.category,
    spatialVolume: obj.metadata.spatial_volume,
    createdAt: new Date().toISOString(),
  });
  const newBadges = await logAction("object_purchased", {
    object_id: obj.object_id,
    name: obj.name,
    price,
  });
  refresh();
  return { ok: true, message: `${obj.name}을(를) 구매했습니다.`, newBadges };
}

export async function removeItem(itemId: number): Promise<ActionResponse> {
  const db = await getDb();
  const [item] = await db.select().from(inventoryItems).where(eq(inventoryItems.id, itemId));
  if (!item) return { ok: false, message: "인벤토리에 없는 아이템입니다." };
  await db.delete(inventoryItems).where(eq(inventoryItems.id, itemId));
  const newBadges = await logAction("object_removed", { object_id: item.objectId, name: item.name });
  refresh();
  return { ok: true, message: `${item.name}을(를) 제거했습니다.`, newBadges };
}

// ---------- 배치 ----------

export async function placeItem(itemId: number, x: number, y: number): Promise<ActionResponse> {
  const db = await getDb();
  const [item] = await db.select().from(inventoryItems).where(eq(inventoryItems.id, itemId));
  if (!item) return { ok: false, message: "인벤토리에 없는 아이템입니다." };

  const [user] = await db.select().from(userState).where(eq(userState.id, 1));
  const space = getSpace(user.currentSpace);
  if (!space) return { ok: false, message: "현재 공간 정보를 찾을 수 없습니다." };

  const grid = space.visual_info?.grid_size ?? { x: 5, y: 4 };
  if (x < 0 || y < 0 || x >= grid.x || y >= grid.y) {
    return { ok: false, message: `좌표가 그리드(${grid.x}×${grid.y})를 벗어났습니다.` };
  }

  const inventory = await db.select().from(inventoryItems);
  const placedItems = inventory.filter((i) => i.placed && i.id !== itemId);

  if (placedItems.some((i) => i.x === x && i.y === y)) {
    return { ok: false, message: "해당 칸에는 이미 다른 오브젝트가 있습니다." };
  }

  const tierLimit = space.capacity.max_tier_limits[item.tier];
  if (tierLimit !== "unlimited" && tierLimit !== undefined) {
    const tierCount = placedItems.filter((i) => i.tier === item.tier).length;
    if (tierCount >= tierLimit) {
      return { ok: false, message: `${space.name}에는 ${item.tier}급 오브젝트를 ${tierLimit}개까지만 배치할 수 있습니다.` };
    }
  }

  const usedSlots = placedItems.reduce((sum, i) => sum + i.spatialVolume, 0);
  if (usedSlots + item.spatialVolume > space.capacity.total_slots) {
    return {
      ok: false,
      message: `공간 용량 초과입니다. (${usedSlots}+${item.spatialVolume} > ${space.capacity.total_slots})`,
    };
  }

  await db
    .update(inventoryItems)
    .set({ placed: true, x, y })
    .where(eq(inventoryItems.id, itemId));
  const [emily] = await db.select().from(emilyState).where(eq(emilyState.id, 1));
  await db
    .update(emilyState)
    .set({
      energy: clamp(emily.energy - 5, 0, 100),
      affection: clamp(emily.affection + 2, 0, 100),
    })
    .where(eq(emilyState.id, 1));
  const newBadges = await logAction("object_placed", { name: item.name, x, y });
  refresh();
  return { ok: true, message: `${item.name}을(를) (${x}, ${y})에 배치했습니다.`, newBadges };
}

export async function moveItem(itemId: number, x: number, y: number): Promise<ActionResponse> {
  const db = await getDb();
  const [item] = await db.select().from(inventoryItems).where(eq(inventoryItems.id, itemId));
  if (!item?.placed) return { ok: false, message: "배치되지 않은 아이템입니다." };

  const [user] = await db.select().from(userState).where(eq(userState.id, 1));
  const space = getSpace(user.currentSpace);
  const grid = space?.visual_info?.grid_size ?? { x: 5, y: 4 };
  if (x < 0 || y < 0 || x >= grid.x || y >= grid.y) {
    return { ok: false, message: `좌표가 그리드(${grid.x}×${grid.y})를 벗어났습니다.` };
  }
  const inventory = await db.select().from(inventoryItems);
  if (inventory.some((i) => i.placed && i.id !== itemId && i.x === x && i.y === y)) {
    return { ok: false, message: "해당 칸에는 이미 다른 오브젝트가 있습니다." };
  }

  await db.update(inventoryItems).set({ x, y }).where(eq(inventoryItems.id, itemId));
  const [emily] = await db.select().from(emilyState).where(eq(emilyState.id, 1));
  await db
    .update(emilyState)
    .set({ energy: clamp(emily.energy - 2, 0, 100) })
    .where(eq(emilyState.id, 1));
  refresh();
  return { ok: true, message: `${item.name}을(를) (${x}, ${y})로 이동했습니다.` };
}

export async function unplaceItem(itemId: number): Promise<ActionResponse> {
  const db = await getDb();
  const [item] = await db.select().from(inventoryItems).where(eq(inventoryItems.id, itemId));
  if (!item?.placed) return { ok: false, message: "배치되지 않은 아이템입니다." };
  await db
    .update(inventoryItems)
    .set({ placed: false, x: null, y: null })
    .where(eq(inventoryItems.id, itemId));
  refresh();
  return { ok: true, message: `${item.name}을(를) 인벤토리로 되돌렸습니다.` };
}

export async function clearPlacement(): Promise<ActionResponse> {
  const db = await getDb();
  await db.update(inventoryItems).set({ placed: false, x: null, y: null });
  const [emily] = await db.select().from(emilyState).where(eq(emilyState.id, 1));
  await db
    .update(emilyState)
    .set({ energy: clamp(emily.energy - 10, 0, 100) })
    .where(eq(emilyState.id, 1));
  refresh();
  return { ok: true, message: "모든 오브젝트 배치를 해제했습니다." };
}

// ---------- 하우징 ----------

export async function upgradeSpace(spaceId: string): Promise<ActionResponse> {
  const target = getSpace(spaceId);
  if (!target) return { ok: false, message: "존재하지 않는 공간입니다." };

  const db = await getDb();
  const [user] = await db.select().from(userState).where(eq(userState.id, 1));
  if (user.currentSpace === spaceId) return { ok: false, message: "이미 해당 공간에 있습니다." };

  const owned = await db.select().from(ownedSpaces);
  const isOwned = owned.some((s) => s.spaceId === spaceId);

  if (!isOwned) {
    const price = target.economics.purchase_price;
    const etherCost = price.ether ?? 0;
    if (user.gold < price.gold || user.ether < etherCost) {
      return {
        ok: false,
        message: `재화가 부족합니다. (골드 ${price.gold.toLocaleString()}, 에테르 ${etherCost} 필요)`,
      };
    }
    await db
      .update(userState)
      .set({ gold: user.gold - price.gold, ether: user.ether - etherCost })
      .where(eq(userState.id, 1));
    await db.insert(ownedSpaces).values({ spaceId });
  }

  await db.update(userState).set({ currentSpace: spaceId }).where(eq(userState.id, 1));

  // 새 그리드를 벗어나는 배치는 인벤토리로 복귀
  const grid = target.visual_info?.grid_size ?? { x: 5, y: 4 };
  const inventory = await db.select().from(inventoryItems);
  for (const item of inventory) {
    if (item.placed && ((item.x ?? 0) >= grid.x || (item.y ?? 0) >= grid.y)) {
      await db
        .update(inventoryItems)
        .set({ placed: false, x: null, y: null })
        .where(eq(inventoryItems.id, item.id));
    }
  }

  const [emily] = await db.select().from(emilyState).where(eq(emilyState.id, 1));
  await db
    .update(emilyState)
    .set({
      energy: clamp(emily.energy + 10, 0, 100),
      affection: clamp(emily.affection + 5, 0, 100),
    })
    .where(eq(emilyState.id, 1));
  const newBadges = await logAction(isOwned ? "space_moved" : "space_upgraded", {
    space_id: spaceId,
    name: target.name,
  });
  refresh();
  return {
    ok: true,
    message: isOwned ? `${target.name}(으)로 이동했습니다.` : `${target.name}을(를) 구매하고 이사했습니다!`,
    newBadges,
  };
}

// ---------- 스케줄 ----------

export async function executeActivity(
  activityId: string,
  timePeriod: string
): Promise<ActivityResult> {
  const result = await runActivity(activityId, timePeriod);
  if (result.ok) refresh();
  return result;
}

export interface WeeklyEntry {
  day: string;
  am?: string;
  pm?: string;
}

export interface WeeklyResult {
  day: string;
  period: string;
  result: ActivityResult;
}

export async function executeWeekly(entries: WeeklyEntry[]): Promise<WeeklyResult[]> {
  const results: WeeklyResult[] = [];
  for (const entry of entries) {
    if (entry.am) {
      results.push({ day: entry.day, period: "AM", result: await runActivity(entry.am, "AM") });
    }
    if (entry.pm) {
      results.push({ day: entry.day, period: "PM", result: await runActivity(entry.pm, "PM") });
    }
  }
  refresh();
  return results;
}

// ---------- 시스템 ----------

export async function resetGame(): Promise<ActionResponse> {
  const db = await getDb();
  await db.delete(inventoryItems);
  await db.delete(actionLogs);
  await db.delete(earnedBadges);
  await db.delete(notifications);
  await db.delete(ownedSpaces);
  await db.delete(emilyState);
  await db.delete(userState);
  await seed(db);
  refresh();
  return { ok: true, message: "게임이 초기화되었습니다." };
}

// ---------- 메타데이터 편집기 ----------

function isCategory(value: string): value is MetadataCategory {
  return (METADATA_CATEGORIES as readonly string[]).includes(value);
}

export async function loadMetadataJson(category: string): Promise<ActionResponse & { data?: string }> {
  if (!isCategory(category)) return { ok: false, message: "허용되지 않은 카테고리입니다." };
  try {
    return { ok: true, message: "", data: JSON.stringify(readMetadata(category), null, 2) };
  } catch (e) {
    return { ok: false, message: `읽기 실패: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function saveMetadataJson(category: string, jsonText: string): Promise<ActionResponse> {
  if (!isCategory(category)) return { ok: false, message: "허용되지 않은 카테고리입니다." };
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, message: `JSON 문법 오류: ${e instanceof Error ? e.message : String(e)}` };
  }
  writeMetadata(category, parsed);
  invalidateMetadataCache();
  refresh();
  return { ok: true, message: `${category} 메타데이터를 저장했습니다.` };
}

// 하우징 목록 (클라이언트 컴포넌트에 전달용)
export async function listSpaces() {
  return getHousingSpaces();
}
