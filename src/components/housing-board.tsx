"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Eraser, MousePointerClick, PackageOpen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { HousingSpace } from "@/lib/metadata";
import type { InventoryItem } from "@/lib/game/state";
import {
  clearPlacement,
  moveItem,
  placeItem,
  removeItem,
  unplaceItem,
  upgradeSpace,
  type ActionResponse,
} from "@/app/actions";

const TIER_STYLES: Record<string, { glyph: string; className: string }> = {
  S: { glyph: "★", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40" },
  A: { glyph: "▲", className: "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/40" },
  B: { glyph: "●", className: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/40" },
  C: { glyph: "■", className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40" },
  D: { glyph: "◆", className: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/40" },
  F: { glyph: "○", className: "bg-stone-500/15 text-stone-600 dark:text-stone-400 border-stone-500/40" },
};

function tierStyle(tier: string) {
  return TIER_STYLES[tier] ?? TIER_STYLES.F;
}

interface Props {
  currentSpace: HousingSpace;
  spaces: HousingSpace[];
  ownedSpaceIds: string[];
  inventory: InventoryItem[];
  usedSlots: number;
  gold: number;
  ether: number;
}

type Mode =
  | { kind: "idle" }
  | { kind: "placing"; itemId: number; name: string }
  | { kind: "moving"; itemId: number; name: string };

export function HousingBoard({
  currentSpace,
  spaces,
  ownedSpaceIds,
  inventory,
  usedSlots,
  gold,
  ether,
}: Props) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [selectedPlaced, setSelectedPlaced] = useState<number | null>(null);

  const grid = currentSpace.visual_info?.grid_size ?? { x: 5, y: 4 };
  const placed = useMemo(() => inventory.filter((i) => i.placed), [inventory]);
  const unplaced = useMemo(() => inventory.filter((i) => !i.placed), [inventory]);
  const cellMap = useMemo(() => {
    const map = new Map<string, InventoryItem>();
    for (const item of placed) map.set(`${item.x},${item.y}`, item);
    return map;
  }, [placed]);

  const run = (fn: () => Promise<ActionResponse>) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        toast.success(result.message);
        result.newBadges?.forEach((n) => toast.info(`🏆 배지 획득: ${n}`));
        if (result.pendingEventId) {
          router.push("/events");
          return;
        }
      } else {
        toast.error(result.message);
      }
      setMode({ kind: "idle" });
      setSelectedPlaced(null);
    });

  const onCellClick = (x: number, y: number) => {
    const occupant = cellMap.get(`${x},${y}`);
    if (mode.kind === "placing") {
      if (occupant) return toast.error("이미 다른 오브젝트가 있는 칸입니다.");
      return run(() => placeItem(mode.itemId, x, y));
    }
    if (mode.kind === "moving") {
      if (occupant && occupant.id !== mode.itemId)
        return toast.error("이미 다른 오브젝트가 있는 칸입니다.");
      return run(() => moveItem(mode.itemId, x, y));
    }
    setSelectedPlaced(occupant ? occupant.id : null);
  };

  const selectedItem = placed.find((i) => i.id === selectedPlaced);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>{currentSpace.name}</CardTitle>
                <CardDescription>
                  그리드 {grid.x}×{grid.y} · 용량 {usedSlots}/{currentSpace.capacity.total_slots}
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <UpgradeDialog
                  spaces={spaces}
                  ownedSpaceIds={ownedSpaceIds}
                  currentSpaceId={currentSpace.space_id}
                  gold={gold}
                  ether={ether}
                  pending={pending}
                  onUpgrade={(id) => run(() => upgradeSpace(id))}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending || placed.length === 0}
                  onClick={() => run(() => clearPlacement())}
                >
                  <Eraser /> 전체 해제
                </Button>
              </div>
            </div>
            <Progress value={(usedSlots / currentSpace.capacity.total_slots) * 100} />
          </CardHeader>
          <CardContent>
            {mode.kind !== "idle" && (
              <p className="mb-3 flex items-center gap-2 rounded-md bg-primary/10 px-3 py-2 text-sm">
                <MousePointerClick className="size-4" />
                {mode.kind === "placing" ? "배치" : "이동"}할 칸을 클릭하세요 — {mode.name}
                <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={() => setMode({ kind: "idle" })}>
                  취소
                </Button>
              </p>
            )}
            <div
              className="grid w-fit gap-1 rounded-lg border bg-muted/30 p-2"
              style={{ gridTemplateColumns: `repeat(${grid.x}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: grid.y }, (_, y) =>
                Array.from({ length: grid.x }, (_, x) => {
                  const item = cellMap.get(`${x},${y}`);
                  const style = item ? tierStyle(item.tier) : null;
                  return (
                    <button
                      key={`${x},${y}`}
                      type="button"
                      disabled={pending}
                      onClick={() => onCellClick(x, y)}
                      title={item ? `${item.name} (${item.tier})` : `(${x}, ${y})`}
                      className={cn(
                        "flex size-11 items-center justify-center rounded-md border text-lg transition-colors",
                        item
                          ? cn(style?.className, "font-semibold")
                          : "border-dashed border-border bg-background hover:border-primary/60 hover:bg-accent",
                        mode.kind !== "idle" && !item && "border-primary/40",
                        selectedPlaced !== null && item?.id === selectedPlaced && "ring-2 ring-primary"
                      )}
                    >
                      {item ? style?.glyph : ""}
                    </button>
                  );
                })
              )}
            </div>

            {selectedItem && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <Badge variant="outline" className={tierStyle(selectedItem.tier).className}>
                  {selectedItem.tier}
                </Badge>
                <span className="font-medium">{selectedItem.name}</span>
                <span className="text-muted-foreground">
                  ({selectedItem.x}, {selectedItem.y}) · 점유 {selectedItem.spatialVolume}
                </span>
                <span className="ml-auto flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      setMode({ kind: "moving", itemId: selectedItem.id, name: selectedItem.name })
                    }
                  >
                    이동
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => run(() => unplaceItem(selectedItem.id))}
                  >
                    <PackageOpen /> 해제
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={pending}
                    onClick={() => run(() => removeItem(selectedItem.id))}
                  >
                    <Trash2 /> 제거
                  </Button>
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">등급 제한</CardTitle>
            <CardDescription>공간마다 배치 가능한 등급별 수량이 다릅니다.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {Object.entries(currentSpace.capacity.max_tier_limits)
              .filter(([k]) => !k.startsWith("_"))
              .map(([tier, limit]) => {
                const count = placed.filter((i) => i.tier === tier).length;
                return (
                  <Badge key={tier} variant="outline" className={tierStyle(tier).className}>
                    {tier}급 {count}/{limit === "unlimited" ? "∞" : limit}
                  </Badge>
                );
              })}
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">미배치 인벤토리 ({unplaced.length})</CardTitle>
          <CardDescription>아이템을 선택한 뒤 그리드 칸을 클릭해 배치하세요.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {unplaced.length === 0 && (
            <p className="text-sm text-muted-foreground">
              미배치 오브젝트가 없습니다. 상점에서 구매해 보세요.
            </p>
          )}
          {unplaced.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={pending}
              onClick={() => setMode({ kind: "placing", itemId: item.id, name: item.name })}
              className={cn(
                "flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
                mode.kind === "placing" && mode.itemId === item.id && "ring-2 ring-primary"
              )}
            >
              <Badge variant="outline" className={tierStyle(item.tier).className}>
                {item.tier}
              </Badge>
              <span className="flex-1 truncate">{item.name}</span>
              <span className="text-xs text-muted-foreground">점유 {item.spatialVolume}</span>
            </button>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function UpgradeDialog({
  spaces,
  ownedSpaceIds,
  currentSpaceId,
  gold,
  ether,
  pending,
  onUpgrade,
}: {
  spaces: HousingSpace[];
  ownedSpaceIds: string[];
  currentSpaceId: string;
  gold: number;
  ether: number;
  pending: boolean;
  onUpgrade: (spaceId: string) => void;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm">
          <ArrowUpRight /> 공간 변경
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>공간 변경 / 업그레이드</DialogTitle>
          <DialogDescription>
            보유 재화: 골드 {gold.toLocaleString()} · 에테르 {ether.toLocaleString()}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {spaces.map((space) => {
            const owned = ownedSpaceIds.includes(space.space_id);
            const current = space.space_id === currentSpaceId;
            const price = space.economics.purchase_price;
            return (
              <div key={space.space_id} className="flex items-center gap-3 rounded-md border p-3">
                <div className="flex-1">
                  <p className="font-medium">
                    {space.name}
                    {current && (
                      <Badge className="ml-2" variant="secondary">
                        현재
                      </Badge>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    용량 {space.capacity.total_slots} · 그리드{" "}
                    {space.visual_info?.grid_size.x}×{space.visual_info?.grid_size.y} ·{" "}
                    {owned ? "보유 중" : `골드 ${price.gold.toLocaleString()} + 에테르 ${price.ether ?? 0}`}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={owned ? "outline" : "default"}
                  disabled={pending || current}
                  onClick={() => onUpgrade(space.space_id)}
                >
                  {owned ? "이동" : "구매"}
                </Button>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
