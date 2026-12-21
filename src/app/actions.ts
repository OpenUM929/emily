"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import fs from "fs";
import path from "path";
import { getDb, seed } from "@/db";
import {
  actionLogs,
  earnedBadges,
  emilyState,
  groundJobs,
  inventoryItems,
  notifications,
  ownedSpaces,
  saveSlots,
  userState,
} from "@/db/schema";
import {
  METADATA_CATEGORIES,
  findCatalogObject,
  getAdventureMaps,
  getAllCatalogObjects,
  getBackgrounds,
  getCatalogCategories,
  getHousingSpaces,
  getLocation,
  getMap,
  getMapGroundSettings,
  getMapLocation,
  getMonsters,
  getNpcs,
  getQuestDef,
  getShopInventory,
  getSkills,
  getSpace,
  invalidateMetadataCache,
  readMetadata,
  writeMetadata,
  type MetadataCategory,
} from "@/lib/metadata";
import {
  SHOP_TIERS,
} from "@/lib/game/adventure-defs";
import {
  NPC_GRADE_MAX,
  NPC_GRADES,
  NPC_STAT_KEYS,
  CONDITION_OPS,
  type BgMetadataFile,
  type EventsMetadataFile,
  type NpcDef,
  type NpcMetadataFile,
} from "@/lib/game/event-defs";
import { validateScript } from "@/lib/game/script";
import {
  completeEventForActiveSlot,
  getFirstPendingEventForActiveSlot,
  refreshPendingEventsForActiveSlot,
  seedIntroEvents,
} from "@/lib/game/events";
import { clamp } from "@/lib/game/state";
import { logAction } from "@/lib/game/log";
import { runActivity, type ActivityResult } from "@/lib/game/effects";
import { moveTo as moveToLocation } from "@/lib/game/adventure";
import { getAdventureState, setAdventureState, recoverFatigue } from "@/lib/game/adventure";
import { startGroundAction } from "@/lib/game/ground";
import {
  cancelGroundJob as cancelGroundJobLib,
  resumeGroundJob as resumeGroundJobLib,
  startGroundJob,
} from "@/lib/game/ground-job";
import { equipItemService, resolveBattleCommand, startTrialService, unequipItemService, upgradeSkillService } from "@/lib/game/battle-service";
import { evaluateUnlockConditions } from "@/lib/game/unlock";
import type { BattleCommand } from "@/lib/game/adventure-defs";
import type {
  AdventureState,
  BattleRewardsSummary,
  BattleState,
  GroundJobSnapshot,
  GroundRunResult,
  MonsterMetadataFile,
  SkillMetadataFile,
} from "@/lib/game/adventure-defs";
import {
  autoSave,
  copySlotData,
  createSlot,
  deleteSlot,
  getActiveSlot,
  getActiveSlotId,
  listSaveSlots,
  setActiveSlot,
  touchSlot,
  type SaveSlot,
} from "@/lib/game/slot";
import { isAutoSlot, FATIGUE_POTION_ID, FATIGUE_POTION_RECOVER } from "@/lib/game/slot-constants";

export interface ActionResponse {
  ok: boolean;
  message: string;
  newBadges?: string[];
  pendingEventId?: string;
  groundResult?: GroundRunResult;
  /** 진행률 설정이 있는 지역 → 시간 페이싱 잡으로 시작됨 (폴링으로 완료 추적) */
  paced?: boolean;
  job?: GroundJobSnapshot;
  /** 배틀 커맨드 결과 — 업데이트된 전투 상태 */
  battle?: BattleState;
  battleFinished?: boolean;
  battleResult?: "win" | "lose" | "flee";
  battleRewards?: BattleRewardsSummary;
}

function refresh() {
  try {
    revalidatePath("/", "layout");
  } catch {
    // 요청 컨텍스트 밖(검증 스크립트 등)에서는 재검증을 건너뜀
  }
}

/** 액션 성공 시 condition/action 트리거를 재평가해 새 이벤트가 있으면 pendingEventId를 붙인다. */
async function withEventRefresh<T extends ActionResponse>(result: T): Promise<T> {
  if (!result.ok) return result;
  const added = await refreshPendingEventsForActiveSlot();
  if (added.length > 0) return { ...result, pendingEventId: added[0] };
  return result;
}

// ---------- 저장 / 로드 ----------

export async function newGame(): Promise<ActionResponse> {
  const db = await getDb();
  let existing = await db.select().from(saveSlots);
  const now = new Date().toISOString();
  // 기존 슬롯을 백업 파일로 보존
  if (existing.length > 0) {
    const backup: Record<string, unknown> = {};
    const tables = {
      saveSlots,
      userState,
      emilyState,
      ownedSpaces,
      inventoryItems,
      actionLogs,
      earnedBadges,
      notifications,
    };
    for (const [key, table] of Object.entries(tables)) {
      backup[key] = await db.select().from(table);
    }
    const backupDir = path.join(process.cwd(), "data", "backups");
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    const timestamp = now.replace(/[:.]/g, "-");
    fs.writeFileSync(
      path.join(backupDir, `newgame-${timestamp}.json`),
      JSON.stringify(backup, null, 2),
      "utf-8"
    );
  }
  // 슬롯 3개 한도(수동 슬롯 기준): 모두 차 있으면 가장 오래된 비활성 수동 슬롯을 덮어쓴다. (자동 저장 슬롯 제외)
  const manualCount = existing.filter((s) => !isAutoSlot(s)).length;
  if (manualCount >= 3) {
    const oldest = [...existing]
      .filter((s) => !s.active && !isAutoSlot(s))
      .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime())[0];
    if (oldest) await deleteSlot(oldest.id);
    existing = await db.select().from(saveSlots);
  }
  const slot = await createSlot();
  await setActiveSlot(slot.id);
  await autoSave();
  const intro = await seedIntroEvents(slot.id);
  refresh();
  return {
    ok: true,
    message: "새 게임을 시작했습니다.",
    pendingEventId: intro[0],
  };
}

export async function saveGame(slotId?: number): Promise<ActionResponse> {
  const db = await getDb();
  const activeId = await getActiveSlotId();
  const targetId = slotId ?? activeId;
  const [slot] = await db.select().from(saveSlots).where(eq(saveSlots.id, targetId));
  if (!slot) return { ok: false, message: "존재하지 않는 저장 슬롯입니다." };
  if (isAutoSlot(slot)) return { ok: false, message: "자동 저장 슬롯에는 수동 저장할 수 없습니다." };
  if (targetId !== activeId) {
    await copySlotData(activeId, targetId);
  }
  await setActiveSlot(targetId);
  await touchSlot(targetId, false);
  refresh();
  return { ok: true, message: `${slot.name}에 저장했습니다.` };
}

export async function loadGame(slotId: number): Promise<ActionResponse> {
  const db = await getDb();
  const [slot] = await db.select().from(saveSlots).where(eq(saveSlots.id, slotId));
  if (!slot) return { ok: false, message: "존재하지 않는 저장 슬롯입니다." };
  if (isAutoSlot(slot)) {
    const all = await db.select().from(saveSlots);
    const manual = all
      .filter((s) => !isAutoSlot(s))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    let target = manual[0];
    if (!target) {
      target = await createSlot();
    }
    await copySlotData(slot.id, target.id);
    await setActiveSlot(target.id);
    await touchSlot(target.id, false);
    await touchSlot(slot.id, true);
    refresh();
    const pending = await getFirstPendingEventForActiveSlot();
    return {
      ok: true,
      message: `${target.name}에 자동 저장 데이터를 복원했습니다.`,
      pendingEventId: pending.event?.event_id,
    };
  }
  await setActiveSlot(slotId);
  // 자동 저장 슬롯은 자동 상태 표시를 유지, 수동 슬롯은 수동으로 전환
  await touchSlot(slotId, isAutoSlot(slot));
  refresh();
  const pending = await getFirstPendingEventForActiveSlot();
  return {
    ok: true,
    message: `${slot.name}을(를) 불러왔습니다.`,
    pendingEventId: pending.event?.event_id,
  };
}

