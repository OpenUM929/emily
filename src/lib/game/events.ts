import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { actionLogs, emilyState, inventoryItems, userState } from "@/db/schema";
import { findCatalogObject, getEvents } from "@/lib/metadata";
import type { ConditionOp, EventDef } from "@/lib/game/event-defs";
import { getActiveSlotId } from "@/lib/game/slot";
import { getAdventureState, setAdventureState } from "@/lib/game/adventure";
import { getMapGroundSettings } from "@/lib/metadata";
import { clamp } from "@/lib/game/state";

function parseIds(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export async function getSeenEvents(slotId: number): Promise<string[]> {
  const db = await getDb();
  const [row] = await db
    .select({ seenEvents: userState.seenEvents })
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  return parseIds(row?.seenEvents);
}

export async function getPendingEvents(slotId: number): Promise<string[]> {
  const db = await getDb();
  const [row] = await db
    .select({ pendingEvents: userState.pendingEvents })
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  return parseIds(row?.pendingEvents);
}

async function setPendingEvents(slotId: number, eventIds: string[]): Promise<void> {
  const db = await getDb();
  await db
    .update(userState)
    .set({ pendingEvents: JSON.stringify(eventIds) })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
}

async function setSeenEvents(slotId: number, eventIds: string[]): Promise<void> {
  const db = await getDb();
  await db
    .update(userState)
    .set({ seenEvents: JSON.stringify(eventIds) })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
}

/** 새 게임 시 인트로(new_game) 이벤트를 대기열에 적재한다. 재생 기록은 초기화된다. */
export async function seedIntroEvents(slotId: number): Promise<string[]> {
  const intro = getEvents()
    .filter((e) => e.trigger.type === "new_game")
    .map((e) => e.event_id);
  await setPendingEvents(slotId, intro);
  await setSeenEvents(slotId, []);
  return intro;
}

/** 조건 트리거 평가. target은 "emily.xxx"/"user.xxx"/"region.<id>.understanding"/"user.item.<id>" 경로. */
export async function evaluateCondition(
  condition: { target: string; op: ConditionOp; value: number },
  slotId: number
): Promise<boolean> {
  const actual = await resolveConditionValue(condition.target, slotId);
  if (actual === undefined) return false;
  switch (condition.op) {
    case ">=":
      return actual >= condition.value;
    case "<=":
      return actual <= condition.value;
    case ">":
      return actual > condition.value;
    case "<":
      return actual < condition.value;
    default:
      return false;
  }
}

/** 조건 target 값 해석. emily/user는 스테이션 참조, region/item은 모험 상태·인벤토리를 조회한다. */
async function resolveConditionValue(target: string, slotId: number): Promise<number | undefined> {
  const db = await getDb();
  if (target.startsWith("region.")) {
    const locationId = target.slice("region.".length).split(".")[0];
    const state = await getAdventureState(slotId);
    return state.ground_state[locationId]?.understanding ?? 0;
  }
  if (target.startsWith("user.item.")) {
    const objectId = target.slice("user.item.".length);
    const rows = await db
      .select({ id: inventoryItems.id })
      .from(inventoryItems)
      .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.objectId, objectId)));
    return rows.length > 0 ? 1 : 0;
  }
  if (target.startsWith("quest.completed.")) {
    const questId = target.slice("quest.completed.".length);
    const state = await getAdventureState(slotId);
    return (state.completedQuests ?? []).includes(questId) ? 1 : 0;
  }

  const [scope, key] = target.split(".");
  const [[user], [emily]] = await Promise.all([
    db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1))),
    db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1))),
  ]);
  const source = scope === "emily" ? emily : scope === "user" ? user : undefined;
  if (!source) return undefined;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
}

/** 액션 트리거 평가: action_logs에서 해당 action_type 행 수 카운트. */
export async function evaluateActionTrigger(trigger: { action_type: string; action_count: number }, slotId: number): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .select({ id: actionLogs.id })
    .from(actionLogs)
    .where(and(eq(actionLogs.slotId, slotId), eq(actionLogs.actionType, trigger.action_type)));
  return rows.length >= trigger.action_count;
}

/** 미재생 condition/action/explore 이벤트를 재평가해 대기열에 추가한다. 중복·기재생은 제외. */
export async function refreshPendingEvents(slotId: number): Promise<string[]> {
  const events = getEvents();
  const [pending, seen] = await Promise.all([getPendingEvents(slotId), getSeenEvents(slotId)]);
  const added: string[] = [];
  for (const ev of events) {
    if (pending.includes(ev.event_id) || seen.includes(ev.event_id)) continue;
    let matched = false;
    if (ev.trigger.type === "condition") {
      matched = await evaluateCondition(ev.trigger.condition, slotId);
    } else if (ev.trigger.type === "action") {
      matched = await evaluateActionTrigger(ev.trigger, slotId);
    } else if (ev.trigger.type === "explore") {
      matched = await evaluateExploreTrigger(ev.trigger, slotId);
    }
    if (matched) added.push(ev.event_id);
  }
  if (added.length > 0) await setPendingEvents(slotId, [...pending, ...added]);
  return added;
}

