"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Link2, Plus, Save, ScrollText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { loadMetadataJson, saveMetadataJson } from "@/app/actions";
import type { QuestDef, QuestMetadataFile } from "@/lib/metadata";
import { cn } from "@/lib/utils";

const QUEST_TYPES = ["Main", "Side", "Daily", "Event"] as const;
const DIFFICULTIES = ["Easy", "Normal", "Hard", "Legendary"] as const;
const STEP_TYPES = ["Dialogue", "Collection", "Delivery", "Exploration", "Combat", "Hunt", "Preparation", "Interaction", "Puzzle"];

function emptyQuest(): QuestDef {
  return {
    quest_id: "",
    name: "",
    description: "",
    type: "Main",
    difficulty: "Easy",
    requirements: { level: 1, affection_min: 0 },
    rewards: { gold: 100, exp: 100 },
    steps: [],
  };
}

/** ID 네이밍 규칙 검증 — 접두어 위반 시 경고 문구 반환 (저장은 가능) */
function idWarning(id: string): string | null {
  if (!id) return null;
  const ok = /^(Q_MAIN_\d+|Q_SIDE_[A-Z0-9_]+|Q_DAILY_\d+|Q_EVENT_[A-Z0-9_]+)$/.test(id);
  return ok ? null : "권장 형식: Q_MAIN_숫자 / Q_SIDE_지역_번호 / Q_DAILY_숫자";
}

