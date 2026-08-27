"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Plus,
  Save,
  Trash2,
  Eye,
  Clapperboard,
  Image as ImageIcon,
  FolderPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  loadEventsJson,
  loadNpcsJson,
  loadBgsJson,
  saveEventsJson,
  saveBgsJson,
} from "@/app/actions";
import {
  ACTION_TYPES,
  CONDITION_OPS,
  CONDITION_TARGETS,
  SCRIPT_COMMANDS,
  TRIGGER_LABELS,
  type BgMetadataFile,
  type BackgroundDef,
  type BgCategory,
  type EventDef,
  type NpcMetadataFile,
} from "@/lib/game/event-defs";
import { validateScript } from "@/lib/game/script";
import { ScriptPreview } from "@/components/script-preview";
import { cn } from "@/lib/utils";

function emptyEvent(): EventDef {
  return { event_id: "", name: "", trigger: { type: "new_game" }, script: [] };
}

function emptyBg(): BackgroundDef {
  return { id: "", name: "", image: "", tags: [], description: "" };
}

export function EventEditor() {
  const [events, setEvents] = useState<EventDef[]>([]);
  const [npcFile, setNpcFile] = useState<NpcMetadataFile>({ categories: {} });
  const [bgFile, setBgFile] = useState<BgMetadataFile>({ categories: {} });
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState("info");
  const [scriptText, setScriptText] = useState("");
  const [mention, setMention] = useState<{ start: number; end: number; query: string; kind: string; options: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const scriptRef = useRef<HTMLTextAreaElement>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [evRes, npcRes, bgRes] = await Promise.all([
      loadEventsJson(),
      loadNpcsJson(),
      loadBgsJson(),
    ]);
    if (evRes.ok && evRes.data) {
      const parsed = JSON.parse(evRes.data) as { events: EventDef[] };
      setEvents(parsed.events ?? []);
      setSelectedIdx(parsed.events?.length ? 0 : -1);
    } else if (evRes.message) toast.error(evRes.message);
    if (npcRes.ok && npcRes.data) {
      setNpcFile(JSON.parse(npcRes.data) as NpcMetadataFile);
    }
    if (bgRes.ok && bgRes.data) {
      setBgFile(JSON.parse(bgRes.data) as BgMetadataFile);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const allNpcs = useMemo(
    () => Object.values(npcFile.categories).flatMap((c) => c.npcs),
    [npcFile]
  );
  const allBgs = useMemo(
    () => Object.values(bgFile.categories).flatMap((c) => c.backgrounds),
    [bgFile]
  );

  const selected = selectedIdx >= 0 ? events[selectedIdx] : undefined;

  useEffect(() => {
    if (selected) setScriptText(selected.script.join("\n"));
    else setScriptText("");
  }, [selectedIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateSelected = (patch: Partial<EventDef>) => {
    setEvents((prev) => prev.map((e, i) => (i === selectedIdx ? { ...e, ...patch } : e)));
  };

  const scriptErrors = useMemo(
    () => validateScript(scriptText.split("\n"), allNpcs, allBgs),
    [scriptText, allNpcs, allBgs]
  );

  /** 현재 커서 위치 기준으로 `@` 자동 완성 후보를 계산한다. */
  const computeMention = useCallback(
    (text: string, caret: number): typeof mention => {
      if (caret <= 0) return null;
      const upTo = text.slice(0, caret);
      const at = upTo.lastIndexOf("@");
      if (at === -1) return null;
      const after = upTo.slice(at + 1);
      if (/[\s]/.test(after)) return null;
      if (after.includes(" ")) return null;
      const before = upTo.slice(0, at);
      const line = before.slice(before.lastIndexOf("\n") + 1);
      const cmd = line.trim().split(/\s+/)[0];
      const kind = cmd === "/배경" ? "배경" : "NPC";
      const source = cmd === "/배경" ? allBgs.map((b) => b.id) : allNpcs.map((n) => n.name);
      const options = source.filter((s) => s.toLowerCase().startsWith(after.toLowerCase()));
      if (cmd !== "/배경" && cmd !== "/대사" && cmd !== "/독백") return null;
      return options.length ? { start: at, end: caret, query: after, kind, options } : null;
    },
    [allNpcs, allBgs]
  );

  const insertMention = (option: string) => {
    if (!mention) return;
    const next =
      scriptText.slice(0, mention.start) +
      `@${option} ` +
      scriptText.slice(mention.end);
    setScriptText(next);
    updateSelected({ script: next.split("\n") });
    setMention(null);
    requestAnimationFrame(() => {
      const ta = scriptRef.current;
      if (ta) {
        ta.focus();
        const pos = mention.start + option.length + 2;
        ta.setSelectionRange(pos, pos);
      }
    });
  };

  const handleMentionKeydown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!mention) return;
    if (e.key === "Enter" && mention.options.length > 0) {
      e.preventDefault();
      insertMention(mention.options[0]);
    } else if (e.key === "Escape") {
      setMention(null);
    }
  };

  const saveEvents = () => {
    startTransition(async () => {
      const payload = { events };
      const res = await saveEventsJson(JSON.stringify(payload, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  const saveBgs = () => {
    startTransition(async () => {
      const res = await saveBgsJson(JSON.stringify(bgFile, null, 2));
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  };

  if (loading) {
    return <div className="p-8 text-sm text-muted-foreground">이벤트 데이터를 불러오는 중…</div>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <Card className="h-fit lg:sticky lg:top-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clapperboard className="size-5" /> 이벤트 목록
          </CardTitle>
          <CardDescription>{events.length}개의 이벤트</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button
            variant="outline"
            onClick={() => {
              const ev = emptyEvent();
              setEvents((prev) => {
                setSelectedIdx(prev.length);
                return [...prev, ev];
              });
              setTab("info");
            }}
          >
            <Plus /> 새 이벤트
          </Button>
          <div className="flex flex-col gap-1.5">
            {events.map((ev, idx) => (
              <div
                key={idx}
                className={cn(
                  "group flex items-center gap-1 rounded-md border px-3 py-2 transition-colors",
                  idx === selectedIdx ? "border-primary bg-primary/10" : "hover:bg-accent"
                )}
              >
                <button
                  onClick={() => {
                    setSelectedIdx(idx);
                    setTab("info");
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-sm font-medium">{ev.name || "이름 없음"}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {ev.event_id}
                  </span>
                </button>
                <Badge variant="secondary" className="shrink-0">
                  {TRIGGER_LABELS[ev.trigger.type]}
                </Badge>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${ev.event_id} 삭제`}
                  onClick={() => {
                    const next = events.filter((_, i) => i !== idx);
                    setEvents(next);
                    if (selectedIdx === idx) {
                      setSelectedIdx(next.length ? Math.min(idx, next.length - 1) : -1);
                    }
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {events.length === 0 && (
              <p className="text-sm text-muted-foreground">등록된 이벤트가 없습니다.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {selected ? selected.name || "이름 없음" : "이벤트 선택"}
          </h2>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setTab("preview")}
              disabled={!selected}
            >
              <Eye /> 미리보기
            </Button>
            <Button onClick={saveEvents} disabled={pending}>
              <Save /> 이벤트 저장
            </Button>
          </div>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="info">기본 정보</TabsTrigger>
            <TabsTrigger value="trigger">트리거</TabsTrigger>
            <TabsTrigger value="bg">배경</TabsTrigger>
            <TabsTrigger value="script">스크립트</TabsTrigger>
            <TabsTrigger value="preview">미리보기</TabsTrigger>
          </TabsList>

          {/* ---------- 기본 정보 ---------- */}
          <TabsContent value="info">
            {selected ? (
              <Card>
                <CardContent className="grid gap-4 pt-4">
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">event_id (영문/숫자/밑줄)</label>
                    <Input
                      value={selected.event_id}
                      onChange={(e) => updateSelected({ event_id: e.target.value })}
                      placeholder="EVT_INTRO_001"
                    />
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium">이름</label>
                    <Input
                      value={selected.name}
                      onChange={(e) => updateSelected({ name: e.target.value })}
                      placeholder="첫 만남"
                    />
                  </div>
                </CardContent>
              </Card>
            ) : (
              <EmptyState onNew={() => {
                const ev = emptyEvent();
                setEvents((prev) => {
                  setSelectedIdx(prev.length);
                  return [...prev, ev];
                });
              }} />
            )}
          </TabsContent>

          {/* ---------- 트리거 ---------- */}
          <TabsContent value="trigger">
            {selected ? <TriggerEditor event={selected} onChange={updateSelected} /> : <EmptyState />}
          </TabsContent>

          {/* ---------- 배경 ---------- */}
          <TabsContent value="bg">
            <BgRegistryEditor file={bgFile} setFile={setBgFile} save={saveBgs} pending={pending} />
          </TabsContent>

          {/* ---------- 스크립트 ---------- */}
          <TabsContent value="script">
            {selected ? (
              <div className="grid gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      라인 스크립트 (DSL)
                    </CardTitle>
                    <CardDescription>
                      한 줄에 한 명령씩 작성합니다. `@`를 입력하면 NPC/배경 자동 완성이 표시됩니다.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    <div className="relative">
                      <Textarea
                        ref={scriptRef}
                        className="min-h-64 font-mono text-xs"
                        value={scriptText}
                        spellCheck={false}
                        onChange={(e) => {
                          const value = e.target.value;
                          setScriptText(value);
                          updateSelected({ script: value.split("\n") });
                          const caret = e.target.selectionStart ?? value.length;
                          setMention(computeMention(value, caret));
                        }}
                        onKeyDown={handleMentionKeydown}
                        onBlur={() => setTimeout(() => setMention(null), 150)}
                      />
                      {mention && (
                        <div className="absolute right-0 bottom-full left-0 z-10 max-h-48 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md">
                          {mention.options.length === 0 && (
                            <p className="px-2 py-1 text-xs text-muted-foreground">일치 항목 없음</p>
                          )}
                          {mention.options.map((opt) => (
                            <button
                              key={opt}
                              onClick={() => insertMention(opt)}
                              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                            >
                              <Badge variant="secondary" className="shrink-0">
                                {mention.kind}
                              </Badge>
                              <span className="truncate">{opt}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {scriptErrors.length > 0 ? (
                      <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                        <p className="text-sm font-medium text-destructive">스크립트 오류</p>
                        <ul className="mt-1 list-inside list-disc text-xs text-destructive/90">
                          {scriptErrors.map((err) => (
                            <li key={err}>{err}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        검증 통과: {scriptText.split("\n").filter((l) => l.trim()).length}줄 실행 가능
                      </p>
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      명령 도움말
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b text-muted-foreground">
                          <th className="py-2 pr-4 font-medium">명령</th>
                          <th className="py-2 font-medium">설명</th>
                        </tr>
                      </thead>
                      <tbody>
                        {SCRIPT_COMMANDS.map((c) => (
                          <tr key={c.command} className="border-b last:border-0">
                            <td className="py-2 pr-4 font-mono text-xs whitespace-nowrap">{c.command}</td>
                            <td className="py-2 text-muted-foreground">{c.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              </div>
            ) : (
              <EmptyState />
            )}
          </TabsContent>

          {/* ---------- 미리보기 ---------- */}
          <TabsContent value="preview">
            <Card>
              <CardContent className="pt-4">
                <ScriptPreview lines={scriptText.split("\n")} npcs={allNpcs} backgrounds={allBgs} />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

// ---------- 빈 상태 ----------

function EmptyState({ onNew }: { onNew?: () => void }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-muted-foreground">왼쪽 목록에서 이벤트를 선택하거나 새로 만드세요.</p>
        {onNew && (
          <Button onClick={onNew}><Plus /> 새 이벤트</Button>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- 트리거 ----------

function TriggerEditor({ event, onChange }: { event: EventDef; onChange: (p: Partial<EventDef>) => void }) {
  const trigger = event.trigger;
  return (
    <Card>
      <CardContent className="grid gap-4 pt-4">
        <div className="grid gap-2">
          <label className="text-sm font-medium">트리거 유형</label>
          <Select
            value={trigger.type}
            onValueChange={(v) =>
              onChange(
                v === "new_game"
                  ? { trigger: { type: "new_game" } }
                  : v === "condition"
                  ? { trigger: { type: "condition", condition: { target: "emily.affection", op: ">=", value: 50 } } }
                  : v === "action"
                  ? { trigger: { type: "action", action_type: "object_purchased", action_count: 1 } }
                  : { trigger: { type: "explore", location_id: "lake_front", understanding_min: 0 } }
              )
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="new_game">새 게임</SelectItem>
              <SelectItem value="condition">조건</SelectItem>
              <SelectItem value="action">액션</SelectItem>
              <SelectItem value="explore">탐험</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {trigger.type === "condition" && (
          <div className="grid gap-4 md:grid-cols-3">
            <div className="grid gap-2">
              <label className="text-sm font-medium">대상</label>
              <Select
                value={trigger.condition.target}
                onValueChange={(v) =>
                  onChange({ trigger: { ...trigger, condition: { ...trigger.condition, target: v } } })
                }
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CONDITION_TARGETS.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">연산자</label>
              <Select
                value={trigger.condition.op}
                onValueChange={(v) =>
                  onChange({ trigger: { ...trigger, condition: { ...trigger.condition, op: v as typeof trigger.condition.op } } })
                }
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CONDITION_OPS.map((op) => (
                    <SelectItem key={op} value={op}>{op}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">값</label>
              <Input
                type="number"
                value={trigger.condition.value}
                onChange={(e) =>
                  onChange({ trigger: { ...trigger, condition: { ...trigger.condition, value: Number(e.target.value) } } })
                }
              />
            </div>
          </div>
        )}

        {trigger.type === "action" && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <label className="text-sm font-medium">액션 유형</label>
              <Select
                value={trigger.action_type}
                onValueChange={(v) => onChange({ trigger: { ...trigger, action_type: v } })}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ACTION_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">횟수</label>
              <Input
                type="number"
                value={trigger.action_count}
                onChange={(e) =>
                  onChange({ trigger: { ...trigger, action_count: Number(e.target.value) } })
                }
              />
            </div>
          </div>
        )}

        {trigger.type === "explore" && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <label className="text-sm font-medium">지역 id</label>
              <Input
                value={trigger.location_id}
                onChange={(e) =>
                  onChange({ trigger: { ...trigger, location_id: e.target.value } })
                }
                placeholder="lake_front"
              />
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">최소 이해도 (선택)</label>
              <Input
                type="number"
                value={trigger.understanding_min ?? 0}
                onChange={(e) =>
                  onChange({ trigger: { ...trigger, understanding_min: Number(e.target.value) } })
                }
              />
            </div>
          </div>
        )}

        <RewardsEditor rewards={event.rewards} onChange={(rewards) => onChange({ rewards })} />
      </CardContent>
    </Card>
  );
}

// ---------- 보상 ----------

function RewardsEditor({
  rewards,
  onChange,
}: {
  rewards?: EventDef["rewards"];
  onChange: (rewards: EventDef["rewards"]) => void;
}) {
  const empty = rewards === undefined;
  return (
    <div className="grid gap-3 rounded-lg border p-4">
      <label className="flex items-center justify-between text-sm font-medium">
        이벤트 보상
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (empty) onChange({ gold: 0, ether: 0 });
            else onChange(undefined);
          }}
        >
          {empty ? "추가" : "제거"}
        </Button>
      </label>
      {!empty && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <label className="text-sm font-medium">골드</label>
            <Input
              type="number"
              value={rewards?.gold ?? 0}
              onChange={(e) => onChange({ ...rewards, gold: Number(e.target.value) })}
            />
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium">에테르</label>
            <Input
              type="number"
              value={rewards?.ether ?? 0}
              onChange={(e) => onChange({ ...rewards, ether: Number(e.target.value) })}
            />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <label className="text-sm font-medium">아이템 (object_id, 콤마 구분)</label>
            <Input
              value={rewards?.items?.join(", ") ?? ""}
              onChange={(e) =>
                onChange({
                  ...rewards,
                  items: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
              placeholder="MAT_FISH_001, MAT_HERB_001"
            />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <label className="text-sm font-medium">지역 이해도 (지역id:증가량, 콤마 구분)</label>
            <Input
              value={
                rewards?.understanding
                  ? Object.entries(rewards.understanding)
                      .map(([k, v]) => `${k}:${v}`)
                      .join(", ")
                  : ""
              }
              onChange={(e) => {
                const map: Record<string, number> = {};
                for (const part of e.target.value.split(",")) {
                  const [k, v] = part.split(":").map((s) => s.trim());
                  if (k && v !== undefined && !Number.isNaN(Number(v))) map[k] = Number(v);
                }
                onChange({ ...rewards, understanding: Object.keys(map).length ? map : undefined });
              }}
              placeholder="lake_front:10"
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- 배경 레지스트리 ----------

function BgRegistryEditor({
  file,
  setFile,
  save,
  pending,
}: {
  file: BgMetadataFile;
  setFile: (f: BgMetadataFile) => void;
  save: () => void;
  pending: boolean;
}) {
  const [catKey, setCatKey] = useState<string>("");
  const [selectedBgId, setSelectedBgId] = useState<string>("");
  const [newCatName, setNewCatName] = useState("");

  const cats = file.categories;
  const keys = Object.keys(cats);
  const activeCat = catKey && cats[catKey] ? cats[catKey] : undefined;
  const activeBg = activeCat?.backgrounds.find((b) => b.id === selectedBgId);

  useEffect(() => {
    if (!catKey && keys.length > 0) setCatKey(keys[0]);
    if (catKey && !cats[catKey] && keys.length > 0) setCatKey(keys[0]);
  }, [keys.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchCat = (patch: Partial<BgCategory>) => {
    if (!catKey || !cats[catKey]) return;
    setFile({ ...file, categories: { ...cats, [catKey]: { ...cats[catKey], ...patch } } });
  };

  const patchBg = (patch: Partial<BackgroundDef>) => {
    if (!activeBg || !catKey) return;
    patchCat({
      backgrounds: cats[catKey].backgrounds.map((b) =>
        b.id === selectedBgId ? { ...b, ...patch } : b
      ),
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ImageIcon className="size-4" /> 배경 카테고리
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div className="flex gap-1.5">
            <Input value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="새 카테고리" />
            <Button
              size="icon"
              variant="outline"
              aria-label="새 배경 카테고리 추가"
              onClick={() => {
                if (!newCatName.trim()) return;
                const key = newCatName.trim();
                setFile({ ...file, categories: { ...cats, [key]: { name: key, backgrounds: [] } } });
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
                <span className="text-xs text-muted-foreground">{cats[k].backgrounds.length}</span>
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
                setFile({ ...file, categories: next });
                setCatKey(keys.find((k) => k !== catKey) ?? "");
              }}
            >
              <Trash2 /> 삭제
            </Button>
          )}
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">배경 목록</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!catKey) return toast.error("먼저 카테고리를 선택하세요.");
                const bg = emptyBg();
                patchCat({ backgrounds: [...(cats[catKey].backgrounds ?? []), bg] });
                setSelectedBgId("");
              }}
            >
              <Plus /> 새 배경
            </Button>
            {activeCat?.backgrounds.map((b) => (
              <Badge
                key={b.id || b.name}
                variant={b.id === selectedBgId ? "default" : "secondary"}
                className="cursor-pointer"
                onClick={() => setSelectedBgId(b.id)}
              >
                {b.name || b.id || "이름 없음"}
              </Badge>
            ))}
            {!activeCat?.backgrounds.length && (
              <span className="text-sm text-muted-foreground">이 카테고리에 배경이 없습니다.</span>
            )}
          </CardContent>
        </Card>

        {activeBg ? (
          <Card>
            <CardContent className="grid gap-4 pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {activeBg.image && (
                    <img src={activeBg.image} alt={activeBg.name || "배경"} className="size-10 rounded object-cover" />
                  )}
                  <span className="text-sm font-medium">{activeBg.name || "이름 없음"}</span>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    patchCat({
                      backgrounds: cats[catKey].backgrounds.filter((b) => b.id !== selectedBgId),
                    });
                    setSelectedBgId("");
                  }}
                >
                  <Trash2 /> 배경 삭제
                </Button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">id</label>
                  <Input value={activeBg.id} onChange={(e) => patchBg({ id: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">이름</label>
                  <Input value={activeBg.name} onChange={(e) => patchBg({ name: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">이미지 경로</label>
                  <Input value={activeBg.image} onChange={(e) => patchBg({ image: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium">태그 (콤마 구분)</label>
                  <Input
                    value={activeBg.tags?.join(", ") ?? ""}
                    onChange={(e) =>
                      patchBg({ tags: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })
                    }
                  />
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <label className="text-sm font-medium">설명</label>
                  <Input value={activeBg.description ?? ""} onChange={(e) => patchBg({ description: e.target.value })} />
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={save} disabled={pending}>
                  <Save /> 배경 저장
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              배경을 선택하거나 새로 만드세요.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
