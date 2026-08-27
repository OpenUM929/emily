"use client";

import { useMemo, useState } from "react";
import { Plus, RotateCcw, Search, Skull, Sparkles, Trash2, Wand2 } from "lucide-react";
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
import { cn } from "@/lib/utils";

type StatKey = "hp" | "attack" | "defense" | "magic" | "speed";
type Stats = Record<StatKey, number>;

interface DropRow {
  item: string;
  weight: number;
  min: number;
  max: number;
}
interface SkillAiRow {
  skill_id: string;
  use_rate: number;
  cooldown: number;
}
interface MonDraft {
  id: string;
  name: string;
  tier: string;
  level: number;
  attribute: string;
  spawn_weight: number;
  description: string;
  stats: Stats;
  skills: SkillAiRow[];
  rewards: { exp_min: number; exp_max: number; gold_min: number; gold_max: number };
  drops: DropRow[];
}
interface PresetDef {
  key: string;
  label: string;
  hint: string;
}

const STAT_KEYS: StatKey[] = ["hp", "attack", "defense", "magic", "speed"];
const STAT_LABELS: Record<StatKey, string> = {
  hp: "체력",
  attack: "공격",
  defense: "방어",
  magic: "마력",
  speed: "속도",
};

const SKILLS = [
  { id: "SK_POWER_STRIKE", name: "강력한 일격", type: "attack" },
  { id: "SK_MAGIC_ARROW", name: "마력 화살", type: "attack" },
  { id: "SK_SELF_HEAL", name: "자기 회복", type: "heal" },
  { id: "SK_GUARD", name: "방어 태세", type: "buff" },
  { id: "SK_WEAKEN", name: "약화", type: "debuff" },
  { id: "SK_STEALTH", name: "은신의 인장", type: "buff" },
];

const OBJECT_OPTIONS = [
  { id: "MAT_HERB_001", name: "들풀" },
  { id: "MAT_FISH_001", name: "호수 물고기" },
  { id: "MAT_WOLF_PELT", name: "늑대 가죽" },
  { id: "MAT_SLIME_GEL", name: "슬라임 젤" },
  { id: "MAT_CRYSTAL_SHARD", name: "수정 파편" },
  { id: "ITM_FATIGUE_POTION", name: "피로 회복 물약" },
];

const TIER_ORDER = ["S", "A", "B", "C", "D", "F"] as const;

const TIER_CAPS: Record<string, Stats> = {
  S: { hp: 380, attack: 64, defense: 48, magic: 44, speed: 28 },
  A: { hp: 240, attack: 42, defense: 32, magic: 26, speed: 21 },
  B: { hp: 150, attack: 28, defense: 20, magic: 14, speed: 16 },
  C: { hp: 90, attack: 18, defense: 12, magic: 6, speed: 12 },
  D: { hp: 50, attack: 10, defense: 6, magic: 2, speed: 8 },
  F: { hp: 24, attack: 5, defense: 3, magic: 0, speed: 5 },
};

const TIER_SCALE: Record<string, number> = {
  S: 3.4,
  A: 2.4,
  B: 1.6,
  C: 1,
  D: 0.65,
  F: 0.35,
};

const INITIAL_PRESETS: PresetDef[] = [
  { key: "beast", label: "야수", hint: "strength 친화" },
  { key: "aquatic", label: "수생", hint: "ether 친화" },
  { key: "undead", label: "언데드", hint: "ether 친화" },
];

const FLAVOR: Record<string, Partial<Stats>> = {
  beast: { attack: 1.15, magic: 0.8, speed: 1.05 },
  aquatic: { hp: 1.15, defense: 1.1, speed: 0.9 },
  undead: { magic: 1.25, defense: 0.9, hp: 0.95 },
};

const INITIAL_PRESET_SKILLS: Record<string, string[]> = {
  beast: ["SK_POWER_STRIKE", "SK_GUARD"],
  aquatic: ["SK_MAGIC_ARROW", "SK_SELF_HEAL"],
  undead: ["SK_MAGIC_ARROW", "SK_WEAKEN"],
};

