"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Plus, RotateCcw, Save, Search, Skull, Sparkles, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { loadMetadataJson, saveMetadataJson } from "@/app/actions";
import {
  type MonsterAttributePreset,
  type MonsterDef,
  type MonsterDrop,
  type MonsterMetadataFile,
  type MonsterSkillAI,
  type MonsterStats,
} from "@/lib/game/adventure-defs";
import { cn } from "@/lib/utils";

type StatKey = keyof MonsterStats;

const STAT_KEYS: StatKey[] = ["hp", "attack", "defense", "magic", "speed"];
const STAT_LABELS: Record<StatKey, string> = {
  hp: "체력",
  attack: "공격",
  defense: "방어",
  magic: "마력",
  speed: "속도",
};

const TIER_ORDER = ["S", "A", "B", "C", "D", "F"] as const;

/** 등급별 스탯 상한 기본값 (프리셋 미설정 시 시드) */
const TIER_CAPS: Record<string, MonsterStats> = {
  S: { hp: 380, attack: 64, defense: 48, magic: 44, speed: 28 },
  A: { hp: 240, attack: 42, defense: 32, magic: 26, speed: 21 },
  B: { hp: 150, attack: 28, defense: 20, magic: 14, speed: 16 },
  C: { hp: 90, attack: 18, defense: 12, magic: 6, speed: 12 },
  D: { hp: 50, attack: 10, defense: 6, magic: 2, speed: 8 },
  F: { hp: 24, attack: 5, defense: 3, magic: 0, speed: 5 },
};

/** 등급 간 상한 비율 — 기준 등급 행 대비 배율 */
const TIER_SCALE: Record<string, number> = {
  S: 3.4,
  A: 2.4,
  B: 1.6,
  C: 1,
  D: 0.65,
  F: 0.35,
};

const DEFAULT_FLAVOR: Record<string, Partial<MonsterStats>> = {
  beast: { attack: 1.15, magic: 0.8, speed: 1.05 },
  aquatic: { hp: 1.15, defense: 1.1, speed: 0.9 },
  undead: { magic: 1.25, defense: 0.9, hp: 0.95 },
};

const DEFAULT_PRESET_SKILLS: Record<string, string[]> = {
  beast: ["SK_POWER_STRIKE", "SK_GUARD"],
  aquatic: ["SK_MAGIC_ARROW", "SK_SELF_HEAL"],
  undead: ["SK_MAGIC_ARROW", "SK_WEAKEN"],
};

const DEFAULT_PRESET_DROPS: Record<string, MonsterDrop[]> = {
  beast: [
    { item: "MAT_HERB_001", weight: 40, min: 1, max: 2 },
    { item: "MAT_WOLF_PELT", weight: 60, min: 1, max: 1 },
  ],
  aquatic: [
    { item: "MAT_FISH_001", weight: 50, min: 1, max: 3 },
    { item: "MAT_CRYSTAL_SHARD", weight: 20, min: 1, max: 1 },
  ],
  undead: [
    { item: "MAT_CRYSTAL_SHARD", weight: 45, min: 1, max: 2 },
    { item: "ITM_FATIGUE_POTION", weight: 30, min: 1, max: 1 },
  ],
};

const PRESET_HINTS: Record<string, string> = {
  beast: "strength 친화",
  aquatic: "ether 친화",
  undead: "ether 친화",
};

interface ObjectEntry {
  object_id: string;
  name: string;
}
interface ObjectMetadataFile {
  categories: Record<string, { objects: ObjectEntry[] }>;
}
interface SkillRefFile {
  skills: { skill_id: string; name: string }[];
}

function cloneCaps(src: Record<string, MonsterStats>): Record<string, MonsterStats> {
  return Object.fromEntries(Object.entries(src).map(([t, s]) => [t, { ...s }]));
}

