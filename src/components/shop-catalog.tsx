"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Coins, Gem, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CatalogObject } from "@/lib/metadata";
import { buyObject } from "@/app/actions";

const TIER_ORDER = ["all", "S", "A", "B", "C", "D", "F"];

const TIER_BADGES: Record<string, string> = {
  S: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40",
  A: "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/40",
  B: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/40",
  C: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40",
  D: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/40",
  F: "bg-stone-500/15 text-stone-600 dark:text-stone-400 border-stone-500/40",
};

export function ShopCatalog({
  catalog,
  gold,
  ether,
}: {
  catalog: CatalogObject[];
  gold: number;
  ether: number;
}) {
  const [tier, setTier] = useState("all");
  const [affordableOnly, setAffordableOnly] = useState(false);
  const [sortKey, setSortKey] = useState<"gold-asc" | "gold-desc" | "ether-asc" | "ether-desc">("gold-asc");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const tiers = useMemo(
    () => TIER_ORDER.filter((t) => t === "all" || catalog.some((o) => o.tier === t)),
    [catalog]
  );

  const filtered = useMemo(() => {
    let result = tier === "all" ? catalog : catalog.filter((o) => o.tier === tier);

    if (affordableOnly) {
      result = result.filter((o) => {
        const p = o.metadata.price;
        return gold >= p.gold && ether >= (p.ether ?? 0);
      });
    }

    return [...result].sort((a, b) => {
      const pa = a.metadata.price;
      const pb = b.metadata.price;
      const ga = pa.gold, gb = pb.gold;
      const ea = pa.ether ?? 0, eb = pb.ether ?? 0;

      switch (sortKey) {
        case "gold-asc":
          return ga !== gb ? ga - gb : ea - eb;
        case "gold-desc":
          return ga !== gb ? gb - ga : eb - ea;
        case "ether-asc":
          return ea !== eb ? ea - eb : ga - gb;
        case "ether-desc":
          return ea !== eb ? eb - ea : gb - ga;
      }
    });
  }, [catalog, tier, affordableOnly, sortKey, gold, ether]);

  const buy = (objectId: string) =>
    startTransition(async () => {
      const result = await buyObject(objectId);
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
    });

  return (
    <div className="grid gap-4">
      <Tabs value={tier} onValueChange={setTier}>
        <TabsList>
          {tiers.map((t) => (
            <TabsTrigger key={t} value={t}>
              {t === "all" ? "전체" : `${t}급`}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox
            checked={affordableOnly}
            onCheckedChange={(checked) => setAffordableOnly(checked === true)}
          />
          구매 가능한 것만 보기
        </label>

        <Select value={sortKey} onValueChange={(v) => setSortKey(v as typeof sortKey)}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="gold-asc">골드 가격 낮은 순</SelectItem>
            <SelectItem value="gold-desc">골드 가격 높은 순</SelectItem>
            <SelectItem value="ether-asc">에테르 가격 낮은 순</SelectItem>
            <SelectItem value="ether-desc">에테르 가격 높은 순</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((obj) => {
          const price = obj.metadata.price;
          const etherCost = price.ether ?? 0;
          const affordable = gold >= price.gold && ether >= etherCost;
          return (
            <Card key={obj.object_id}>
              <CardContent className="grid gap-2 p-4">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={TIER_BADGES[obj.tier] ?? ""}>
                    {obj.tier}
                  </Badge>
                  <span className="truncate font-medium">{obj.name}</span>
                </div>
                <p className="min-h-10 text-sm text-muted-foreground">
                  {obj.metadata.description ?? ""} (점유 {obj.metadata.spatial_volume})
                </p>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm tabular-nums">
                    <span className="flex items-center gap-1">
                      <Coins className="size-3.5 text-amber-500" />
                      {price.gold.toLocaleString()}
                    </span>
                    {etherCost > 0 && (
                      <span className="flex items-center gap-1">
                        <Gem className="size-3.5 text-sky-500" />
                        {etherCost.toLocaleString()}
                      </span>
                    )}
                  </span>
                  <Button
                    size="sm"
                    disabled={pending || !affordable}
                    onClick={() => buy(obj.object_id)}
                  >
                    <ShoppingCart /> 구매
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">해당 등급의 오브젝트가 없습니다.</p>
      )}
    </div>
  );
}