const INITIAL_PRESET_DROPS: Record<string, DropRow[]> = {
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

function cloneCaps(src: Record<string, Stats>): Record<string, Stats> {
  return Object.fromEntries(Object.entries(src).map(([t, s]) => [t, { ...s }]));
}

const MONSTERS: MonDraft[] = [
  {
    id: "ENC_FOREST_WOLF",
    name: "숲 늑대",
    tier: "D",
    level: 3,
    attribute: "beast",
    spawn_weight: 50,
    description: "입구의 숲을 배회하는 작은 늑대.",
    stats: { hp: 30, attack: 12, defense: 8, magic: 0, speed: 10 },
    skills: [{ skill_id: "SK_POWER_STRIKE", use_rate: 0.35, cooldown: 2 }],
    rewards: { exp_min: 15, exp_max: 25, gold_min: 10, gold_max: 20 },
    drops: [
      { item: "MAT_HERB_001", weight: 40, min: 1, max: 2 },
      { item: "MAT_WOLF_PELT", weight: 60, min: 1, max: 1 },
    ],
  },
  {
    id: "ENC_LAKE_MONSTER",
    name: "호수 괴물",
    tier: "C",
    level: 5,
    attribute: "aquatic",
    spawn_weight: 30,
    description: "호수 깊은 곳에 서식하는 거대한 그림자.",
    stats: { hp: 80, attack: 16, defense: 14, magic: 4, speed: 9 },
    skills: [{ skill_id: "SK_MAGIC_ARROW", use_rate: 0.3, cooldown: 1 }],
    rewards: { exp_min: 40, exp_max: 55, gold_min: 22, gold_max: 38 },
    drops: [{ item: "MAT_FISH_001", weight: 70, min: 1, max: 3 }],
  },
  {
    id: "ENC_TOWER_GHOST",
    name: "탑의 유령",
    tier: "B",
    level: 8,
    attribute: "undead",
    spawn_weight: 20,
    description: "고탑을 떠도는 미지의 존재.",
    stats: { hp: 120, attack: 20, defense: 16, magic: 22, speed: 14 },
    skills: [
      { skill_id: "SK_MAGIC_ARROW", use_rate: 0.4, cooldown: 1 },
      { skill_id: "SK_WEAKEN", use_rate: 0.25, cooldown: 3 },
    ],
    rewards: { exp_min: 70, exp_max: 95, gold_min: 40, gold_max: 65 },
    drops: [{ item: "MAT_TOWER_KEY", weight: 100, min: 1, max: 1 }],
  },
  {
    id: "ENC_LAKE_KING",
    name: "호수의 왕",
    tier: "A",
    level: 12,
    attribute: "aquatic",
    spawn_weight: 10,
    description: "호수를 지배하는 전설의 포식자.",
    stats: { hp: 220, attack: 38, defense: 30, magic: 24, speed: 18 },
    skills: [
      { skill_id: "SK_POWER_STRIKE", use_rate: 0.45, cooldown: 2 },
      { skill_id: "SK_SELF_HEAL", use_rate: 0.2, cooldown: 4 },
    ],
    rewards: { exp_min: 120, exp_max: 160, gold_min: 80, gold_max: 120 },
    drops: [{ item: "MAT_CRYSTAL_SHARD", weight: 100, min: 2, max: 4 }],
  },
];

function tierBase(tier: string): string {
  return TIER_ORDER.find((t) => tier.startsWith(t)) ?? "D";
}
function tierMod(tier: string): number {
  if (tier.endsWith("+")) return 1.1;
  if (tier.endsWith("-")) return 0.9;
  return 1;
}
function computeStats(
  tier: string,
  capsRow: Stats,
  flavor: Partial<Stats>
): Stats {
  const out = {} as Stats;
  for (const k of STAT_KEYS) {
    out[k] = Math.round((capsRow[k] ?? 0) * tierMod(tier) * ((flavor[k] as number) ?? 1));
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

function makeDraft(
  attr: string,
  tier: string,
  level: number,
  caps: Record<string, Stats>,
  flavor: Partial<Stats>,
  skills: string[],
  drops: DropRow[]
): MonDraft {
  return {
    id: "",
    name: "",
    tier,
    level,
    attribute: attr,
    spawn_weight: 30,
    description: "",
    stats: computeStats(tier, caps[tierBase(tier)], flavor),
    skills: skills.map((skill_id) => ({ skill_id, use_rate: 0.3, cooldown: 0 })),
    rewards: autoRewards(level),
    drops: drops.map((d) => ({ ...d })),
  };
}

export function MonsterEditorMockup() {
  const [mainTab, setMainTab] = useState<"list" | "preset">("list");
  const [attrTab, setAttrTab] = useState<"all" | string>("all");
  const [query, setQuery] = useState("");
  const [selKey, setSelKey] = useState<string>("__new__");
  const [presetSel, setPresetSel] = useState<string>("beast");
  const [draft, setDraft] = useState<MonDraft>(() =>
    makeDraft("beast", "C+", 5, TIER_CAPS, FLAVOR.beast ?? {}, INITIAL_PRESET_SKILLS.beast, INITIAL_PRESET_DROPS.beast)
  );
  const [presetList, setPresetList] = useState<PresetDef[]>(INITIAL_PRESETS);
  const [presetCaps, setPresetCaps] = useState<Record<string, Record<string, Stats>>>(() => ({
    beast: cloneCaps(TIER_CAPS),
    aquatic: cloneCaps(TIER_CAPS),
    undead: cloneCaps(TIER_CAPS),
  }));
  const [presetFlavor, setPresetFlavor] =
    useState<Record<string, Partial<Stats>>>(FLAVOR);
  const [presetBaseGrade, setPresetBaseGrade] = useState<Record<string, string>>(
    () => Object.fromEntries(INITIAL_PRESETS.map((p) => [p.key, "C"]))
  );
  const [presetSkills, setPresetSkills] =
    useState<Record<string, string[]>>(INITIAL_PRESET_SKILLS);
  const [presetDrops, setPresetDrops] =
    useState<Record<string, DropRow[]>>(INITIAL_PRESET_DROPS);

  const isNew = selKey === "__new__";

  const pick = (key: string) => {
    setSelKey(key);
    if (key !== "__new__") {
      const mon = MONSTERS.find((m) => m.id === key);
      if (mon)
        setDraft({
          ...mon,
          stats: { ...mon.stats },
          skills: mon.skills.map((s) => ({ ...s })),
          drops: mon.drops.map((d) => ({ ...d })),
        });
    } else {
      setDraft(makeDraft(presetSel, "C+", 5, presetCaps[presetSel] ?? TIER_CAPS, presetFlavor[presetSel] ?? {}, presetSkills[presetSel] ?? [], presetDrops[presetSel] ?? []));
    }
  };

  const patch = (p: Partial<MonDraft>) => setDraft((prev) => ({ ...prev, ...p }));

  const applyTier = (tier: string) => {
    setDraft((prev) => ({
      ...prev,
      tier,
      stats: computeStats(tier, (presetCaps[prev.attribute] ?? TIER_CAPS)[tierBase(tier)], presetFlavor[prev.attribute] ?? {}),
    }));
  };
  const applyLevel = (level: number) => {
    setDraft((prev) => ({ ...prev, level, rewards: autoRewards(level) }));
  };
  const applyAttr = (attr: string) => {
    setDraft((prev) => ({
      ...prev,
      attribute: attr,
      stats: computeStats(prev.tier, (presetCaps[attr] ?? TIER_CAPS)[tierBase(prev.tier)], presetFlavor[attr] ?? {}),
      skills: (presetSkills[attr] ?? []).map((skill_id) => ({ skill_id, use_rate: 0.3, cooldown: 0 })),
      drops: (presetDrops[attr] ?? []).map((d) => ({ ...d })),
    }));
  };

  const toggleSkill = (skillId: string) => {
    setDraft((prev) => {
      const has = prev.skills.some((s) => s.skill_id === skillId);
      const skills = has
        ? prev.skills.filter((s) => s.skill_id !== skillId)
        : [...prev.skills, { skill_id: skillId, use_rate: 0.3, cooldown: 0 }];
      return { ...prev, skills };
    });
  };

  const togglePresetSkill = (key: string, skillId: string) => {
    setPresetSkills((prev) => ({
      ...prev,
      [key]: prev[key]?.includes(skillId)
        ? prev[key].filter((s) => s !== skillId)
        : [...(prev[key] ?? []), skillId],
    }));
  };

  const deriveRows = (base: string, baseRow: Stats): Record<string, Stats> => {
    const baseScale = TIER_SCALE[base];
    const next: Record<string, Stats> = {};
    for (const t of TIER_ORDER) {
      if (t === base) {
        next[t] = { ...baseRow };
        continue;
      }
      const row = {} as Stats;
      for (const k of STAT_KEYS) {
        row[k] = Math.max(0, Math.round(((baseRow[k] ?? 0) * TIER_SCALE[t]) / baseScale));
      }
      next[t] = row;
    }
    return next;
  };

  const editCapsCell = (tier: string, key: StatKey, value: number) => {
    const base = presetBaseGrade[presetSel] ?? "C";
    setPresetCaps((prev) => {
      const cur = prev[presetSel] ?? cloneCaps(TIER_CAPS);
      if (tier === base) {
        return { ...prev, [presetSel]: deriveRows(base, { ...cur[base], [key]: value }) };
      }
      return {
        ...prev,
        [presetSel]: { ...cur, [tier]: { ...cur[tier], [key]: value } },
      };
    });
  };

  const changeBaseGrade = (grade: string) => {
    setPresetBaseGrade((prev) => ({ ...prev, [presetSel]: grade }));
    setPresetCaps((prev) => {
      const cur = prev[presetSel] ?? cloneCaps(TIER_CAPS);
      return { ...prev, [presetSel]: deriveRows(grade, cur[grade]) };
    });
  };

  const addPreset = () => {
    const n = presetList.length + 1;
    const key = `custom_${n}_${Date.now() % 1000}`;
    const def: PresetDef = { key, label: `새 프리셋 ${n}`, hint: "설명을 입력하세요" };
    setPresetList((prev) => [...prev, def]);
    setPresetCaps((prev) => ({ ...prev, [key]: cloneCaps(TIER_CAPS) }));
    setPresetFlavor((prev) => ({ ...prev, [key]: {} }));
    setPresetSkills((prev) => ({ ...prev, [key]: [] }));
    setPresetDrops((prev) => ({ ...prev, [key]: [] }));
    setPresetBaseGrade((prev) => ({ ...prev, [key]: "C" }));
    setPresetSel(key);
  };

  const removePreset = (key: string) => {
    if (!key.startsWith("custom_")) {
      toast.error("기본 속성 프리셋은 삭제할 수 없습니다.");
      return;
    }
    setPresetList((prev) => prev.filter((p) => p.key !== key));
    if (presetSel === key) setPresetSel("beast");
  };

  const updatePresetLabel = (key: string, label: string) => {
    setPresetList((prev) => prev.map((p) => (p.key === key ? { ...p, label } : p)));
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: MONSTERS.length };
    for (const p of presetList) c[p.key] = MONSTERS.filter((m) => m.attribute === p.key).length;
    return c;
  }, [presetList]);

  const visible = MONSTERS.filter(
    (m) =>
      (attrTab === "all" || m.attribute === attrTab) &&
      (query.trim() === "" || m.name.toLowerCase().includes(query.trim().toLowerCase()))
  );

  const labelOf = (key: string) =>
    presetList.find((p) => p.key === key)?.label ?? key;

  const save = () => toast.info("목업 화면입니다 — 실제 저장은 다음 단계에서 구현됩니다.");
  const savePreset = () =>
    toast.info("목업 화면입니다 — 프리셋은 메타데이터 presets 필드에 저장됩니다.");

  const selPresetLabel = labelOf(presetSel);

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
                onChange={(e) => updatePresetLabel(presetSel, e.target.value)}
                className="w-full rounded-md border-transparent bg-transparent px-1 hover:border-input focus:border-input focus:outline-none"
                aria-label="프리셋 이름"
              />
            </h2>
            <Button onClick={savePreset} className="shrink-0">
              <Wand2 /> 프리셋 저장 (목업)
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
              <CardDescription>{MONSTERS.length}마리 · 한 줄 카드 (id 숨김)</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Button variant="outline" onClick={() => pick("__new__")}>
                <Plus /> 새 몬스터
              </Button>

              <div className="flex flex-wrap items-center gap-1">
                {[{ key: "all", label: "전체" }, ...presetList].map((a) => (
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
                    {a.label} {counts[a.key]}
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
                  onClick={() => pick("__new__")}
                  className={cn(
                    "group flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-left transition-colors",
                    isNew ? "border-primary bg-primary/10" : "hover:bg-accent"
                  )}
                >
                  <Sparkles className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    새 몬스터 (자동완성 데모)
                  </span>
                </button>
                {visible.map((mon) => (
                  <div
                    key={mon.id}
                    className={cn(
                      "group flex items-center gap-2 rounded-md border px-3 py-2 transition-colors",
                      selKey === mon.id ? "border-primary bg-primary/10" : "hover:bg-accent"
                    )}
                  >
                    <button
                      onClick={() => pick(mon.id)}
                      className="min-w-0 flex-1 truncate text-left text-sm font-medium"
                    >
                      {mon.name}
                    </button>
                    <Badge variant="secondary" className="shrink-0">
                      {mon.tier}
                    </Badge>
                    <span className="shrink-0 text-xs text-muted-foreground">Lv{mon.level}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`${mon.name} 삭제`}
                      className="opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                {visible.length === 0 && (
                  <p className="text-sm text-muted-foreground">검색 결과가 없습니다.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                {isNew && <Sparkles className="size-5 text-primary" />}
                {isNew ? "새 몬스터 — 자동완성 데모" : draft.name || "몬스터 선택"}
              </h2>
              <Button onClick={save}>
                <Wand2 /> 저장 (목업)
              </Button>
            </div>

            {isNew && (
              <div className="rounded-lg border border-primary/40 bg-primary/5 px-4 py-3 text-sm">
                등급·속성·레벨을 바꿔 보세요 —{" "}
                <b>스탯·보상·스킬·드롭이 즉시 자동 채워집니다.</b> 모든 값은 이후 수동 수정
                가능합니다.
              </div>
            )}

            <Card>
              <CardContent className="grid gap-4 pt-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">id</label>
                    <Input
                      value={draft.id}
                      onChange={(e) => patch({ id: e.target.value })}
                      placeholder="ENC_FOREST_WOLF"
                    />
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">이름</label>
                    <Input
                      value={draft.name}
                      onChange={(e) => patch({ name: e.target.value })}
                      placeholder="숲 늑대"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">등급</label>
                    <Select value={draft.tier} onValueChange={applyTier}>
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
                      value={draft.level}
                      onChange={(e) => applyLevel(Number(e.target.value))}
                    />
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">속성</label>
                    <Select value={draft.attribute} onValueChange={applyAttr}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {presetList.map((a) => (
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
                      value={draft.spawn_weight}
                      onChange={(e) => patch({ spawn_weight: Number(e.target.value) })}
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">설명</label>
                  <Textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => patch({ description: e.target.value })}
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
                    onClick={() =>
                      patch({
                        stats: computeStats(
                          draft.tier,
                          (presetCaps[draft.attribute] ?? TIER_CAPS)[tierBase(draft.tier)],
                          presetFlavor[draft.attribute] ?? {}
                        ),
                      })
                    }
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
                        className="h-8"
                        value={draft.stats[k]}
                        onChange={(e) =>
                          patch({ stats: { ...draft.stats, [k]: Number(e.target.value) } })
                        }
                      />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {draft.tier} 등급 상한 × {labelOf(draft.attribute)} 특화 보정 적용값
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="grid gap-3 pt-4">
                <span className="text-sm font-medium">보유 스킬 (AI)</span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {SKILLS.map((s) => (
                    <label key={s.id} className="flex items-center gap-1.5 text-sm">
                      <Checkbox
                        checked={draft.skills.some((ai) => ai.skill_id === s.id)}
                        onCheckedChange={() => toggleSkill(s.id)}
                      />
                      <span className="truncate">{s.name}</span>
                    </label>
                  ))}
                </div>
                <div className="flex flex-col gap-1.5">
                  {draft.skills.map((ai) => {
                    const meta = SKILLS.find((s) => s.id === ai.skill_id);
                    return (
                      <div
                        key={ai.skill_id}
                        className="flex items-center gap-2 rounded-md border px-2.5 py-1.5"
                      >
                        <span className="min-w-0 flex-1 truncate text-sm">
                          {meta?.name ?? ai.skill_id}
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
                          value={ai.use_rate}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              skills: prev.skills.map((s) =>
                                s.skill_id === ai.skill_id
                                  ? { ...s, use_rate: Number(e.target.value) }
                                  : s
                              ),
                            }))
                          }
                        />
                        <span className="shrink-0 text-xs text-muted-foreground">재사용</span>
                        <Input
                          type="number"
                          min={0}
                          className="h-8 w-14"
                          value={ai.cooldown}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              skills: prev.skills.map((s) =>
                                s.skill_id === ai.skill_id
                                  ? { ...s, cooldown: Number(e.target.value) }
                                  : s
                              ),
                            }))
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
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="grid gap-4 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">전투 보상</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => patch({ rewards: autoRewards(draft.level) })}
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
                        className="h-8"
                        value={draft.rewards[key]}
                        onChange={(e) =>
                          patch({ rewards: { ...draft.rewards, [key]: Number(e.target.value) } })
                        }
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">드롭 목록</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        drops: [...prev.drops, { item: "", weight: 10, min: 1, max: 1 }],
                      }))
                    }
                  >
                    <Plus /> 추가
                  </Button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {draft.drops.map((drop, di) => (
                    <div
                      key={di}
                      className="grid grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_3.5rem_auto] items-center gap-2 rounded-md border px-2.5 py-1.5"
                    >
                      <Select
                        value={drop.item}
                        onValueChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            drops: prev.drops.map((d, i) => (i === di ? { ...d, item: v } : d)),
                          }))
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="아이템 선택" />
                        </SelectTrigger>
                        <SelectContent>
                          {OBJECT_OPTIONS.map((o) => (
                            <SelectItem key={o.id} value={o.id}>
                              {o.name}
                              <span className="ml-1.5 hidden text-xs text-muted-foreground sm:inline">
                                {o.id}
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
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            drops: prev.drops.map((d, i) =>
                              i === di ? { ...d, weight: Number(e.target.value) } : d
                            ),
                          }))
                        }
                      />
                      <Input
                        type="number"
                        min={0}
                        className="h-8"
                        aria-label="min"
                        value={drop.min}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            drops: prev.drops.map((d, i) =>
                              i === di ? { ...d, min: Number(e.target.value) } : d
                            ),
                          }))
                        }
                      />
                      <Input
                        type="number"
                        min={0}
                        className="h-8"
                        aria-label="max"
                        value={drop.max}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            drops: prev.drops.map((d, i) =>
                              i === di ? { ...d, max: Number(e.target.value) } : d
                            ),
                          }))
                        }
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="드롭 삭제"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            drops: prev.drops.filter((_, i) => i !== di),
                          }))
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {draft.drops.length === 0 && (
                    <p className="text-xs text-muted-foreground">드롭 항목 없음</p>
                  )}
                </div>
              </CardContent>
            </Card>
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
              {presetList.map((p) => (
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
                    <span className="block truncate text-xs text-muted-foreground">{p.hint}</span>
                  </button>
                  <Badge variant="secondary" className="shrink-0">
                    몬스터 {counts[p.key]}
                  </Badge>
                  <Badge variant="outline" className="shrink-0">
                    스킬 {(presetSkills[p.key] ?? []).length}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${p.label} 삭제`}
                    className="opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={() => removePreset(p.key)}
                  >
                    <Trash2 />
                  </Button>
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
                              className={cn(
                                t === (presetBaseGrade[presetSel] ?? "C") && "bg-primary/5"
                              )}
                            >
                              <td className="pr-2 align-middle font-semibold">{t}</td>
                              {STAT_KEYS.map((k) => (
                                <td key={k} className="px-0.5 py-0.5">
                                  <Input
                                    type="number"
                                    className="h-7 w-full min-w-12 px-1.5 text-xs"
                                    value={(presetCaps[presetSel] ?? TIER_CAPS)[t][k]}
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
                        value={presetBaseGrade[presetSel] ?? "C"}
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
                          value={(presetFlavor[presetSel] ?? {})[k] ?? 1}
                          onChange={(e) =>
                            setPresetFlavor((prev) => ({
                              ...prev,
                              [presetSel]: { ...(prev[presetSel] ?? {}), [k]: Number(e.target.value) },
                            }))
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
                  {SKILLS.map((s) => (
                    <label key={s.id} className="flex items-center gap-1.5 text-sm">
                      <Checkbox
                        checked={(presetSkills[presetSel] ?? []).includes(s.id)}
                        onCheckedChange={() => togglePresetSkill(presetSel, s.id)}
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
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPresetDrops((prev) => ({
                        ...prev,
                        [presetSel]: [
                          ...(prev[presetSel] ?? []),
                          { item: "", weight: 10, min: 1, max: 1 },
                        ],
                      }))
                    }
                  >
                    <Plus /> 추가
                  </Button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {(presetDrops[presetSel] ?? []).map((drop, di) => (
                    <div
                      key={di}
                      className="grid grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_3.5rem_auto] items-center gap-2 rounded-md border px-2.5 py-1.5"
                    >
                      <Select
                        value={drop.item}
                        onValueChange={(v) =>
                          setPresetDrops((prev) => ({
                            ...prev,
                            [presetSel]: prev[presetSel].map((d, i) =>
                              i === di ? { ...d, item: v } : d
                            ),
                          }))
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="아이템 선택" />
                        </SelectTrigger>
                        <SelectContent>
                          {OBJECT_OPTIONS.map((o) => (
                            <SelectItem key={o.id} value={o.id}>
                              {o.name}
                              <span className="ml-1.5 hidden text-xs text-muted-foreground sm:inline">
                                {o.id}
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
                        onChange={(e) =>
                          setPresetDrops((prev) => ({
                            ...prev,
                            [presetSel]: prev[presetSel].map((d, i) =>
                              i === di ? { ...d, weight: Number(e.target.value) } : d
                            ),
                          }))
                        }
                      />
                      <Input
                        type="number"
                        min={0}
                        className="h-8"
                        aria-label="min"
                        value={drop.min}
                        onChange={(e) =>
                          setPresetDrops((prev) => ({
                            ...prev,
                            [presetSel]: prev[presetSel].map((d, i) =>
                              i === di ? { ...d, min: Number(e.target.value) } : d
                            ),
                          }))
                        }
                      />
                      <Input
                        type="number"
                        min={0}
                        className="h-8"
                        aria-label="max"
                        value={drop.max}
                        onChange={(e) =>
                          setPresetDrops((prev) => ({
                            ...prev,
                            [presetSel]: prev[presetSel].map((d, i) =>
                              i === di ? { ...d, max: Number(e.target.value) } : d
                            ),
                          }))
                        }
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="드롭 삭제"
                        onClick={() =>
                          setPresetDrops((prev) => ({
                            ...prev,
                            [presetSel]: prev[presetSel].filter((_, i) => i !== di),
                          }))
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {(presetDrops[presetSel] ?? []).length === 0 && (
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