function tierBase(tier: string): string {
  return TIER_ORDER.find((t) => tier.startsWith(t)) ?? "D";
}
function tierMod(tier: string): number {
  if (tier.endsWith("+")) return 1.1;
  if (tier.endsWith("-")) return 0.9;
  return 1;
}
function computeStats(tier: string, capsRow: MonsterStats, flavor: Partial<MonsterStats>): MonsterStats {
  const out = {} as MonsterStats;
  for (const k of STAT_KEYS) {
    out[k] = Math.round((capsRow[k] ?? 0) * tierMod(tier) * (flavor[k] ?? 1));
  }
  return out;
}
function autoRewards(level: number) {
  const l = Math.max(1, level || 1);
  return {
    exp_min: Math.round(l * 9),
    exp_max: Math.round(l * 12),
    gold_min: Math.round(l * 4.5),
    gold_max: Math.round(l * 7.5),
  };
}
/** 기준 등급 행을 기준으로 나머지 등급 행을 TIER_SCALE 비율로 재계산한다. */
function deriveRows(base: string, baseRow: MonsterStats): Record<string, MonsterStats> {
  const baseScale = TIER_SCALE[base];
  const next: Record<string, MonsterStats> = {};
  for (const t of TIER_ORDER) {
    if (t === base) {
      next[t] = { ...baseRow };
      continue;
    }
    const row = {} as MonsterStats;
    for (const k of STAT_KEYS) {
      row[k] = Math.max(0, Math.round(((baseRow[k] ?? 0) * TIER_SCALE[t]) / baseScale));
    }
    next[t] = row;
  }
  return next;
}

/** skills를 정규화된 AI 객체 배열로 변환 (문자열 호환) */
function skillAiList(mon: Pick<MonsterDef, "skills">): MonsterSkillAI[] {
  return (mon.skills ?? []).map((s) =>
    typeof s === "string" ? { skill_id: s, use_rate: 0.3, cooldown: 0 } : { ...s }
  );
}

function defaultPreset(key: string): MonsterAttributePreset {
  return {
    key,
    label: key,
    hint: PRESET_HINTS[key],
    base_grade: "C",
    tier_caps: cloneCaps(TIER_CAPS),
    flavor: { ...(DEFAULT_FLAVOR[key] ?? {}) },
    skills: [...(DEFAULT_PRESET_SKILLS[key] ?? [])],
    drops: (DEFAULT_PRESET_DROPS[key] ?? []).map((d) => ({ ...d })),
  };
}

function nextMonsterId(monsters: MonsterDef[]): string {
  const used = new Set(monsters.map((m) => m.id));
  let n = 1;
  while (used.has(`ENC_CUSTOM_${n}`)) n++;
  return `ENC_CUSTOM_${n}`;
}

/** 프리셋 기준으로 새 몬스터 draft를 자동 생성한다 (스탯·보상·스킬·드롭 자동 채움). */
function monsterFromPreset(preset: MonsterAttributePreset, id: string): MonsterDef {
  const base = preset.base_grade ?? "C";
  const tier = `${base}+`;
  return {
    id,
    name: "",
    tier,
    level: 5,
    stats: computeStats(tier, preset.tier_caps?.[base] ?? TIER_CAPS[base], preset.flavor ?? {}),
    skills: (preset.skills ?? []).map((skill_id) => ({ skill_id, use_rate: 0.3, cooldown: 0 })),
    rewards: { ...autoRewards(5), drops: (preset.drops ?? []).map((d) => ({ ...d })) },
    description: "",
    spawn_weight: 30,
    attribute: preset.key,
  };
}

