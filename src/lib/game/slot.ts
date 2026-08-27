import { and, desc, eq } from "drizzle-orm";
import { getDb, seed } from "@/db";
import { AUTO_SLOT_ID, isAutoSlot } from "@/lib/game/slot-constants";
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

export type SaveSlot = typeof saveSlots.$inferSelect;

export { AUTO_SLOT_ID };

/** 저장 슬롯 최대 개수 */
export const MAX_SLOTS = 3;

/** 사용 가능한 슬롯 번호(1~MAX_SLOTS) 중 미사용 최소값. 모두 차 있으면 최대값+1. */
export async function nextSlotNumber(): Promise<number> {
  const db = await getDb();
  const used = (await db.select({ id: saveSlots.id }).from(saveSlots)).map((s) => s.id);
  for (let n = 1; n <= MAX_SLOTS; n++) {
    if (!used.includes(n)) return n;
  }
  return Math.max(0, ...used) + 1;
}

/** 현재 활성 슬롯 id. 없으면 오류. */
export async function getActiveSlotId(): Promise<number> {
  const db = await getDb();
  const [slot] = await db.select().from(saveSlots).where(eq(saveSlots.active, true)).limit(1);
  if (!slot) throw new Error("활성 저장 슬롯이 없습니다. 새 게임을 시작하세요.");
  return slot.id;
}

export async function getActiveSlot(): Promise<SaveSlot> {
  const db = await getDb();
  const [slot] = await db.select().from(saveSlots).where(eq(saveSlots.active, true)).limit(1);
  if (!slot) throw new Error("활성 저장 슬롯이 없습니다.");
  return slot;
}

/** 활성 슬롯 존재 여부 (라우트 가드용 — throw하지 않음) */
export async function hasActiveSlot(): Promise<boolean> {
  const db = await getDb();
  const [slot] = await db.select().from(saveSlots).where(eq(saveSlots.active, true)).limit(1);
  return !!slot;
}

export async function listSaveSlots(): Promise<SaveSlot[]> {
  const db = await getDb();
  return db.select().from(saveSlots).orderBy(desc(saveSlots.updatedAt));
}

/** 슬롯 진행 요약 계산 (에밀리 레벨, 골드, 에테르, 현재 공간) */
export async function buildSummary(slotId: number): Promise<string> {
  const db = await getDb();
  const [user] = await db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  if (!user || !emily) return JSON.stringify({});
  return JSON.stringify({
    week: user.weekNumber,
    emilyLevel: emily.level,
    emilyName: emily.name,
    gold: user.gold,
    ether: user.ether,
    currentSpace: user.currentSpace,
  });
}

/** 슬롯 메타(updatedAt + 요약 + 자동/수동) 갱신 */
export async function touchSlot(slotId: number, isAutoSave: boolean): Promise<void> {
  const db = await getDb();
  await db
    .update(saveSlots)
    .set({ updatedAt: new Date().toISOString(), summary: await buildSummary(slotId), isAutoSave })
    .where(eq(saveSlots.id, slotId));
}

/** 새 슬롯 생성 + 초기 데이터 시드. id는 1~3의 빈 번호를 재사용한다. 생성된 슬롯 반환. */
export async function createSlot(isAutoSave = false): Promise<SaveSlot> {
  const db = await getDb();
  const id = await nextSlotNumber();
  const now = new Date().toISOString();
  const [slot] = await db
    .insert(saveSlots)
    .values({
      id,
      name: `슬롯 ${id}`,
      createdAt: now,
      updatedAt: now,
      isAutoSave,
      active: false,
      slotType: "manual",
    })
    .returning();
  await seed(db, id);
  return slot;
}

/** 활성 슬롯 전환. 다른 슬롯은 비활성화, 대상 슬롯만 활성화. */
export async function setActiveSlot(slotId: number): Promise<void> {
  if (slotId === AUTO_SLOT_ID) throw new Error("자동 저장 슬롯은 활성화할 수 없습니다.");
  const db = await getDb();
  await db.update(saveSlots).set({ active: false }).where(eq(saveSlots.active, true));
  await db.update(saveSlots).set({ active: true }).where(eq(saveSlots.id, slotId));
}

