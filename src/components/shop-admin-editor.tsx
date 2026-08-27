"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Save, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadMetadataJson, saveMetadataJson } from "@/app/actions";
import { SHOP_TIERS, type AdventureMetadataFile, type ShopConfig } from "@/lib/game/adventure-defs";

interface ObjectEntry {
  object_id: string;
  name: string;
  tier: string;
  metadata: { category: string; level?: number; region?: string; description?: string };
}
interface ObjectMetadataFile {
  categories: Record<string, { objects: ObjectEntry[] }>;
}

function ShopItemPicker({
  allObjects,
  categories,
  selectedIds,
  onToggle,
  onClear,
  onSelectFiltered,
}: {
  allObjects: ObjectEntry[];
  categories: string[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
  onSelectFiltered: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [filterCat, setFilterCat] = useState<string>("all");
  const [filterTier, setFilterTier] = useState<string>("all");
  const [filterRegion, setFilterRegion] = useState<string>("all");
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);

  const regions = useMemo(() => {
    const s = new Set<string>();
    allObjects.forEach((o) => o.metadata.region && s.add(o.metadata.region));
    return Array.from(s).sort();
  }, [allObjects]);

  const filtered = useMemo(() => {
    return allObjects.filter((o) => {
      if (q && !(`${o.object_id} ${o.name} ${o.metadata.category} ${o.metadata.region ?? ""}`.toLowerCase().includes(q.toLowerCase()))) return false;
      if (filterCat !== "all" && o.metadata.category !== filterCat) return false;
      if (filterTier !== "all" && o.tier !== filterTier) return false;
      if (filterRegion !== "all" && (o.metadata.region ?? "") !== filterRegion) return false;
      if (showSelectedOnly && !selectedIds.includes(o.object_id)) return false;
      return true;
    });
  }, [allObjects, q, filterCat, filterTier, filterRegion, showSelectedOnly, selectedIds]);

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium">개별 상품 (빈칸=전체, 있으면 교집합) — {selectedIds.length}개 선택 / 필터 {filtered.length}개</label>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => onSelectFiltered(filtered.map((o) => o.object_id))} disabled={filtered.length === 0}>
            필터 전체 선택
          </Button>
          {selectedIds.length > 0 && (
            <Button variant="ghost" size="sm" onClick={onClear}>
              전체 해제
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-2 rounded-md border p-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Input placeholder="검색 (이름/ID)" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
            <option value="all">전체 카테고리</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select value={filterTier} onChange={(e) => setFilterTier(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
            <option value="all">전체 등급</option>
            {SHOP_TIERS.map((t) => (
              <option key={t} value={t}>
                {t}급
              </option>
            ))}
          </select>
          <select value={filterRegion} onChange={(e) => setFilterRegion(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
            <option value="all">전체 지역</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-1.5 text-xs">
          <Checkbox checked={showSelectedOnly} onCheckedChange={(v) => setShowSelectedOnly(v === true)} />
          선택된 것만 보기
        </label>
        <div className="max-h-64 overflow-auto rounded-md border">
          <div className="grid gap-0">
            {filtered.map((o) => (
              <label key={o.object_id} className="flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 text-sm hover:bg-accent last:border-0">
                <Checkbox checked={selectedIds.includes(o.object_id)} onCheckedChange={() => onToggle(o.object_id)} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{o.name}</span> <span className="text-xs text-muted-foreground">{o.object_id}</span>
                </span>
                <Badge variant="outline" className="shrink-0 text-xs">
                  {o.tier}
                </Badge>
                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                  Lv{o.metadata.level ?? 1} {o.metadata.category} {o.metadata.region ? `· ${o.metadata.region}` : ""}
                </span>
              </label>
            ))}
            {filtered.length === 0 && <p className="p-3 text-center text-xs text-muted-foreground">조건에 맞는 상품이 없습니다.</p>}
          </div>
        </div>
      </div>
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selectedIds.map((id) => (
            <Badge key={id} variant="secondary" className="cursor-pointer" onClick={() => onToggle(id)}>
              {id} ✕
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

export function ShopAdminEditor() {
  const [file, setFile] = useState<AdventureMetadataFile>({ maps: [] });
  const [objects, setObjects] = useState<ObjectMetadataFile>({ categories: {} });
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [advRes, objRes] = await Promise.all([loadMetadataJson("adventure"), loadMetadataJson("object")]);
    if (advRes.ok && advRes.data) setFile(JSON.parse(advRes.data) as AdventureMetadataFile);
    else if (advRes.message) toast.error(advRes.message);
    if (objRes.ok && objRes.data) setObjects(JSON.parse(objRes.data) as ObjectMetadataFile);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const allObjects = useMemo(() => Object.values(objects.categories).flatMap((c) => c.objects), [objects]);
  const categories = useMemo(() => Object.keys(objects.categories), [objects]);

  const shops = useMemo(() => {
    const list: { mapId: string; mapName: string; locIdx: number; locId: string; locName: string; shop: ShopConfig }[] = [];
    file.maps.forEach((m) => {
      m.locations.forEach((loc, idx) => {
        if (loc.shop?.enabled) list.push({ mapId: m.id, mapName: m.name, locIdx: idx, locId: loc.id, locName: loc.name, shop: loc.shop });
      });
    });
    return list;
  }, [file]);

  const nonShopLocations = useMemo(() => {
    return file.maps.flatMap((m) =>
      m.locations
        .filter((l) => !l.shop?.enabled)
        .map((l) => ({ mapId: m.id, mapName: m.name, locId: l.id, locName: l.name }))
    );
  }, [file]);

  const updateShop = (mapId: string, locId: string, patch: Partial<ShopConfig>) => {
    setFile((prev) => ({
      ...prev,
      maps: prev.maps.map((m) =>
        m.id !== mapId ? m : { ...m, locations: m.locations.map((l) => (l.id !== locId ? l : { ...l, shop: { ...(l.shop ?? { enabled: true }), ...patch } })) }
      ),
    }));
  };

  const updateLevelRange = (mapId: string, locId: string, field: "min" | "max", value: string) => {
    const cur = file.maps.find((m) => m.id === mapId)?.locations.find((l) => l.id === locId)?.shop?.levelRange ?? {};
    const num = value.trim() === "" ? undefined : Number(value);
    const next: ShopConfig["levelRange"] = { ...cur };
    if (num === undefined || Number.isNaN(num)) delete next[field];
    else next[field] = num;
    if (next.min === undefined && next.max === undefined) updateShop(mapId, locId, { levelRange: undefined });
    else updateShop(mapId, locId, { levelRange: next });
  };

  const toggleRegion = (mapId: string, locId: string, region: string) => {
    const cur = file.maps.find((m) => m.id === mapId)?.locations.find((l) => l.id === locId)?.shop?.allowedRegions ?? [];
    const next = cur.includes(region) ? cur.filter((r) => r !== region) : [...cur, region];
    updateShop(mapId, locId, { allowedRegions: next });
  };

  const enableShop = (mapId: string, locId: string) => {
    updateShop(mapId, locId, { enabled: true, allowedCategories: [], allowedTiers: [], itemIds: [] });
  };

  const disableShop = (mapId: string, locId: string) => {
    setFile((prev) => ({
      ...prev,
      maps: prev.maps.map((m) =>
        m.id !== mapId ? m : { ...m, locations: m.locations.map((l) => (l.id !== locId ? l : { ...l, shop: undefined })) }
      ),
    }));
  };

  const toggleCategory = (mapId: string, locId: string, cat: string) => {
    const cur = file.maps.find((m) => m.id === mapId)?.locations.find((l) => l.id === locId)?.shop?.allowedCategories ?? [];
    const next = cur.includes(cat) ? cur.filter((c) => c !== cat) : [...cur, cat];
    updateShop(mapId, locId, { allowedCategories: next });
  };

  const toggleTier = (mapId: string, locId: string, tier: string) => {
    const cur = file.maps.find((m) => m.id === mapId)?.locations.find((l) => l.id === locId)?.shop?.allowedTiers ?? [];
    const next = cur.includes(tier) ? cur.filter((t) => t !== tier) : [...cur, tier];
    updateShop(mapId, locId, { allowedTiers: next });
  };

  const toggleItem = (mapId: string, locId: string, objectId: string) => {
    const cur = file.maps.find((m) => m.id === mapId)?.locations.find((l) => l.id === locId)?.shop?.itemIds ?? [];
    const next = cur.includes(objectId) ? cur.filter((id) => id !== objectId) : [...cur, objectId];
    updateShop(mapId, locId, { itemIds: next });
  };

  const allRegions = useMemo(() => {
    const s = new Set<string>();
    allObjects.forEach((o) => {
      if (o.metadata.region) s.add(o.metadata.region);
    });
    return Array.from(s).sort();
  }, [allObjects]);

  const previewCount = (shop: ShopConfig) => {
    let filtered = allObjects;
    if (shop.allowedCategories && shop.allowedCategories.length > 0) {
      const set = new Set(shop.allowedCategories);
      filtered = filtered.filter((o) => set.has(o.metadata.category));
    }
    if (shop.allowedTiers && shop.allowedTiers.length > 0) {
      const set = new Set(shop.allowedTiers);
      filtered = filtered.filter((o) => set.has(o.tier));
    }
    if (shop.levelRange && (shop.levelRange.min !== undefined || shop.levelRange.max !== undefined)) {
      const min = shop.levelRange.min ?? -Infinity;
      const max = shop.levelRange.max ?? Infinity;
      filtered = filtered.filter((o) => {
        const lv = o.metadata.level ?? 1;
        return lv >= min && lv <= max;
      });
    }
    if (shop.allowedRegions && shop.allowedRegions.length > 0) {
      const set = new Set(shop.allowedRegions);
      filtered = filtered.filter((o) => o.metadata.region && set.has(o.metadata.region));
    }
    if (shop.itemIds && shop.itemIds.length > 0) {
      const set = new Set(shop.itemIds);
      filtered = filtered.filter((o) => set.has(o.object_id));
    }
    return filtered.length;
  };

  const save = () => {
    startTransition(async () => {
      const res = await saveMetadataJson("adventure", JSON.stringify(file, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  const [newShopMapId, setNewShopMapId] = useState<string>("");
  const [newShopId, setNewShopId] = useState("");
  const [newShopName, setNewShopName] = useState("");
  const [newShopRegion, setNewShopRegion] = useState("village");
  const [newShopConnect, setNewShopConnect] = useState("village_square");

  useEffect(() => {
    if (!newShopMapId && file.maps.length > 0) setNewShopMapId(file.maps[0].id);
  }, [file.maps, newShopMapId]);
  useEffect(() => {
    if (!newShopConnect && file.maps.length > 0) {
      const firstLoc = file.maps[0].locations[0]?.id ?? "";
      setNewShopConnect(firstLoc);
    }
  }, [file.maps, newShopConnect]);

  const createNewShop = () => {
    const id = newShopId.trim();
    if (!id) return toast.error("상점 지역 ID를 입력하세요.");
    if (!/^[A-Za-z0-9_]+$/.test(id)) return toast.error("ID는 영문/숫자/밑줄만 가능합니다.");
    const mapId = newShopMapId || file.maps[0]?.id;
    if (!mapId) return toast.error("맵이 없습니다.");
    const exists = file.maps.find((m) => m.id === mapId)?.locations.some((l) => l.id === id);
    if (exists) return toast.error("이미 존재하는 지역 ID입니다.");
    const name = newShopName.trim() || id;
    const region = newShopRegion.trim() || "village";
    const connectId = newShopConnect.trim();
    setFile((prev) => ({
      ...prev,
      maps: prev.maps.map((m) => {
        if (m.id !== mapId) return m;
        const newLoc = {
          id,
          name,
          description: `${name} — 새로 만든 상점 지역`,
          region,
          connections: connectId ? [connectId] : [],
          shop: { enabled: true, name, allowedCategories: [], allowedTiers: [], itemIds: [] },
        };
        const updated = m.locations.map((l) => (l.id === connectId ? { ...l, connections: Array.from(new Set([...(l.connections ?? []), id])) } : l));
        return { ...m, locations: [...updated, newLoc] };
      }),
    }));
    setNewShopId("");
    setNewShopName("");
    toast.success(`${name} 상점을 만들었습니다. 저장 버튼을 눌러 반영하세요.`);
  };

  if (loading) return <p className="text-sm text-muted-foreground">로딩 중...</p>;

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Store className="size-5" /> 상점 관리
          </h2>
          <p className="text-sm text-muted-foreground">지도(어드벤처 메타데이터)에서 상점 지역을 관리합니다. 데이터는 /admin/adventure 와 공유됩니다.</p>
        </div>
        <Button onClick={save} disabled={pending}>
          <Save /> 저장
        </Button>
      </div>

      {shops.length === 0 && <p className="text-sm text-muted-foreground">활성 상점이 없습니다. 아래에서 지역을 상점으로 활성화하세요.</p>}

      {shops.map(({ mapId, mapName, locId, locName, shop }) => (
        <Card key={`${mapId}:${locId}`}>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span>
                {shop.name || locName} <span className="text-xs font-normal text-muted-foreground">({mapName} · {locId})</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => disableShop(mapId, locId)}>
                상점 해제
              </Button>
            </CardTitle>
            <CardDescription>판매 조건: 카테고리·등급·개별상품 교집합. 미리보기 {previewCount(shop)}개</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-1">
              <label className="text-xs font-medium">상점 이름</label>
              <Input value={shop.name ?? ""} onChange={(e) => updateShop(mapId, locId, { name: e.target.value })} placeholder="가구상점" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs font-medium">판매 카테고리 (빈칸=전체)</label>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {categories.map((cat) => (
                  <label key={cat} className="flex items-center gap-1.5 text-sm">
                    <Checkbox checked={(shop.allowedCategories ?? []).includes(cat)} onCheckedChange={() => toggleCategory(mapId, locId, cat)} />
                    {cat}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-1">
              <label className="text-xs font-medium">판매 등급 (빈칸=전체)</label>
              <div className="flex flex-wrap gap-1.5">
                {SHOP_TIERS.map((tier) => (
                  <label key={tier} className="flex items-center gap-1.5 text-sm">
                    <Checkbox checked={(shop.allowedTiers ?? []).includes(tier)} onCheckedChange={() => toggleTier(mapId, locId, tier)} />
                    {tier}급
                  </label>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1">
                <label className="text-xs font-medium">Lv 최소 (빈칸=제한 없음)</label>
                <Input
                  type="number"
                  min={1}
                  placeholder="1"
                  value={shop.levelRange?.min ?? ""}
                  onChange={(e) => updateLevelRange(mapId, locId, "min", e.target.value)}
                />
              </div>
              <div className="grid gap-1">
                <label className="text-xs font-medium">Lv 최대</label>
                <Input
                  type="number"
                  min={1}
                  placeholder="99"
                  value={shop.levelRange?.max ?? ""}
                  onChange={(e) => updateLevelRange(mapId, locId, "max", e.target.value)}
                />
              </div>
            </div>
            {allRegions.length > 0 && (
              <div className="grid gap-1">
                <label className="text-xs font-medium">판매 지역 (빈칸=전체, 아이템 region 기반)</label>
                <div className="flex flex-wrap gap-1.5">
                  {allRegions.map((r) => (
                    <label key={r} className="flex items-center gap-1.5 text-sm">
                      <Checkbox checked={(shop.allowedRegions ?? []).includes(r)} onCheckedChange={() => toggleRegion(mapId, locId, r)} />
                      {r}
                    </label>
                  ))}
                </div>
              </div>
            )}
            <ShopItemPicker
              allObjects={allObjects}
              categories={categories}
              selectedIds={shop.itemIds ?? []}
              onToggle={(id) => toggleItem(mapId, locId, id)}
              onClear={() => updateShop(mapId, locId, { itemIds: [] })}
              onSelectFiltered={(ids) => {
                const cur = new Set(shop.itemIds ?? []);
                ids.forEach((id) => cur.add(id));
                updateShop(mapId, locId, { itemIds: Array.from(cur) });
              }}
            />
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">새 상점 만들기 — 예: 에밀리 마을 가구상점</CardTitle>
          <CardDescription>새 지역을 만들고 동시에 상점으로 활성화합니다. ID는 영문/숫자/밑줄, 연결 지역은 이동 경로에 추가됩니다.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="grid gap-1">
              <label className="text-xs font-medium">맵</label>
              <select value={newShopMapId} onChange={(e) => setNewShopMapId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {file.maps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1">
              <label className="text-xs font-medium">상점 지역 ID</label>
              <Input value={newShopId} onChange={(e) => setNewShopId(e.target.value)} placeholder="emily_village_furniture_shop" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs font-medium">이름</label>
              <Input value={newShopName} onChange={(e) => setNewShopName(e.target.value)} placeholder="에밀리 마을 가구상점" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs font-medium">지역 분류(region)</label>
              <Input value={newShopRegion} onChange={(e) => setNewShopRegion(e.target.value)} placeholder="village" />
            </div>
          </div>
          <div className="grid gap-1">
            <label className="text-xs font-medium">연결할 기존 지역</label>
            <select value={newShopConnect} onChange={(e) => setNewShopConnect(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
              <option value="">연결 없음</option>
              {file.maps
                .find((m) => m.id === newShopMapId)
                ?.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.id})
                  </option>
                ))}
            </select>
          </div>
          <Button onClick={createNewShop}>상점 지역 생성 (저장 필요)</Button>
        </CardContent>
      </Card>

      {nonShopLocations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">기존 지역을 상점으로 전환</CardTitle>
            <CardDescription>상점이 아닌 지역을 선택해 상점으로 활성화합니다.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            <div className="grid gap-1.5 sm:grid-cols-2">
              {nonShopLocations.map((l) => (
                <div key={`${l.mapId}:${l.locId}`} className="flex items-center justify-between rounded-md border px-3 py-2">
                  <span className="truncate text-sm">
                    {l.locName || l.locId} <span className="text-xs text-muted-foreground">({l.mapName})</span>
                  </span>
                  <Button size="sm" variant="outline" onClick={() => enableShop(l.mapId, l.locId)}>
                    활성화
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
