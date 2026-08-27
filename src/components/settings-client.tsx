"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HardDriveDownload, Settings, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  deleteSaveSlot,
  getSaveSlots,
  loadGame,
  saveGame,
} from "@/app/actions";
import { formatSlotTime } from "@/lib/format";
import type { SaveSlot } from "@/lib/game/slot";
import { isAutoSlot } from "@/lib/game/slot-constants";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type GameSettings,
} from "@/lib/game/settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface SlotSummary {
  emilyLevel?: number;
  emilyName?: string;
  gold?: number;
  ether?: number;
  currentSpace?: string;
}

function parseSummary(slot: SaveSlot): SlotSummary {
  try {
    return JSON.parse(slot.summary ?? "{}");
  } catch {
    return {};
  }
}

const TEXT_SPEED_LABELS: Record<GameSettings["textSpeed"], string> = {
  slow: "느림",
  normal: "보통",
  fast: "빠름",
};

export function SettingsClient({
  initialSlots,
  spaceNames,
}: {
  initialSlots: SaveSlot[];
  spaceNames: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [slots, setSlots] = useState(initialSlots);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [confirm, setConfirm] = useState<
    | { kind: "save"; slot: SaveSlot }
    | { kind: "load"; slot: SaveSlot }
    | { kind: "delete"; slot: SaveSlot }
    | null
  >(null);

  useEffect(() => {
    setSettings(loadSettings());
  }, []);

  const activeId = useMemo(() => slots.find((s) => s.active)?.id, [slots]);
  const autoSlot = slots.find((s) => isAutoSlot(s));
  const manualSlots = slots.filter((s) => !isAutoSlot(s));

  const refreshSlots = () =>
    startTransition(async () => {
      setSlots(await getSaveSlots());
    });

  const updateSettings = (patch: Partial<GameSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
    toast.success("설정이 저장되었습니다.");
  };

  const confirmAction = async () => {
    if (!confirm) return;
    const { kind, slot } = confirm;
    setConfirm(null);
    startTransition(async () => {
      if (kind === "save") {
        const result = await saveGame(slot.id);
        toast[result.ok ? "success" : "error"](result.message);
      } else if (kind === "load") {
        const result = await loadGame(slot.id);
        if (result.ok) {
          toast.success(result.message);
          router.push(result.pendingEventId ? "/events" : "/dashboard");
        } else {
          toast.error(result.message);
        }
      } else {
        const result = await deleteSaveSlot(slot.id);
        toast[result.ok ? "success" : "error"](result.message);
      }
      await refreshSlots();
    });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Tabs defaultValue="game">
        <TabsList>
          <TabsTrigger value="game">
            <Settings className="size-4" /> 게임 설정
          </TabsTrigger>
          <TabsTrigger value="slots">
            <HardDriveDownload className="size-4" /> 저장/로드
          </TabsTrigger>
        </TabsList>

        <TabsContent value="game">
          <Card>
            <CardHeader>
              <CardTitle>게임 설정</CardTitle>
              <CardDescription>플레이 편의 설정은 브라우저에 저장됩니다.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              <label className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">소리/효과음</p>
                  <p className="text-xs text-muted-foreground">효과음 재생 여부</p>
                </div>
                <Checkbox
                  checked={settings.sound}
                  onCheckedChange={(checked) => updateSettings({ sound: checked === true })}
                />
              </label>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">텍스트 속도</p>
                  <p className="text-xs text-muted-foreground">대화/텍스트 표시 속도</p>
                </div>
                <Select
                  value={settings.textSpeed}
                  onValueChange={(v) => updateSettings({ textSpeed: v as GameSettings["textSpeed"] })}
                >
                  <SelectTrigger className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="slow">느림</SelectItem>
                    <SelectItem value="normal">보통</SelectItem>
                    <SelectItem value="fast">빠름</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <label className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">대화 스킵</p>
                  <p className="text-xs text-muted-foreground">대화 넘기기 활성화</p>
                </div>
                <Checkbox
                  checked={settings.skipDialogue}
                  onCheckedChange={(checked) => updateSettings({ skipDialogue: checked === true })}
                />
              </label>

              <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                현재: 소리 {settings.sound ? "켜짐" : "꺼짐"} · 텍스트{" "}
                {TEXT_SPEED_LABELS[settings.textSpeed]} · 대화 스킵{" "}
                {settings.skipDialogue ? "켜짐" : "꺼짐"}
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="slots">
          <Card>
            <CardHeader>
              <CardTitle>저장/로드</CardTitle>
              <CardDescription>
                저장 시 현재 진행 상태가 해당 슬롯에 반영되고 활성 슬롯이 변경됩니다. (최대 3개)
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2">
              {slots.length === 0 && (
                <p className="text-sm text-muted-foreground">저장된 슬롯이 없습니다.</p>
              )}
              {autoSlot && (
                <div
                  data-testid="settings-auto-slot"
                  className="grid gap-3 rounded-md border border-primary/40 p-3 sm:grid-cols-[1fr_auto] sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{autoSlot.name}</span>
                      <Badge>자동 저장</Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatSlotTime(autoSlot.updatedAt)}
                      </span>
                    </div>
                    {autoSlot.summary && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {(() => {
                          const summary = parseSummary(autoSlot);
                          return `Lv.${summary.emilyLevel ?? "?"} · 골드 ${(summary.gold ?? 0).toLocaleString()} · 에테르 ${(summary.ether ?? 0).toLocaleString()} · ${summary.currentSpace ? (spaceNames[summary.currentSpace] ?? summary.currentSpace) : "알 수 없음"}`;
                        })()}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      시스템이 자동으로 관리합니다. 수동 저장이 불가능합니다.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => setConfirm({ kind: "load", slot: autoSlot })}
                    >
                      불러오기
                    </Button>
                  </div>
                </div>
              )}
              {manualSlots.map((slot) => {
                const summary = parseSummary(slot);
                const isActive = slot.id === activeId;
                return (
                  <div
                    key={slot.id}
                    className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_auto] sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{slot.name}</span>
                        {isActive && <Badge variant="secondary">진행 중</Badge>}
                        <Badge variant="outline">수동</Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatSlotTime(slot.updatedAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Lv.{summary.emilyLevel ?? "?"} · 골드 {(summary.gold ?? 0).toLocaleString()}{" "}
                        · 에테르 {(summary.ether ?? 0).toLocaleString()} ·{" "}
                        {summary.currentSpace
                          ? (spaceNames[summary.currentSpace] ?? summary.currentSpace)
                          : "알 수 없음"}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => setConfirm({ kind: "save", slot })}
                      >
                        저장
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending || isActive}
                        onClick={() => setConfirm({ kind: "load", slot })}
                      >
                        로드
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="outline"
                        disabled={pending || isActive}
                        aria-label={`${slot.name} 삭제`}
                        onClick={() => setConfirm({ kind: "delete", slot })}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm?.kind === "save"
                ? "이 슬롯에 저장할까요?"
                : confirm?.kind === "load"
                  ? "이 슬롯을 불러올까요?"
                  : "이 슬롯을 삭제할까요?"}
            </DialogTitle>
            <DialogDescription>
              {confirm?.kind === "save" && (
                <>
                  {confirm.slot.name}에 현재 진행 상태를 저장합니다. 기존 슬롯 데이터는
                  덮어써집니다.
                </>
              )}
              {confirm?.kind === "load" && (
                <>현재 진행 중인 변경사항이 사라질 수 있습니다. {confirm.slot.name}을(를) 불러옵니다.</>
              )}
              {confirm?.kind === "delete" && (
                <>삭제한 슬롯은 복구할 수 없습니다. {confirm.slot.name}을(를) 삭제합니다.</>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              취소
            </Button>
            <Button
              variant={confirm?.kind === "delete" ? "destructive" : "default"}
              disabled={pending}
              onClick={confirmAction}
            >
              확인
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
