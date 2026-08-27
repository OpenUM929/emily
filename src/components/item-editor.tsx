"use client";

import { useEffect, useState, useTransition } from "react";
import { FolderPlus, Package, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadMetadataJson, saveMetadataJson } from "@/app/actions";
import { cn } from "@/lib/utils";

interface ObjectItem {
  object_id: string;
  name: string;
  tier: string;
  metadata: {
    spatial_volume?: number;
    price?: { gold: number; ether: number };
    description?: string;
    category?: string;
    tier?: string;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

interface ObjectCategory {
  name: string;
  description?: string;
  objects: ObjectItem[];
}

interface ObjectMetadataFile {
  objects: ObjectItem[];
  categories: Record<string, ObjectCategory>;
  next_numbers: Record<string, number>;
}

function emptyObject(category: string): ObjectItem {
  return {
    object_id: "",
    name: "",
    tier: "",
    metadata: {
      spatial_volume: 1,
      price: { gold: 0, ether: 0 },
      description: "",
      category,
      tier: "",
      level: 1,
      region: "",
    },
  };
}

export function ItemEditor() {
  const [file, setFile] = useState<ObjectMetadataFile>({
    objects: [],
    categories: {},
    next_numbers: {},
  });
  const [catKey, setCatKey] = useState<string>("");
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);
  const [newCatName, setNewCatName] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    loadMetadataJson("object")
      .then((res) => {
        if (res.ok && res.data) {
          const parsed = JSON.parse(res.data) as ObjectMetadataFile;
          setFile(parsed);
          const keys = Object.keys(parsed.categories ?? {});
          if (keys.length > 0) setCatKey(keys[0]);
        } else if (res.message) toast.error(res.message);
      })
      .finally(() => setLoading(false));
  }, []);

  const cats = file.categories;
  const keys = Object.keys(cats);
  const activeCat = catKey && cats[catKey] ? cats[catKey] : undefined;
  const activeObj = selectedIdx >= 0 ? activeCat?.objects[selectedIdx] : undefined;

  const patchCat = (patch: Partial<ObjectCategory>) => {
    if (!catKey || !cats[catKey]) return;
    setFile((prev) => ({
      ...prev,
      categories: { ...prev.categories, [catKey]: { ...prev.categories[catKey], ...patch } },
    }));
  };

  const patchObj = (patch: Partial<ObjectItem>) => {
    if (!activeObj || !catKey || selectedIdx < 0) return;
    patchCat({ objects: cats[catKey].objects.map((o, i) => (i === selectedIdx ? { ...o, ...patch } : o)) });
  };

  const patchMetadata = (patch: Partial<ObjectItem["metadata"]>) => {
    if (!activeObj || !catKey || selectedIdx < 0) return;
    patchObj({ metadata: { ...(activeObj.metadata ?? {}), ...patch } });
  };

  const patchPrice = (patch: Partial<{ gold: number; ether: number }>) => {
    const base = activeObj?.metadata?.price ?? { gold: 0, ether: 0 };
    patchMetadata({ price: { ...base, ...patch } });
  };

  const selectCategory = (key: string) => {
    setCatKey(key);
    setSelectedIdx(-1);
  };

  const save = () => {
    startTransition(async () => {
      const res = await saveMetadataJson("object", JSON.stringify(file, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  if (loading) return <p className="text-sm text-muted-foreground">로딩 중...</p>;

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Package className="size-4" /> 카테고리
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div className="flex gap-1.5">
            <Input
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="새 카테고리"
            />
            <Button
              size="icon"
              variant="outline"
              aria-label="새 카테고리 추가"
              onClick={() => {
                const key = newCatName.trim();
                if (!key) return;
                setFile((prev) => ({
                  ...prev,
                  categories: { ...prev.categories, [key]: { name: key, objects: [] } },
                }));
                selectCategory(key);
                setNewCatName("");
              }}
            >
              <FolderPlus />
            </Button>
          </div>
          <div className="flex flex-col gap-1">
            {keys.map((k) => (
              <button
                key={k}
                onClick={() => selectCategory(k)}
                className={cn(
                  "flex items-center justify-between rounded-md px-3 py-2 text-left text-sm",
                  k === catKey ? "bg-primary/10" : "hover:bg-accent"
                )}
              >
                <span className="truncate">{cats[k].name || k}</span>
                <span className="text-xs text-muted-foreground">
                  {cats[k].objects?.length ?? 0}
                </span>
              </button>
            ))}
          </div>
          {activeCat && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                const next = { ...cats };
                delete next[catKey];
                setFile((prev) => ({ ...prev, categories: next }));
                setCatKey(keys.find((k) => k !== catKey) ?? "");
                setSelectedIdx(-1);
              }}
            >
              <Trash2 /> 삭제
            </Button>
          )}
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {activeObj ? activeObj.name || "이름 없음" : activeCat ? "오브젝트 선택" : "카테고리 선택"}
          </h2>
          <Button onClick={save} disabled={pending}>
            <Save /> 아이템 저장
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">오브젝트 목록</CardTitle>
            <CardDescription>
              object_id는 수동으로 입력합니다 (next_numbers 자동 증가는 범위 외).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!catKey) return toast.error("먼저 카테고리를 선택하세요.");
                const obj = emptyObject(catKey);
                patchCat({ objects: [...(cats[catKey].objects ?? []), obj] });
                setSelectedIdx(cats[catKey].objects.length);
              }}
            >
              <Plus /> 새 오브젝트
            </Button>
            {activeCat?.objects.map((obj, i) => (
              <Badge
                key={`${obj.object_id || obj.name}-${i}`}
                variant={i === selectedIdx ? "default" : "secondary"}
                className="cursor-pointer"
                onClick={() => setSelectedIdx(i)}
              >
                {obj.name || obj.object_id || "새 오브젝트"}
              </Badge>
            ))}
            {!activeCat?.objects.length && (
              <span className="text-sm text-muted-foreground">이 카테고리에 오브젝트가 없습니다.</span>
            )}
          </CardContent>
        </Card>

        {activeObj && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">오브젝트 편집</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">object_id (영문/숫자/밑줄)</label>
                  <Input
                    value={activeObj.object_id}
                    onChange={(e) => patchObj({ object_id: e.target.value })}
                    placeholder="MAT_TEST_001"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">이름</label>
                  <Input
                    value={activeObj.name}
                    onChange={(e) => patchObj({ name: e.target.value })}
                    placeholder="테스트 재료"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">등급 (tier)</label>
                  <Input
                    value={activeObj.tier}
                    onChange={(e) => patchObj({ tier: e.target.value })}
                    placeholder="C"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">공간 점유 (spatial_volume)</label>
                  <Input
                    type="number"
                    value={activeObj.metadata?.spatial_volume ?? 0}
                    onChange={(e) => patchMetadata({ spatial_volume: Number(e.target.value) })}
                    placeholder="1"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">골드 가격</label>
                  <Input
                    type="number"
                    value={activeObj.metadata?.price?.gold ?? 0}
                    onChange={(e) => patchPrice({ gold: Number(e.target.value) })}
                    placeholder="0"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">에테르 가격</label>
                  <Input
                    type="number"
                    value={activeObj.metadata?.price?.ether ?? 0}
                    onChange={(e) => patchPrice({ ether: Number(e.target.value) })}
                    placeholder="0"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">Lv (레벨)</label>
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    value={(activeObj.metadata?.level as number) ?? 1}
                    onChange={(e) => patchMetadata({ level: Number(e.target.value) || 1 })}
                    placeholder="1"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">지역 (예: village, forest, lake, tower)</label>
                  <Input
                    value={(activeObj.metadata?.region as string) ?? ""}
                    onChange={(e) => patchMetadata({ region: e.target.value.trim() })}
                    placeholder="village"
                  />
                </div>
              </div>
              <div className="grid gap-2">
                <label className="text-sm font-medium">설명</label>
                <Textarea
                  value={activeObj.metadata?.description ?? ""}
                  onChange={(e) => patchMetadata({ description: e.target.value })}
                  rows={3}
                  placeholder="설명"
                />
              </div>
              <div className="flex justify-end">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    patchCat({ objects: cats[catKey].objects.filter((_, i) => i !== selectedIdx) });
                    setSelectedIdx(-1);
                  }}
                >
                  <Trash2 /> 오브젝트 삭제
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}