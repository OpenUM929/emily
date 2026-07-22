import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCatalog, getCatalogCategories } from "@/lib/metadata";
import { getGameState } from "@/lib/game/state";
import { ShopCatalog } from "@/components/shop-catalog";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CATEGORY_LABELS: Record<string, string> = {
  furniture: "가구",
  accessory: "액세서리",
  appliance: "가전",
  lighting: "조명",
  kitchenware: "주방",
  sanitation: "위생",
};

export default async function ShopPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const categories = getCatalogCategories();
  if (!categories.includes(category)) notFound();

  const [catalog, state] = [getCatalog(category), await getGameState()];

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle>상점</CardTitle>
          <CardDescription>
            보유 재화: 골드 {state.user.gold.toLocaleString()} · 에테르{" "}
            {state.user.ether.toLocaleString()}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <Link
              key={cat}
              href={`/shop/${cat}`}
              className={cn(
                "rounded-md border px-3 py-1.5 text-sm transition-colors",
                cat === category
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-accent"
              )}
            >
              {CATEGORY_LABELS[cat] ?? cat}
            </Link>
          ))}
        </CardContent>
      </Card>

      <ShopCatalog
        catalog={catalog}
        gold={state.user.gold}
        ether={state.user.ether}
      />
    </div>
  );
}