export async function deleteSaveSlot(slotId: number): Promise<ActionResponse> {
  const db = await getDb();
  const [slot] = await db.select().from(saveSlots).where(eq(saveSlots.id, slotId));
  if (!slot) return { ok: false, message: "존재하지 않는 저장 슬롯입니다." };
  if (isAutoSlot(slot)) return { ok: false, message: "자동 저장 슬롯은 삭제할 수 없습니다." };
  if (slot.active) return { ok: false, message: "현재 플레이 중인 슬롯은 삭제할 수 없습니다." };
  await deleteSlot(slotId);
  refresh();
  return { ok: true, message: `${slot.name}을(를) 삭제했습니다.` };
}

export async function getSaveSlots(): Promise<SaveSlot[]> {
  return listSaveSlots();
}

export async function getActiveSlotInfo(): Promise<SaveSlot> {
  return getActiveSlot();
}

// ---------- 이벤트 재생 ----------

/** 활성 슬롯에 미재생 이벤트가 있는지와 첫 이벤트 id를 반환한다. */
export async function getPendingEvent(): Promise<ActionResponse & { eventId?: string; hasMore?: boolean }> {
  const pending = await getFirstPendingEventForActiveSlot();
  return {
    ok: !!pending.event,
    message: pending.event ? "재생할 이벤트가 있습니다." : "재생할 이벤트가 없습니다.",
    eventId: pending.event?.event_id,
    hasMore: pending.hasMore,
  };
}

/** 이벤트 재생 완료 처리. 대기열에서 제거하고 재생 기록에 추가한다. */
export async function completeEvent(eventId: string): Promise<ActionResponse & { hasMore?: boolean }> {
  const result = await completeEventForActiveSlot(eventId);
  refresh();
  return { ok: result.ok, message: result.ok ? "이벤트 재생을 마쳤습니다." : "재생할 이벤트를 찾을 수 없습니다.", hasMore: result.hasMore };
}

// ---------- 에밀리 상호작용 ----------

export async function restEmily(): Promise<ActionResponse> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db
    .update(emilyState)
    .set({
      energy: clamp(emily.energy + 25, 0, 100),
      affection: clamp(emily.affection + 1, 0, 100),
    })
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  const newBadges = await logAction("emily_rested", { energy_change: 25 });
  await recoverFatigue(slotId, 40);
  await autoSave();
  refresh();
  return withEventRefresh({ ok: true, message: "에밀리가 휴식을 취했습니다. (+25 에너지, 피로도 40 회복)", newBadges });
}

// ---------- 상점 / 인벤토리 ----------

export async function buyObject(objectId: string, shopLocationId?: string): Promise<ActionResponse> {
  const obj = findCatalogObject(objectId);
  if (!obj) return { ok: false, message: "존재하지 않는 오브젝트입니다." };
  if (shopLocationId) {
    const loc = getLocation(shopLocationId) ?? getAdventureMaps().flatMap((m) => m.locations).find((l) => l.id === shopLocationId);
    if (!loc?.shop?.enabled) return { ok: false, message: "해당 위치에는 상점이 없습니다." };
    const allowed = getShopInventory(loc.shop, getAllCatalogObjects());
    if (!allowed.some((o) => o.object_id === objectId)) return { ok: false, message: "해당 상점에서 판매하지 않는 상품입니다." };
  }

  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [user] = await db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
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
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  await db.insert(inventoryItems).values({
    slotId,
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
  await autoSave();
  refresh();
  return withEventRefresh({ ok: true, message: `${obj.name}을(를) 구매했습니다.`, newBadges });
}

export async function removeItem(itemId: number): Promise<ActionResponse> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [item] = await db.select().from(inventoryItems).where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  if (!item) return { ok: false, message: "인벤토리에 없는 아이템입니다." };
  await db.delete(inventoryItems).where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  const newBadges = await logAction("object_removed", { object_id: item.objectId, name: item.name });
  await autoSave();
  refresh();
  return withEventRefresh({ ok: true, message: `${item.name}을(를) 제거했습니다.`, newBadges });
}

// ---------- 배치 ----------

export async function placeItem(itemId: number, x: number, y: number): Promise<ActionResponse> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [item] = await db.select().from(inventoryItems).where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  if (!item) return { ok: false, message: "인벤토리에 없는 아이템입니다." };

  const [user] = await db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  const space = getSpace(user.currentSpace);
  if (!space) return { ok: false, message: "현재 공간 정보를 찾을 수 없습니다." };

  const grid = space.visual_info?.grid_size ?? { x: 5, y: 4 };
  if (x < 0 || y < 0 || x >= grid.x || y >= grid.y) {
    return { ok: false, message: `좌표가 그리드(${grid.x}×${grid.y})를 벗어났습니다.` };
  }

  const inventory = await db.select().from(inventoryItems).where(eq(inventoryItems.slotId, slotId));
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
    .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db
    .update(emilyState)
    .set({
      energy: clamp(emily.energy - 5, 0, 100),
      affection: clamp(emily.affection + 2, 0, 100),
    })
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  const newBadges = await logAction("object_placed", { name: item.name, x, y });
  await autoSave();
  refresh();
  return withEventRefresh({ ok: true, message: `${item.name}을(를) (${x}, ${y})에 배치했습니다.`, newBadges });
}

export async function moveItem(itemId: number, x: number, y: number): Promise<ActionResponse> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [item] = await db.select().from(inventoryItems).where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  if (!item?.placed) return { ok: false, message: "배치되지 않은 아이템입니다." };

  const [user] = await db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  const space = getSpace(user.currentSpace);
  const grid = space?.visual_info?.grid_size ?? { x: 5, y: 4 };
  if (x < 0 || y < 0 || x >= grid.x || y >= grid.y) {
    return { ok: false, message: `좌표가 그리드(${grid.x}×${grid.y})를 벗어났습니다.` };
  }
  const inventory = await db.select().from(inventoryItems).where(eq(inventoryItems.slotId, slotId));
  if (inventory.some((i) => i.placed && i.id !== itemId && i.x === x && i.y === y)) {
    return { ok: false, message: "해당 칸에는 이미 다른 오브젝트가 있습니다." };
  }

  await db.update(inventoryItems).set({ x, y }).where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db
    .update(emilyState)
    .set({ energy: clamp(emily.energy - 2, 0, 100) })
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await autoSave();
  refresh();
  return withEventRefresh({ ok: true, message: `${item.name}을(를) (${x}, ${y})로 이동했습니다.` });
}

export async function unplaceItem(itemId: number): Promise<ActionResponse> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [item] = await db.select().from(inventoryItems).where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  if (!item?.placed) return { ok: false, message: "배치되지 않은 아이템입니다." };
  await db
    .update(inventoryItems)
    .set({ placed: false, x: null, y: null })
    .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, itemId)));
  await autoSave();
  refresh();
  return withEventRefresh({ ok: true, message: `${item.name}을(를) 인벤토리로 되돌렸습니다.` });
}

export async function clearPlacement(): Promise<ActionResponse> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  await db.update(inventoryItems).set({ placed: false, x: null, y: null }).where(eq(inventoryItems.slotId, slotId));
  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db
    .update(emilyState)
    .set({ energy: clamp(emily.energy - 10, 0, 100) })
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await autoSave();
  refresh();
  return { ok: true, message: "모든 오브젝트 배치를 해제했습니다." };
}

// ---------- 하우징 ----------

