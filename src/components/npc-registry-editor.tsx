"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Plus,
  Save,
  Trash2,
  Dices,
  Users,
  FolderPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  loadNpcsJson,
  saveNpcsJson,
} from "@/app/actions";
import {
  MBTI_DIMENSION_KEYS,
  MBTI_DIMENSION_LABELS,
  NPC_GRADES,
  NPC_GRADE_MAX,
  NPC_STAT_KEYS,
  NPC_STAT_LABELS,
  type NpcCategory,
  type NpcDef,
  type NpcGrade,
  type NpcMetadataFile,
  type NpcStat,
} from "@/lib/game/event-defs";
import { cn } from "@/lib/utils";

function emptyNpc(): NpcDef {
  return {
    id: "",
    name: "",
    grade: "C",
    job: "",
    affiliation: "",
    mbti_dimensions: {},
    personality: "",
    style: "",
    traits: [],
    stats: {},
    image: "",
    color: "#8b5cf6",
    description: "",
  };
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function NpcRegistryEditor() {
  const [file, setFile] = useState<NpcMetadataFile>({ categories: {} });
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();
  const [catKey, setCatKey] = useState<string>("");
  const [selectedNpcId, setSelectedNpcId] = useState<string>("");
  const [newCatName, setNewCatName] = useState("");

  useEffect(() => {
    loadNpcsJson().then((res) => {
      if (res.ok && res.data) {
        setFile(JSON.parse(res.data) as NpcMetadataFile);
      } else if (res.message) toast.error(res.message);
      setLoading(false);
    });
  }, []);

  const cats = file.categories;
  const keys = Object.keys(cats);
  const activeCat = catKey && cats[catKey] ? cats[catKey] : undefined;

  useEffect(() => {
    if (!catKey && keys.length > 0) setCatKey(keys[0]);
    if (catKey && !cats[catKey] && keys.length > 0) setCatKey(keys[0]);
  }, [keys.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeNpc = activeCat?.npcs.find((n) => n.id === selectedNpcId);

  const patchCat = (patch: Partial<NpcCategory>) => {
    if (!catKey || !cats[catKey]) return;
    setFile({ ...file, categories: { ...cats, [catKey]: { ...cats[catKey], ...patch } } });
  };

  const patchNpc = (patch: Partial<NpcDef>) => {
    if (!activeNpc || !catKey) return;
    patchCat({
      npcs: cats[catKey].npcs.map((n) => (n.id === selectedNpcId ? { ...n, ...patch } : n)),
    });
  };

  const saveNpcs = () => {
    startTransition(async () => {
      const res = await saveNpcsJson(JSON.stringify(file, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  if (loading) {
    return <div className="p-8 text-sm text-muted-foreground">NPC 레지스트리를 불러오는 중…</div>;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4" /> NPC 카테고리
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
              aria-label="새 NPC 카테고리 추가"
              onClick={() => {
                if (!newCatName.trim()) return;
                const key = newCatName.trim();
                setFile({ ...file, categories: { ...cats, [key]: { name: key, npcs: [] } } });
                setCatKey(key);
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
                onClick={() => setCatKey(k)}
                className={cn(
                  "flex items-center justify-between rounded-md px-3 py-2 text-left text-sm",
                  k === catKey ? "bg-primary/10" : "hover:bg-accent"
                )}
              >
                <span className="truncate">{cats[k].name || k}</span>
                <span className="text-xs text-muted-foreground">{cats[k].npcs.length}</span>
              </button>
            ))}
          </div>
          {activeCat && (
            <div className="flex gap-1.5">
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  const next = { ...cats };
                  delete next[catKey];
                  setFile({ ...file, categories: next });
                  setCatKey(keys.find((k) => k !== catKey) ?? "");
                }}
              >
                <Trash2 /> 삭제
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">NPC 목록</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!catKey) return toast.error("먼저 카테고리를 선택하세요.");
                const npc = emptyNpc();
                patchCat({ npcs: [...(cats[catKey].npcs ?? []), npc] });
                setSelectedNpcId("");
                setFile({ ...file });
              }}
            >
              <Plus /> 새 NPC
            </Button>
            {activeCat?.npcs.map((n) => (
              <Badge
                key={n.id || n.name}
                variant={n.id === selectedNpcId ? "default" : "secondary"}
                className="cursor-pointer"
                onClick={() => setSelectedNpcId(n.id)}
              >
                {n.name || "이름 없음"}
                {n.grade ? ` (${n.grade})` : ""}
              </Badge>
            ))}
            {!activeCat?.npcs.length && (
              <span className="text-sm text-muted-foreground">이 카테고리에 NPC가 없습니다.</span>
            )}
          </CardContent>
        </Card>

        {activeNpc ? (
          <Card>
            <CardContent className="grid gap-4 pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Badge>{activeNpc.grade}</Badge>
                  <span className="text-sm font-medium">{activeNpc.name || "이름 없음"}</span>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    patchCat({ npcs: cats[catKey].npcs.filter((n) => n.id !== selectedNpcId) });
                    setSelectedNpcId("");
                  }}
                >
                  <Trash2 /> NPC 삭제
                </Button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">등급 (최대 스텟 상한)</label>
                  <Select
                    value={activeNpc.grade}
                    onValueChange={(g) => {
                      const grade = g as NpcGrade;
                      const cap = NPC_GRADE_MAX[grade];
                      const stats = { ...activeNpc.stats };
                      for (const k of NPC_STAT_KEYS) {
                        const st = stats[k];
                        if (!st) continue;
                        stats[k] = { current: Math.min(st.current, cap), max: cap };
                      }
                      patchNpc({ grade, stats });
                    }}
                  >
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {NPC_GRADES.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g} (상한 {NPC_GRADE_MAX[g]})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">이름</label>
                  <Input value={activeNpc.name} onChange={(e) => patchNpc({ name: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">id</label>
                  <Input value={activeNpc.id} onChange={(e) => patchNpc({ id: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">소속</label>
                  <Input value={activeNpc.affiliation ?? ""} onChange={(e) => patchNpc({ affiliation: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">직업</label>
                  <Input value={activeNpc.job ?? ""} onChange={(e) => patchNpc({ job: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">성격</label>
                  <Input value={activeNpc.personality ?? ""} onChange={(e) => patchNpc({ personality: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">특성 (콤마 구분)</label>
                  <Input
                    value={activeNpc.traits?.join(", ") ?? ""}
                    onChange={(e) =>
                      patchNpc({ traits: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">이미지 경로</label>
                  <Input value={activeNpc.image ?? ""} onChange={(e) => patchNpc({ image: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">색상</label>
                  <Input value={activeNpc.color ?? ""} onChange={(e) => patchNpc({ color: e.target.value })} />
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <label className="text-sm font-medium">설명</label>
                  <Input value={activeNpc.description ?? ""} onChange={(e) => patchNpc({ description: e.target.value })} />
                </div>
              </div>

              <div className="grid gap-3 border-t pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">MBTI</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const dims: NonNullable<NpcDef["mbti_dimensions"]> = {};
                      for (const k of MBTI_DIMENSION_KEYS) {
                        dims[k] = Math.floor(Math.random() * 201) - 100;
                      }
                      patchNpc({ mbti_dimensions: dims });
                    }}
                  >
                    <Dices /> 랜덤
                  </Button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {MBTI_DIMENSION_KEYS.map((k) => (
                    <div key={k} className="grid gap-1">
                      <label className="text-xs text-muted-foreground">{MBTI_DIMENSION_LABELS[k]}</label>
                      <Input
                        type="number"
                        value={activeNpc.mbti_dimensions?.[k] ?? 0}
                        onChange={(e) =>
                          patchNpc({
                            mbti_dimensions: {
                              ...activeNpc.mbti_dimensions,
                              [k]: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 border-t pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    스텟 (등급 {activeNpc.grade} 상한 {NPC_GRADE_MAX[activeNpc.grade]})
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const stats = { ...activeNpc.stats };
                      for (const k of NPC_STAT_KEYS) {
                        const st = stats[k] ?? { current: 0, max: NPC_GRADE_MAX[activeNpc.grade] };
                        stats[k] = { current: randInt(0, st.max), max: st.max };
                      }
                      patchNpc({ stats });
                    }}
                  >
                    <Dices /> 전체 랜덤
                  </Button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {NPC_STAT_KEYS.map((k) => {
                    const st: NpcStat = activeNpc.stats[k] ?? {
                      current: 0,
                      max: NPC_GRADE_MAX[activeNpc.grade],
                    };
                    return (
                      <div key={k} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                        <div className="grid gap-1">
                          <label className="text-xs text-muted-foreground">{NPC_STAT_LABELS[k]}</label>
                          <Input
                            type="number"
                            value={st.current}
                            min={0}
                            max={st.max}
                            onChange={(e) => {
                              const stats = { ...activeNpc.stats, [k]: { ...st, current: Number(e.target.value) } };
                              patchNpc({ stats });
                            }}
                          />
                        </div>
                        <div className="grid gap-1">
                          <label className="text-xs text-muted-foreground">max</label>
                          <Input
                            type="number"
                            value={st.max}
                            min={0}
                            max={NPC_GRADE_MAX[activeNpc.grade]}
                            onChange={(e) => {
                              const max = Math.min(Number(e.target.value), NPC_GRADE_MAX[activeNpc.grade]);
                              const stats = { ...activeNpc.stats, [k]: { current: Math.min(st.current, max), max } };
                              patchNpc({ stats });
                            }}
                          />
                        </div>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => {
                            const stats = { ...activeNpc.stats, [k]: { ...st, current: randInt(0, st.max) } };
                            patchNpc({ stats });
                          }}
                        >
                          <Dices />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={saveNpcs} disabled={pending}>
                  <Save /> NPC 저장
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              NPC를 선택하거나 새로 만드세요.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
