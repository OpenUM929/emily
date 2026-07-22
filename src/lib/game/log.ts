import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { actionLogs, userState } from "@/db/schema";
import { checkBadges } from "./badges";

/** 행동 로그 기록 + 마지막 상호작용 갱신 + 배지 판정 (Flask log_user_action 포팅) */
export async function logAction(
  actionType: string,
  details?: Record<string, unknown>
): Promise<string[]> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.insert(actionLogs).values({
    actionType,
    details: details ? JSON.stringify(details) : null,
    createdAt: now,
  });
  await db.update(userState).set({ lastInteraction: now }).where(eq(userState.id, 1));
  return checkBadges();
}
