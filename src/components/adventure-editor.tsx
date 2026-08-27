"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Map as MapIcon, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { loadMetadataJson, saveMetadataJson } from "@/app/actions";
import { AdventureMapFlowchart } from "@/components/adventure-map-flowchart";
import {
  GROUND_ACTIONS,
  SHOP_TIERS,
  type AdventureMapDef,
  type AdventureMetadataFile,
  type BestiaryEntry,
  type GroundActionDef,
  type GroundActionType,
  type GroundDef,
  type GroundDropEntry,
  type GroundProgressConfig,
  type LocationDef,
  type ShopConfig,
  type UnlockCondition,
  type UnlockType,
} from "@/lib/game/adventure-defs";
import { cn } from "@/lib/utils";

const UNLOCK_TYPES: { value: UnlockType; label: string }[] = [
  { value: "understanding", label: "이해도 (지역)" },
  { value: "key_item", label: "열쇠 아이템 보유" },
  { value: "quest_complete", label: "퀘스트 완료" },
  { value: "affection", label: "에밀리 호감도" },
  { value: "level", label: "에밀리 레벨" },
  { value: "weekday", label: "게임 내 요일 한정" },
];

/** unlock 조건의 사용자 안내 문구 미리보기 */
function unlockPreview(c: UnlockCondition): string {
  switch (c.type) {
    case "understanding":
      return `${c.ref ?? "?"} 이해도 ${typeof c.value === "number" ? c.value : 100}%`;
    case "key_item":
      return `아이템 ${c.ref ?? "?"} 보유`;
    case "quest_complete":
      return `퀘스트 ${c.ref ?? "?"} 완료`;
    case "affection":
      return `호감도 ${typeof c.value === "number" ? c.value : 0}`;
    case "level":
      return `레벨 ${typeof c.value === "number" ? c.value : 1}`;
    case "weekday":
      return `요일 ${(Array.isArray(c.value) ? c.value : []).join("/") || "-"}`;
    default:
      return "";
  }
}

interface ObjectEntry {
  object_id: string;
  name: string;
  tier: string;
}
interface ObjectMetadataFile {
  categories: Record<string, { objects: ObjectEntry[] }>;
}
interface MonsterRefFile {
  monsters: { id: string; name: string; tier: string }[];
}
interface SkillRefFile {
  skills: { skill_id: string; name: string; type: string }[];
}

const ACTION_LABELS: Record<GroundActionType, string> = {
  collect: "채집",
  hunt: "사냥",
  explore: "탐험",
};

const EMILY_STAT_KEYS = [
  "energy",
  "affection",
  "knowledge",
  "wisdom",
  "strength",
  "ether_sensitivity",
  "self_control",
] as const;
const EMILY_STAT_LABELS: Record<string, string> = {
  energy: "체력",
  affection: "애정",
  knowledge: "지식",
  wisdom: "지혜",
  strength: "근력",
  ether_sensitivity: "에테르 감응",
  self_control: "자제력",
};

function emptyGround(): GroundDef {
  return {
    actions: {},
    understanding_gain: { min: 1, max: 3 },
    bestiary: { unlock_threshold: 0, entries: [] },
  };
}

function emptyLocation(): LocationDef {
  return { id: "", name: "", description: "", region: "village", connections: [] };
}

function emptyProgress(): GroundProgressConfig {
  return {
    base_seconds_per_turn: 10,
    stat_weights: {},
    level_weight: 0,
    skill_ids: [],
    skill_bonus: 0,
  };
}

