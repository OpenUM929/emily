import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { actionLogs, userState } from "@/db/schema";
import { checkBadges } from "./badges";
import { getActiveSlotId } from "./slot";

/** 행동 로그 기록 + 마지막 상호작용 갱신 + 배지 판정 (Flask log_user_action 포팅) */
export async function logAction(
  actionType: string,
  details?: Record<string, unknown>
): Promise<string[]> {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const now = new Date().toISOString();
  await db.insert(actionLogs).values({
    slotId,
    actionType,
    details: details ? JSON.stringify(details) : null,
    createdAt: now,
  });
  await db
    .update(userState)
    .set({ lastInteraction: now })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  return checkBadges();
}
