"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { PackageOpen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { InventoryItem } from "@/lib/game/state";
import { removeItem, unplaceItem, equipItem, unequipItem, type ActionResponse } from "@/app/actions";

const TIER_BADGES: Record<string, string> = {
  S: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40",
  A: "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/40",
  B: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/40",
  C: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40",
  D: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/40",
  F: "bg-stone-500/15 text-stone-600 dark:text-stone-400 border-stone-500/40",
};

export function InventoryList({
  items,
  equipped = {},
  slots = {},
}: {
  items: InventoryItem[];
  equipped?: { weapon?: string; armor?: string };
  slots?: Record<number, "weapon" | "armor">;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<ActionResponse>) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        toast.success(result.message);
        if (result.pendingEventId) router.push("/events");
      } else toast.error(result.message);
    });

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">보유한 오브젝트가 없습니다. 상점에서 구매해 보세요.</p>;
  }

  return (
    <ul className="grid gap-2">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 rounded-md border px-3 py-2 text-sm">
          <Badge variant="outline" className={TIER_BADGES[item.tier] ?? ""}>
            {item.tier}
          </Badge>
          <span className="flex-1 truncate font-medium">{item.name}</span>
          {slots[item.id] && equipped[slots[item.id]] === item.objectId && (
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
              장착 중
            </Badge>
          )}
          <span className="text-xs text-muted-foreground">
            점유 {item.spatialVolume} ·{" "}
            {item.placed ? `배치됨 (${item.x}, ${item.y})` : "미배치"}
          </span>
          {item.placed && (
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => unplaceItem(item.id))}>
              <PackageOpen /> 해제
            </Button>
          )}
          {slots[item.id] &&
            (equipped[slots[item.id]] === item.objectId ? (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => unequipItem(slots[item.id]))}>
                장착 해제
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => equipItem(item.objectId))}>
                장착
              </Button>
            ))}
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => removeItem(item.id))}>
            <Trash2 /> 제거
          </Button>
        </li>
      ))}
    </ul>
  );
}