export function AdventureEditor() {
  const [file, setFile] = useState<AdventureMetadataFile>({ maps: [] });
  const [selectedMapIdx, setSelectedMapIdx] = useState(0);
  const [objects, setObjects] = useState<ObjectMetadataFile>({ categories: {} });
  const [monsters, setMonsters] = useState<MonsterRefFile>({ monsters: [] });
  const [skills, setSkills] = useState<SkillRefFile>({ skills: [] });
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();

  /** 활동 시간 미리보기용 에밀리 샘플 스탯 (getEmilyState 기본값: adventure.ts:200-207) */
  const [sampleEmily, setSampleEmily] = useState<Record<string, number>>({
    energy: 85,
    affection: 75,
    knowledge: 45,
    wisdom: 72,
    strength: 20,
    ether_sensitivity: 65,
    self_control: 85,
    level: 1,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [advRes, objRes, monRes, skRes] = await Promise.all([
      loadMetadataJson("adventure"),
      loadMetadataJson("object"),
      loadMetadataJson("monster"),
      loadMetadataJson("skill"),
    ]);
    if (advRes.ok && advRes.data) {
      const parsed = JSON.parse(advRes.data) as AdventureMetadataFile;
      setFile(parsed);
      setSelectedMapIdx(0);
      setSelectedIdx(parsed.maps[0]?.locations.length ? 0 : -1);
    } else if (advRes.message) toast.error(advRes.message);
    if (objRes.ok && objRes.data) setObjects(JSON.parse(objRes.data) as ObjectMetadataFile);
    if (monRes.ok && monRes.data) setMonsters(JSON.parse(monRes.data) as MonsterRefFile);
    if (skRes.ok && skRes.data) setSkills(JSON.parse(skRes.data) as SkillRefFile);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const currentMap = file.maps[selectedMapIdx];
  const currentLocations = currentMap?.locations ?? [];
  const selected = selectedIdx >= 0 ? currentLocations[selectedIdx] : undefined;

  /** 진행률 설정 기준 미리보기 계산 (게임 adventure-view.tsx secondsPerTurn과 동일 공식) */
  const timePreview = useMemo(() => {
    const p = selected?.ground?.progress;
    if (!p) return null;
    const statContribs = Object.entries(p.stat_weights ?? {}).map(([key, w]) => {
      const val = (sampleEmily[key] ?? 0) / 100;
      return { key, w, pct: w * val };
    });
    const statPct = statContribs.reduce((sum, c) => sum + c.pct, 0);
    const levelPct = (p.level_weight ?? 0) * (sampleEmily.level ?? 1);
    const skillPct = 0;
    const multiplier = Math.min(1, Math.max(0.2, 1 - statPct - levelPct - skillPct));
    const perTurn = p.base_seconds_per_turn * multiplier;
    return { statContribs, statPct, levelPct, skillPct, multiplier, perTurn };
  }, [selected?.ground?.progress, sampleEmily]);

  const allObjects = useMemo(
    () => Object.values(objects.categories).flatMap((c) => c.objects),
    [objects]
  );

  const updateSelected = (patch: Partial<LocationDef>) => {
    setFile((prev) => {
      const map = prev.maps[selectedMapIdx];
      const old = map.locations[selectedIdx];
      const newId = patch.id;
      let locations = map.locations.map((l, i) =>
        i === selectedIdx ? { ...l, ...patch } : l
      );
      if (old && typeof newId === "string" && newId && newId !== old.id) {
        locations = locations.map((l, i) => {
          if (i === selectedIdx) return l;
          const conn =
            (l.connections ?? []).includes(old.id)
              ? {
                  ...l,
                  connections: (l.connections ?? []).map((c) =>
                    c === old.id ? newId : c
                  ),
                }
              : l;
          if (conn.ground?.hidden_dungeon === old.id) {
            return { ...conn, ground: { ...conn.ground, hidden_dungeon: newId } };
          }
          return conn;
        });
      }
      return {
        ...prev,
        maps: prev.maps.map((m, i) => (i === selectedMapIdx ? { ...m, locations } : m)),
      };
    });
  };

  const updateGround = (patch: Partial<GroundDef>) => {
    setFile((prev) => ({
      ...prev,
      maps: prev.maps.map((m, i) =>
        i === selectedMapIdx
          ? {
              ...m,
              locations: m.locations.map((l, j) =>
                j === selectedIdx
                  ? {
                      ...l,
                      ground: l.ground
                        ? { ...l.ground, ...patch }
                        : { ...emptyGround(), ...patch },
                    }
                  : l
              ),
            }
          : m
      ),
    }));
  };

  const updateAction = (action: GroundActionType, patch: Partial<GroundActionDef>) => {
    const current = selected?.ground?.actions[action] ?? {};
    updateGround({ actions: { ...selected?.ground?.actions, [action]: { ...current, ...patch } } });
  };

  const removeAction = (action: GroundActionType) => {
    const actions = { ...(selected?.ground?.actions ?? {}) };
    delete actions[action];
    updateGround({ actions });
  };

  const updateDrop = (action: GroundActionType, idx: number, patch: Partial<GroundDropEntry>) => {
    const table = [...(selected?.ground?.actions[action]?.drop_table ?? [])];
    table[idx] = { ...table[idx], ...patch };
    updateAction(action, { drop_table: table });
  };

  const addDrop = (action: GroundActionType) => {
    const table = [...(selected?.ground?.actions[action]?.drop_table ?? [])];
    table.push({ item: "", weight: 1, min: 1, max: 1 });
    updateAction(action, { drop_table: table });
  };

  const removeDrop = (action: GroundActionType, idx: number) => {
    const table = [...(selected?.ground?.actions[action]?.drop_table ?? [])];
    table.splice(idx, 1);
    updateAction(action, { drop_table: table });
  };

  const updateBestiary = (idx: number, patch: Partial<BestiaryEntry>) => {
    const entries = [...(selected?.ground?.bestiary.entries ?? [])];
    entries[idx] = { ...entries[idx], ...patch };
    updateGround({ bestiary: { ...selected!.ground!.bestiary, entries } });
  };

  const addBestiary = () => {
    const entries = [...(selected?.ground?.bestiary.entries ?? [])];
    entries.push({ id: "", type: "monster", ref: "", reveal: 0, name: "" });
    updateGround({ bestiary: { ...selected!.ground!.bestiary, entries } });
  };

  const removeBestiary = (idx: number) => {
    const entries = [...(selected?.ground?.bestiary.entries ?? [])];
    entries.splice(idx, 1);
    updateGround({ bestiary: { ...selected!.ground!.bestiary, entries } });
  };

  const updateProgress = (patch: Partial<GroundProgressConfig>) => {
    const progress = { ...(selected?.ground?.progress ?? emptyProgress()), ...patch };
    updateGround({ progress });
  };

  const updateShop = (patch: Partial<ShopConfig>) => {
    const cur = selected?.shop ?? { enabled: true };
    updateSelected({ shop: { ...cur, ...patch } });
  };

  const toggleShopCategory = (cat: string) => {
    const cur = selected?.shop?.allowedCategories ?? [];
    const next = cur.includes(cat) ? cur.filter((c) => c !== cat) : [...cur, cat];
    updateShop({ allowedCategories: next });
  };

  const toggleShopTier = (tier: string) => {
    const cur = selected?.shop?.allowedTiers ?? [];
    const next = cur.includes(tier) ? cur.filter((t) => t !== tier) : [...cur, tier];
    updateShop({ allowedTiers: next });
  };

  const toggleShopItem = (objectId: string) => {
    const cur = selected?.shop?.itemIds ?? [];
    const next = cur.includes(objectId) ? cur.filter((id) => id !== objectId) : [...cur, objectId];
    updateShop({ itemIds: next });
  };

  const updateShopLevelRange = (field: "min" | "max", value: string) => {
    const cur = selected?.shop?.levelRange ?? {};
    const num = value.trim() === "" ? undefined : Number(value);
    const next: ShopConfig["levelRange"] = { ...cur };
    if (num === undefined || Number.isNaN(num)) delete next[field];
    else next[field] = num;
    if (next.min === undefined && next.max === undefined) updateShop({ levelRange: undefined });
    else updateShop({ levelRange: next });
  };

  const toggleShopRegion = (region: string) => {
    const cur = selected?.shop?.allowedRegions ?? [];
    const next = cur.includes(region) ? cur.filter((r) => r !== region) : [...cur, region];
    updateShop({ allowedRegions: next });
  };

  const allShopRegions = useMemo(() => {
    const s = new Set<string>();
    allObjects.forEach((o) => {
      const r = (o as unknown as { metadata?: { region?: string } }).metadata?.region;
      if (r) s.add(r);
    });
    return Array.from(s).sort();
  }, [allObjects]);

  const [shopSearch, setShopSearch] = useState("");
  const [shopFilterCat, setShopFilterCat] = useState("all");
  const [shopFilterTier, setShopFilterTier] = useState("all");
  const [shopFilterRegion, setShopFilterRegion] = useState("all");
  const [shopShowSelectedOnly, setShopShowSelectedOnly] = useState(false);

  const shopFilteredObjects = useMemo(() => {
    return allObjects.filter((o) => {
      const meta = o as unknown as { metadata?: { category?: string; region?: string } };
      if (shopSearch && !(`${o.object_id} ${o.name} ${meta.metadata?.category ?? ""} ${meta.metadata?.region ?? ""}`.toLowerCase().includes(shopSearch.toLowerCase()))) return false;
      if (shopFilterCat !== "all" && meta.metadata?.category !== shopFilterCat) return false;
      if (shopFilterTier !== "all" && o.tier !== shopFilterTier) return false;
      if (shopFilterRegion !== "all" && (meta.metadata?.region ?? "") !== shopFilterRegion) return false;
      if (shopShowSelectedOnly && !(selected?.shop?.itemIds ?? []).includes(o.object_id)) return false;
      return true;
    });
  }, [allObjects, shopSearch, shopFilterCat, shopFilterTier, shopFilterRegion, shopShowSelectedOnly, selected?.shop?.itemIds]);

  const shopPreviewCount = useMemo(() => {
    if (!selected?.shop?.enabled) return null;
    const shop = selected.shop;
    let filtered = allObjects;
    if (shop.allowedCategories && shop.allowedCategories.length > 0) {
      const set = new Set(shop.allowedCategories);
      filtered = filtered.filter((o) => {
        const cat = (o as unknown as { metadata?: { category?: string } }).metadata?.category ?? "";
        return set.has(cat);
      });
    }
    if (shop.allowedTiers && shop.allowedTiers.length > 0) {
      const set = new Set(shop.allowedTiers);
      filtered = filtered.filter((o) => set.has(o.tier));
    }
    if (shop.levelRange && (shop.levelRange.min !== undefined || shop.levelRange.max !== undefined)) {
      const min = shop.levelRange.min ?? -Infinity;
      const max = shop.levelRange.max ?? Infinity;
      filtered = filtered.filter((o) => {
        const lv = (o as unknown as { metadata?: { level?: number } }).metadata?.level ?? 1;
        return lv >= min && lv <= max;
      });
    }
    if (shop.allowedRegions && shop.allowedRegions.length > 0) {
      const set = new Set(shop.allowedRegions);
      filtered = filtered.filter((o) => {
        const r = (o as unknown as { metadata?: { region?: string } }).metadata?.region;
        return r ? set.has(r) : false;
      });
    }
    if (shop.itemIds && shop.itemIds.length > 0) {
      const set = new Set(shop.itemIds);
      filtered = filtered.filter((o) => set.has(o.object_id));
    }
    return filtered.length;
  }, [selected?.shop, allObjects]);

  if (loading) {
    return <div className="p-8 text-sm text-muted-foreground">지도 데이터를 불러오는 중…</div>;
  }

  const toggleConnection = (id: string) => {
    const cur = selected?.connections ?? [];
    const next = cur.includes(id) ? cur.filter((c) => c !== id) : [...cur, id];
    updateSelected({ connections: next });
  };

  const removeConnection = (aId: string, bId: string) => {
    setFile((prev) => ({
      ...prev,
      maps: prev.maps.map((m, i) =>
        i === selectedMapIdx
          ? {
              ...m,
              locations: m.locations.map((l) =>
                l.id === aId || l.id === bId
                  ? { ...l, connections: (l.connections ?? []).filter((c) => c !== aId && c !== bId) }
                  : l
              ),
            }
          : m
      ),
    }));
  };

  const nextLocationId = (locations: LocationDef[]): string => {
    const used = new Set(locations.map((l) => l.id));
    let n = 1;
    while (used.has(`new_loc_${n}`)) n++;
    return `new_loc_${n}`;
  };

  const addLocation = () => {
    const loc = emptyLocation();
    setFile((prev) => {
      setSelectedIdx(prev.maps[selectedMapIdx].locations.length);
      return {
        ...prev,
        maps: prev.maps.map((m, i) =>
          i === selectedMapIdx ? { ...m, locations: [...m.locations, loc] } : m
        ),
      };
    });
  };

  const addChildLocation = (parentIdx: number) => {
    const parent = currentLocations[parentIdx];
    if (!parent) return;
    const childId = nextLocationId(currentLocations);
    const loc: LocationDef = {
      ...emptyLocation(),
      id: childId,
      connections: [parent.id].filter(Boolean),
    };
    setFile((prev) => {
      const map = prev.maps[selectedMapIdx];
      const newIdx = map.locations.length;
      setSelectedIdx(newIdx);
      return {
        ...prev,
        maps: prev.maps.map((m, i) =>
          i === selectedMapIdx
            ? {
                ...m,
                locations: [
                  ...m.locations.map((l, j) =>
                    j === parentIdx
                      ? {
                          ...l,
                          connections: Array.from(
                            new Set([...(l.connections ?? []), childId])
                          ),
                        }
                      : l
                  ),
                  loc,
                ],
              }
            : m
        ),
      };
    });
  };

  const deleteLocation = (idx: number) => {
    setFile((prev) => {
      const map = prev.maps[selectedMapIdx];
      const next = map.locations.filter((_, i) => i !== idx);
      if (selectedIdx === idx) {
        setSelectedIdx(next.length ? Math.min(idx, next.length - 1) : -1);
      }
      return {
        ...prev,
        maps: prev.maps.map((m, i) => (i === selectedMapIdx ? { ...m, locations: next } : m)),
      };
    });
  };

  const toggleStatWeight = (key: string) => {
    const weights = { ...(selected?.ground?.progress?.stat_weights ?? {}) };
    if (key in weights) delete weights[key];
    else weights[key] = 0.05;
    updateProgress({ stat_weights: weights });
  };

  const nextMapId = (): string => {
    const used = new Set(file.maps.map((m) => m.id));
    let n = 1;
    while (used.has(`new_map_${n}`)) n++;
    return `new_map_${n}`;
  };

  const addMap = () => {
    const map: AdventureMapDef = {
      id: nextMapId(),
      name: "새 맵",
      ground_settings: {
        fatigue_max: 100,
        fatigue_regen_per_minute: 1,
        understanding_max: 100,
        max_turns: 50,
      },
      locations: [],
    };
    setFile((prev) => {
      const newIdx = prev.maps.length;
      setSelectedMapIdx(newIdx);
      setSelectedIdx(-1);
      return { ...prev, maps: [...prev.maps, map] };
    });
  };

  const renameMap = (mapIdx: number, name: string) => {
    setFile((prev) => ({
      ...prev,
      maps: prev.maps.map((m, i) => (i === mapIdx ? { ...m, name } : m)),
    }));
  };

  const deleteMap = (mapIdx: number) => {
    if (file.maps.length <= 1) return;
    setFile((prev) => {
      const next = prev.maps.filter((_, i) => i !== mapIdx);
      if (selectedMapIdx === mapIdx) {
        const newIdx = Math.min(mapIdx, next.length - 1);
        setSelectedMapIdx(newIdx);
        setSelectedIdx(next[newIdx]?.locations.length ? 0 : -1);
      }
      return { ...prev, maps: next };
    });
  };

  const save = () => {
    startTransition(async () => {
      const res = await saveMetadataJson("adventure", JSON.stringify(file, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <div className="flex h-fit min-w-0 flex-col gap-6 lg:sticky lg:top-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapIcon className="size-5" /> 맵 목록
            </CardTitle>
            <CardDescription>{file.maps.length}개의 맵</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
          <Button variant="outline" onClick={addMap}>
            <Plus /> 새 맵
          </Button>
          <div className="flex flex-col gap-1.5">
            {file.maps.map((map, mapIdx) => (
              <div
                key={map.id}
                className={cn(
                  "group flex items-center gap-1 rounded-md border px-3 py-2 transition-colors",
                  mapIdx === selectedMapIdx ? "border-primary bg-primary/10" : "hover:bg-accent"
                )}
              >
                <button
                  onClick={() => {
                    setSelectedMapIdx(mapIdx);
                    setSelectedIdx(map.locations.length ? 0 : -1);
                  }}
                  className="min-w-0 flex-1 truncate text-left text-sm font-medium"
                >
                  {map.name || "이름 없음"}
                </button>
                <Badge variant="secondary" className="shrink-0">
                  지역 {map.locations.length}
                </Badge>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${map.id} 삭제`}
                  disabled={file.maps.length <= 1}
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => deleteMap(mapIdx)}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {file.maps.length === 0 && (
              <p className="text-sm text-muted-foreground">등록된 맵이 없습니다.</p>
            )}
          </div>
          {currentMap && (
            <div className="mt-2 grid gap-2 rounded-md border p-3">
              <label className="text-sm font-medium">맵 id (영문/숫자/밑줄)</label>
              <Input
                value={currentMap.id}
                onChange={(e) =>
                  setFile((prev) => ({
                    ...prev,
                    maps: prev.maps.map((m, i) =>
                      i === selectedMapIdx ? { ...m, id: e.target.value } : m
                    ),
                  }))
                }
                placeholder="new_map_1"
              />
              <label className="text-sm font-medium">맵 이름</label>
              <Input
                value={currentMap.name}
                onChange={(e) => renameMap(selectedMapIdx, e.target.value)}
                placeholder="새 맵"
              />
            </div>
          )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapIcon className="size-5" /> 지역 목록
            </CardTitle>
            <CardDescription>{currentLocations.length}개의 지역</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Button
              variant="outline"
              onClick={() =>
                currentLocations.length === 0
                  ? addLocation()
                  : addChildLocation(selectedIdx >= 0 ? selectedIdx : 0)
              }
            >
              <Plus /> {currentLocations.length === 0 ? "시작 지점 추가" : "하위 지역 추가"}
            </Button>
            <div className="flex flex-col gap-1.5">
              {currentLocations.map((loc, idx) => (
                <div
                  key={idx}
                  className={cn(
                    "group flex items-center gap-1 rounded-md border px-3 py-2 transition-colors",
                    idx === selectedIdx ? "border-primary bg-primary/10" : "hover:bg-accent"
                  )}
                >
                  <button
                    onClick={() => setSelectedIdx(idx)}
                    className="min-w-0 flex-1 truncate text-left text-sm font-medium"
                  >
                    {loc.name || "이름 없음"}
                  </button>
                  {loc.ground && (
                    <Badge variant="secondary" className="shrink-0">
                      사냥터
                    </Badge>
                  )}
                  {loc.shop?.enabled && (
                    <Badge variant="outline" className="shrink-0 border-amber-500/40 text-amber-600">
                      상점
                    </Badge>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${loc.id} 삭제`}
                    className="opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={() => deleteLocation(idx)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
              {currentLocations.length === 0 && (
                <p className="text-sm text-muted-foreground">등록된 지역이 없습니다.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2">
              <MapIcon className="size-5" /> {currentMap ? currentMap.name : "맵 없음"} 흐름도
            </CardTitle>
            <CardDescription>
              시작 지점을 먼저 추가하고, 계층 하단의 + 버튼으로 하위 지역을 확장합니다. 노드
              클릭으로 편집 대상을 선택하고, 노드의 휴지통·엣지의 ×로 삭제할 수 있습니다.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AdventureMapFlowchart
              locations={currentLocations}
              selectedIdx={selectedIdx}
              onSelect={setSelectedIdx}
              onAddStartLocation={addLocation}
              onAddChild={addChildLocation}
              onAddLocation={() =>
                selectedIdx >= 0 ? addChildLocation(selectedIdx) : addLocation()
              }
              onDeleteLocation={deleteLocation}
              onDeleteConnection={removeConnection}
            />
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {selected ? selected.name || "이름 없음" : "지역 선택"}
            </h2>
            <Button onClick={save} disabled={pending}>
              <Save /> 지도 저장
            </Button>
          </div>

          {selected ? (
            <>
              <Card>
                <CardContent className="grid gap-4 pt-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <label className="text-sm font-medium">id (영문/숫자/밑줄)</label>
                      <Input
                        value={selected.id}
                        onChange={(e) => updateSelected({ id: e.target.value })}
                        placeholder="forest_edge"
                      />
                    </div>
                    <div className="grid gap-2">
                      <label className="text-sm font-medium">이름</label>
                      <Input
                        value={selected.name}
                        onChange={(e) => updateSelected({ name: e.target.value })}
                        placeholder="입구의 숲"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <label className="text-sm font-medium">지역 분류 (region)</label>
                      <Input
                        value={selected.region}
                        onChange={(e) => updateSelected({ region: e.target.value })}
                        placeholder="wilds"
                      />
                    </div>
                    <div className="grid gap-2">
                      <label className="text-sm font-medium">위험도 (danger — 조우 배율)</label>
                      <Input
                        type="number"
                        step={0.05}
                        min={0.1}
                        value={selected.danger ?? 1}
                        onChange={(e) =>
                          updateSelected({ danger: Math.max(0.1, Number(e.target.value) || 1) })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">설명</label>
                    <Textarea
                      value={selected.description ?? ""}
                      onChange={(e) => updateSelected({ description: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">연결 지역 (connections)</label>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {currentLocations
                        .filter((l) => l.id !== selected.id)
                        .map((l) => (
                          <label key={l.id} className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={(selected.connections ?? []).includes(l.id)}
                              onCheckedChange={() => toggleConnection(l.id)}
                            />
                            {l.name || l.id}
                          </label>
                        ))}
                    </div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">입장 해금 조건 (unlock — AND)</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updateSelected({
                            unlock: [
                              ...(selected.unlock ?? []),
                              { type: "level", value: 1 },
                            ],
                          })
                        }
                      >
                        <Plus /> 조건 추가
                      </Button>
                    </div>
                    {(selected.unlock ?? []).map((cond, ci) => (
                      <div key={ci} className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-md border p-2">
                        <div className="grid gap-1">
                          <label className="text-xs font-medium">조건 유형</label>
                          <Select
                            value={cond.type}
                            onValueChange={(v) => {
                              const unlock = [...(selected.unlock ?? [])];
                              const next: UnlockCondition =
                                v === "weekday"
                                  ? { type: "weekday", value: ["sat", "sun"] }
                                  : v === "understanding" || v === "key_item" || v === "quest_complete"
                                    ? { type: v as UnlockType, ref: "" }
                                    : { type: v as UnlockType, value: 1 };
                              unlock[ci] = next;
                              updateSelected({ unlock });
                            }}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {UNLOCK_TYPES.map((t) => (
                                <SelectItem key={t.value} value={t.value}>
                                  {t.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        {cond.type === "understanding" || cond.type === "key_item" || cond.type === "quest_complete" ? (
                          <div className="grid gap-1">
                            <label className="text-xs font-medium">
                              {cond.type === "understanding" ? "지역 id / 임계값" : cond.type === "key_item" ? "아이템 object_id" : "퀘스트 id"}
                            </label>
                            {cond.type === "understanding" ? (
                              <Input
                                value={typeof cond.value === "number" ? String(cond.value) : ""}
                                onChange={(e) => {
                                  const unlock = [...(selected.unlock ?? [])];
                                  unlock[ci] = {
                                    ...cond,
                                    ref: cond.ref,
                                    value: Math.max(0, Number(e.target.value) || 0),
                                  };
                                  updateSelected({ unlock });
                                }}
                                placeholder="100 (이해도)"
                                className="mb-1"
                              />
                            ) : null}
                            <Input
                              value={cond.ref ?? ""}
                              onChange={(e) => {
                                const unlock = [...(selected.unlock ?? [])];
                                unlock[ci] = { ...cond, ref: e.target.value };
                                updateSelected({ unlock });
                              }}
                              placeholder={
                                cond.type === "understanding"
                                  ? "forest_edge"
                                  : cond.type === "key_item"
                                    ? "MAT_TOWER_KEY"
                                    : "Q_MAIN_04"
                              }
                            />
                          </div>
                        ) : cond.type === "weekday" ? (
                          <div className="grid grid-cols-7 gap-1 pb-1">
                            {["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => (
                              <label key={d} className="flex flex-col items-center gap-0.5 text-xs">
                                {d}
                                <Checkbox
                                  checked={(Array.isArray(cond.value) ? cond.value : []).includes(d)}
                                  onCheckedChange={(v) => {
                                    const cur = Array.isArray(cond.value) ? [...cond.value] : [];
                                    const next = v ? Array.from(new Set([...cur, d])) : cur.filter((x) => x !== d);
                                    const unlock = [...(selected.unlock ?? [])];
                                    unlock[ci] = { ...cond, value: next };
                                    updateSelected({ unlock });
                                  }}
                                />
                              </label>
                            ))}
                          </div>
                        ) : (
                          <div className="grid gap-1">
                            <label className="text-xs font-medium">{cond.type === "level" ? "레벨" : "호감도"}</label>
                            <Input
                              type="number"
                              min={0}
                              value={typeof cond.value === "number" ? cond.value : 0}
                              onChange={(e) => {
                                const unlock = [...(selected.unlock ?? [])];
                                unlock[ci] = { ...cond, value: Math.max(0, Number(e.target.value) || 0) };
                                updateSelected({ unlock });
                              }}
                            />
                          </div>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`조건 ${ci + 1} 삭제`}
                          onClick={() =>
                            updateSelected({
                              unlock: (selected.unlock ?? []).filter((_, x) => x !== ci),
                            })
                          }
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                    {(selected.unlock ?? []).length > 0 && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        미리보기: 입장 조건 — {(selected.unlock ?? []).map(unlockPreview).join(" 그리고 ")}
                      </p>
                    )}
                    {(selected.unlock ?? []).length === 0 && (
                      <p className="text-xs text-muted-foreground">조건 없음 — 누구나 입장 가능한 지역입니다.</p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="grid gap-4 pt-4">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={!!selected.shop?.enabled}
                      onCheckedChange={(v) => {
                        if (v) updateSelected({ shop: { enabled: true, allowedCategories: [], allowedTiers: [], itemIds: [] } });
                        else updateSelected({ shop: undefined });
                      }}
                    />
                    상점(shop)으로 설정
                  </label>
                  {selected.shop?.enabled && (
                    <div className="grid gap-3 rounded-lg border p-3">
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">상점 이름</label>
                        <Input
                          value={selected.shop.name ?? ""}
                          onChange={(e) => updateShop({ name: e.target.value })}
                          placeholder="가구상점"
                        />
                      </div>
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">판매 카테고리 (비어있으면 전체)</label>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {Object.keys(objects.categories).map((cat) => (
                            <label key={cat} className="flex items-center gap-1.5 text-sm">
                              <Checkbox
                                checked={(selected.shop?.allowedCategories ?? []).includes(cat)}
                                onCheckedChange={() => toggleShopCategory(cat)}
                              />
                              {cat}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">판매 등급 (비어있으면 전체)</label>
                        <div className="flex flex-wrap gap-1.5">
                          {SHOP_TIERS.map((tier) => (
                            <label key={tier} className="flex items-center gap-1.5 text-sm">
                              <Checkbox
                                checked={(selected.shop?.allowedTiers ?? []).includes(tier)}
                                onCheckedChange={() => toggleShopTier(tier)}
                              />
                              {tier}급
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-1">
                          <label className="text-xs font-medium">Lv 최소</label>
                          <Input type="number" min={1} placeholder="1" value={selected.shop.levelRange?.min ?? ""} onChange={(e) => updateShopLevelRange("min", e.target.value)} />
                        </div>
                        <div className="grid gap-1">
                          <label className="text-xs font-medium">Lv 최대</label>
                          <Input type="number" min={1} placeholder="99" value={selected.shop.levelRange?.max ?? ""} onChange={(e) => updateShopLevelRange("max", e.target.value)} />
                        </div>
                      </div>
                      {allShopRegions.length > 0 && (
                        <div className="grid gap-1">
                          <label className="text-xs font-medium">판매 지역 (빈칸=전체)</label>
                          <div className="flex flex-wrap gap-1.5">
                            {allShopRegions.map((r) => (
                              <label key={r} className="flex items-center gap-1.5 text-sm">
                                <Checkbox checked={(selected.shop?.allowedRegions ?? []).includes(r)} onCheckedChange={() => toggleShopRegion(r)} />
                                {r}
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="grid gap-2 rounded-md border p-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-medium">개별 상품 — {(selected.shop.itemIds ?? []).length}개 선택 / 필터 {shopFilteredObjects.length}개 / 미리보기 {shopPreviewCount ?? 0}개 판매</label>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="sm" disabled={shopFilteredObjects.length === 0} onClick={() => {
                              const ids = shopFilteredObjects.map((o) => o.object_id);
                              const cur = new Set(selected.shop?.itemIds ?? []);
                              ids.forEach((id) => cur.add(id));
                              updateShop({ itemIds: Array.from(cur) });
                            }}>
                              필터 전체 선택
                            </Button>
                            {(selected.shop.itemIds ?? []).length > 0 && (
                              <Button variant="ghost" size="sm" onClick={() => updateShop({ itemIds: [] })}>
                                전체 해제
                              </Button>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <Input placeholder="검색 (이름/ID)" value={shopSearch} onChange={(e) => setShopSearch(e.target.value)} />
                          <select value={shopFilterCat} onChange={(e) => setShopFilterCat(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                            <option value="all">전체 카테고리</option>
                            {Object.keys(objects.categories).map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <select value={shopFilterTier} onChange={(e) => setShopFilterTier(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                            <option value="all">전체 등급</option>
                            {SHOP_TIERS.map((t) => (
                              <option key={t} value={t}>
                                {t}급
                              </option>
                            ))}
                          </select>
                          <select value={shopFilterRegion} onChange={(e) => setShopFilterRegion(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                            <option value="all">전체 지역</option>
                            {allShopRegions.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </div>
                        <label className="flex items-center gap-1.5 text-xs">
                          <Checkbox checked={shopShowSelectedOnly} onCheckedChange={(v) => setShopShowSelectedOnly(v === true)} />
                          선택된 것만 보기
                        </label>
                        <div className="max-h-64 overflow-auto rounded-md border">
                          <div className="grid gap-0">
                            {shopFilteredObjects.map((o) => (
                              <label key={o.object_id} className="flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 text-sm hover:bg-accent last:border-0">
                                <Checkbox checked={(selected.shop?.itemIds ?? []).includes(o.object_id)} onCheckedChange={() => toggleShopItem(o.object_id)} />
                                <span className="min-w-0 flex-1 truncate">
                                  <span className="font-medium">{o.name}</span> <span className="text-xs text-muted-foreground">{o.object_id}</span>
                                </span>
                                <Badge variant="outline" className="shrink-0 text-xs">
                                  {o.tier}
                                </Badge>
                                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                                  Lv{(o as unknown as { metadata?: { level?: number } }).metadata?.level ?? 1} {(o as unknown as { metadata?: { category?: string } }).metadata?.category ?? "?"} {(o as unknown as { metadata?: { region?: string } }).metadata?.region ? `· ${(o as unknown as { metadata?: { region?: string } }).metadata?.region}` : ""}
                                </span>
                              </label>
                            ))}
                            {shopFilteredObjects.length === 0 && <p className="p-3 text-center text-xs text-muted-foreground">조건에 맞는 상품이 없습니다.</p>}
                          </div>
                        </div>
                        {(selected.shop.itemIds ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(selected.shop.itemIds ?? []).map((id) => (
                              <Badge key={id} variant="secondary" className="cursor-pointer" onClick={() => toggleShopItem(id)}>
                                {id} ✕
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        미리보기: 조건에 맞는 상품 {shopPreviewCount ?? 0}개 판매 (카테고리·등급·Lv·지역·개별 교집합)
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="grid gap-4 pt-4">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={!!selected.ground}
                      onCheckedChange={(v) => {
                        if (v) updateGround({});
                        else updateSelected({ ground: undefined });
                      }}
                    />
                    사냥터(ground)로 설정
                  </label>

                  {selected.ground && (
                    <>
                      {GROUND_ACTIONS.map((action) => {
                        const def = selected.ground!.actions[action];
                        return (
                          <div key={action} className="rounded-lg border p-3">
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={!!def}
                                onCheckedChange={(v) => {
                                  if (v) updateAction(action, { fatigue_cost: 5 });
                                  else removeAction(action);
                                }}
                              />
                              <span className="text-sm font-medium">{ACTION_LABELS[action]} 활동</span>
                            </div>
                            {def && (
                              <div className="mt-3 grid gap-3">
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                  <div className="grid gap-1">
                                    <label className="text-xs font-medium">턴당 피로도</label>
                                    <Input
                                      type="number"
                                      min={1}
                                      value={def.fatigue_cost}
                                      onChange={(e) =>
                                        updateAction(action, { fatigue_cost: Number(e.target.value) })
                                      }
                                    />
                                  </div>
                                  {action === "hunt" && (
                                    <div className="grid gap-1">
                                      <label className="text-xs font-medium">조우 확률 (0~1)</label>
                                      <Input
                                        type="number"
                                        min={0}
                                        max={1}
                                        step={0.05}
                                        value={def.encounter_rate ?? 0}
                                        onChange={(e) =>
                                          updateAction(action, { encounter_rate: Number(e.target.value) })
                                        }
                                      />
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-medium">드롭 테이블</span>
                                  <Button variant="outline" size="sm" onClick={() => addDrop(action)}>
                                    <Plus /> 드롭 추가
                                  </Button>
                                </div>
                                <div className="flex flex-col gap-2">
                                  {(def.drop_table ?? []).map((drop, di) => (
                                    <div
                                      key={di}
                                      className="grid grid-cols-2 items-end gap-2 rounded-md border p-2 sm:grid-cols-6 [&>*]:min-w-0"
                                    >
                                      <div className="col-span-2 grid gap-1">
                                        <label className="text-xs font-medium">아이템</label>
                                        <Select
                                          value={drop.item}
                                          onValueChange={(v) => updateDrop(action, di, { item: v })}
                                        >
                                          <SelectTrigger className="w-full">
                                            <SelectValue placeholder="아이템 선택" />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {allObjects.map((o) => (
                                              <SelectItem key={o.object_id} value={o.object_id}>
                                                {o.object_id} ({o.name})
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      </div>
                                      <div className="grid gap-1">
                                        <label className="text-xs font-medium">weight</label>
                                        <Input
                                          type="number"
                                          min={0}
                                          value={drop.weight}
                                          onChange={(e) =>
                                            updateDrop(action, di, { weight: Number(e.target.value) })
                                          }
                                        />
                                      </div>
                                      <div className="grid gap-1">
                                        <label className="text-xs font-medium">min</label>
                                        <Input
                                          type="number"
                                          min={0}
                                          value={drop.min}
                                          onChange={(e) =>
                                            updateDrop(action, di, { min: Number(e.target.value) })
                                          }
                                        />
                                      </div>
                                      <div className="grid gap-1">
                                        <label className="text-xs font-medium">max</label>
                                        <Input
                                          type="number"
                                          min={0}
                                          value={drop.max}
                                          onChange={(e) =>
                                            updateDrop(action, di, { max: Number(e.target.value) })
                                          }
                                        />
                                      </div>
                                      <div className="grid gap-1">
                                        <label className="text-xs font-medium">해금 이해도</label>
                                        <Input
                                          type="number"
                                          min={0}
                                          value={drop.min_understanding ?? 0}
                                          onChange={(e) =>
                                            updateDrop(action, di, {
                                              min_understanding: Number(e.target.value),
                                            })
                                          }
                                        />
                                      </div>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        aria-label="드롭 삭제"
                                        onClick={() => removeDrop(action, di)}
                                      >
                                        <Trash2 />
                                      </Button>
                                    </div>
                                  ))}
                                  {(def.drop_table ?? []).length === 0 && (
                                    <p className="text-xs text-muted-foreground">드롭 항목 없음</p>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-1">
                          <label className="text-xs font-medium">이해도 상승 min</label>
                          <Input
                            type="number"
                            value={selected.ground.understanding_gain.min}
                            onChange={(e) =>
                              updateGround({
                                understanding_gain: {
                                  ...selected.ground!.understanding_gain,
                                  min: Number(e.target.value),
                                },
                              })
                            }
                          />
                        </div>
                        <div className="grid gap-1">
                          <label className="text-xs font-medium">이해도 상승 max</label>
                          <Input
                            type="number"
                            value={selected.ground.understanding_gain.max}
                            onChange={(e) =>
                              updateGround({
                                understanding_gain: {
                                  ...selected.ground!.understanding_gain,
                                  max: Number(e.target.value),
                                },
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="rounded-lg border p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">백과사전 (bestiary)</span>
                          <Button variant="outline" size="sm" onClick={addBestiary}>
                            <Plus /> 항목 추가
                          </Button>
                        </div>
                        <div className="mt-2 grid gap-1">
                          <label className="text-xs font-medium">해금 시작 이해도 임계</label>
                          <Input
                            type="number"
                            value={selected.ground.bestiary.unlock_threshold}
                            onChange={(e) =>
                              updateGround({
                                bestiary: {
                                  ...selected.ground!.bestiary,
                                  unlock_threshold: Number(e.target.value),
                                },
                              })
                            }
                          />
                        </div>
                        <div className="mt-3 flex flex-col gap-2">
                          {selected.ground.bestiary.entries.map((entry, bi) => (
                            <div key={bi} className="grid grid-cols-2 gap-2 rounded-md border p-2 sm:grid-cols-6 [&>*]:min-w-0">
                              <div className="col-span-2 grid gap-1">
                                <label className="text-xs font-medium">참조 타입</label>
                                <Select
                                  value={entry.type}
                                  onValueChange={(v) =>
                                    updateBestiary(bi, { type: v as BestiaryEntry["type"], ref: "" })
                                  }
                                >
                                  <SelectTrigger className="w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="monster">몬스터</SelectItem>
                                    <SelectItem value="item">아이템</SelectItem>
                                    <SelectItem value="dungeon">던전</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="col-span-2 grid gap-1">
                                <label className="text-xs font-medium">참조 (ref)</label>
                                <Select
                                  value={entry.ref}
                                  onValueChange={(v) => updateBestiary(bi, { ref: v })}
                                >
                                  <SelectTrigger className="w-full">
                                    <SelectValue placeholder="참조 선택" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {entry.type === "monster" &&
                                      monsters.monsters.map((m) => (
                                        <SelectItem key={m.id} value={m.id}>
                                          {m.id} ({m.name})
                                        </SelectItem>
                                      ))}
                                    {entry.type === "item" &&
                                      allObjects.map((o) => (
                                        <SelectItem key={o.object_id} value={o.object_id}>
                                          {o.object_id} ({o.name})
                                        </SelectItem>
                                      ))}
                                    {entry.type === "dungeon" &&
                                      currentLocations.map((l) => (
                                        <SelectItem key={l.id} value={l.id}>
                                          {l.id} ({l.name})
                                        </SelectItem>
                                      ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="grid gap-1">
                                <label className="text-xs font-medium">해금 이해도</label>
                                <Input
                                  type="number"
                                  value={entry.reveal}
                                  onChange={(e) => updateBestiary(bi, { reveal: Number(e.target.value) })}
                                />
                              </div>
                              <div className="grid gap-1">
                                <label className="text-xs font-medium">id</label>
                                <Input
                                  value={entry.id}
                                  onChange={(e) => updateBestiary(bi, { id: e.target.value })}
                                  placeholder="BES_WOLF"
                                />
                              </div>
                              <div className="col-span-2 grid gap-1">
                                <label className="text-xs font-medium">이름</label>
                                <Input
                                  value={entry.name}
                                  onChange={(e) => updateBestiary(bi, { name: e.target.value })}
                                />
                              </div>
                              <div className="col-span-2 grid gap-1 sm:col-span-4">
                                <label className="text-xs font-medium">설명</label>
                                <Input
                                  value={entry.description ?? ""}
                                  onChange={(e) => updateBestiary(bi, { description: e.target.value })}
                                />
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="백과사전 항목 삭제"
                                onClick={() => removeBestiary(bi)}
                              >
                                <Trash2 />
                              </Button>
                            </div>
                          ))}
                          {selected.ground.bestiary.entries.length === 0 && (
                            <p className="text-xs text-muted-foreground">백과사전 항목 없음</p>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-2">
                        <label className="text-sm font-medium">숨겨진 던전</label>
                        <Select
                          value={selected.ground.hidden_dungeon ?? "__none__"}
                          onValueChange={(v) =>
                            updateGround({ hidden_dungeon: v === "__none__" ? undefined : v })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="없음" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">없음</SelectItem>
                            {currentLocations
                              .filter((l) => l.id !== selected.id)
                              .map((l) => (
                                <SelectItem key={l.id} value={l.id}>
                                  {l.id} ({l.name})
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="rounded-lg border p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">진행률 설정 (progress)</span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateGround({
                                progress: selected.ground!.progress ? undefined : emptyProgress(),
                              })
                            }
                          >
                            {selected.ground!.progress ? "진행률 끄기" : "진행률 켜기"}
                          </Button>
                        </div>
                        {selected.ground!.progress && (
                          <div className="mt-3 grid gap-3">
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                              <div className="grid gap-1">
                                <label className="text-xs font-medium">1턴 기본 소요(초)</label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={selected.ground!.progress!.base_seconds_per_turn}
                                  onChange={(e) =>
                                    updateProgress({
                                      base_seconds_per_turn: Number(e.target.value),
                                    })
                                  }
                                />
                              </div>
                              <div className="grid gap-1">
                                <label className="text-xs font-medium">레벨당 단축률</label>
                                <Input
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.01}
                                  value={selected.ground!.progress!.level_weight}
                                  onChange={(e) =>
                                    updateProgress({ level_weight: Number(e.target.value) })
                                  }
                                />
                              </div>
                              <div className="grid gap-1">
                                <label className="text-xs font-medium">스킬당 단축률</label>
                                <Input
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.01}
                                  value={selected.ground!.progress!.skill_bonus}
                                  onChange={(e) =>
                                    updateProgress({ skill_bonus: Number(e.target.value) })
                                  }
                                />
                              </div>
                            </div>
                            <div className="grid gap-1">
                              <label className="text-xs font-medium">영향 스탯 (값↑→시간↓)</label>
                              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                {EMILY_STAT_KEYS.map((key) => (
                                  <label key={key} className="flex items-center gap-1.5 text-sm">
                                    <Checkbox
                                      checked={key in (selected.ground!.progress!.stat_weights ?? {})}
                                      onCheckedChange={() => toggleStatWeight(key)}
                                    />
                                    {EMILY_STAT_LABELS[key]}
                                  </label>
                                ))}
                              </div>
                            </div>
                            {Object.keys(selected.ground!.progress!.stat_weights ?? {}).length > 0 && (
                              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                {Object.entries(selected.ground!.progress!.stat_weights ?? {}).map(
                                  ([key, w]) => (
                                    <div key={key} className="grid gap-1">
                                      <label className="text-xs font-medium">{EMILY_STAT_LABELS[key]} 계수</label>
                                      <Input
                                        type="number"
                                        min={0}
                                        max={1}
                                        step={0.01}
                                        value={w}
                                        onChange={(e) =>
                                          updateProgress({
                                            stat_weights: {
                                              ...selected.ground!.progress!.stat_weights,
                                              [key]: Number(e.target.value),
                                            },
                                          })
                                        }
                                      />
                                    </div>
                                  )
                                )}
                              </div>
                            )}
                            <div className="grid gap-1">
                              <label className="text-xs font-medium">영향 스킬 (보유 시 단축)</label>
                              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                {skills.skills.map((s) => {
                                  const checked = (selected.ground!.progress!.skill_ids ?? []).includes(
                                    s.skill_id
                                  );
                                  return (
                                    <label key={s.skill_id} className="flex items-center gap-1.5 text-sm">
                                      <Checkbox
                                        checked={checked}
                                        onCheckedChange={() =>
                                          updateProgress({
                                            skill_ids: checked
                                              ? (selected.ground!.progress!.skill_ids ?? []).filter(
                                                  (id) => id !== s.skill_id
                                                )
                                              : [...(selected.ground!.progress!.skill_ids ?? []), s.skill_id],
                                          })
                                        }
                                      />
                                      {s.skill_id}
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}
                        {!timePreview ? (
                          <p className="mt-3 text-xs text-muted-foreground">
                            진행률 설정을 켜면 예상 시간이 표시됩니다.
                          </p>
                        ) : (
                          <div className="mt-3 border-t pt-3">
                            <span className="text-sm font-medium">활동 시간 미리보기</span>
                            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                              {EMILY_STAT_KEYS.map((key) => (
                                <div key={key} className="grid gap-1">
                                  <label className="text-xs font-medium">
                                    {EMILY_STAT_LABELS[key]} (샘플)
                                  </label>
                                  <Input
                                    type="number"
                                    min={0}
                                    value={sampleEmily[key] ?? 0}
                                    onChange={(e) =>
                                      setSampleEmily((prev) => ({
                                        ...prev,
                                        [key]: Number(e.target.value) || 0,
                                      }))
                                    }
                                  />
                                </div>
                              ))}
                              <div className="grid gap-1">
                                <label className="text-xs font-medium">레벨 (샘플)</label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={sampleEmily.level ?? 1}
                                  onChange={(e) =>
                                    setSampleEmily((prev) => ({
                                      ...prev,
                                      level: Number(e.target.value) || 0,
                                    }))
                                  }
                                />
                              </div>
                            </div>
                            <div className="mt-3 grid gap-1.5 text-sm">
                              <span className="text-xs font-medium text-muted-foreground">
                                요인별 단축 기여
                              </span>
                              {timePreview.statContribs.length === 0 &&
                                timePreview.levelPct === 0 && (
                                  <span className="text-muted-foreground">설정된 요인이 없습니다.</span>
                                )}
                              {timePreview.statContribs.map((c) => (
                                <div key={c.key} className="flex items-center justify-between">
                                  <span>
                                    {EMILY_STAT_LABELS[c.key] ?? c.key} {c.w} ×{" "}
                                    {((sampleEmily[c.key] ?? 0) / 100).toFixed(2)}
                                  </span>
                                  <span>{(c.pct * 100).toFixed(1)}% 단축</span>
                                </div>
                              ))}
                              {timePreview.levelPct > 0 && (
                                <div className="flex items-center justify-between">
                                  <span>
                                    레벨 {timePreview.levelPct / (sampleEmily.level ?? 1)} ×{" "}
                                    {sampleEmily.level ?? 1}
                                  </span>
                                  <span>{(timePreview.levelPct * 100).toFixed(1)}% 단축</span>
                                </div>
                              )}
                              {timePreview.skillPct > 0 && (
                                <div className="flex items-center justify-between">
                                  <span>영향 스킬</span>
                                  <span>{(timePreview.skillPct * 100).toFixed(1)}% 단축</span>
                                </div>
                              )}
                            </div>
                            <div className="mt-3 rounded-lg bg-muted/50 p-3 text-sm">
                              <div>
                                <span className="font-medium">1턴 예상 {timePreview.perTurn.toFixed(1)}초</span>
                                <span className="text-muted-foreground">
                                  {" "}
                                  · 3턴 {(timePreview.perTurn * 3).toFixed(1)}초 · 5턴{" "}
                                  {(timePreview.perTurn * 5).toFixed(1)}초 · 10턴{" "}
                                  {(timePreview.perTurn * 10).toFixed(1)}초
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-muted-foreground">
                                에밀리 스킬 시스템 미구현(12_02)으로 스킬 영향은 0으로 평가됩니다. (게임과 동일)
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                지역을 선택하거나 새 지역을 만들어 주세요.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
