import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getGameState } from "@/lib/game/state";
import { InventoryList } from "@/components/inventory-list";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const state = await getGameState();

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
          <InventoryList items={state.inventory} />
        </CardContent>
      </Card>
    </div>
  );
}