export function QuestEditor() {
  const [file, setFile] = useState<QuestMetadataFile>({ quests: {} });
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();
  const [filterType, setFilterType] = useState<string>("all");

  const loadAll = useCallback(async () => {
    setLoading(true);
    const res = await loadMetadataJson("quest");
    if (res.ok && res.data) {
      const parsed = JSON.parse(res.data) as QuestMetadataFile;
      setFile(parsed);
      const first = Object.keys(parsed.quests ?? {})[0];
      setSelectedId(first ?? "");
    } else if (res.message) toast.error(res.message);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const questList = useMemo(() => Object.values(file.quests ?? {}), [file]);
  const filtered = useMemo(
    () => (filterType === "all" ? questList : questList.filter((q) => q.type === filterType)),
    [questList, filterType]
  );
  const selected = file.quests?.[selectedId];

  const updateSelected = (patch: Partial<QuestDef>) => {
    if (!selectedId) return;
    setFile((prev) => ({
      ...prev,
      quests: { ...prev.quests, [selectedId]: { ...prev.quests[selectedId], ...patch } },
    }));
  };

  const addQuest = () => {
    const q = emptyQuest();
    q.quest_id = `Q_MAIN_${Object.keys(file.quests).length + 1}`;
    setFile((prev) => ({
      ...prev,
      quests: { ...prev.quests, [q.quest_id]: q },
    }));
    setSelectedId(q.quest_id);
  };

  const removeQuest = (id: string) => {
    setFile((prev) => {
      const next = { ...prev.quests };
      delete next[id];
      return { ...prev, quests: next };
    });
    if (selectedId === id) setSelectedId("");
  };

  const save = () => {
    startTransition(async () => {
      // 참조 무결성 경고: unlock_locations가 실제 지역인지는 저장 후 게임 런타임이 폴백 처리
      for (const q of Object.values(file.quests)) {
        const warn = idWarning(q.quest_id);
        if (warn) toast.warning(`${q.quest_id}: ${warn}`);
      }
      const res = await saveMetadataJson("quest", JSON.stringify(file, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  const updateStep = (idx: number, patch: Partial<QuestDef["steps"][number]>) => {
    const steps = [...(selected?.steps ?? [])];
    steps[idx] = { ...steps[idx], ...patch };
    updateSelected({ steps });
  };

  if (loading) {
    return <div className="p-8 text-sm text-muted-foreground">퀘스트 데이터를 불러오는 중…</div>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <Card className="h-fit lg:sticky lg:top-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ScrollText className="size-5" /> 퀘스트 목록
          </CardTitle>
          <CardDescription>{questList.length}개의 퀘스트</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button variant="outline" onClick={addQuest}>
            <Plus /> 새 퀘스트
          </Button>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="유형 필터" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체</SelectItem>
              {QUEST_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex max-h-[480px] flex-col gap-1.5 overflow-y-auto">
            {filtered.map((q) => (
              <div
                key={q.quest_id}
                className={cn(
                  "group flex items-center gap-1 rounded-md border px-3 py-2 transition-colors",
                  q.quest_id === selectedId ? "border-primary bg-primary/10" : "hover:bg-accent"
                )}
              >
                <button
                  onClick={() => setSelectedId(q.quest_id)}
                  className="min-w-0 flex-1 truncate text-left text-sm font-medium"
                  title={`${q.quest_id} — ${q.name}`}
                >
                  {q.name || q.quest_id || "이름 없음"}
                </button>
                {(q.rewards.unlock_locations ?? []).length > 0 && (
                  <Badge variant="outline" className="shrink-0 px-1">
                    <Link2 className="size-3" />
                  </Badge>
                )}
                <Badge variant="secondary" className="shrink-0">
                  {q.type}
                </Badge>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${q.quest_id} 삭제`}
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => removeQuest(q.quest_id)}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {filtered.length === 0 && (
              <p className="text-sm text-muted-foreground">해당 유형의 퀘스트가 없습니다.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{selected ? selected.name : "퀘스트 선택"}</h2>
          <Button onClick={save} disabled={pending}>
            <Save /> 퀘스트 저장
          </Button>
        </div>

        {selected ? (
          <>
            <Card>
              <CardContent className="grid gap-4 pt-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">quest_id</label>
                    <Input
                      value={selected.quest_id}
                      onChange={(e) => {
                        const oldId = selectedId;
                        const newId = e.target.value;
                        if (!newId || newId === oldId) return;
                        setFile((prev) => {
                          const next = { ...prev.quests };
                          const q = next[oldId];
                          delete next[oldId];
                          next[newId] = { ...q, quest_id: newId };
                          return { ...prev, quests: next };
                        });
                        setSelectedId(newId);
                      }}
                      placeholder="Q_MAIN_01"
                    />
                    {idWarning(selected.quest_id) && (
                      <p className="text-xs text-amber-600">{idWarning(selected.quest_id)}</p>
                    )}
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">이름</label>
                    <Input
                      value={selected.name}
                      onChange={(e) => updateSelected({ name: e.target.value })}
                      placeholder="마을의 소리"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-4">
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">유형</label>
                    <Select value={selected.type} onValueChange={(v) => updateSelected({ type: v })}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {QUEST_TYPES.map((t) => (
                          <SelectItem key={t} value={t}>
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">난이도</label>
                    <Select
                      value={selected.difficulty}
                      onValueChange={(v) => updateSelected({ difficulty: v })}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DIFFICULTIES.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">요구 레벨</label>
                    <Input
                      type="number"
                      min={1}
                      value={selected.requirements.level}
                      onChange={(e) =>
                        updateSelected({
                          requirements: { ...selected.requirements, level: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">최소 호감도</label>
                    <Input
                      type="number"
                      min={0}
                      value={selected.requirements.affection_min}
                      onChange={(e) =>
                        updateSelected({
                          requirements: {
                            ...selected.requirements,
                            affection_min: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">설명</label>
                  <Textarea
                    value={selected.description}
                    onChange={(e) => updateSelected({ description: e.target.value })}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">보상</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">EXP</label>
                  <Input
                    type="number"
                    min={0}
                    value={selected.rewards.exp ?? 0}
                    onChange={(e) =>
                      updateSelected({ rewards: { ...selected.rewards, exp: Number(e.target.value) } })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">골드</label>
                  <Input
                    type="number"
                    min={0}
                    value={selected.rewards.gold ?? 0}
                    onChange={(e) =>
                      updateSelected({ rewards: { ...selected.rewards, gold: Number(e.target.value) } })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">에테르</label>
                  <Input
                    type="number"
                    min={0}
                    value={selected.rewards.ether ?? 0}
                    onChange={(e) =>
                      updateSelected({ rewards: { ...selected.rewards, ether: Number(e.target.value) } })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">호감도</label>
                  <Input
                    type="number"
                    min={0}
                    value={selected.rewards.affection_gain ?? 0}
                    onChange={(e) =>
                      updateSelected({
                        rewards: { ...selected.rewards, affection_gain: Number(e.target.value) },
                      })
                    }
                  />
                </div>
                <div className="col-span-2 grid gap-2">
                  <label className="text-sm font-medium">아이템 보상 (object_id 콤마)</label>
                  <Input
                    value={(selected.rewards.items ?? []).join(", ")}
                    onChange={(e) =>
                      updateSelected({
                        rewards: {
                          ...selected.rewards,
                          items: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                        },
                      })
                    }
                    placeholder="CON_HERB_TEA, MAT_KING_SCALE"
                  />
                  <p className="text-xs text-muted-foreground">
                    미존재 ID는 지급 시 자동 건너뛰기 됩니다.
                  </p>
                </div>
                <div className="col-span-2 grid gap-2">
                  <label className="text-sm font-medium">지역 해금 (unlock_locations)</label>
                  <Input
                    value={(selected.rewards.unlock_locations ?? []).join(", ")}
                    onChange={(e) =>
                      updateSelected({
                        rewards: {
                          ...selected.rewards,
                          unlock_locations: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                        },
                      })
                    }
                    placeholder="meadow_path, lake_front"
                  />
                  <p className="text-xs text-muted-foreground">
                    완료 시 입장 개방되는 지역 id — 해당 지역 unlock 게이트(quest_complete)와 짝을 이룹니다.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="text-base">진행 단계 ({selected.steps.length})</CardTitle>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    updateSelected({
                      steps: [
                        ...(selected.steps ?? []),
                        {
                          step_id: `${selected.quest_id}_${String(selected.steps.length + 1).padStart(2, "0")}`,
                          description: "",
                          type: "Dialogue",
                          target_object: null,
                          completion_criteria: "",
                        },
                      ],
                    })
                  }
                >
                  <Plus /> 단계 추가
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {selected.steps.map((step, i) => (
                  <div key={step.step_id} className="grid grid-cols-[auto_1fr_auto] items-end gap-2 rounded-md border p-2">
                    <span className="pb-2 text-xs text-muted-foreground">{i + 1}</span>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">단계 유형</label>
                        <Select
                          value={step.type}
                          onValueChange={(v) => updateStep(i, { type: v })}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STEP_TYPES.map((t) => (
                              <SelectItem key={t} value={t}>
                                {t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">설명</label>
                        <Input
                          value={step.description}
                          onChange={(e) => updateStep(i, { description: e.target.value })}
                        />
                      </div>
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">대상 (몬스터/아이템 id)</label>
                        <Input
                          value={step.target_object ?? ""}
                          onChange={(e) => updateStep(i, { target_object: e.target.value || null })}
                          placeholder="ENC_MEADOW_SLIME / MAT_HERB_001"
                        />
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="단계 삭제"
                      onClick={() =>
                        updateSelected({ steps: selected.steps.filter((_, x) => x !== i) })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                {selected.steps.length === 0 && (
                  <p className="text-xs text-muted-foreground">단계 없음 — 단계 추가로 진행 조건을 만드세요.</p>
                )}
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              왼쪽에서 퀘스트를 선택하거나 새 퀘스트를 만들어 주세요.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
