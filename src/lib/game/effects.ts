import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emilyState, userState } from "@/db/schema";
import { getActivities, getEffectDefs, type Activity } from "@/lib/metadata";
import { clamp } from "./state";
import { logAction } from "./log";
import { getActiveSlotId } from "./slot";
import { getFatigue, recoverFatigue, spendFatigue } from "./adventure";

type EmilyNumericCol =
  | "affection"
  | "energy"
  | "knowledge"
  | "wisdom"
  | "strength"
  | "etherSensitivity"
  | "selfControl"
  | "sensitivity";

type UserNumericCol = "energy" | "trustLevel" | "understandingScore" | "compatibilityIndex";

/** effect_metadata.json의 stat_mapping → DB 컬럼 매핑 */
const EMILY_STAT_COLUMNS: Record<string, EmilyNumericCol> = {
  affection: "affection",
  energy: "energy",
  knowledge: "knowledge",
  wisdom: "wisdom",
  strength: "strength",
  ether_sensitivity: "etherSensitivity",
  self_control: "selfControl",
  sensitivity: "sensitivity",
};

const USER_STAT_COLUMNS: Record<string, UserNumericCol> = {
  "actions.relationship_metrics.trust_level": "trustLevel",
  "actions.relationship_metrics.understanding_score": "understandingScore",
  "actions.relationship_metrics.compatibility_index": "compatibilityIndex",
};

export interface AppliedEffect {
  key: string;
  koreanName: string;
  delta: number;
  target: "emily" | "user" | "none";
  beforeValue?: number;
  afterValue?: number;
}

export interface ActivityResult {
  ok: boolean;
  message: string;
  refusalDialogue?: string;
  applied?: AppliedEffect[];
  activityName?: string;
  pendingEventId?: string;
}

/**
 * 활동 실행 코어. Flask의 /schedule/execute와 /schedule/weekly가 서로 다른(그리고
 * 한쪽은 깨진) 로직을 중복 구현했던 것을 단일 함수로 통합.
 */
export async function runActivity(
  activityId: string,
  timePeriod: string,
  slotLabel?: string
): Promise<ActivityResult> {
  const activity = getActivities().find((a) => a.id === activityId);
  if (!activity) return { ok: false, message: `존재하지 않는 활동입니다: ${activityId}` };
  if (!activity.time_period.includes(timePeriod)) {
    return { ok: false, message: `${activity.name}은(는) ${timePeriod} 시간대에 할 수 없습니다.` };
  }

  const db = await getDb();
  const slotId = await getActiveSlotId();
  const [user] = await db.select().from(userState).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  const [emily] = await db.select().from(emilyState).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));

  const cost = activity.energy_cost;
  const exhaustThreshold = 20;
  if (emily.energy <= exhaustThreshold && cost.emily > 0) {
    return {
      ok: false,
      message: `에밀리의 에너지가 부족해 활동을 거부했습니다. (${emily.energy}/${exhaustThreshold})`,
      refusalDialogue: activity.persona_refusal_dialogue,
      activityName: activity.name,
    };
  }
  if (user.energy < cost.user) {
    return { ok: false, message: `유저 에너지가 부족합니다. (${user.energy} < ${cost.user})` };
  }
  if (emily.energy < cost.emily) {
    return { ok: false, message: `에밀리 에너지가 부족합니다. (${emily.energy} < ${cost.emily})` };
  }

  const effectDefs = getEffectDefs();
  const applied: AppliedEffect[] = [];
  const nextEmily: Partial<Record<EmilyNumericCol, number>> = {
    energy: clamp(emily.energy - cost.emily, 0, 100),
  };
  const nextUser: Partial<Record<UserNumericCol, number>> = {
    energy: clamp(user.energy - cost.user, 0, 100),
  };

  for (const [key, effect] of Object.entries(activity.effects)) {
    if (key === "fatigue" || key === "fatigue_reduction") {
      const before = (await getFatigue(slotId)).current;
      if (effect.value > 0) await spendFatigue(slotId, effect.value);
      else if (effect.value < 0) await recoverFatigue(slotId, -effect.value);
      const after = (await getFatigue(slotId)).current;
      applied.push({
        key,
        koreanName: effectDefs[key]?.korean_name ?? "피로도",
        delta: after - before,
        target: "user",
        beforeValue: before,
        afterValue: after,
      });
      continue;
    }
    const def = effectDefs[key];
    if (!def) continue;
    const max = def.max_value ?? 100;
    if (def.applies_to === "emily" && def.stat_mapping && EMILY_STAT_COLUMNS[def.stat_mapping]) {
      const col = EMILY_STAT_COLUMNS[def.stat_mapping];
      const base = (nextEmily[col] ?? (emily[col] as number)) as number;
      const next = clamp(base + effect.value, 0, max);
      applied.push({ key, koreanName: def.korean_name, delta: next - base, target: "emily", beforeValue: base, afterValue: next });
      nextEmily[col] = next;
    } else if (def.applies_to === "user" && def.stat_mapping && USER_STAT_COLUMNS[def.stat_mapping]) {
      const col = USER_STAT_COLUMNS[def.stat_mapping];
      const base = (nextUser[col] ?? (user[col] as number)) as number;
      const next = clamp(base + effect.value, 0, max);
      applied.push({ key, koreanName: def.korean_name, delta: next - base, target: "user", beforeValue: base, afterValue: next });
      nextUser[col] = next;
    } else {
      // room_cleanliness 등 스탯 매핑이 없는 환경 효과는 기록만 남김
      applied.push({ key, koreanName: def.korean_name, delta: effect.value, target: "none" });
    }
  }

  await db.update(emilyState).set(nextEmily).where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await db.update(userState).set(nextUser).where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  await logAction("schedule_executed", {
    activity_id: activity.id,
    activity_name: activity.name,
    time_period: timePeriod,
    slot_label: slotLabel ?? null,
    effects: applied,
  });

  return {
    ok: true,
    message: `${activity.name} 활동을 완료했습니다.`,
    applied,
    activityName: activity.name,
  };
}

export function activityById(id: string): Activity | undefined {
  return getActivities().find((a) => a.id === id);
}