/** 탐험 트리거 평가: 현재 위치 일치 + 이해도 임계 충족. */
async function evaluateExploreTrigger(
  trigger: { location_id: string; understanding_min?: number },
  slotId: number
): Promise<boolean> {
  const state = await getAdventureState(slotId);
  if (state.currentLocation !== trigger.location_id) return false;
  const understanding = state.ground_state[trigger.location_id]?.understanding ?? 0;
  const min = trigger.understanding_min ?? 0;
  return understanding >= min;
}

/** 대기열 첫 이벤트와 남은 대기열 여부를 반환. 메타데이터에 없는(무효한) id는 대기열에서 정리한다. */
export async function getFirstPendingEvent(slotId: number): Promise<{ event?: EventDef; hasMore: boolean }> {
  const pending = await getPendingEvents(slotId);
  const byId = new Map(getEvents().map((e) => [e.event_id, e]));
  // 메타데이터에서 사라진 이벤트 id가 대기열에 남아 있으면 /events ↔ /dashboard redirect 루프가 생기므로 정리한다.
  const invalid = pending.filter((id) => !byId.has(id));
  if (invalid.length > 0) {
    await setPendingEvents(slotId, pending.filter((id) => byId.has(id)));
  }
  const cleanPending = pending.filter((id) => byId.has(id));
  if (cleanPending.length === 0) return { event: undefined, hasMore: false };
  const event = byId.get(cleanPending[0]);
  return { event, hasMore: cleanPending.length > 1 };
}

/** 이벤트 재생 완료: 대기열에서 제거하고 재생 기록에 추가. rewards가 있으면 적용한다. */
export async function completeEvent(slotId: number, eventId: string): Promise<{ ok: boolean; hasMore: boolean }> {
  const [pending, seen] = await Promise.all([getPendingEvents(slotId), getSeenEvents(slotId)]);
  if (!pending.includes(eventId)) {
    return { ok: false, hasMore: pending.length > 0 };
  }
  const ev = getEvents().find((e) => e.event_id === eventId);
  if (ev?.rewards) {
    await applyEventRewards(slotId, ev);
  }
  const nextPending = pending.filter((id) => id !== eventId);
  await setPendingEvents(slotId, nextPending);
  if (!seen.includes(eventId)) await setSeenEvents(slotId, [...seen, eventId]);
  return { ok: true, hasMore: nextPending.length > 0 };
}

/** 이벤트 보상 적용: 지역 이해도 델타 + 아이템 insert + 재화 지급. */
async function applyEventRewards(slotId: number, ev: EventDef): Promise<void> {
  const db = await getDb();
  const rewards = ev.rewards;
  if (!rewards) return;

  if (rewards.understanding) {
    const state = await getAdventureState(slotId);
    const settings = getMapGroundSettings(state.currentMap) ?? {
      fatigue_max: 100,
      fatigue_regen_per_minute: 1,
      understanding_max: 100,
      max_turns: 50,
    };
    for (const [locationId, delta] of Object.entries(rewards.understanding)) {
      const gs = state.ground_state[locationId] ?? { understanding: 0, discovered: [], completed_hunts: 0 };
      gs.understanding = clamp(gs.understanding + (delta ?? 0), 0, settings.understanding_max);
      state.ground_state[locationId] = gs;
    }
    await setAdventureState(slotId, state);
  }

  const [[user], [emily]] = await Promise.all([
    db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1))),
    db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1))),
  ]);
  if (!user || !emily) return;

  const goldGain = rewards.gold ?? 0;
  const etherGain = rewards.ether ?? 0;
  const expGain = rewards.exp ?? 0;
  let exp = user.experience + expGain;
  let level = emily.level;
  while (exp >= (level + 1) * 100) {
    exp -= (level + 1) * 100;
    level += 1;
  }
  if (goldGain > 0 || etherGain > 0 || expGain > 0) {
    await db
      .update(userState)
      .set({ gold: user.gold + goldGain, ether: user.ether + etherGain, experience: exp })
      .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  }
  if (level > emily.level) {
    await db
      .update(emilyState)
      .set({ level, skillPoints: (emily.skillPoints ?? 0) + (level - emily.level) })
      .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  }

  for (const objectId of rewards.items ?? []) {
    const obj = findCatalogObject(objectId);
    if (!obj) continue;
    await db.insert(inventoryItems).values({
      slotId,
      objectId: obj.object_id,
      name: obj.name,
      tier: obj.tier,
      category: obj.metadata.category,
      spatialVolume: obj.metadata.spatial_volume,
      createdAt: new Date().toISOString(),
    });
  }
}

/** 게임 진입 게이트: 미재생 이벤트 존재 여부. */
export async function hasPendingEvents(slotId: number): Promise<boolean> {
  return (await getPendingEvents(slotId)).length > 0;
}

/** 현재 활성 슬롯 기준 편의 래퍼들 */
export async function getFirstPendingEventForActiveSlot(): Promise<{ event?: EventDef; hasMore: boolean }> {
  return getFirstPendingEvent(await getActiveSlotId());
}

export async function completeEventForActiveSlot(eventId: string): Promise<{ ok: boolean; hasMore: boolean }> {
  return completeEvent(await getActiveSlotId(), eventId);
}

export async function hasPendingEventsForActiveSlot(): Promise<boolean> {
  return hasPendingEvents(await getActiveSlotId());
}

export async function refreshPendingEventsForActiveSlot(): Promise<string[]> {
  return refreshPendingEvents(await getActiveSlotId());
}
