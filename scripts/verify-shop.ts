/* 구매→배치 흐름 검증 — Flask에서는 이중 상태 모델 때문에 구조적으로 불가능했던 시나리오 */
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { inventoryItems, userState } from "@/db/schema";
import { buyObject, placeItem, moveItem, unplaceItem, upgradeSpace, removeItem } from "@/app/actions";
import { getActiveSlotId } from "@/lib/game/slot";

async function main() {
  const db = await getDb();
  const slotId = await getActiveSlotId();
  const userCond = and(eq(userState.slotId, slotId), eq(userState.id, 1));
  const invCond = eq(inventoryItems.slotId, slotId);

  // [0] 검증용 재화 충전
  await db.update(userState).set({ gold: 999999, ether: 99999 }).where(userCond);

  // [1] C급 구매 → 성공해야 함 (재화 충분)
  const buyC = await buyObject("furniture_C_001");
  console.log("[1] C급 구매:", buyC.ok, buyC.message);

  // [2] 방금 산 아이템을 그리드에 배치 (Flask에서는 KeyError 500이던 흐름)
  const item = (await db.select().from(inventoryItems).where(invCond)).at(-1)!;
  const place = await placeItem(item.id, 1, 1);
  console.log("[2] 배치 (1,1):", place.ok, place.message);

  // [3] 같은 칸에 중복 배치 거부
  const buy2 = await buyObject("furniture_C_002");
  const item2 = (await db.select().from(inventoryItems).where(invCond)).at(-1)!;
  const collide = await placeItem(item2.id, 1, 1);
  console.log("[3] 중복 칸 거부:", collide.ok === false ? "정상 거부" : "실패!", "-", collide.message, `(구매:${buy2.ok})`);

  // [4] S급 구매 후 단칸방(S 한도 0)에 배치 시도 → 등급 제한 거부
  await db.update(userState).set({ gold: 999999, ether: 99999 }).where(userCond);
  const buyS = await buyObject("furniture_S_001");
  const itemS = (await db.select().from(inventoryItems).where(invCond)).at(-1)!;
  const placeS = await placeItem(itemS.id, 2, 2);
  console.log("[4] S급 등급 제한:", placeS.ok === false ? "정상 거부" : "실패!", "-", placeS.message, `(구매:${buyS.ok})`);

  // [5] 그리드 밖 좌표 거부 (단칸방 5×4)
  const oob = await placeItem(item2.id, 9, 9);
  console.log("[5] 범위 밖 거부:", oob.ok === false ? "정상 거부" : "실패!", "-", oob.message);

  // [6] 이동/해제
  const move = await moveItem(item.id, 0, 0);
  const unplace = await unplaceItem(item.id);
  console.log("[6] 이동:", move.ok, "/ 해제:", unplace.ok);

  // [7] 공간 업그레이드(오피스텔 구매) 후 S급 배치 → 성공해야 함 (S 한도 1)
  const upgrade = await upgradeSpace("house_rank_02");
  const placeS2 = await placeItem(itemS.id, 3, 3);
  console.log("[7] 업그레이드:", upgrade.ok, upgrade.message, "→ S급 배치:", placeS2.ok, placeS2.message);

  // [8] 재화 부족 시 구매 거부
  await db.update(userState).set({ gold: 0, ether: 0 }).where(userCond);
  const poor = await buyObject("furniture_S_001");
  console.log("[8] 재화 부족 거부:", poor.ok === false ? "정상 거부" : "실패!", "-", poor.message);

  // 정리
  for (const i of await db.select().from(inventoryItems).where(invCond)) await removeItem(i.id);
  console.log("[9] 정리 완료. 남은 인벤토리:", (await db.select().from(inventoryItems).where(invCond)).length);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error("FAIL:", e);
  process.exit(1);
});
