"use client";

import { useEffect, useMemo, useState } from "react";
import { SkipForward, StepForward, RotateCcw } from "lucide-react";
import type { BackgroundDef, NpcDef } from "@/lib/game/event-defs";
import { parseScript } from "@/lib/game/script";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ScriptPreviewProps {
  lines: string[];
  npcs: NpcDef[];
  backgrounds: BackgroundDef[];
}

/**
 * 라인 스크립트 미리보기. 저장 없이 현재 편집 중인 스크립트를 재생한다.
 * 배경 전환(페이드)·지연·대화·독백·설명을 순차 표시.
 */
export function ScriptPreview({ lines, npcs, backgrounds }: ScriptPreviewProps) {
  const script = useMemo(() => parseScript(lines, npcs, backgrounds), [lines, npcs, backgrounds]);
  const [index, setIndex] = useState(0);

  const current = script[index];

  useEffect(() => {
    setIndex(0);
  }, [lines]);

  useEffect(() => {
    if (!current) return;
    if (current.type === "delay") {
      const t = setTimeout(() => setIndex((i) => Math.min(i + 1, script.length - 1)), current.ms);
      return () => clearTimeout(t);
    }
  }, [current, script.length]);

  if (script.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        재생 가능한 라인이 없습니다. 스크립트 탭에서 명령을 추가해 주세요.
      </div>
    );
  }

  const next = () => setIndex((i) => Math.min(i + 1, script.length - 1));
  const restart = () => setIndex(0);

  const showPanel =
    current.type === "dialogue" || current.type === "monologue" || current.type === "narration";
  const npc =
    current.type === "dialogue" || current.type === "monologue"
      ? npcs.find((n) => n.id === current.npcId)
      : undefined;

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative flex h-64 items-center justify-center overflow-hidden rounded-lg border bg-muted/40"
        style={current.type === "background" ? { backgroundImage: `url(${current.image})` } : undefined}
      >
        {current.type === "background" && current.fade && (
          <span className="absolute inset-0 animate-pulse bg-black/10" />
        )}
        {current.type === "background" && (
          <span className="rounded-md bg-black/50 px-3 py-1 text-xs text-white">
            배경 전환: {current.image}
          </span>
        )}
        {current.type === "delay" && (
          <span className="text-sm text-muted-foreground">{current.ms}ms 지연…</span>
        )}
        {showPanel && (
          <div className="absolute inset-x-3 bottom-3 rounded-lg border bg-background/95 p-3 shadow-lg">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-semibold",
                  !npc?.image && "bg-primary/10 text-primary"
                )}
              >
                {npc?.image ? (
                  <img src={npc.image} alt={npc.name} className="size-full object-cover" />
                ) : (
                  current.type === "monologue" ? "…" : (npc?.name ?? "?")?.charAt(0)
                )}
              </div>
              <div className="min-w-0">
                {current.type !== "narration" && (
                  <div className="flex items-center gap-2 text-xs font-medium">
                    {current.type === "monologue" ? (
                      <span className="italic text-muted-foreground">독백</span>
                    ) : (
                      <span style={npc?.color ? { color: npc.color } : undefined}>
                        {current.npcName}
                      </span>
                    )}
                  </div>
                )}
                <p
                  className={cn(
                    "mt-0.5 text-sm leading-snug",
                    current.type === "monologue" && "italic text-muted-foreground",
                    current.type === "narration" && "text-center text-muted-foreground"
                  )}
                >
                  {current.text}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          {index + 1} / {script.length}
        </span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={restart} disabled={index === 0}>
            <RotateCcw /> 처음
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIndex(script.length - 1)}
            disabled={index >= script.length - 1}
          >
            <SkipForward /> 스킵
          </Button>
          <Button size="sm" onClick={next} disabled={index >= script.length - 1}>
            <StepForward /> 다음
          </Button>
        </div>
      </div>
    </div>
  );
}
