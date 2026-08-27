"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Plus, Save, Trash2, Zap } from "lucide-react";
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
import type { SkillDef, SkillEffect, SkillMetadataFile, SkillTarget, SkillType } from "@/lib/game/adventure-defs";
import { cn } from "@/lib/utils";

const SKILL_TYPES: { value: SkillType; label: string }[] = [
  { value: "attack", label: "공격" },
  { value: "heal", label: "회복" },
  { value: "buff", label: "버프" },
  { value: "debuff", label: "디버프" },
];
const SKILL_TARGETS: { value: SkillTarget; label: string }[] = [
  { value: "enemy", label: "적" },
  { value: "self", label: "자신" },
  { value: "ally", label: "아군" },
];

function numListToText(arr: number[] | undefined): string {
  return arr ? arr.join(", ") : "";
}
function parseNumList(text: string): number[] | undefined {
  const arr = text
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => !Number.isNaN(n));
  return arr.length ? arr : undefined;
}
function statScalingToText(scaling: Record<string, number> | undefined): string {
  return scaling
    ? Object.entries(scaling)
        .map(([k, v]) => `${k}:${v}`)
        .join(", ")
    : "";
}
function parseStatScaling(text: string): Record<string, number> | undefined {
  const rec: Record<string, number> = {};
  for (const part of text.split(",")) {
    const [k, v] = part.split(":").map((s) => s.trim());
    if (!k || !v || Number.isNaN(Number(v))) continue;
    rec[k] = Number(v);
  }
  return Object.keys(rec).length ? rec : undefined;
}

function emptySkill(): SkillDef {
  return {
    skill_id: "",
    name: "",
    type: "attack",
    target: "enemy",
    max_level: 5,
    base_damage: [10, 12, 14, 16, 18],
    stat_scaling: { strength: 0.8 },
    level_scaling: 1,
    cost: { energy: 10 },
    cooldown: 1,
    description: "",
  };
}