export async function upgradeSpace(spaceId: string): Promise<ActionResponse> {
  const target = getSpace(spaceId);
  if (!target) return { ok: false, message: "존재하지 않는 공간입니다." };

  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [user] = await db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  if (user.currentSpace === spaceId) return { ok: false, message: "이미 해당 공간에 있습니다." };

  const owned = await db.select().from(ownedSpaces).where(eq(ownedSpaces.slotId, slotId));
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
      .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
    await db.insert(ownedSpaces).values({ slotId, spaceId });
  }

  await db.update(userState).set({ currentSpace: spaceId }).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));

  // 새 그리드를 벗어나는 배치는 인벤토리로 복귀
  const grid = target.visual_info?.grid_size ?? { x: 5, y: 4 };
  const inventory = await db.select().from(inventoryItems).where(eq(inventoryItems.slotId, slotId));
  for (const item of inventory) {
    if (item.placed && ((item.x ?? 0) >= grid.x || (item.y ?? 0) >= grid.y)) {
      await db
        .update(inventoryItems)
        .set({ placed: false, x: null, y: null })
        .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.id, item.id)));
    }
  }

  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db
    .update(emilyState)
    .set({
      energy: clamp(emily.energy + 10, 0, 100),
      affection: clamp(emily.affection + 5, 0, 100),
    })
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  const newBadges = await logAction(isOwned ? "space_moved" : "space_upgraded", {
    space_id: spaceId,
    name: target.name,
  });
  await autoSave();
  refresh();
  return withEventRefresh({
    ok: true,
    message: isOwned ? `${target.name}(으)로 이동했습니다.` : `${target.name}을(를) 구매하고 이사했습니다!`,
    newBadges,
  });
}

// ---------- 스케줄 ----------

/** 턴 상태(주차/주간 계획)를 user_state에 영속화한다. 주간 계획 배치 변경·실행 시 호출. */
export async function updateGameProgress(input: {
  weekNumber: number;
  weeklyPlan: string | null;
}): Promise<ActionResponse> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [prev] = await db
    .select({ weekNumber: userState.weekNumber })
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  const advanced = (prev?.weekNumber ?? 0) < input.weekNumber;
  await db
    .update(userState)
    .set({
      weekNumber: input.weekNumber,
      weeklyPlan: input.weeklyPlan,
      ...(advanced
        ? { fatigue: 0, fatigueUpdatedAt: new Date().toISOString() }
        : {}),
    })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  await autoSave();
  refresh();
  return { ok: true, message: advanced ? "새 주가 시작되어 피로도가 모두 회복되었습니다." : "진행 상태를 저장했습니다." };
}

export async function executeActivity(
  activityId: string,
  timePeriod: string,
  slotLabel?: string
): Promise<ActivityResult> {
  const result = await runActivity(activityId, timePeriod, slotLabel);
  // refresh() removed — caller must call router.refresh() AFTER applying client state
  if (result.ok) {
    await autoSave();
    const added = await refreshPendingEventsForActiveSlot();
    if (added.length > 0) result.pendingEventId = added[0];
  }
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
  pendingEventId?: string;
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
  // refresh() removed — caller must call router.refresh() AFTER applying client state
  if (results.some((r) => r.result.ok)) {
    await autoSave();
    const added = await refreshPendingEventsForActiveSlot();
    if (added.length > 0) {
      const firstOk = results.find((r) => r.result.ok);
      if (firstOk) firstOk.pendingEventId = added[0];
    }
  }
  return results;
}

// ---------- 모험 / 사냥터 ----------

export async function moveTo(locationId: string): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const result = await moveToLocation(slotId, locationId);
  if (result.ok) {
    await autoSave();
    refresh();
    return withEventRefresh({ ok: true, message: result.message });
  }
  return { ok: false, message: result.message };
}

/** 활성 맵 전환: currentMap을 바꾸고 현재 위치를 대상 맵의 첫 지역으로 초기화한다. */
export async function switchMap(mapId: string): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const state = await getAdventureState(slotId);
  const map = getMap(mapId);
  if (!map) return { ok: false, message: "존재하지 않는 지도입니다." };
  if (state.currentMap === mapId) return { ok: true, message: map.name };
  const firstLoc = map.locations[0];
  const nextState: AdventureState = {
    ...state,
    currentMap: mapId,
    currentLocation: firstLoc?.id ?? "",
    discoveredLocations: firstLoc
      ? state.discoveredLocations.filter((id) =>
          map.locations.some((l) => l.id === id)
        )
      : [],
    ground_state: firstLoc ? state.ground_state : {},
  };
  await setAdventureState(slotId, nextState);
  await autoSave();
  refresh();
  return withEventRefresh({ ok: true, message: `${map.name}(으)로 이동했습니다.` });
}

export async function groundAction(
  action: "collect" | "hunt" | "explore",
  opts: { turns?: number; autoBattle?: boolean; stopAtUnderstandingMax?: boolean } = {}
): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const state = await getAdventureState(slotId);

  // 진행률 설정이 있는 지역은 시간 페이싱 잡으로 시작 (실제 9초/턴 대기).
  const location = getMapLocation(state.currentMap, state.currentLocation);
  if (location?.ground?.progress) {
    const started = await startGroundJob(slotId, state.currentLocation, action, opts);
    if (!started.ok) {
      // 진행 중 전투로 차단된 경우: 토스트만 남기지 않고 기존 전투 오버레이를 즉시 복원한다.
      if (state.active_battle) {
        return { ok: false, message: started.message, battle: state.active_battle };
      }
      return { ok: false, message: started.message };
    }
    refresh();
    return {
      ok: true,
      message: started.message,
      paced: true,
      job: started.snapshot,
    };
  }

  // 진행률 설정이 없는 지역은 기존처럼 즉시 처리.
  const result = await startGroundAction(slotId, state.currentLocation, action, opts);
  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  const newBadges = await logAction("ground_action", {
    location_id: result.locationId,
    action,
    turns: result.turnsExecuted,
    items: result.items,
    battles: result.battles,
    stopped_reason: result.stoppedReason,
  });
  await autoSave();
  const added = await refreshPendingEventsForActiveSlot();

  const itemSummary = result.items.length
    ? result.items
        .map((i) => `${i.name}×${i.count}`)
        .slice(0, 5)
        .join(", ")
    : "획득 없음";
  const causes = result.battles.length
    ? ` / 전투 ${result.battles.length}회`
    : "";
  const message = `${result.turnsExecuted}턴 실행 (피로도 +${result.fatigueUsed}) · ${itemSummary}${causes}`;
  refresh();
  return {
    ok: true,
    message,
    newBadges,
    pendingEventId: added[0],
    groundResult: {
      ...result,
      eventsTriggered: added,
    },
  };
}

/** 실행 중인 사냥터 페이싱 잡을 중단한다. 부분 결과로 확정된다. */
export async function cancelGroundJob(): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const snapshot = await cancelGroundJobLib(slotId);
  if (!snapshot) return { ok: false, message: "실행 중인 활동이 없습니다." };
  refresh();
  const res = snapshot.result;
  if (!res) return { ok: true, message: "활동을 중단했습니다." };
  const itemSummary = res.items.length
    ? res.items.map((i) => `${i.name}×${i.count}`).slice(0, 5).join(", ")
    : "획득 없음";
  return {
    ok: true,
    message: `${res.turnsExecuted}턴 실행 후 중단 (피로도 +${res.fatigueUsed}) · ${itemSummary}`,
    groundResult: { ...res, eventsTriggered: snapshot.pendingEventId ? [snapshot.pendingEventId] : [] },
    pendingEventId: snapshot.pendingEventId,
  };
}

/** 전투 결과 확인 후 일시정지된 사냥터 활동을 재개한다. */
export async function resumeGroundJob(): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const snapshot = await resumeGroundJobLib(slotId);
  if (!snapshot) return { ok: false, message: "재개할 활동이 없습니다." };
  refresh();
  return {
    ok: true,
    message: "사냥터 활동을 다시 진행합니다.",
    job: snapshot,
    pendingEventId: snapshot.pendingEventId,
  };
}

/** 수동 배틀 커맨드 (공격/스킬/방어/도망/아이템). 플레이어 행동 + 적 반격 1회를 처리한다. */
export async function battleAction(cmd: BattleCommand): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const result = await resolveBattleCommand(slotId, cmd);
  if (!result.ok) return { ok: false, message: result.message ?? "전투 커맨드를 처리할 수 없습니다." };
  refresh();
  const msg =
    result.result === "win"
      ? "전투에서 승리했다!"
      : result.result === "lose"
        ? "전투에서 패배했다…"
        : result.result === "flee"
          ? "무사히 도망쳤다."
          : "";
  return {
    ok: true,
    message: msg,
    battle: result.state,
    battleFinished: result.finished,
    battleResult: result.result,
    battleRewards: result.rewards,
    job: result.snapshot,
  };
}