export function MonsterEditor() {
  const [file, setFile] = useState<MonsterMetadataFile>({ monsters: [] });
  const [objects, setObjects] = useState<ObjectMetadataFile>({ categories: {} });
  const [skills, setSkills] = useState<SkillRefFile>({ skills: [] });
  const [mainTab, setMainTab] = useState<"list" | "preset">("list");
  const [attrTab, setAttrTab] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);
  const [presetSel, setPresetSel] = useState<string>("beast");
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [monRes, skRes, objRes] = await Promise.all([
      loadMetadataJson("monster"),
      loadMetadataJson("skill"),
      loadMetadataJson("object"),
    ]);
    if (monRes.ok && monRes.data) {
      const parsed = JSON.parse(monRes.data) as MonsterMetadataFile;
      if (!parsed.presets?.length) {
        // attribute_defs(데이터 주도 속성 정의부)를 우선 시드하고, 없으면 코드 폴백 3종
        const attrIds = parsed.attribute_defs?.length
          ? parsed.attribute_defs.map((a) => a.id)
          : ["beast", "aquatic", "undead"];
        parsed.presets = attrIds.map(defaultPreset);
      }
      setFile(parsed);
      setSelectedIdx(parsed.monsters.length ? 0 : -1);
      setPresetSel(parsed.presets[0]?.key ?? "beast");
    } else if (monRes.message) toast.error(monRes.message);
    if (skRes.ok && skRes.data) setSkills(JSON.parse(skRes.data) as SkillRefFile);
    if (objRes.ok && objRes.data) setObjects(JSON.parse(objRes.data) as ObjectMetadataFile);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const presets = useMemo(() => file.presets ?? [], [file.presets]);
  const selected = selectedIdx >= 0 ? file.monsters[selectedIdx] : undefined;
  const allObjects = useMemo(
    () => Object.values(objects.categories).flatMap((c) => c.objects),
    [objects]
  );
  const skillName = useCallback(
    (id: string) => skills.skills.find((s) => s.skill_id === id)?.name ?? id,
    [skills]
  );

  const updateSelected = (patch: Partial<MonsterDef>) => {
    setFile((prev) => ({
      ...prev,
      monsters: prev.monsters.map((m, i) => (i === selectedIdx ? { ...m, ...patch } : m)),
    }));
  };

  const presetOf = (key: string | undefined) =>
    presets.find((p) => p.key === key) ?? presets[0];

  const applyTier = (tier: string) => {
    if (!selected) return;
    const p = presetOf(selected.attribute);
    updateSelected({
      tier,
      stats: computeStats(
        tier,
        p?.tier_caps?.[tierBase(tier)] ?? TIER_CAPS[tierBase(tier)],
        p?.flavor ?? {}
      ),
    });
  };

  const applyLevel = (level: number) => {
    if (!selected) return;
    updateSelected({ level, rewards: { ...selected.rewards, ...autoRewards(level) } });
  };

  const applyAttr = (attr: string) => {
    if (!selected) return;
    const p = presetOf(attr);
    updateSelected({
      attribute: attr,
      stats: computeStats(
        selected.tier,
        p?.tier_caps?.[tierBase(selected.tier)] ?? TIER_CAPS[tierBase(selected.tier)],
        p?.flavor ?? {}
      ),
      skills: (p?.skills ?? []).map((skill_id) => ({ skill_id, use_rate: 0.3, cooldown: 0 })),
      rewards: { ...selected.rewards, drops: (p?.drops ?? []).map((d) => ({ ...d })) },
    });
  };

  const toggleSkill = (skillId: string) => {
    if (!selected) return;
    const cur = skillAiList(selected);
    const next = cur.some((s) => s.skill_id === skillId)
      ? cur.filter((s) => s.skill_id !== skillId)
      : [...cur, { skill_id: skillId, use_rate: 0.3, cooldown: 0 }];
    updateSelected({ skills: next });
  };

  const updateSkillAi = (skillId: string, patch: Partial<MonsterSkillAI>) => {
    if (!selected) return;
    updateSelected({
      skills: skillAiList(selected).map((s) =>
        s.skill_id === skillId ? { ...s, ...patch } : s
      ),
    });
  };

  const updateDrop = (idx: number, patch: Partial<MonsterDrop>) => {
    if (!selected) return;
    const drops = [...(selected.rewards.drops ?? [])];
    drops[idx] = { ...drops[idx], ...patch };
    updateSelected({ rewards: { ...selected.rewards, drops } });
  };

  const addDrop = () => {
    if (!selected) return;
    const drops = [...(selected.rewards.drops ?? []), { item: "", weight: 10, min: 1, max: 1 }];
    updateSelected({ rewards: { ...selected.rewards, drops } });
  };

  const removeDrop = (idx: number) => {
    if (!selected) return;
    const drops = (selected.rewards.drops ?? []).filter((_, i) => i !== idx);
    updateSelected({ rewards: { ...selected.rewards, drops } });
  };

  const addMonster = () => {
    const p = presetOf(presetSel);
    const mon = monsterFromPreset(
      p ?? defaultPreset("beast"),
      nextMonsterId(file.monsters)
    );
    setFile((prev) => {
      setSelectedIdx(prev.monsters.length);
      return { ...prev, monsters: [...prev.monsters, mon] };
    });
    setMainTab("list");
  };

  const deleteMonster = (idx: number) => {
    const next = file.monsters.filter((_, i) => i !== idx);
    setFile({ ...file, monsters: next });
    if (selectedIdx === idx) {
      setSelectedIdx(next.length ? Math.min(idx, next.length - 1) : -1);
    }
  };

  const updatePreset = (key: string, patch: Partial<MonsterAttributePreset>) => {
    setFile((prev) => ({
      ...prev,
      presets: (prev.presets ?? []).map((p) => (p.key === key ? { ...p, ...patch } : p)),
    }));
  };

  const editCapsCell = (tier: string, key: StatKey, value: number) => {
    const p = presetOf(presetSel);
    if (!p) return;
    const base = p.base_grade ?? "C";
    const caps = { ...cloneCaps(TIER_CAPS), ...cloneCaps(p.tier_caps ?? {}) };
    if (tier === base) {
      updatePreset(presetSel, { tier_caps: deriveRows(base, { ...caps[base], [key]: value }) });
      return;
    }
    updatePreset(presetSel, { tier_caps: { ...caps, [tier]: { ...caps[tier], [key]: value } } });
  };

  const changeBaseGrade = (grade: string) => {
    const p = presetOf(presetSel);
    if (!p) return;
    const caps = { ...cloneCaps(TIER_CAPS), ...cloneCaps(p.tier_caps ?? {}) };
    updatePreset(presetSel, { base_grade: grade, tier_caps: deriveRows(grade, caps[grade]) });
  };

  const togglePresetSkill = (skillId: string) => {
    const p = presetOf(presetSel);
    if (!p) return;
    const cur = p.skills ?? [];
    updatePreset(presetSel, {
      skills: cur.includes(skillId) ? cur.filter((s) => s !== skillId) : [...cur, skillId],
    });
  };

  const updatePresetDrop = (idx: number, patch: Partial<MonsterDrop>) => {
    const p = presetOf(presetSel);
    if (!p) return;
    const drops = [...(p.drops ?? [])];
    drops[idx] = { ...drops[idx], ...patch };
    updatePreset(presetSel, { drops });
  };

  const addPresetDrop = () => {
    const p = presetOf(presetSel);
    if (!p) return;
    updatePreset(presetSel, { drops: [...(p.drops ?? []), { item: "", weight: 10, min: 1, max: 1 }] });
  };

  const removePresetDrop = (idx: number) => {
    const p = presetOf(presetSel);
    if (!p) return;
    updatePreset(presetSel, { drops: (p.drops ?? []).filter((_, i) => i !== idx) });
  };

  const addPreset = () => {
    const used = new Set(presets.map((p) => p.key));
    let n = presets.length + 1;
    while (used.has(`custom_${n}`)) n++;
    const key = `custom_${n}`;
    setFile((prev) => ({
      ...prev,
      presets: [
        ...(prev.presets ?? []),
        {
          key,
          label: `새 프리셋 ${n}`,
          hint: "설명을 입력하세요",
          base_grade: "C",
          tier_caps: cloneCaps(TIER_CAPS),
          flavor: {},
          skills: [],
          drops: [],
        },
      ],
    }));
    setPresetSel(key);
  };

  const removePreset = (key: string) => {
    if (!key.startsWith("custom_")) {
      toast.error("기본 속성 프리셋은 삭제할 수 없습니다.");
      return;
    }
    const users = file.monsters.filter((m) => m.attribute === key).length;
    if (users > 0) {
      toast.error(`이 프리셋을 사용하는 몬스터가 ${users}마리 있습니다.`);
      return;
    }
    setFile((prev) => ({ ...prev, presets: (prev.presets ?? []).filter((p) => p.key !== key) }));
    if (presetSel === key) setPresetSel(presets[0]?.key ?? "beast");
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: file.monsters.length };
    for (const p of presets) {
      c[p.key] = file.monsters.filter((m) => m.attribute === p.key).length;
    }
    return c;
  }, [file.monsters, presets]);

  const visible = file.monsters.filter(
    (m) =>
      (attrTab === "all" || m.attribute === attrTab) &&
      (query.trim() === "" || (m.name || "").toLowerCase().includes(query.trim().toLowerCase()))
  );

  const save = () => {
    startTransition(async () => {
      const res = await saveMetadataJson("monster", JSON.stringify(file, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  if (loading) {
    return <div className="p-8 text-sm text-muted-foreground">몬스터 데이터를 불러오는 중…</div>;
  }

  const selPreset = presetOf(presetSel);
  const selPresetLabel = selPreset?.label ?? presetSel;
  const isNewMonster = selected !== undefined && !selected.name;

  return (
    <Tabs value={mainTab} onValueChange={(v) => setMainTab(v as "list" | "preset")}>
      <div className="flex items-center justify-between gap-6">
        <TabsList>
          <TabsTrigger value="list">몬스터 목록</TabsTrigger>
          <TabsTrigger value="preset">몬스터 프리셋</TabsTrigger>
        </TabsList>
        {mainTab === "preset" && (
          <div className="flex min-w-0 flex-1 items-center gap-3 xl:pl-[364px]">
            <h2 className="min-w-0 flex-1 text-lg font-semibold">
              <input
                value={selPresetLabel}
                onChange={(e) => updatePreset(presetSel, { label: e.target.value })}
                className="w-full rounded-md border-transparent bg-transparent px-1 hover:border-input focus:border-input focus:outline-none"
                aria-label="프리셋 이름"
              />
            </h2>
            <Button onClick={save} disabled={pending} className="shrink-0">
              <Wand2 /> 프리셋 저장
            </Button>
          </div>
        )}
      </div>

      <TabsContent value="list" className="mt-4">
        <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
          <Card className="h-fit xl:sticky xl:top-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Skull className="size-5" /> 몬스터 목록
              </CardTitle>
              <CardDescription>{file.monsters.length}마리 · 한 줄 카드 (id 숨김)</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Button variant="outline" onClick={addMonster}>
                <Plus /> 새 몬스터
              </Button>

              <div className="flex flex-wrap items-center gap-1">
                {[{ key: "all", label: "전체" }, ...presets].map((a) => (
                  <button
                    key={a.key}
                    onClick={() => setAttrTab(a.key)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      attrTab === a.key
                        ? "border-primary bg-primary/10 text-primary"
                        : "hover:bg-accent"
                    )}
                  >
                    {a.label} {counts[a.key] ?? 0}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="이름 검색"
                  className="pl-8"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <button
                  onClick={addMonster}
                  className={cn(
                    "group flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-left transition-colors",
                    "hover:border-primary hover:bg-primary/5"
                  )}
                >
                  <Sparkles className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    새 몬스터 ({presetOf(presetSel)?.label ?? presetSel} 프리셋 자동완성)
                  </span>
                </button>
                {visible.map((mon) => {
                  const idx = file.monsters.indexOf(mon);
                  return (
                    <div
                      key={`${mon.id}-${idx}`}
                      className={cn(
                        "group flex items-center gap-2 rounded-md border px-3 py-2 transition-colors",
                        idx === selectedIdx ? "border-primary bg-primary/10" : "hover:bg-accent"
                      )}
                    >
                      <button
                        onClick={() => setSelectedIdx(idx)}
                        className="min-w-0 flex-1 truncate text-left text-sm font-medium"
                      >
                        {mon.name || "이름 없음"}
                      </button>
                      <Badge variant="secondary" className="shrink-0">
                        {mon.tier}
                      </Badge>
                      <span className="shrink-0 text-xs text-muted-foreground">Lv{mon.level}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`${mon.name || mon.id} 삭제`}
                        className="opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={() => deleteMonster(idx)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  );
                })}
                {visible.length === 0 && (
                  <p className="text-sm text-muted-foreground">검색 결과가 없습니다.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                {isNewMonster && <Sparkles className="size-5 text-primary" />}
                {selected ? selected.name || "새 몬스터" : "몬스터 선택"}
              </h2>
              <Button onClick={save} disabled={pending}>
                <Save /> 몬스터 저장
              </Button>
            </div>

            {selected ? (
              <>
                {isNewMonster && (
                  <div className="rounded-lg border border-primary/40 bg-primary/5 px-4 py-3 text-sm">
                    등급·속성·레벨을 바꾸면 <b>스탯·보상·스킬·드롭이 즉시 자동 채워집니다.</b> 모든
                    값은 이후 수동 수정 가능합니다.
                  </div>
                )}

                <Card>
                  <CardContent className="grid gap-4 pt-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid gap-2">
                        <label className="text-sm font-medium">id (영문/숫자/밑줄)</label>
                        <Input
                          value={selected.id}
                          onChange={(e) => updateSelected({ id: e.target.value })}
                          placeholder="ENC_FOREST_WOLF"
                        />
                      </div>
                      <div className="grid gap-2">
                        <label className="text-sm font-medium">이름</label>
                        <Input
                          value={selected.name}
                          onChange={(e) => updateSelected({ name: e.target.value })}
                          placeholder="숲 늑대"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <div className="grid gap-2">
                        <label className="text-sm font-medium">등급</label>
                        <Select value={selected.tier} onValueChange={applyTier}>
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {TIER_ORDER.map((base) => (
                              <SelectGroup key={base}>
                                <SelectLabel>{base} 등급</SelectLabel>
                                <SelectItem value={base}>{base}</SelectItem>
                                <SelectItem value={`${base}+`}>{base}+</SelectItem>
                                <SelectItem value={`${base}-`}>{base}-</SelectItem>
                              </SelectGroup>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2">
                        <label className="text-sm font-medium">레벨</label>
                        <Input
                          type="number"
                          min={1}
                          value={selected.level}
                          onChange={(e) => applyLevel(Number(e.target.value))}
                        />
                      </div>
                      <div className="grid gap-2">
                        <label className="text-sm font-medium">속성</label>
                        <Select
                          value={selected.attribute ?? presets[0]?.key ?? "beast"}
                          onValueChange={applyAttr}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {presets.map((a) => (
                              <SelectItem key={a.key} value={a.key}>
                                {a.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2">
                        <label className="text-sm font-medium">조우 가중치</label>
                        <Input
                          type="number"
                          min={0}
                          value={selected.spawn_weight ?? 30}
                          onChange={(e) =>
                            updateSelected({ spawn_weight: Number(e.target.value) })
                          }
                        />
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <label className="text-sm font-medium">설명</label>
                      <Textarea
                        rows={2}
                        value={selected.description ?? ""}
                        onChange={(e) => updateSelected({ description: e.target.value })}
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="grid gap-3 pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">기본 스탯</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => applyTier(selected.tier)}
                      >
                        <RotateCcw /> 등급 최대치 재적용
                      </Button>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {STAT_KEYS.map((k) => (
                        <div key={k} className="grid gap-1">
                          <label className="text-xs font-medium text-muted-foreground">
                            {STAT_LABELS[k]}
                          </label>
                          <Input
                            type="number"
                            min={0}
                            className="h-8"
                            value={selected.stats[k]}
                            onChange={(e) =>
                              updateSelected({
                                stats: { ...selected.stats, [k]: Number(e.target.value) },
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {selected.tier} 등급 상한 ×{" "}
                      {presetOf(selected.attribute)?.label ?? selected.attribute} 특화 보정 적용값
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="grid gap-3 pt-4">
                    <span className="text-sm font-medium">보유 스킬 (AI)</span>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {skills.skills.map((s) => (
                        <label key={s.skill_id} className="flex items-center gap-1.5 text-sm">
                          <Checkbox
                            checked={skillAiList(selected).some((ai) => ai.skill_id === s.skill_id)}
                            onCheckedChange={() => toggleSkill(s.skill_id)}
                          />
                          <span className="truncate">{s.name}</span>
                        </label>
                      ))}
                    </div>
                    {skills.skills.length === 0 && (
                      <p className="text-xs text-muted-foreground">스킬 없음</p>
                    )}
                    <div className="flex flex-col gap-1.5">
                      {skillAiList(selected).map((ai) => (
                        <div
                          key={ai.skill_id}
                          className="flex items-center gap-2 rounded-md border px-2.5 py-1.5"
                        >
                          <span className="min-w-0 flex-1 truncate text-sm">
                            {skillName(ai.skill_id)}
                            <span className="ml-1.5 hidden text-xs text-muted-foreground sm:inline">
                              {ai.skill_id}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">발동</span>
                          <Input
                            type="number"
                            min={0}
                            max={1}
                            step={0.05}
                            className="h-8 w-16"
                            value={ai.use_rate ?? 0.3}
                            onChange={(e) =>
                              updateSkillAi(ai.skill_id, {
                                use_rate: Math.min(1, Math.max(0, Number(e.target.value))),
                              })
                            }
                          />
                          <span className="shrink-0 text-xs text-muted-foreground">재사용</span>
                          <Input
                            type="number"
                            min={0}
                            className="h-8 w-14"
                            value={ai.cooldown ?? 0}
                            onChange={(e) =>
                              updateSkillAi(ai.skill_id, {
                                cooldown: Math.max(0, Number(e.target.value)),
                              })
                            }
                          />
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="스킬 제거"
                            onClick={() => toggleSkill(ai.skill_id)}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="grid gap-3 pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">전투 보상</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          updateSelected({ rewards: { ...selected.rewards, ...autoRewards(selected.level) } })
                        }
                      >
                        <RotateCcw /> 레벨 기준 기본값
                      </Button>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {(
                        [
                          ["exp_min", "경험치 min"],
                          ["exp_max", "경험치 max"],
                          ["gold_min", "골드 min"],
                          ["gold_max", "골드 max"],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key} className="grid gap-1">
                          <label className="text-xs font-medium text-muted-foreground">{label}</label>
                          <Input
                            type="number"
                            min={0}
                            className="h-8"
                            value={selected.rewards[key]}
                            onChange={(e) =>
                              updateSelected({
                                rewards: { ...selected.rewards, [key]: Number(e.target.value) },
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">드롭 목록</span>
                      <Button variant="outline" size="sm" onClick={addDrop}>
                        <Plus /> 추가
                      </Button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {(selected.rewards.drops ?? []).map((drop, di) => (
                        <div
                          key={di}
                          className="grid grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_3.5rem_auto] items-center gap-2 rounded-md border px-2.5 py-1.5"
                        >
                          <Select
                            value={drop.item}
                            onValueChange={(v) => updateDrop(di, { item: v })}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="아이템 선택" />
                            </SelectTrigger>
                            <SelectContent>
                              {allObjects.map((o) => (
                                <SelectItem key={o.object_id} value={o.object_id}>
                                  {o.name}
                                  <span className="ml-1.5 hidden text-xs text-muted-foreground sm:inline">
                                    {o.object_id}
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Input
                            type="number"
                            min={0}
                            className="h-8"
                            aria-label="weight"
                            value={drop.weight}
                            onChange={(e) => updateDrop(di, { weight: Number(e.target.value) })}
                          />
                          <Input
                            type="number"
                            min={0}
                            className="h-8"
                            aria-label="min"
                            value={drop.min}
                            onChange={(e) => updateDrop(di, { min: Number(e.target.value) })}
                          />
                          <Input
                            type="number"
                            min={0}
                            className="h-8"
                            aria-label="max"
                            value={drop.max}
                            onChange={(e) => updateDrop(di, { max: Number(e.target.value) })}
                          />
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="드롭 삭제"
                            onClick={() => removeDrop(di)}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ))}
                      {(selected.rewards.drops ?? []).length === 0 && (
                        <p className="text-xs text-muted-foreground">드롭 항목 없음</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </>
            ) : (
              <Card>
                <CardContent className="p-8 text-center text-sm text-muted-foreground">
                  몬스터를 선택하거나 새 몬스터를 만들어 주세요.
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </TabsContent>

      <TabsContent value="preset" className="mt-4">
        <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
          <Card className="flex flex-col">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>속성 프리셋 목록</CardTitle>
                <Button variant="outline" size="sm" onClick={addPreset}>
                  <Plus /> 추가
                </Button>
              </div>
              <CardDescription>속성별 자동완성 원천 데이터</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-1.5">
              {presets.map((p) => (
                <div
                  key={p.key}
                  className={cn(
                    "group flex items-center gap-2 rounded-md border px-3 py-2 transition-colors",
                    presetSel === p.key ? "border-primary bg-primary/10" : "hover:bg-accent"
                  )}
                >
                  <button
                    onClick={() => setPresetSel(p.key)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-sm font-medium">{p.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.hint || p.key}
                    </span>
                  </button>
                  <Badge variant="secondary" className="shrink-0">
                    몬스터 {counts[p.key] ?? 0}
                  </Badge>
                  <Badge variant="outline" className="shrink-0">
                    스킬 {(p.skills ?? []).length}
                  </Badge>
                  {p.key.startsWith("custom_") && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`${p.label} 삭제`}
                      className="opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={() => removePreset(p.key)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="flex min-w-0 flex-col gap-4">
            <Card>
              <CardContent className="grid gap-4 pt-4">
                <span className="text-sm font-medium">등급별 스탯 상한</span>
                <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
                  <div className="rounded-lg border p-3">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-muted-foreground">
                          <th className="pr-2 text-left font-medium">등급</th>
                          {STAT_KEYS.map((k) => (
                            <th key={k} className="px-1 pb-1 font-medium">
                              {STAT_LABELS[k]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {TIER_ORDER.slice()
                          .reverse()
                          .map((t) => (
                            <tr
                              key={t}
                              className={cn(t === (selPreset?.base_grade ?? "C") && "bg-primary/5")}
                            >
                              <td className="pr-2 align-middle font-semibold">{t}</td>
                              {STAT_KEYS.map((k) => (
                                <td key={k} className="px-0.5 py-0.5">
                                  <Input
                                    type="number"
                                    min={0}
                                    className="h-7 w-full min-w-12 px-1.5 text-xs"
                                    value={
                                      (selPreset?.tier_caps ?? TIER_CAPS)[t]?.[k] ??
                                      TIER_CAPS[t]?.[k] ??
                                      0
                                    }
                                    onChange={(e) => editCapsCell(t, k, Number(e.target.value))}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3">
                    <div className="grid gap-1.5">
                      <label className="text-xs font-medium">기준 등급</label>
                      <Select
                        value={selPreset?.base_grade ?? "C"}
                        onValueChange={changeBaseGrade}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TIER_ORDER.map((t) => (
                            <SelectItem key={t} value={t}>
                              {t}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      <b className="text-foreground">기준 등급 행의 값을 바꾸면</b> 나머지 등급이
                      즉시 아래 비율로 자동 계산됩니다.
                      <br />
                      S 3.4 · A 2.4 · B 1.6 · C 1.0 · D 0.65 · F 0.35
                    </p>
                    <p className="mt-auto text-xs text-muted-foreground">
                      기준 행은 배경색으로 표시됩니다. 몬스터 등급 선택 시 이 표의 상한값(+등급 ×1.1
                      / −등급 ×0.9)이 자동 채움에 사용됩니다.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border p-3">
                  <p className="text-xs font-medium">특화 보정 (상한값 배율)</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {STAT_KEYS.map((k) => (
                      <div key={k} className="grid gap-1">
                        <label className="text-xs font-medium text-muted-foreground">
                          {STAT_LABELS[k]}
                        </label>
                        <Input
                          type="number"
                          step={0.05}
                          className="h-8"
                          value={selPreset?.flavor?.[k] ?? 1}
                          onChange={(e) =>
                            updatePreset(presetSel, {
                              flavor: {
                                ...(selPreset?.flavor ?? {}),
                                [k]: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="grid gap-3 pt-4">
                <span className="text-sm font-medium">
                  기본 스킬 (이 프리셋으로 새 몬스터 추가 시 자동 체크)
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {skills.skills.map((s) => (
                    <label key={s.skill_id} className="flex items-center gap-1.5 text-sm">
                      <Checkbox
                        checked={(selPreset?.skills ?? []).includes(s.skill_id)}
                        onCheckedChange={() => togglePresetSkill(s.skill_id)}
                      />
                      <span className="truncate">{s.name}</span>
                    </label>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="grid gap-3 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    기본 드롭 (이 프리셋으로 새 몬스터 추가 시 자동 등록)
                  </span>
                  <Button variant="outline" size="sm" onClick={addPresetDrop}>
                    <Plus /> 추가
                  </Button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {(selPreset?.drops ?? []).map((drop, di) => (
                    <div
                      key={di}
                      className="grid grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_3.5rem_auto] items-center gap-2 rounded-md border px-2.5 py-1.5"
                    >
                      <Select
                        value={drop.item}
                        onValueChange={(v) => updatePresetDrop(di, { item: v })}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="아이템 선택" />
                        </SelectTrigger>
                        <SelectContent>
                          {allObjects.map((o) => (
                            <SelectItem key={o.object_id} value={o.object_id}>
                              {o.name}
                              <span className="ml-1.5 hidden text-xs text-muted-foreground sm:inline">
                                {o.object_id}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        min={0}
                        className="h-8"
                        aria-label="weight"
                        value={drop.weight}
                        onChange={(e) => updatePresetDrop(di, { weight: Number(e.target.value) })}
                      />
                      <Input
                        type="number"
                        min={0}
                        className="h-8"
                        aria-label="min"
                        value={drop.min}
                        onChange={(e) => updatePresetDrop(di, { min: Number(e.target.value) })}
                      />
                      <Input
                        type="number"
                        min={0}
                        className="h-8"
                        aria-label="max"
                        value={drop.max}
                        onChange={(e) => updatePresetDrop(di, { max: Number(e.target.value) })}
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="드롭 삭제"
                        onClick={() => removePresetDrop(di)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {(selPreset?.drops ?? []).length === 0 && (
                    <p className="text-xs text-muted-foreground">기본 드롭 없음</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );
}