/** 슬롯 소속 데이터(7개 테이블) 전체 삭제. save_slots 행은 유지. */
export async function clearSlotData(slotId: number): Promise<void> {
  const db = await getDb();
  await db.delete(notifications).where(eq(notifications.slotId, slotId));
  await db.delete(actionLogs).where(eq(actionLogs.slotId, slotId));
  await db.delete(earnedBadges).where(eq(earnedBadges.slotId, slotId));
  await db.delete(inventoryItems).where(eq(inventoryItems.slotId, slotId));
  await db.delete(ownedSpaces).where(eq(ownedSpaces.slotId, slotId));
  await db.delete(groundJobs).where(eq(groundJobs.slotId, slotId));
  await db.delete(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db.delete(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
}

/** 슬롯 및 소속 데이터 전체 삭제. 활성 슬롯·자동 저장 슬롯은 삭제 불가. */
export async function deleteSlot(slotId: number): Promise<void> {
  const db = await getDb();
  const [slot] = await db.select().from(saveSlots).where(eq(saveSlots.id, slotId));
  if (!slot) throw new Error("존재하지 않는 저장 슬롯입니다.");
  if (isAutoSlot(slot)) throw new Error("자동 저장 슬롯은 삭제할 수 없습니다.");
  if (slot.active) throw new Error("활성 슬롯은 삭제할 수 없습니다.");
  await clearSlotData(slotId);
  await db.delete(saveSlots).where(eq(saveSlots.id, slotId));
}

/** 소스 슬롯의 상태를 대상 슬롯에 스냅샷 복사 (수동 저장용). 대상 슬롯 데이터는 덮어쓴다. */
export async function copySlotData(fromSlotId: number, toSlotId: number): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(notifications).where(eq(notifications.slotId, toSlotId));
    await tx.delete(actionLogs).where(eq(actionLogs.slotId, toSlotId));
    await tx.delete(earnedBadges).where(eq(earnedBadges.slotId, toSlotId));
    await tx.delete(inventoryItems).where(eq(inventoryItems.slotId, toSlotId));
    await tx.delete(ownedSpaces).where(eq(ownedSpaces.slotId, toSlotId));
    await tx.delete(groundJobs).where(eq(groundJobs.slotId, toSlotId));
    await tx.delete(emilyState).where(and(eq(emilyState.slotId, toSlotId), eq(emilyState.id, 1)));
    await tx.delete(userState).where(and(eq(userState.slotId, toSlotId), eq(userState.id, 1)));

    const users = await tx.select().from(userState).where(eq(userState.slotId, fromSlotId));
    for (const u of users) await tx.insert(userState).values({ ...u, slotId: toSlotId });

    const emilys = await tx.select().from(emilyState).where(eq(emilyState.slotId, fromSlotId));
    for (const e of emilys) await tx.insert(emilyState).values({ ...e, slotId: toSlotId });

    const spaces = await tx.select().from(ownedSpaces).where(eq(ownedSpaces.slotId, fromSlotId));
    for (const s of spaces) await tx.insert(ownedSpaces).values({ ...s, slotId: toSlotId });

    const items = await tx.select().from(inventoryItems).where(eq(inventoryItems.slotId, fromSlotId));
    for (const i of items) {
      const { id: _id, ...rest } = i;
      await tx.insert(inventoryItems).values({ ...rest, slotId: toSlotId });
    }

    const badges = await tx.select().from(earnedBadges).where(eq(earnedBadges.slotId, fromSlotId));
    for (const b of badges) await tx.insert(earnedBadges).values({ ...b, slotId: toSlotId });

    const logs = await tx.select().from(actionLogs).where(eq(actionLogs.slotId, fromSlotId));
    for (const l of logs) {
      const { id: _id, ...rest } = l;
      await tx.insert(actionLogs).values({ ...rest, slotId: toSlotId });
    }

    const notes = await tx.select().from(notifications).where(eq(notifications.slotId, fromSlotId));
    for (const n of notes) {
      const { id: _id, ...rest } = n;
      await tx.insert(notifications).values({ ...rest, slotId: toSlotId });
    }
  });
}

/** 활성 슬롯 자동 저장 (주요 액션 성공 후 호출).
 * 자동 저장 슬롯(id 0)에 활성 슬롯의 최신 스냅샷을 미러링한다. */
export async function autoSave(): Promise<void> {
  const slotId = await getActiveSlotId();
  if (slotId !== AUTO_SLOT_ID) {
    await copySlotData(slotId, AUTO_SLOT_ID);
  }
  await touchSlot(AUTO_SLOT_ID, true);
  await touchSlot(slotId, true);
}