export function SkillEditor() {
  const [file, setFile] = useState<SkillMetadataFile>({ skills: [] });
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();
  const [dmgText, setDmgText] = useState("");
  const [healText, setHealText] = useState("");
  const [statScalingText, setStatScalingText] = useState("");
  const [effectValueTexts, setEffectValueTexts] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const res = await loadMetadataJson("skill");
    if (res.ok && res.data) {
      const parsed = JSON.parse(res.data) as SkillMetadataFile;
      setFile(parsed);
      setSelectedIdx(parsed.skills.length ? 0 : -1);
    } else if (res.message) toast.error(res.message);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selected = selectedIdx >= 0 ? file.skills[selectedIdx] : undefined;

  useEffect(() => {
    if (!selected) return;
    setDmgText(numListToText(selected.base_damage));
    setHealText(numListToText(selected.heal));
    setStatScalingText(statScalingToText(selected.stat_scaling));
    setEffectValueTexts((selected.effects ?? []).map((e) => numListToText(e.value)));
  }, [selectedIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateSelected = (patch: Partial<SkillDef>) => {
    setFile((prev) => ({
      ...prev,
      skills: prev.skills.map((s, i) => (i === selectedIdx ? { ...s, ...patch } : s)),
    }));
  };

  const updateEffect = (idx: number, patch: Partial<SkillEffect>) => {
    const effects = [...(selected!.effects ?? [])];
    effects[idx] = { ...effects[idx], ...patch };
    updateSelected({ effects });
  };

  const addEffect = () => {
    const effects = [...(selected!.effects ?? [])];
    effects.push({ stat: "", value: [5], unit: "percent", duration: 1 });
    setEffectValueTexts((prev) => [...prev, "5"]);
    updateSelected({ effects });
  };

  const removeEffect = (idx: number) => {
    const effects = [...(selected!.effects ?? [])];
    effects.splice(idx, 1);
    setEffectValueTexts((prev) => prev.filter((_, i) => i !== idx));
    updateSelected({ effects });
  };

  const onEffectValueChange = (idx: number, text: string) => {
    setEffectValueTexts((prev) => prev.map((t, i) => (i === idx ? text : t)));
    const effects = [...(selected!.effects ?? [])];
    effects[idx] = { ...effects[idx], value: parseNumList(text) ?? [0] };
    updateSelected({ effects });
  };

  const save = () => {
    startTransition(async () => {
      const res = await saveMetadataJson("skill", JSON.stringify(file, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  if (loading) {
    return <div className="p-8 text-sm text-muted-foreground">스킬 데이터를 불러오는 중…</div>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <Card className="h-fit lg:sticky lg:top-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="size-5" /> 스킬 목록
          </CardTitle>
          <CardDescription>{file.skills.length}개의 스킬</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button
            variant="outline"
            onClick={() => {
              const sk = emptySkill();
              setFile((prev) => {
                setSelectedIdx(prev.skills.length);
                return { ...prev, skills: [...prev.skills, sk] };
              });
            }}
          >
            <Plus /> 새 스킬
          </Button>
          <div className="flex flex-col gap-1.5">
            {file.skills.map((sk, idx) => (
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
                  {sk.name || "이름 없음"}
                </button>
                <Badge variant="secondary" className="shrink-0">
                  {SKILL_TYPES.find((t) => t.value === sk.type)?.label ?? sk.type}
                </Badge>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${sk.skill_id} 삭제`}
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => {
                    const next = file.skills.filter((_, i) => i !== idx);
                    setFile({ ...file, skills: next });
                    if (selectedIdx === idx) {
                      setSelectedIdx(next.length ? Math.min(idx, next.length - 1) : -1);
                    }
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {file.skills.length === 0 && (
              <p className="text-sm text-muted-foreground">등록된 스킬이 없습니다.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {selected ? selected.name || "이름 없음" : "스킬 선택"}
          </h2>
          <Button onClick={save} disabled={pending}>
            <Save /> 스킬 저장
          </Button>
        </div>

        {selected ? (
          <Card>
            <CardContent className="grid gap-4 pt-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">skill_id (영문/숫자/밑줄)</label>
                  <Input
                    value={selected.skill_id}
                    onChange={(e) => updateSelected({ skill_id: e.target.value })}
                    placeholder="SK_POWER_STRIKE"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">이름</label>
                  <Input
                    value={selected.name}
                    onChange={(e) => updateSelected({ name: e.target.value })}
                    placeholder="강력한 일격"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">효과 유형 (type)</label>
                  <Select value={selected.type} onValueChange={(v) => updateSelected({ type: v as SkillType })}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SKILL_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">대상 (target)</label>
                  <Select value={selected.target} onValueChange={(v) => updateSelected({ target: v as SkillTarget })}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SKILL_TARGETS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">최대 레벨 (1~5)</label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={selected.max_level}
                    onChange={(e) => updateSelected({ max_level: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">습득 최소 레벨 (required_level)</label>
                  <Input
                    type="number"
                    min={1}
                    value={selected.required_level ?? 1}
                    onChange={(e) =>
                      updateSelected({ required_level: Math.max(1, Number(e.target.value)) })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    이 레벨부터 스킬 포인트로 해금할 수 있습니다.
                  </p>
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">속성 배율 (attribute_bonus)</label>
                  <Input
                    value={Object.entries(selected.attribute_bonus ?? {})
                      .map(([k, v]) => `${k}:${v}`)
                      .join(", ")}
                    onChange={(e) => {
                      const rec: Record<string, number> = {};
                      for (const part of e.target.value.split(",")) {
                        const [k, v] = part.split(":").map((s) => s.trim());
                        if (!k || !v || Number.isNaN(Number(v))) continue;
                        rec[k] = Number(v);
                      }
                      updateSelected({
                        attribute_bonus: Object.keys(rec).length ? rec : undefined,
                      });
                    }}
                    placeholder="undead:1.5"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">흡수율 (drain_ratio)</label>
                  <Input
                    type="number"
                    step={0.1}
                    min={0}
                    max={1}
                    value={selected.drain_ratio ?? 0}
                    onChange={(e) =>
                      updateSelected({ drain_ratio: Number(e.target.value) || undefined })
                    }
                    placeholder="0.5"
                  />
                </div>
              </div>

              {selected.type === "attack" && (
                <div className="grid gap-2">
                  <label className="text-sm font-medium">
                    기본 데미지 (랭크 배열, {selected.max_level}개)
                  </label>
                  <Input
                    value={dmgText}
                    onChange={(e) => {
                      setDmgText(e.target.value);
                      updateSelected({ base_damage: parseNumList(e.target.value) });
                    }}
                    placeholder="10, 12, 14, 16, 18"
                  />
                  <p className="text-xs text-muted-foreground">콤마로 구분해 입력하세요.</p>
                </div>
              )}
              {selected.type === "heal" && (
                <div className="grid gap-2">
                  <label className="text-sm font-medium">
                    회복량 (랭크 배열, {selected.max_level}개)
                  </label>
                  <Input
                    value={healText}
                    onChange={(e) => {
                      setHealText(e.target.value);
                      updateSelected({ heal: parseNumList(e.target.value) });
                    }}
                    placeholder="15, 22, 30, 40, 52"
                  />
                  <p className="text-xs text-muted-foreground">콤마로 구분해 입력하세요.</p>
                </div>
              )}

              <div className="rounded-lg border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">상태 효과 (effects)</span>
                  <Button variant="outline" size="sm" onClick={addEffect}>
                    <Plus /> 효과 추가
                  </Button>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {(selected.effects ?? []).map((eff, ei) => (
                    <div key={ei} className="grid grid-cols-2 items-end gap-2 rounded-md border p-2 sm:grid-cols-5">
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">대상 스탯</label>
                        <Input
                          value={eff.stat}
                          onChange={(e) => updateEffect(ei, { stat: e.target.value })}
                          placeholder="attack/defense"
                        />
                      </div>
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">값 (랭크 배열, {selected.max_level}개)</label>
                        <Input
                          value={effectValueTexts[ei] ?? ""}
                          onChange={(e) => onEffectValueChange(ei, e.target.value)}
                          placeholder="8, 10, 12, 14, 16"
                        />
                      </div>
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">단위</label>
                        <Select
                          value={eff.unit}
                          onValueChange={(v) => updateEffect(ei, { unit: v as "flat" | "percent" })}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="flat">flat</SelectItem>
                            <SelectItem value="percent">percent</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-1">
                        <label className="text-xs font-medium">지속 턴</label>
                        <Input
                          type="number"
                          min={0}
                          value={eff.duration ?? 0}
                          onChange={(e) => updateEffect(ei, { duration: Number(e.target.value) })}
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="효과 삭제"
                        onClick={() => removeEffect(ei)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {(selected.effects ?? []).length === 0 && (
                    <p className="text-xs text-muted-foreground">효과 없음</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">스탯 스케일링 (스탯:계수)</label>
                  <Input
                    value={statScalingText}
                    onChange={(e) => {
                      setStatScalingText(e.target.value);
                      updateSelected({ stat_scaling: parseStatScaling(e.target.value) });
                    }}
                    placeholder="strength:0.8, wisdom:0.3"
                  />
                  <p className="text-xs text-muted-foreground">콤마로 구분: 스탯키:계수</p>
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">레벨 스케일링</label>
                  <Input
                    type="number"
                    step={0.1}
                    value={selected.level_scaling ?? 0}
                    onChange={(e) => updateSelected({ level_scaling: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">소모 에너지 (cost.energy)</label>
                  <Input
                    type="number"
                    min={0}
                    value={selected.cost?.energy ?? 0}
                    onChange={(e) =>
                      updateSelected({ cost: { energy: Number(e.target.value) } })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">쿨다운 (턴)</label>
                  <Input
                    type="number"
                    min={0}
                    value={selected.cooldown ?? 0}
                    onChange={(e) => updateSelected({ cooldown: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="grid gap-2 rounded-lg border p-3">
                <label className="text-sm font-medium">조우율 배율 (encounter_mult — 선택)</label>
                <Input
                  value={(selected.encounter_mult ?? []).join(", ")}
                  onChange={(e) => {
                    const parsed = e.target.value
                      .split(",")
                      .map((t) => Number(t.trim()))
                      .filter((n) => !Number.isNaN(n));
                    updateSelected({ encounter_mult: parsed.length > 0 ? parsed : undefined });
                  }}
                  placeholder="0.85, 0.78, 0.72, 0.66, 0.6"
                />
                <p className="text-xs text-muted-foreground">
                  보유만으로 동적 조우 확률에 곱해집니다 (1 미만 = 감소). 랭크 배열 {selected.max_level}개.
                </p>
              </div>

              <div className="grid gap-2">
                <label className="text-sm font-medium">설명</label>
                <Textarea
                  value={selected.description ?? ""}
                  onChange={(e) => updateSelected({ description: e.target.value })}
                />
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              스킬을 선택하거나 새 스킬을 만들어 주세요.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}