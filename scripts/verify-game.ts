/* 게임 로직 검증 스크립트 — Flask에서 깨져 있던 시나리오 재현 */
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emilyState, userState, inventoryItems, earnedBadges } from "@/db/schema";
import { runActivity } from "@/lib/game/effects";
import { getBadgeProgress } from "@/lib/game/badges";
import { getActiveSlotId } from "@/lib/game/slot";

async function main() {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const bySlot = (id = 1) => and(eq(emilyState.slotId, slotId), eq(emilyState.id, id));

  const emilyBefore = (await db.select().from(emilyState).where(bySlot()))[0];
  console.log("[0] 초기 에밀리:", {
    energy: emilyBefore.energy,
    knowledge: emilyBefore.knowledge,
    affection: emilyBefore.affection,
  });

  // 에너지를 충분히 설정 (시드값이 15라 활동 거부 상태)
  await db.update(emilyState).set({ energy: 90 }).where(bySlot());

  // [1] Flask에서 KeyError가 나던 시나리오: ACT_STUDY의 knowledge/wisdom 효과
  const study = await runActivity("ACT_STUDY", "AM");
  const afterStudy = (await db.select().from(emilyState).where(bySlot()))[0];
  console.log("[1] ACT_STUDY:", study.ok, study.message);
  console.log("    효과:", study.applied?.map((e) => `${e.koreanName}${e.delta >= 0 ? "+" : ""}${e.delta}`).join(", "));
  console.log("    knowledge:", emilyBefore.knowledge, "→", afterStudy.knowledge);

  // [2] Flask에서 int+=dict TypeError로 죽던 주간 실행 = runActivity 반복 호출
  for (const [id, period] of [["ACT_CLEANING", "AM"], ["ACT_COOKING", "PM"], ["ACT_REST", "PM"]] as const) {
    const r = await runActivity(id, period);
    console.log(`[2] 주간(${id}/${period}):`, r.ok, r.message);
  }

  // [3] 잘못된 시간대 거부
  const wrongPeriod = await runActivity("ACT_STUDY", "XX");
  console.log("[3] 잘못된 시간대:", wrongPeriod.ok === false ? "정상 거부" : "실패!", "-", wrongPeriod.message);

  // [4] 탈진 임계값(20 이하) 거부 + 페르소나 대사
  await db.update(emilyState).set({ energy: 10 }).where(bySlot());
  const refused = await runActivity("ACT_CLEANING", "AM");
  console.log("[4] 탈진 거부:", refused.ok === false ? "정상 거부" : "실패!", "| 대사:", refused.refusalDialogue?.slice(0, 30) + "...");

  // [5] 클램핑: 호감도 100 초과 방지
  await db.update(emilyState).set({ energy: 90, affection: 99 }).where(bySlot());
  await runActivity("ACT_CONVERSATION", "PM");
  const clamped = (await db.select().from(emilyState).where(bySlot()))[0];
  console.log("[5] 호감도 클램핑: 99 + 효과 →", clamped.affection, clamped.affection <= 100 ? "(OK)" : "(초과!)");

  // [6] 배지 진행도 + 획득 확인 (schedule_executed 5회 이상 실행됨)
  const badges = await getBadgeProgress();
  const earned = badges.filter((b) => b.earned).map((b) => b.badge_id);
  console.log("[6] 획득 배지:", earned.length ? earned.join(", ") : "(없음)");
  const cleanExpert = badges.find((b) => b.badge_id === "badge_clean_expert");
  console.log("    badge_clean_expert 진행도:", cleanExpert?.progress + "%");

  // [7] 상태 확인: 인벤토리/유저
  const user = (await db.select().from(userState).where(eq(userState.slotId, slotId)))[0];
  console.log("[7] 유저:", { energy: user.energy, gold: user.gold, trust: user.trustLevel });
  const inv = await db.select().from(inventoryItems).where(eq(inventoryItems.slotId, slotId));
  const eb = await db.select().from(earnedBadges).where(eq(earnedBadges.slotId, slotId));
  console.log("    인벤토리:", inv.length, "개 / DB 배지:", eb.length, "개");
}

main().then(() => process.exit(0)).catch((e) => {
  console.error("FAIL:", e);
  process.exit(1);
});
