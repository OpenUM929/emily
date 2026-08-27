"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FolderOpen, Play, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getSaveSlots, loadGame, newGame } from "@/app/actions";
import { AUTO_SLOT_ID, isAutoSlot } from "@/lib/game/slot-constants";
import { formatSlotTime } from "@/lib/format";
import type { SaveSlot } from "@/lib/game/slot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

export function StartScreen({
  slots: initialSlots,
  spaceNames,
}: {
  slots: SaveSlot[];
  spaceNames: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [slots, setSlots] = useState(initialSlots);
  const [confirmNewOpen, setConfirmNewOpen] = useState(false);

  const manualSlots = slots.filter((s) => !isAutoSlot(s));
  const autoSlot = slots.find((s) => isAutoSlot(s));
  const autoSlotSummary = autoSlot ? parseSummary(autoSlot) : {};
  const hasAutoSave = !!autoSlot && !!autoSlot.summary && Object.keys(autoSlotSummary).length > 0;
  const hasSaves = manualSlots.length > 0;

  const startNewGame = () =>
    startTransition(async () => {
      const result = await newGame();
      if (result.ok) {
        toast.success(result.message);
        router.push(result.pendingEventId ? "/events" : "/dashboard");
      } else {
        toast.error(result.message);
      }
    });

  const load = (slotId: number) =>
    startTransition(async () => {
      const result = await loadGame(slotId);
      if (result.ok) {
        toast.success(result.message);
        router.push(result.pendingEventId ? "/events" : "/dashboard");
      } else {
        toast.error(result.message);
      }
    });

  const refreshSlots = () =>
    startTransition(async () => {
      setSlots(await getSaveSlots());
    });

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <Sparkles className="size-10 text-primary" />
        <h1 className="text-3xl font-bold tracking-tight">에밀리 프로젝트</h1>
        <p className="text-sm text-muted-foreground">
          AI 인테리어 디렉터와 함께하는 육성 시뮬레이션
        </p>
      </div>

      <div className="grid w-full max-w-md gap-3">
        <Button
          size="lg"
          disabled={pending}
          onClick={() => (hasSaves ? setConfirmNewOpen(true) : startNewGame())}
        >
          <Play /> 새 게임 시작
        </Button>

        {hasAutoSave && (
          <Button
            size="lg"
            variant="secondary"
            disabled={pending}
            onClick={() => load(AUTO_SLOT_ID)}
          >
            <RotateCcw /> 자동저장 불러오기
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              (Lv.{autoSlotSummary.emilyLevel ?? "?"} · 골드{" "}
              {(autoSlotSummary.gold ?? 0).toLocaleString()})
            </span>
          </Button>
        )}

        <Dialog open={confirmNewOpen} onOpenChange={setConfirmNewOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>새 게임을 시작할까요?</DialogTitle>
              <DialogDescription>
                기존 진행 데이터는 백업 파일로 보존됩니다. 슬롯이 3개라면 가장
                오래된 슬롯이 덮어써집니다.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmNewOpen(false)}>
                취소
              </Button>
              <Button
                disabled={pending}
                onClick={() => {
                  setConfirmNewOpen(false);
                  startNewGame();
                }}
              >
                새 게임 시작
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Card>
          <CardContent className="grid gap-3 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <FolderOpen className="size-4 text-primary" />
                저장 슬롯
              </span>
              <Button variant="ghost" size="sm" onClick={refreshSlots} disabled={pending}>
                새로고침
              </Button>
            </div>

            {slots.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                저장된 진행이 없습니다. 새 게임을 시작하세요.
              </p>
            ) : (
              <ul className="grid gap-2">
                {autoSlot && (
                  <li
                    data-testid="auto-save-slot"
                    className="grid gap-1.5 rounded-md border p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{autoSlot.name}</span>
                        <Badge>자동 저장</Badge>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => load(autoSlot.id)}
                      >
                        불러오기
                      </Button>
                    </div>
                    {hasAutoSave && (
                      <p className="truncate text-xs text-muted-foreground">
                        {formatSlotTime(autoSlot.updatedAt)} · Lv.{autoSlotSummary.emilyLevel ?? "?"} ·
                        골드 {(autoSlotSummary.gold ?? 0).toLocaleString()} ·{" "}
                        {autoSlotSummary.currentSpace
                          ? (spaceNames[autoSlotSummary.currentSpace] ?? autoSlotSummary.currentSpace)
                          : "알 수 없음"}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      시스템이 자동으로 관리합니다. 수동 저장이 불가능합니다.
                    </p>
                  </li>
                )}
                {manualSlots.map((slot) => {
                  const summary = parseSummary(slot);
                  return (
                    <li
                      key={slot.id}
                      className="flex items-center justify-between gap-2 rounded-md border p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{slot.name}</span>
                          {slot.active && <Badge variant="secondary">진행 중</Badge>}
                          <Badge variant="outline">수동</Badge>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {formatSlotTime(slot.updatedAt)} · Lv.{summary.emilyLevel ?? "?"} · 골드{" "}
                          {(summary.gold ?? 0).toLocaleString()} ·{" "}
                          {summary.currentSpace
                            ? (spaceNames[summary.currentSpace] ?? summary.currentSpace)
                            : "알 수 없음"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending || slot.active}
                        onClick={() => load(slot.id)}
                      >
                        로드
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
