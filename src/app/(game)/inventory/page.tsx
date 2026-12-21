import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getGameState } from "@/lib/game/state";
import { getAdventureState } from "@/lib/game/adventure";
import { getEquipment } from "@/lib/game/equipment";
import { getActiveSlotId } from "@/lib/game/slot";
import { findCatalogObject } from "@/lib/metadata";
import { InventoryList } from "@/components/inventory-list";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const state = await getGameState();
  const slotId = await getActiveSlotId();
  const equipped = getEquipment(await getAdventureState(slotId));
  const slots: Record<number, "weapon" | "armor"> = {};
  for (const it of state.inventory) {
    if (it.category !== "equipment") continue;
    const s = findCatalogObject(it.objectId)?.metadata.slot;
    if (s === "weapon" || s === "armor") slots[it.id] = s;
  }
  console.log("[equip-debug] equipped=%j slotRows=%d", equipped, Object.keys(slots).length);

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle>인벤토리</CardTitle>
          <CardDescription>
            보유 오브젝트 {state.inventory.length}개 (배치{" "}
            {state.inventory.filter((i) => i.placed).length}개) · 배치는{" "}
            <Link href="/housing" className="underline">
              하우징
            </Link>
            에서 할 수 있습니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InventoryList items={state.inventory} equipped={equipped} slots={slots} />
        </CardContent>
      </Card>
    </div>
  );
}