/** 스킬 포인트로 미보유 스킬 해금 또는 랭크 업. */
export async function upgradeSkill(skillId: string): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const r = await upgradeSkillService(slotId, skillId);
  if (!r.ok) return { ok: false, message: r.message };
  refresh();
  return { ok: true, message: r.message };
}

export async function equipItem(objectId: string): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const r = await equipItemService(slotId, objectId);
  if (!r.ok) return { ok: false, message: r.message };
  refresh();
  return { ok: true, message: r.message };
}

export async function unequipItem(slot: string): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const r = await unequipItemService(slotId, slot);
  if (!r.ok) return { ok: false, message: r.message };
  refresh();
  return { ok: true, message: r.message };
}

/** 특수 스테이지(연속 보스전) 도전을 시작한다. 현재 위치에 trial 정의가 있어야 한다. */
export async function startTrial(): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const r = await startTrialService(slotId);
  if (!r.ok || !r.state) return { ok: false, message: r.message ?? "시련을 시작할 수 없습니다." };
  refresh();
  return {
    ok: true,
    message: "시련이 시작되었다!",
    battle: r.state,
    battleFinished: false,
  };
}

/** 지역 해금 게이트 미리보기 — 이동 버튼 렌더링용. id → 충족 여부 + 부족 조건 라벨 목록 */
export async function previewLocationGates(
  locationIds: string[]
): Promise<Record<string, { ok: boolean; unmet: string[] }>> {
  const slotId = await getActiveSlotId();
  const out: Record<string, { ok: boolean; unmet: string[] }> = {};
  const adv = await getAdventureState(slotId);
  // 현재 지역의 히든 던전(구 방식 게이트) 대상도 미리보기에 포함한다
  const from = getMapLocation(adv.currentMap, adv.currentLocation);
  const settings = getMapGroundSettings(adv.currentMap);
  const hiddenTargetId = from?.ground?.hidden_dungeon;
  let hiddenLocked = false;
  if (hiddenTargetId && locationIds.includes(hiddenTargetId)) {
    const gs = adv.ground_state[from!.id]?.understanding ?? 0;
    hiddenLocked = gs < (settings?.understanding_max ?? 100);
  }
  const maps = getAdventureMaps();
  for (const map of maps) {
    for (const loc of map.locations) {
      if (!locationIds.includes(loc.id)) continue;
      const r = await evaluateUnlockConditions(loc.unlock, slotId);
      const unmet = r.unmet.map((u) => u.label);
      if (loc.id === hiddenTargetId && hiddenLocked && unmet.length === 0) {
        unmet.push(`${from!.name} 이해도 100%`);
      }
      out[loc.id] = { ok: unmet.length === 0, unmet };
    }
  }
  return out;
}

/** 퀘스트를 완료 처리한다 (보상 exp/gold/items 지급 + unlock 게이트 해금). 어드민·게임 UI 공용. */
export async function completeQuest(questId: string): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const questDef = getQuestDef(questId);
  if (!questDef) return { ok: false, message: "존재하지 않는 퀘스트입니다." };

  const adv = await getAdventureState(slotId);
  const done = new Set(adv.completedQuests ?? []);
  if (done.has(questId)) return { ok: true, message: "이미 완료한 퀘스트입니다." };
  done.add(questId);
  adv.completedQuests = Array.from(done);
  await setAdventureState(slotId, adv);

  // 보상 지급 — exp는 레벨 커브((level+1)*100)를 후속 grant에서 처리하므로 여기선 적산만
  const db = await getDb();
  const rewards = questDef.rewards ?? {};
  const [user] = await db
    .select()
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  if (user) {
    const expGain = typeof rewards.exp === "number" ? rewards.exp : 0;
    const goldGain = typeof rewards.gold === "number" ? rewards.gold : 0;
    const etherGain = typeof rewards.ether === "number" ? rewards.ether : 0;
    // 레벨 커브((level+1)*100) 다중 레벨업 — ground.grantRewards와 동일 규칙(emily.level 기준)
    const [emily0] = await db
      .select()
      .from(emilyState)
      .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
    let exp = user.experience + expGain;
    let level = emily0?.level ?? 1;
    while (exp >= (level + 1) * 100) {
      exp -= (level + 1) * 100;
      level += 1;
    }
    await db
      .update(userState)
      .set({
        experience: exp,
        gold: Math.min(999999, user.gold + goldGain),
        ether: Math.min(99999, user.ether + etherGain),
      })
      .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
    if (emily0 && level > emily0.level) {
      await db
        .update(emilyState)
        .set({ level, skillPoints: (emily0.skillPoints ?? 0) + (level - emily0.level) })
        .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
    }
  }
  for (const objectId of rewards.items ?? []) {
    const obj = findCatalogObject(objectId);
    if (!obj) continue;
    await db.insert(inventoryItems).values({
      slotId,
      objectId,
      name: obj.name,
      tier: obj.tier,
      category: obj.metadata.category,
      spatialVolume: obj.metadata.spatial_volume ?? 1,
      placed: false,
      createdAt: new Date().toISOString(),
    });
  }
  await logAction("quest_completed", { quest: questId });
  await autoSave();
  refresh();
  return { ok: true, message: `퀘스트 완료: ${questDef.name}` };
}

/** 소모품(consumable)을 1개 사용한다. effect 필드(hp/mp/fatigue/cure_poison)를 object_metadata에서 읽어 적용한다. */
export async function useConsumable(objectId: string): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const db = await getDb();
  const obj = findCatalogObject(objectId);
  if (!obj) return { ok: false, message: "존재하지 않는 아이템입니다." };
  const effect = (obj.metadata as Record<string, unknown>)["effect"] as
    | { hp?: number; mp?: number; fatigue?: number; cure_poison?: boolean }
    | undefined;
  if (!effect) return { ok: false, message: "사용할 수 없는 아이템입니다." };

  const [item] = await db
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.objectId, objectId)))
    .limit(1);
  if (!item) return { ok: false, message: "아이템이 없습니다." };

  const parts: string[] = [];
  if (typeof effect.hp === "number") {
    const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
    parts.push(`HP ${effect.hp > 0 ? "+" : ""}${effect.hp}`);
    void emily;
  }
  if (typeof effect.mp === "number") {
    const adv = await getAdventureState(slotId);
    adv.battle_mp = Math.min((adv.battle_mp ?? 0) + effect.mp, 100);
    await setAdventureState(slotId, adv);
    parts.push(`MP +${effect.mp}`);
  }
  if (typeof effect.fatigue === "number" && effect.fatigue < 0) {
    await recoverFatigue(slotId, -effect.fatigue);
    parts.push(`피로도 ${-effect.fatigue} 회복`);
  }

  await db.delete(inventoryItems).where(eq(inventoryItems.id, item.id));
  await logAction("consumable_used", { object: objectId });
  await autoSave();
  refresh();
  return { ok: true, message: `${obj.name} 사용! (${parts.join(", ") || "효과 없음"})` };
}

// ---------- 시스템 ----------

/** 피로 회복 물약을 1개 소모해 피로도를 회복한다. */
export async function useFatiguePotion(): Promise<ActionResponse> {
  const slotId = await getActiveSlotId();
  const db = await getDb();
  const potion = findCatalogObject(FATIGUE_POTION_ID);
  if (!potion) return { ok: false, message: "피로 회복 물약 데이터가 없습니다." };
  const [item] = await db
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.objectId, FATIGUE_POTION_ID)))
    .limit(1);
  if (!item) return { ok: false, message: "피로 회복 물약이 없습니다." };
  await db.delete(inventoryItems).where(eq(inventoryItems.id, item.id));
  await recoverFatigue(slotId, FATIGUE_POTION_RECOVER);
  await autoSave();
  refresh();
  return { ok: true, message: `피로 회복 물약을 사용했습니다. 피로도 ${FATIGUE_POTION_RECOVER} 회복.` };
}

