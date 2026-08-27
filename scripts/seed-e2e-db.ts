/* E2E 전용 DB(data/emily-e2e.db)를 시드한다. 실제 emily.db는 건드리지 않는다. */
import { getDb, seed } from "@/db";
import { saveSlots } from "@/db/schema";

async function main() {
  const db = await getDb();
  const now = new Date().toISOString();

  // 자동 슬롯(0) + 수동 슬롯 1~3
  const existing = await db.select({ id: saveSlots.id }).from(saveSlots);
  const ids = new Set(existing.map((r) => r.id));
  if (!ids.has(0)) {
    await db.insert(saveSlots).values({ id: 0, name: "자동 저장", createdAt: now, updatedAt: now, isAutoSave: true, active: false, slotType: "auto" });
  }
  for (const slotId of [1, 2, 3]) {
    if (!ids.has(slotId)) {
      await db.insert(saveSlots).values({ id: slotId, name: `슬롯 ${slotId}`, createdAt: now, updatedAt: now, isAutoSave: slotId === 1, active: slotId === 1, slotType: "manual" });
      await seed(db, slotId);
    }
  }
  console.log("e2e DB seeded:", JSON.stringify((await db.select({ id: saveSlots.id }).from(saveSlots)).map((r) => r.id)));
  process.exit(0);
}

main().catch((e) => {
  console.error("FAIL:", e);
  process.exit(1);
});