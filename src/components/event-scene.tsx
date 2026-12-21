"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SkipForward, StepForward, RotateCcw } from "lucide-react";
import type { BackgroundDef, NpcDef } from "@/lib/game/event-defs";
import { parseScript } from "@/lib/game/script";
import { completeEvent } from "@/app/actions";
import { loadSettings } from "@/lib/game/settings";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface EventSceneProps {
  eventId: string;
  eventName: string;
  lines: string[];
  npcs: NpcDef[];
  backgrounds: BackgroundDef[];
}

/** 타자 효과 지연(ms) — textSpeed에 따른 글자당 지연 */
function typeDelay(textSpeed: "slow" | "normal" | "fast"): number {
  switch (textSpeed) {
    case "slow":
      return 45;
    case "fast":
      return 8;
    default:
      return 24;
  }
}

/**
 * 이벤트 재생 화면. 스크립트 라인을 순차 연출한다.
 * 완료 시 completeEvent → hasMore면 다음 이벤트로 이동, 아니면 /dashboard.
 */
export function EventScene({
  eventId,
  eventName,
  lines,
  npcs,
  backgrounds,
}: EventSceneProps) {
  const router = useRouter();
  const script = useMemo(() => parseScript(lines, npcs, backgrounds), [lines, npcs, backgrounds]);
  const settings = useMemo(() => loadSettings(), []);

  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [loading, setLoading] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const doneRef = useRef(false);

  const current = script[index];

  // 스크립트 변경 시 처음부터 재생
  useEffect(() => {
    setIndex(0);
    setTyped("");
    setLoading(false);
    doneRef.current = false;
  }, [eventId, script]);

  // 딜레이 자동 진행
  useEffect(() => {
    if (!current || current.type !== "delay") return;
    const t = setTimeout(() => setIndex((i) => Math.min(i + 1, script.length - 1)), current.ms);
    return () => clearTimeout(t);
  }, [current, script.length]);

  // 타자 효과 — 대화/독백/설명 라인에만 적용
  useEffect(() => {
    if (!current || current.type === "background" || current.type === "delay") return;
    const text = current.text;
    if (settings.skipDialogue) {
      setTyped(text);
      return;
    }
    setTyped("");
    const delay = typeDelay(settings.textSpeed);
    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      setTyped(text.slice(0, i));
      if (i >= text.length) clearInterval(timer);
    }, delay);
    return () => clearInterval(timer);
  }, [current, settings]);

  useEffect(() => {
    setImgOk(true);
  }, [current]);

  if (script.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <p className="text-muted-foreground">재생할 스크립트가 없습니다.</p>
        <Button onClick={() => router.push("/dashboard")}>대시보드로</Button>
      </div>
    );
  }

  const finish = async () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLoading(true);
    const result = await completeEvent(eventId);
    // hasMore 여부와 무관하게 refresh하면 /events 서버 페이지가 남은 이벤트가
    // 없을 때 /dashboard로 redirect하므로 여기서는 항상 refresh만 한다.
    router.refresh();
  };

  const isTextLine =
    current.type === "dialogue" || current.type === "monologue" || current.type === "narration";
  const isSpeakerLine = current.type === "dialogue" || current.type === "monologue";
  const npc = isSpeakerLine ? npcs.find((n) => n.id === current.npcId) : undefined;

  const next = () => {
    if (index >= script.length - 1) {
      finish();
      return;
    }
    // 타자 중이면 남은 텍스트 즉시 표시
    if (isTextLine && typed.length > 0 && typed.length < current.text.length) {
      setTyped(current.text);
      return;
    }
    setIndex((i) => i + 1);
  };

  const isLast = index >= script.length - 1;
  const showPanel = isSpeakerLine;

  return (
    <div
      className="relative flex min-h-screen flex-col overflow-hidden bg-cover bg-center"
      style={current.type === "background" ? { backgroundImage: `url(${current.image})` } : undefined}
      onClick={next}
    >
      <div className="pointer-events-none absolute inset-0 bg-black/40" />

      {/* 상단 정보 */}
      <div className="relative z-10 flex items-center justify-between p-4">
        <span className="rounded-md bg-black/50 px-3 py-1 text-xs text-white">{eventName}</span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-white/80">
            {Math.min(index + 1, script.length)} / {script.length}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              finish();
            }}
            disabled={loading}
          >
            {loading ? (
              "처리 중…"
            ) : (
              <>
                <SkipForward /> 스킵
              </>
            )}
          </Button>
        </div>
      </div>

      {/* 중앙 내레이션 */}
      {current.type === "narration" && (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-8">
          <p className="max-w-xl text-center text-lg italic leading-relaxed text-white drop-shadow">
            {typed}
          </p>
          <div className="mt-6">
            <Button size="sm" onClick={(e) => { e.stopPropagation(); next(); }} disabled={loading}>
              {isLast ? "완료" : (
                <>
                  <StepForward /> 다음
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* 딜레이 표시 */}
      {current.type === "delay" && (
        <div className="relative z-10 flex flex-1 items-center justify-center">
          <span className="text-sm text-white/60">{current.ms}ms 지연…</span>
        </div>
      )}

      {/* 하단 대화창 */}
      {showPanel && (
        <>
          <div className="flex-1" />
          <div className="relative z-10 p-4 pb-6">
          <div
            className={cn(
              "mx-auto flex max-w-2xl items-start gap-4 rounded-xl border bg-background/95 p-4 shadow-xl",
              current.type === "monologue" && "border-dashed"
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={cn(
                "flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-base font-semibold",
                (!npc?.image || !imgOk) && "bg-primary/10 text-primary"
              )}
            >
              {npc?.image && imgOk ? (
                <img src={npc.image} alt={npc.name} className="size-full object-cover" onError={() => setImgOk(false)} />
              ) : (
                <span className="text-2xl">
                  {current.type === "monologue" ? "…" : (npc?.name ?? "?")?.charAt(0)}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              {current.type === "monologue" ? (
                <div className="flex items-center gap-2 text-xs font-medium italic text-muted-foreground">
                  {npc?.name}의 생각
                </div>
              ) : (
                <div
                  className="text-sm font-semibold"
                  style={npc?.color ? { color: npc.color } : undefined}
                >
                  {current.npcName}
                </div>
              )}
              <p
                className={cn(
                  "mt-1 text-base leading-relaxed",
                  current.type === "monologue" && "italic text-muted-foreground"
                )}
              >
                {typed}
              </p>
            </div>
          </div>
          <div className="mx-auto mt-3 flex max-w-2xl items-center justify-end gap-2">
            <Button
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setIndex(0);
              }}
              disabled={index === 0 || loading}
            >
              <RotateCcw /> 처음
            </Button>
            <Button size="sm" onClick={next} disabled={loading}>
              {isLast ? "완료" : (
                <>
                  <StepForward /> 다음
                </>
              )}
            </Button>
          </div>
        </div>
        </>
      )}

      {/* 배경/딜레이 라인의 진행 버튼 */}
      {!showPanel && current.type !== "delay" && current.type !== "narration" && (
        <>
          <div className="flex-1" />
          <div className="relative z-10 flex justify-center pb-6">
            <Button size="sm" onClick={(e) => { e.stopPropagation(); next(); }}>
              <StepForward /> 다음
            </Button>
          </div>
        </>
      )}

      {isLast && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center pb-2">
          <span className="rounded bg-black/60 px-2 py-0.5 text-[10px] text-white/70">
            마지막 라인입니다. 완료를 눌러 종료하세요.
          </span>
        </div>
      )}
    </div>
  );
}