export async function resetGame(): Promise<ActionResponse & { backupPath?: string }> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const backup: Record<string, unknown> = {};
  const tables = {
    userState,
    emilyState,
    ownedSpaces,
    inventoryItems,
    actionLogs,
    earnedBadges,
    notifications,
  };
  for (const [key, table] of Object.entries(tables)) {
    backup[key] = await db.select().from(table).where(eq(table.slotId, slotId));
  }
  const backupDir = path.join(process.cwd(), "data", "backups");
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `backup-${timestamp}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2), "utf-8");

  await db.delete(inventoryItems).where(eq(inventoryItems.slotId, slotId));
  await db.delete(actionLogs).where(eq(actionLogs.slotId, slotId));
  await db.delete(earnedBadges).where(eq(earnedBadges.slotId, slotId));
  await db.delete(notifications).where(eq(notifications.slotId, slotId));
  await db.delete(ownedSpaces).where(eq(ownedSpaces.slotId, slotId));
  await db.delete(groundJobs).where(eq(groundJobs.slotId, slotId));
  await db.delete(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db.delete(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  await seed(db, slotId);
  await touchSlot(slotId, true);
  await autoSave();
  refresh();
  return { ok: true, message: "게임이 초기화되었습니다. 백업이 저장되었습니다.", backupPath };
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
  const validationError = validateMetadataStructure(category, parsed);
  if (validationError) return { ok: false, message: validationError };
  writeMetadata(category, parsed);
  invalidateMetadataCache();
  refresh();
  return { ok: true, message: `${category} 메타데이터를 저장했습니다.` };
}

function validateMetadataStructure(category: string, data: unknown): string | null {
  if (data === null || typeof data !== "object") {
    return "JSON은 객체 또는 배열이어야 합니다.";
  }
  switch (category) {
    case "housing": {
      const obj = data as Record<string, unknown>;
      if (!Array.isArray(obj.housing_spaces)) return "housing_spaces 배열이 필요합니다.";
      for (const [i, space] of (obj.housing_spaces as unknown[]).entries()) {
        if (typeof space !== "object" || space === null) return `housing_spaces[${i}]는 객체여야 합니다.`;
        const s = space as Record<string, unknown>;
        if (typeof s.space_id !== "string") return `housing_spaces[${i}].space_id가 문자열이 아닙니다.`;
        if (typeof s.name !== "string") return `housing_spaces[${i}].name이 문자열이 아닙니다.`;
        const cap = s.capacity as Record<string, unknown> | undefined;
        if (!cap || typeof cap.total_slots !== "number") return `housing_spaces[${i}].capacity.total_slots이 숫자가 아닙니다.`;
      }
      break;
    }
    case "object": {
      const obj = data as Record<string, unknown>;
      if (typeof obj.categories !== "object" || obj.categories === null) return "categories 객체가 필요합니다.";
      break;
    }
    case "schedule": {
      const obj = data as Record<string, unknown>;
      const sys = obj.schedule_system as Record<string, unknown> | undefined;
      if (!sys) return "schedule_system 객체가 필요합니다.";
      if (typeof sys.time_periods !== "object" || sys.time_periods === null) return "schedule_system.time_periods가 객체여야 합니다.";
      if (!Array.isArray(sys.activities)) return "schedule_system.activities 배열이 필요합니다.";
      break;
    }
    case "user_badges": {
      const obj = data as Record<string, unknown>;
      const badges = obj.user_badges as Record<string, unknown> | undefined;
      if (!badges || !Array.isArray(badges.badge_definitions)) return "user_badges.badge_definitions 배열이 필요합니다.";
      break;
    }
    case "effect": {
      const obj = data as Record<string, unknown>;
      if (typeof obj.effects !== "object" || obj.effects === null) return "effects 객체가 필요합니다.";
      break;
    }
    case "npc": {
      const err = validateNpcFile(data);
      if (err) return err;
      break;
    }
    case "bg": {
      const err = validateBgFile(data);
      if (err) return err;
      break;
    }
    case "events": {
      const err = validateEventsFile(data);
      if (err) return err;
      break;
    }
    case "adventure": {
      const err = validateAdventureFile(data);
      if (err) return err;
      break;
    }
    case "monster": {
      const err = validateMonsterFile(data);
      if (err) return err;
      break;
    }
    case "skill": {
      const err = validateSkillFile(data);
      if (err) return err;
      break;
    }
  }
  return null;
}

// ---------- 이벤트 씬 시스템 편집기 ----------

function validateNpcFile(data: unknown): string | null {
  if (data === null || typeof data !== "object") return "JSON은 객체여야 합니다.";
  const file = data as Partial<NpcMetadataFile>;
  if (typeof file.categories !== "object" || file.categories === null) return "categories 객체가 필요합니다.";
  for (const [catKey, cat] of Object.entries(file.categories)) {
    const c = cat as NpcMetadataFile["categories"][string] | undefined;
    if (!c || typeof c !== "object") return `categories['${catKey}']가 객체가 아닙니다.`;
    if (!Array.isArray(c.npcs)) return `categories['${catKey}'].npcs 배열이 필요합니다.`;
    for (const [i, npc] of c.npcs.entries()) {
      const err = validateNpc(npc, `categories['${catKey}'].npcs[${i}]`);
      if (err) return err;
    }
  }
  return null;
}

function validateNpc(npc: NpcDef, path: string): string | null {
  if (typeof npc.id !== "string" || !npc.id) return `${path}.id가 필요합니다.`;
  if (typeof npc.name !== "string" || !npc.name) return `${path}.name이 필요합니다.`;
  if (!(NPC_GRADES as readonly string[]).includes(npc.grade)) {
    return `${path}.grade는 ${NPC_GRADES.join("/")} 중 하나여야 합니다.`;
  }
  const gradeMax = NPC_GRADE_MAX[npc.grade];
  if (typeof npc.stats !== "object" || npc.stats === null) return `${path}.stats 객체가 필요합니다.`;
  for (const [key, stat] of Object.entries(npc.stats)) {
    if (!(NPC_STAT_KEYS as readonly string[]).includes(key)) {
      return `${path}.stats에 알 수 없는 스텟 '${key}'입니다. 허용: ${NPC_STAT_KEYS.join(", ")}`;
    }
    const s = stat as { current?: number; max?: number };
    if (typeof s.current !== "number" || typeof s.max !== "number") {
      return `${path}.stats.${key}의 current/max가 숫자가 아닙니다.`;
    }
    if (s.max > gradeMax) {
      return `${path}.stats.${key}.max(${s.max})가 등급 ${npc.grade} 상한(${gradeMax})을 초과합니다.`;
    }
    if (s.current < 0 || s.current > s.max) {
      return `${path}.stats.${key}.current가 0~max 범위를 벗어났습니다.`;
    }
  }
  return null;
}

function validateBgFile(data: unknown): string | null {  if (data === null || typeof data !== "object") return "JSON은 객체여야 합니다.";
  const file = data as Partial<BgMetadataFile>;
  if (typeof file.categories !== "object" || file.categories === null) return "categories 객체가 필요합니다.";
  for (const [catKey, cat] of Object.entries(file.categories)) {
    const c = cat as BgMetadataFile["categories"][string] | undefined;
    if (!c || typeof c !== "object") return `categories['${catKey}']가 객체가 아닙니다.`;
    if (!Array.isArray(c.backgrounds)) return `categories['${catKey}'].backgrounds 배열이 필요합니다.`;
    for (const [i, bg] of c.backgrounds.entries()) {
      if (typeof bg.id !== "string" || !bg.id) return `categories['${catKey}'].backgrounds[${i}].id가 필요합니다.`;
      if (typeof bg.name !== "string" || !bg.name) return `categories['${catKey}'].backgrounds[${i}].name이 필요합니다.`;
      if (typeof bg.image !== "string" || !bg.image) return `categories['${catKey}'].backgrounds[${i}].image가 필요합니다.`;
    }
  }
  return null;
}

function validateEventsFile(data: unknown): string | null {
  if (data === null || typeof data !== "object") return "JSON은 객체여야 합니다.";
  const file = data as Partial<EventsMetadataFile>;
  if (!Array.isArray(file.events)) return "events 배열이 필요합니다.";
  const npcs = getNpcs();
  const backgrounds = getBackgrounds();
  for (const [i, ev] of file.events.entries()) {
    const path = `events[${i}]`;
    if (typeof ev.event_id !== "string" || !/^[A-Za-z0-9_]+$/.test(ev.event_id)) {
      return `${path}.event_id는 영문/숫자/밑줄만 허용됩니다.`;
    }
    if (typeof ev.name !== "string" || !ev.name) return `${path}.name이 필요합니다.`;
    if (typeof ev.script !== "object" || !Array.isArray(ev.script)) return `${path}.script 배열이 필요합니다.`;
    if (ev.script.some((l) => typeof l !== "string")) return `${path}.script는 문자열 라인 배열이어야 합니다.`;
    if (ev.trigger.type === "condition") {
      const cond = ev.trigger.condition;
      if (!cond || typeof cond.target !== "string") return `${path}.trigger.condition.target이 필요합니다.`;
      if (!(CONDITION_OPS as readonly string[]).includes(cond.op)) return `${path}.trigger.condition.op가 유효하지 않습니다.`;
      if (typeof cond.value !== "number") return `${path}.trigger.condition.value가 숫자가 아닙니다.`;
    } else if (ev.trigger.type === "action") {
      if (typeof ev.trigger.action_type !== "string") return `${path}.trigger.action_type이 필요합니다.`;
      if (typeof ev.trigger.action_count !== "number" || ev.trigger.action_count < 1) {
        return `${path}.trigger.action_count는 1 이상의 숫자여야 합니다.`;
      }
    } else if (ev.trigger.type === "explore") {
      if (typeof ev.trigger.location_id !== "string" || !ev.trigger.location_id) {
        return `${path}.trigger.location_id가 필요합니다.`;
      }
      if (ev.trigger.understanding_min !== undefined && typeof ev.trigger.understanding_min !== "number") {
        return `${path}.trigger.understanding_min이 숫자가 아닙니다.`;
      }
    }
    const scriptErrors = validateScript(ev.script, npcs, backgrounds);
    if (scriptErrors.length > 0) return `${path} 스크립트 오류: ${scriptErrors[0]}`;
  }
  return null;
}

function validateAdventureFile(data: unknown): string | null {
  if (data === null || typeof data !== "object") return "JSON은 객체여야 합니다.";
  const file = data as {
    ground_settings?: { fatigue_max?: unknown; fatigue_regen_per_minute?: unknown; understanding_max?: unknown; max_turns?: unknown };
    locations?: unknown[];
    maps?: unknown[];
  };
  // 구형 단일 맵 형식: 최상위 ground_settings/locations 허용
  if (!Array.isArray(file.maps)) {
    return validateAdventureMap(file as Record<string, unknown>, "지도");
  }
  if (file.maps.length === 0) return "maps 배열이 비어 있습니다.";
  const seen = new Set<string>();
  for (const [mi, map] of file.maps.entries()) {
    const path = `maps[${mi}]`;
    const m = map as { id?: unknown; name?: unknown; ground_settings?: unknown; locations?: unknown };
    if (typeof m.id !== "string" || !m.id) return `${path}.id가 필요합니다.`;
    if (seen.has(m.id)) return `${path}.id '${m.id}'가 중복됩니다.`;
    seen.add(m.id);
    if (typeof m.name !== "string" || !m.name) return `${path}.name이 필요합니다.`;
    const err = validateAdventureMap(m, path);
    if (err) return err;
  }
  return null;
}

function validateAdventureMap(
  map: Record<string, unknown>,
  path: string
): string | null {
  const file = map as {
    ground_settings?: { fatigue_max?: unknown; fatigue_regen_per_minute?: unknown; understanding_max?: unknown; max_turns?: unknown };
    locations?: unknown[];
  };
  if (!file.ground_settings || typeof file.ground_settings !== "object") {
    return `${path}.ground_settings 객체가 필요합니다.`;
  }
  const gs = file.ground_settings;
  if (typeof gs.fatigue_max !== "number") return `${path}.ground_settings.fatigue_max가 숫자가 아닙니다.`;
  if (typeof gs.fatigue_regen_per_minute !== "number") return `${path}.ground_settings.fatigue_regen_per_minute가 숫자가 아닙니다.`;
  if (typeof gs.understanding_max !== "number") return `${path}.ground_settings.understanding_max가 숫자가 아닙니다.`;
  if (!Array.isArray(file.locations)) return `${path}.locations 배열이 필요합니다.`;
  const EMILY_STAT_KEYS = ["energy", "affection", "knowledge", "wisdom", "strength", "ether_sensitivity", "self_control"];
  const seenIds = new Set<string>();
  for (const [i, loc] of file.locations.entries()) {
    const lp = `${path}.locations[${i}]`;
    const l = loc as { id?: unknown; name?: unknown; connections?: unknown; ground?: unknown; shop?: unknown; danger?: unknown };
    if (typeof l.id !== "string" || !l.id) return `${lp}.id가 필요합니다.`;
    if (seenIds.has(l.id)) return `${lp}.id '${l.id}'가 중복됩니다.`;
    seenIds.add(l.id);
    if (typeof l.name !== "string" || !l.name) return `${lp}.name이 필요합니다.`;
    if (!Array.isArray(l.connections)) return `${lp}.connections 배열이 필요합니다.`;
    if (l.danger !== undefined && (typeof l.danger !== "number" || l.danger <= 0)) {
      return `${lp}.danger는 0보다 큰 숫자여야 합니다.`;
    }
    const shopErr = validateShop(l.shop, lp);
    if (shopErr) return shopErr;
    if (l.ground !== undefined && (typeof l.ground !== "object" || l.ground === null)) {
      return `${lp}.ground가 객체가 아닙니다.`;
    }
    const ground = l.ground as {
      actions?: Record<string, { drop_table?: unknown[] }>;
      bestiary?: { entries?: unknown[] };
      progress?: {
        base_seconds_per_turn?: unknown;
        stat_weights?: unknown;
        level_weight?: unknown;
        skill_ids?: unknown;
        skill_bonus?: unknown;
      };
    } | undefined;
    if (!ground) continue;
    if (ground.actions && typeof ground.actions === "object") {
      for (const [actKey, act] of Object.entries(ground.actions)) {
        if (!act || typeof act !== "object") continue;
        const table = act.drop_table;
        if (table !== undefined && !Array.isArray(table)) return `${lp}.ground.actions.${actKey}.drop_table 배열이 필요합니다.`;
        if (table && Array.isArray(table)) {
          for (const [k, drop] of table.entries()) {
            const d = drop as { item?: unknown };
            if (typeof d.item !== "string" || !findCatalogObject(d.item)) {
              return `${lp}.ground.actions.${actKey}.drop_table[${k}].item '${d.item}'는 존재하지 않는 아이템입니다.`;
            }
          }
        }
      }
    }
    if (ground.bestiary && typeof ground.bestiary === "object" && Array.isArray(ground.bestiary.entries)) {
      const monsterIds = getMonsters().map((m) => m.id);
      for (const [k, entry] of ground.bestiary.entries.entries()) {
        const b = entry as { type?: unknown; ref?: unknown };
        if (b.type === "monster" && (typeof b.ref !== "string" || !monsterIds.includes(b.ref))) {
          return `${lp}.ground.bestiary.entries[${k}].ref '${b.ref}'는 존재하지 않는 몬스터입니다.`;
        }
        if (b.type === "item" && (typeof b.ref !== "string" || !findCatalogObject(b.ref))) {
          return `${lp}.ground.bestiary.entries[${k}].ref '${b.ref}'는 존재하지 않는 아이템입니다.`;
        }
        if (b.type === "dungeon" && (typeof b.ref !== "string" || !file.locations!.some((x) => (x as { id?: unknown }).id === b.ref))) {
          return `${lp}.ground.bestiary.entries[${k}].ref '${b.ref}'는 존재하지 않는 지역입니다.`;
        }
      }
    }
    if (ground.progress === undefined) continue;
    const p = ground.progress;
    if (typeof p !== "object" || p === null) return `${lp}.ground.progress가 객체가 아닙니다.`;
    if (typeof p.base_seconds_per_turn !== "number" || p.base_seconds_per_turn <= 0) {
      return `${lp}.ground.progress.base_seconds_per_turn은 0보다 큰 숫자여야 합니다.`;
    }
    if (typeof p.stat_weights !== "object" || p.stat_weights === null) {
      return `${lp}.ground.progress.stat_weights 객체가 필요합니다.`;
    }
    for (const [key, w] of Object.entries(p.stat_weights)) {
      if (!EMILY_STAT_KEYS.includes(key)) {
        return `${lp}.ground.progress.stat_weights에 알 수 없는 스탯 '${key}'입니다. 허용: ${EMILY_STAT_KEYS.join(", ")}`;
      }
      if (typeof w !== "number") return `${lp}.ground.progress.stat_weights.${key}가 숫자가 아닙니다.`;
    }
    if (typeof p.level_weight !== "number" || p.level_weight < 0 || p.level_weight > 1) {
      return `${lp}.ground.progress.level_weight는 0~1 사이의 숫자여야 합니다.`;
    }
    if (typeof p.skill_bonus !== "number" || p.skill_bonus < 0 || p.skill_bonus > 1) {
      return `${lp}.ground.progress.skill_bonus는 0~1 사이의 숫자여야 합니다.`;
    }
    if (p.skill_ids !== undefined) {
      if (!Array.isArray(p.skill_ids)) return `${lp}.ground.progress.skill_ids 배열이 필요합니다.`;
      for (const [k, sid] of (p.skill_ids as unknown[]).entries()) {
        if (typeof sid !== "string" || !sid) return `${lp}.ground.progress.skill_ids[${k}]가 문자열이 아닙니다.`;
        if (!getSkills().some((s) => s.skill_id === sid)) {
          return `${lp}.ground.progress.skill_ids[${k}] '${sid}'는 존재하지 않는 스킬입니다.`;
        }
      }
    }
  }
  return null;
}

function validateShop(shop: unknown, lp: string): string | null {
  if (shop === undefined) return null;
  if (typeof shop !== "object" || shop === null) return `${lp}.shop가 객체가 아닙니다.`;
  const s = shop as {
    enabled?: unknown;
    name?: unknown;
    allowedCategories?: unknown;
    allowedTiers?: unknown;
    levelRange?: unknown;
    allowedRegions?: unknown;
    itemIds?: unknown;
  };
  if (s.enabled !== undefined && typeof s.enabled !== "boolean") return `${lp}.shop.enabled는 boolean이어야 합니다.`;
  if (s.name !== undefined && typeof s.name !== "string") return `${lp}.shop.name는 문자열이어야 합니다.`;
  if (s.allowedCategories !== undefined) {
    if (!Array.isArray(s.allowedCategories)) return `${lp}.shop.allowedCategories 배열이 필요합니다.`;
    const cats = getCatalogCategories();
    for (const [k, c] of (s.allowedCategories as unknown[]).entries()) {
      if (typeof c !== "string" || !cats.includes(c)) return `${lp}.shop.allowedCategories[${k}] '${c}'는 존재하지 않는 카테고리입니다.`;
    }
  }
  if (s.allowedTiers !== undefined) {
    if (!Array.isArray(s.allowedTiers)) return `${lp}.shop.allowedTiers 배열이 필요합니다.`;
    for (const [k, t] of (s.allowedTiers as unknown[]).entries()) {
      if (typeof t !== "string" || !(SHOP_TIERS as readonly string[]).includes(t)) return `${lp}.shop.allowedTiers[${k}] '${t}'는 유효하지 않은 등급입니다. 허용: ${SHOP_TIERS.join(", ")}`;
    }
  }
  if (s.levelRange !== undefined) {
    if (typeof s.levelRange !== "object" || s.levelRange === null) return `${lp}.shop.levelRange가 객체가 아닙니다.`;
    const lr = s.levelRange as { min?: unknown; max?: unknown };
    if (lr.min !== undefined && (typeof lr.min !== "number" || !Number.isInteger(lr.min) || lr.min < 1)) return `${lp}.shop.levelRange.min은 1 이상의 정수여야 합니다.`;
    if (lr.max !== undefined && (typeof lr.max !== "number" || !Number.isInteger(lr.max) || lr.max < 1)) return `${lp}.shop.levelRange.max는 1 이상의 정수여야 합니다.`;
    if (lr.min !== undefined && lr.max !== undefined && lr.min > lr.max) return `${lp}.shop.levelRange.min이 max보다 클 수 없습니다.`;
  }
  if (s.allowedRegions !== undefined) {
    if (!Array.isArray(s.allowedRegions)) return `${lp}.shop.allowedRegions 배열이 필요합니다.`;
    for (const [k, r] of (s.allowedRegions as unknown[]).entries()) {
      if (typeof r !== "string" || !r.trim()) return `${lp}.shop.allowedRegions[${k}]는 비어있을 수 없습니다.`;
    }
  }
  if (s.itemIds !== undefined) {
    if (!Array.isArray(s.itemIds)) return `${lp}.shop.itemIds 배열이 필요합니다.`;
    for (const [k, id] of (s.itemIds as unknown[]).entries()) {
      if (typeof id !== "string" || !findCatalogObject(id)) return `${lp}.shop.itemIds[${k}] '${id}'는 존재하지 않는 아이템입니다.`;
    }
  }
  return null;
}

function validateMonsterFile(data: unknown): string | null {
  if (data === null || typeof data !== "object") return "JSON은 객체여야 합니다.";
  const file = data as Partial<MonsterMetadataFile>;
  if (!Array.isArray(file.monsters)) return "monsters 배열이 필요합니다.";
  const seen = new Set<string>();
  const skills = getSkills();
  for (const [i, mon] of file.monsters.entries()) {
    const path = `monsters[${i}]`;
    if (typeof mon.id !== "string" || !/^[A-Za-z0-9_]+$/.test(mon.id)) {
      return `${path}.id는 영문/숫자/밑줄만 허용됩니다.`;
    }
    if (seen.has(mon.id)) return `${path}.id '${mon.id}'가 중복됩니다.`;
    seen.add(mon.id);
    if (typeof mon.name !== "string" || !mon.name) return `${path}.name이 필요합니다.`;
    if (typeof mon.tier !== "string" || !mon.tier) return `${path}.tier가 필요합니다.`;
    if (typeof mon.level !== "number" || mon.level < 1) return `${path}.level은 1 이상의 숫자여야 합니다.`;
    const stats = mon.stats;
    if (!stats || typeof stats !== "object") return `${path}.stats 객체가 필요합니다.`;
    for (const key of ["hp", "attack", "defense", "magic", "speed"] as const) {
      if (typeof stats[key] !== "number" || stats[key] < 0) return `${path}.stats.${key}가 0 이상의 숫자가 아닙니다.`;
    }
    if (mon.skills !== undefined) {
      if (!Array.isArray(mon.skills)) return `${path}.skills 배열이 필요합니다.`;
      for (const [k, entry] of (mon.skills as unknown[]).entries()) {
        if (typeof entry === "string") {
          if (!skills.some((s) => s.skill_id === entry)) {
            return `${path}.skills[${k}] '${entry}'는 존재하지 않는 스킬입니다.`;
          }
          continue;
        }
        if (!entry || typeof entry !== "object") return `${path}.skills[${k}]는 문자열 또는 객체여야 합니다.`;
        const ai = entry as { skill_id?: unknown; use_rate?: unknown; cooldown?: unknown };
        if (typeof ai.skill_id !== "string" || !skills.some((s) => s.skill_id === ai.skill_id)) {
          return `${path}.skills[${k}].skill_id '${String(ai.skill_id)}'는 존재하지 않는 스킬입니다.`;
        }
        if (ai.use_rate !== undefined && (typeof ai.use_rate !== "number" || ai.use_rate < 0 || ai.use_rate > 1)) {
          return `${path}.skills[${k}].use_rate는 0~1 사이의 숫자여야 합니다.`;
        }
        if (ai.cooldown !== undefined && (typeof ai.cooldown !== "number" || ai.cooldown < 0)) {
          return `${path}.skills[${k}].cooldown은 0 이상의 숫자여야 합니다.`;
        }
      }
    }
    if (mon.spawn_weight !== undefined && (typeof mon.spawn_weight !== "number" || mon.spawn_weight < 0)) {
      return `${path}.spawn_weight는 0 이상의 숫자여야 합니다.`;
    }
    if (
      mon.attribute !== undefined &&
      (typeof mon.attribute !== "string" || mon.attribute.trim() === "")
    ) {
      return `${path}.attribute는 빈 문자열이 아닌 문자열이어야 합니다.`;
    }
    const rewards = mon.rewards;
    if (!rewards || typeof rewards !== "object") return `${path}.rewards 객체가 필요합니다.`;
    if (typeof rewards.exp_min !== "number" || typeof rewards.exp_max !== "number" || rewards.exp_min > rewards.exp_max) {
      return `${path}.rewards.exp_min/exp_max가 유효하지 않습니다.`;
    }
    if (typeof rewards.gold_min !== "number" || typeof rewards.gold_max !== "number" || rewards.gold_min > rewards.gold_max) {
      return `${path}.rewards.gold_min/gold_max가 유효하지 않습니다.`;
    }
    if (rewards.drops !== undefined) {
      if (!Array.isArray(rewards.drops)) return `${path}.rewards.drops 배열이 필요합니다.`;
      for (const [k, drop] of (rewards.drops as unknown[]).entries()) {
        const d = drop as { item?: unknown; weight?: unknown; min?: unknown; max?: unknown };
        if (typeof d.item !== "string" || !findCatalogObject(d.item)) {
          return `${path}.rewards.drops[${k}].item '${d.item}'는 존재하지 않는 아이템입니다.`;
        }
        if (typeof d.weight !== "number" || d.weight <= 0) return `${path}.rewards.drops[${k}].weight는 0보다 큰 숫자여야 합니다.`;
        if (typeof d.min !== "number" || typeof d.max !== "number" || d.min > d.max) {
          return `${path}.rewards.drops[${k}].min/max가 유효하지 않습니다.`;
        }
      }
    }
  }
  return null;
}

const SKILL_TYPES = ["attack", "heal", "buff", "debuff"] as const;
const SKILL_TARGETS = ["enemy", "self", "ally"] as const;

function validateSkillFile(data: unknown): string | null {
  if (data === null || typeof data !== "object") return "JSON은 객체여야 합니다.";
  const file = data as Partial<SkillMetadataFile>;
  if (!Array.isArray(file.skills)) return "skills 배열이 필요합니다.";
  const seen = new Set<string>();
  for (const [i, skill] of file.skills.entries()) {
    const path = `skills[${i}]`;
    if (typeof skill.skill_id !== "string" || !/^[A-Za-z0-9_]+$/.test(skill.skill_id)) {
      return `${path}.skill_id는 영문/숫자/밑줄만 허용됩니다.`;
    }
    if (seen.has(skill.skill_id)) return `${path}.skill_id '${skill.skill_id}'가 중복됩니다.`;
    seen.add(skill.skill_id);
    if (typeof skill.name !== "string" || !skill.name) return `${path}.name이 필요합니다.`;
    if (!SKILL_TYPES.includes(skill.type)) return `${path}.type은 ${SKILL_TYPES.join("/")} 중 하나여야 합니다.`;
    if (!SKILL_TARGETS.includes(skill.target)) return `${path}.target은 ${SKILL_TARGETS.join("/")} 중 하나여야 합니다.`;
    if (typeof skill.max_level !== "number" || !Number.isInteger(skill.max_level) || skill.max_level < 1 || skill.max_level > 5) {
      return `${path}.max_level은 1~5 정수여야 합니다.`;
    }
    const max = skill.max_level;
    if (skill.base_damage !== undefined) {
      if (!Array.isArray(skill.base_damage) || skill.base_damage.length !== max || skill.base_damage.some((v) => typeof v !== "number")) {
        return `${path}.base_damage는 max_level(${max}) 길이의 숫자 배열이어야 합니다.`;
      }
    }
    if (skill.heal !== undefined) {
      if (!Array.isArray(skill.heal) || skill.heal.length !== max || skill.heal.some((v) => typeof v !== "number")) {
        return `${path}.heal은 max_level(${max}) 길이의 숫자 배열이어야 합니다.`;
      }
    }
    if (skill.effects !== undefined) {
      if (!Array.isArray(skill.effects)) return `${path}.effects 배열이 필요합니다.`;
      for (const [k, eff] of (skill.effects as unknown[]).entries()) {
        const e = eff as { stat?: unknown; value?: unknown; unit?: unknown };
        if (typeof e.stat !== "string" || !e.stat) return `${path}.effects[${k}].stat이 필요합니다.`;
        if (!Array.isArray(e.value) || e.value.length !== max || e.value.some((v) => typeof v !== "number")) {
          return `${path}.effects[${k}].value는 max_level(${max}) 길이의 숫자 배열이어야 합니다.`;
        }
        if (e.unit !== "flat" && e.unit !== "percent") return `${path}.effects[${k}].unit은 flat/percent 중 하나여야 합니다.`;
      }
    }
    if (skill.encounter_mult !== undefined) {
      const em = skill.encounter_mult as unknown;
      if (!Array.isArray(em) || em.length !== max || em.some((v) => typeof v !== "number" || v < 0 || v > 1)) {
        return `${path}.encounter_mult는 max_level(${max}) 길이의 0~1 숫자 배열이어야 합니다.`;
      }
    }
  }
  return null;
}

export async function loadNpcsJson(): Promise<ActionResponse & { data?: string }> {
  try {
    return { ok: true, message: "", data: JSON.stringify(readMetadata("npc"), null, 2) };
  } catch (e) {
    return { ok: false, message: `읽기 실패: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function saveNpcsJson(jsonText: string): Promise<ActionResponse> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, message: `JSON 문법 오류: ${e instanceof Error ? e.message : String(e)}` };
  }
  const validationError = validateNpcFile(parsed);
  if (validationError) return { ok: false, message: validationError };
  writeMetadata("npc", parsed);
  invalidateMetadataCache();
  refresh();
  return { ok: true, message: "NPC 레지스트리를 저장했습니다." };
}

