import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emilyState, inventoryItems, userState } from "@/db/schema";
import type { UnlockCondition, UnmetCondition } from "@/lib/game/adventure-defs";
import { getAdventureState } from "@/lib/game/adventure";

/** 게임 내 요일 순서 (schedule-planner DAYS와 동일). */
const GAME_DAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;
type GameDay = (typeof GAME_DAYS)[number];

interface WeeklySlot {
  activityId: string;
  executed: boolean;
}
type WeeklyPlan = Record<string, { am: WeeklySlot | null; pm: WeeklySlot | null }>;

/**
 * 게임 내 현재 요일 판정: weekly_plan 프론티어(첫 미완료 슬롯)의 요일.
 * 계획이 비었으면 월요일, 전부 완료면 일요일. 실시간 달력이 아닌 게임 내 주차 기준이다.
 */
export async function getCurrentGameWeekday(slotId: number): Promise<GameDay> {
  const db = await getDb();
  const [user] = await db
    .select({ weeklyPlan: userState.weeklyPlan })
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  if (!user?.weeklyPlan) return "월";
  let plan: WeeklyPlan;
  try {
    plan = JSON.parse(user.weeklyPlan) as WeeklyPlan;
  } catch {
    return "월";
  }
  for (let i = 0; i < GAME_DAYS.length; i++) {
    const day = GAME_DAYS[i];
    const slots = plan[day];
    if (!slots) return day;
    if (!slots.am || !slots.am.executed) return day;
    if (!slots.pm || !slots.pm.executed) {
      // 오전은 채워졌지만 오후가 남았으면 아직 그 날이다
      if (i === GAME_DAYS.length - 1 || plan[GAME_DAYS[i + 1]]) return day;
      return day;
    }
  }
  return "일";
}

function weekdayMatches(allowed: string[], current: string): boolean {
  const normalized = allowed.map((a) => a.toLowerCase());
  const dayIndex = GAME_DAYS.indexOf(current as GameDay);
  const enByIndex = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const candidates = [current, enByIndex[dayIndex]];
  return normalized.some((n) => candidates.includes(n));
}

export interface UnlockContext {
  /** 이해도 조회용 — 미전달 시 adventure_state에서 조회 */
  understandingOf?: (locationId: string) => number | undefined;
}

/** 단일 조건 판정. unmet 라벨과 함께 결과를 반환한다. */
async function evaluateOne(
  cond: UnlockCondition,
  slotId: number
): Promise<{ ok: boolean; label: string }> {
  const db = await getDb();
  switch (cond.type) {
    case "understanding": {
      const adv = await getAdventureState(slotId);
      const value = adv.ground_state[cond.ref ?? ""]?.understanding ?? 0;
      const need = typeof cond.value === "number" ? cond.value : 100;
      return { ok: value >= need, label: `${need}%` };
    }
    case "key_item": {
      const rows = await db
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.objectId, cond.ref ?? "")));
      return { ok: rows.length > 0, label: `필요 아이템: ${cond.ref ?? "?"}` };
    }
    case "quest_complete": {
      const adv = await getAdventureState(slotId);
      const done = adv.completedQuests ?? [];
      return { ok: done.includes(cond.ref ?? ""), label: `퀘스트 완료 필요: ${cond.ref ?? "?"}` };
    }
    case "affection": {
      const [emily] = await db
        .select({ affection: emilyState.affection })
        .from(emilyState)
        .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
      const need = typeof cond.value === "number" ? cond.value : 0;
      return { ok: (emily?.affection ?? 0) >= need, label: `호감도 ${need} (현재 ${emily?.affection ?? 0})` };
    }
    case "level": {
      const [emily] = await db
        .select({ level: emilyState.level })
        .from(emilyState)
        .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
      const need = typeof cond.value === "number" ? cond.value : 1;
      return { ok: (emily?.level ?? 1) >= need, label: `레벨 ${need} (현재 ${emily?.level ?? 1})` };
    }
    case "weekday": {
      const allowed = Array.isArray(cond.value) ? cond.value : [];
      const today = await getCurrentGameWeekday(slotId);
      return { ok: weekdayMatches(allowed, today), label: `가능 요일: ${allowed.join("/")} (현재 ${today})` };
    }
    default:
      return { ok: true, label: "" };
  }
}

/**
 * 지역 unlock 배열(AND)을 평가한다.
 * @returns ok — 전부 충족 시 true / unmet — 미충족 조건 목록 (조건 미리보기 UI에 사용)
 */
export async function evaluateUnlockConditions(
  conditions: UnlockCondition[] | undefined,
  slotId: number
): Promise<{ ok: boolean; unmet: UnmetCondition[] }> {
  if (!conditions || conditions.length === 0) return { ok: true, unmet: [] };
  const unmet: UnmetCondition[] = [];
  for (const cond of conditions) {
    const r = await evaluateOne(cond, slotId);
    if (!r.ok) unmet.push({ type: cond.type, label: r.label });
  }
  return { ok: unmet.length === 0, unmet };
}

/** 미충족 조건 목록 → 사용자 안내 문구 */
export function describeUnmet(unmet: UnmetCondition[]): string {
  return unmet.map((u) => u.label).join(", ");
}
