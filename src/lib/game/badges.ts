import { and, eq } from "drizzle-orm";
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
import { getBadgeDefs, getHousingSpaces, getSpace, type BadgeDef } from "@/lib/metadata";
import { getActiveSlotId } from "./slot";

/** 배지 criteria의 action_type과 실제 로그 타입 매핑 */
const ACTION_TYPE_ALIASES: Record<string, string[]> = {
  schedule_created: ["schedule_created", "schedule_executed"],
};

export type CareStyle = "structured" | "generous" | "caring" | "balanced" | "neutral";

export interface BehaviorAnalysis {
  careStyle: CareStyle;
  interactionFrequency: "low" | "medium" | "high";
  counts: Record<string, number>;
  total: number;
}

interface BadgeContext {
  counts: Record<string, number>;
  behavior: BehaviorAnalysis;
  user: typeof userState.$inferSelect;
  emily: typeof emilyState.$inferSelect;
  ownedSpaceCount: number;
  slotUtilization: number;
  todayInteractions: number;
}

async function buildContext(): Promise<BadgeContext> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const logs = await db.select().from(actionLogs).where(eq(actionLogs.slotId, slotId));
  const [user] = await db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  const spaces = await db.select().from(ownedSpaces).where(eq(ownedSpaces.slotId, slotId));
  const inventory = await db.select().from(inventoryItems).where(eq(inventoryItems.slotId, slotId));

  const counts: Record<string, number> = {};
  for (const log of logs) counts[log.actionType] = (counts[log.actionType] ?? 0) + 1;

  const behavior = analyzeBehavior(counts, logs.length);

  const space = getSpace(user.currentSpace);
  const usedSlots = inventory
    .filter((i) => i.placed)
    .reduce((sum, i) => sum + i.spatialVolume, 0);
  const slotUtilization = space ? (usedSlots / space.capacity.total_slots) * 100 : 0;

  const today = new Date().toISOString().slice(0, 10);
  const todayInteractions = logs.filter((l) => l.createdAt.startsWith(today)).length;

  return {
    counts,
    behavior,
    user,
    emily,
    ownedSpaceCount: spaces.length,
    slotUtilization,
    todayInteractions,
  };
}

/** Flask analyze_user_behavior 포팅 */
export function analyzeBehavior(counts: Record<string, number>, total: number): BehaviorAnalysis {
  const schedule = (counts["schedule_created"] ?? 0) + (counts["schedule_executed"] ?? 0);
  const purchase = counts["object_purchased"] ?? 0;
  const rest = counts["emily_rested"] ?? 0;

  let careStyle: CareStyle = "neutral";
  if (total > 0) {
    const max = Math.max(schedule, purchase, rest);
    if (max === 0) careStyle = "balanced";
    else if (max === schedule) careStyle = "structured";
    else if (max === purchase) careStyle = "generous";
    else careStyle = "caring";
  }
  const interactionFrequency = total < 5 ? "low" : total < 15 ? "medium" : "high";
  return { careStyle, interactionFrequency, counts, total };
}

function countFor(ctx: BadgeContext, actionType: string): number {
  const aliases = ACTION_TYPE_ALIASES[actionType] ?? [actionType];
  return aliases.reduce((sum, t) => sum + (ctx.counts[t] ?? 0), 0);
}

/** criteria 만족 여부 + 진행도(0~100) */
function evaluate(badge: BadgeDef, ctx: BadgeContext): { met: boolean; progress: number } {
  const c = badge.criteria as Record<string, unknown>;
  const pct = (cur: number, target: number) =>
    target <= 0 ? 100 : Math.min(100, Math.round((cur / target) * 100));

  if (typeof c.action_type === "string") {
    const target = Number(c.count ?? 1);
    const cur = countFor(ctx, c.action_type);
    return { met: cur >= target, progress: pct(cur, target) };
  }
  if (typeof c.care_style === "string") {
    const met = ctx.behavior.careStyle === c.care_style;
    return { met, progress: met ? 100 : 0 };
  }
  if (typeof c.trust_level === "number") {
    return { met: ctx.user.trustLevel >= c.trust_level, progress: pct(ctx.user.trustLevel, c.trust_level) };
  }
  if (typeof c.understanding_score === "number") {
    return {
      met: ctx.user.understandingScore >= c.understanding_score,
      progress: pct(ctx.user.understandingScore, c.understanding_score),
    };
  }
  if (typeof c.compatibility_index === "number") {
    return {
      met: ctx.user.compatibilityIndex >= c.compatibility_index,
      progress: pct(ctx.user.compatibilityIndex, c.compatibility_index),
    };
  }
  if (c.first_object_purchased === true) {
    const met = (ctx.counts["object_purchased"] ?? 0) >= 1;
    return { met, progress: met ? 100 : 0 };
  }
  if (c.all_spaces_unlocked === true) {
    const total = getHousingSpaces().length;
    return { met: ctx.ownedSpaceCount >= total, progress: pct(ctx.ownedSpaceCount, total) };
  }
  if (typeof c.slot_utilization === "number") {
    return {
      met: ctx.slotUtilization >= c.slot_utilization,
      progress: pct(ctx.slotUtilization, c.slot_utilization),
    };
  }
  if (typeof c.daily_interactions === "number") {
    return {
      met: ctx.todayInteractions >= c.daily_interactions,
      progress: pct(ctx.todayInteractions, c.daily_interactions),
    };
  }
  if (c.max_energy_maintained === true) {
    return { met: ctx.emily.energy >= 100, progress: pct(ctx.emily.energy, 100) };
  }
  if (c.max_affection_reached === true) {
    return { met: ctx.emily.affection >= 100, progress: pct(ctx.emily.affection, 100) };
  }
  return { met: false, progress: 0 };
}

/** 미획득 배지 판정 → 신규 획득 처리. 획득한 배지 이름 목록 반환 */
export async function checkBadges(): Promise<string[]> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const ctx = await buildContext();
  const earned = await db.select().from(earnedBadges).where(eq(earnedBadges.slotId, slotId));
  const earnedIds = new Set(earned.map((b) => b.badgeId));
  const newlyEarned: string[] = [];

  for (const badge of getBadgeDefs()) {
    if (earnedIds.has(badge.badge_id)) continue;
    if (!evaluate(badge, ctx).met) continue;
    const now = new Date().toISOString();
    await db.insert(earnedBadges).values({ slotId, badgeId: badge.badge_id, earnedAt: now });
    await db.insert(notifications).values({
      slotId,
      type: "badge_earned",
      message: `배지 획득: ${badge.icon} ${badge.name}`,
      createdAt: now,
    });
    newlyEarned.push(badge.name);
  }
  return newlyEarned;
}

export interface BadgeProgress extends BadgeDef {
  earned: boolean;
  earnedAt: string | null;
  progress: number;
}

export async function getBadgeProgress(): Promise<BadgeProgress[]> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const ctx = await buildContext();
  const earned = await db.select().from(earnedBadges).where(eq(earnedBadges.slotId, slotId));
  const earnedMap = new Map(earned.map((b) => [b.badgeId, b.earnedAt]));

  return getBadgeDefs().map((badge) => {
    const { progress } = evaluate(badge, ctx);
    const earnedAt = earnedMap.get(badge.badge_id) ?? null;
    return {
      ...badge,
      earned: earnedAt !== null,
      earnedAt,
      progress: earnedAt !== null ? 100 : progress,
    };
  });
}