export async function loadBgsJson(): Promise<ActionResponse & { data?: string }> {
  try {
    return { ok: true, message: "", data: JSON.stringify(readMetadata("bg"), null, 2) };
  } catch (e) {
    return { ok: false, message: `읽기 실패: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function saveBgsJson(jsonText: string): Promise<ActionResponse> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, message: `JSON 문법 오류: ${e instanceof Error ? e.message : String(e)}` };
  }
  const validationError = validateBgFile(parsed);
  if (validationError) return { ok: false, message: validationError };
  writeMetadata("bg", parsed);
  invalidateMetadataCache();
  refresh();
  return { ok: true, message: "배경 레지스트리를 저장했습니다." };
}

export async function loadEventsJson(): Promise<ActionResponse & { data?: string }> {
  try {
    return { ok: true, message: "", data: JSON.stringify(readMetadata("events"), null, 2) };
  } catch (e) {
    return { ok: false, message: `읽기 실패: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function saveEventsJson(jsonText: string): Promise<ActionResponse> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, message: `JSON 문법 오류: ${e instanceof Error ? e.message : String(e)}` };
  }
  const validationError = validateEventsFile(parsed);
  if (validationError) return { ok: false, message: validationError };
  writeMetadata("events", parsed);
  invalidateMetadataCache();
  refresh();
  return { ok: true, message: "이벤트 목록을 저장했습니다." };
}

// 하우징 목록 (클라이언트 컴포넌트에 전달용)
export async function listSpaces() {
  return getHousingSpaces();
}
