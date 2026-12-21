"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Footprints, Shield, Sword, Wand2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BattleCommand, BattleState } from "@/lib/game/adventure-defs";

export interface OverlaySkillMeta {
  id: string;
  name: string;
  cost: number;
}

interface BattleOverlayProps {
  battle: BattleState;
  busy: boolean;
  emilyLevel: number;
  usableSkills: OverlaySkillMeta[];
  skillPoints: number;
  /** 스킬 포인트로 해금/강화 가능한 대상 (rank < max_level) */
  upgradeTargets: { id: string; name: string; rank: number }[];
  onUpgrade: (skillId: string) => void;
  mpItems: { id: string; name: string; count: number }[];
  herbMpAmount: number;
  onCommand: (cmd: BattleCommand) => void;
  onClose: () => void;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function HpBar({
  value,
  max,
  tone,
}: {
  value: number;
  max: number;
  tone: "emily" | "enemy";
}) {
  const ratio = clamp((value / Math.max(1, max)) * 100, 0, 100);
  const color =
    tone === "enemy"
      ? ratio > 25
        ? "bg-red-400"
        : "bg-red-600"
      : ratio > 50
        ? "bg-emerald-400"
        : ratio > 25
          ? "bg-amber-400"
          : "bg-red-500";
  return (
    <div className="h-2.5 overflow-hidden rounded-sm border border-white/70 bg-black/60">
      <div className={`h-full transition-all duration-300 ${color}`} style={{ width: `${ratio}%` }} />
    </div>
  );
}

export function BattleOverlay({
  battle,
  busy,
  emilyLevel,
  usableSkills,
  skillPoints,
  upgradeTargets,
  onUpgrade,
  mpItems,
  herbMpAmount,
  onCommand,
  onClose,
}: BattleOverlayProps) {
  const enemy = battle.enemy;
  const emily = battle.emily;
  const finished = battle.finished;

  // DQ식 순차 공개: 응답에 여러 로그가 한 번에 와도 한 줄씩 타이핑하듯 보여준다.
  // 인터베이스 기반 — 응답 타이밍과 무관하게 항상 끝까지 도달한다.
  const totalLogs = battle.logs.length;
  const [revealed, setRevealed] = useState(0);
  const [continueSeconds, setContinueSeconds] = useState(10);
  const lastEnemyRef = useRef(battle.enemy.id);
  const onCloseRef = useRef(onClose);
  const continueTriggeredRef = useRef(false);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (lastEnemyRef.current !== battle.enemy.id) {
      lastEnemyRef.current = battle.enemy.id;
      setRevealed(0);
    }
  }, [battle.enemy.id]);

  useEffect(() => {
    const iv = setInterval(
      () => setRevealed((r) => (r >= totalLogs ? r : r + 1)),
      420
    );
    return () => clearInterval(iv);
  }, [totalLogs]);

  const visibleLogs = battle.logs.slice(0, Math.max(1, Math.min(revealed, totalLogs)));
  const canContinue = finished && battle.result !== "lose" && (!battle.auto || revealed >= totalLogs);
  const triggerContinue = useCallback(() => {
    if (continueTriggeredRef.current) return;
    continueTriggeredRef.current = true;
    onCloseRef.current();
  }, []);

  useEffect(() => {
    if (!canContinue) return;
    continueTriggeredRef.current = false;
    setContinueSeconds(10);
    const countdown = window.setInterval(() => {
      setContinueSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    const autoContinue = window.setTimeout(triggerContinue, 10_000);
    return () => {
      window.clearInterval(countdown);
      window.clearTimeout(autoContinue);
    };
  }, [canContinue, battle.enemy.id, battle.result, triggerContinue]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-in fade-in duration-300">
      <div className="flex h-full max-h-[720px] w-full max-w-3xl flex-col gap-3 text-white">
        {/* 몬스터 영역 (DQ식 1인칭 시점) */}
        <div className="relative flex min-h-32 flex-1 flex-col items-center justify-center">
          <span className={`text-7xl transition-transform duration-200 ${busy ? "translate-x-1 scale-105" : ""}`}>
            👹
          </span>
          <p className="mt-2 text-sm tracking-widest text-white/80">
            {enemy.name} <span className="text-white/50">Lv {enemy.level}</span>
          </p>
          <div className="mt-3 h-2 w-48">
            <HpBar value={enemy.hp} max={enemy.maxHp} tone="enemy" />
          </div>
          <p className="mt-1 font-mono text-xs tabular-nums text-white/60">
            {Math.max(0, enemy.hp)} / {enemy.maxHp}
          </p>
          {battle.effectsOnEnemy.length > 0 && (
            <div className="mt-1 flex flex-wrap justify-center gap-1">
              {battle.effectsOnEnemy.map((e, i) => (
                <Badge key={i} variant="secondary" className="border border-white/30 bg-transparent text-[10px] text-amber-300">
                  {e.label}
                </Badge>
              ))}
            </div>
          )}
          <p className="absolute left-1 top-1 font-mono text-xs text-white/40">ROUND {battle.round}</p>
        </div>

        {/* 상태 윈도우 + 메시지 로그 */}
        <div className="grid shrink-0 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="dq-window rounded-lg p-3">
            <p className="text-xs tracking-wide text-white/80">
              에밀리 <span className="ml-1">Lv {emilyLevel}</span>
            </p>
            <div className="mt-2 grid grid-cols-[auto_1fr_auto] items-center gap-2 text-xs">
              <span>HP</span>
              <HpBar value={emily.hp} max={emily.maxHp} tone="emily" />
              <span className="tabular-nums">
                {Math.max(0, emily.hp)}/{emily.maxHp}
              </span>
              <span>MP</span>
              <div className="h-2.5 overflow-hidden rounded-sm border border-white/70 bg-black/60">
                <div className="h-full bg-sky-400 transition-all duration-300" style={{ width: `${clamp((emily.mp / Math.max(1, emily.maxMp)) * 100, 0, 100)}%` }} />
              </div>
              <span className="tabular-nums">
                {emily.mp}/{emily.maxMp}
              </span>
            </div>
            {battle.guarding && <p className="mt-1.5 text-[11px] text-sky-300">방어 중 — 다음 피해 감소</p>}
            {battle.effectsOnEmily.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {battle.effectsOnEmily.map((e, i) => (
                  <Badge key={i} variant="secondary" className="border border-white/30 bg-transparent text-[10px] text-red-300">
                    {e.label}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          <div className="dq-window h-32 overflow-y-auto rounded-lg p-3 font-mono text-xs leading-relaxed sm:h-full">
            {visibleLogs.map((l, i) => (
              <p key={i} className={i === visibleLogs.length - 1 ? "animate-in fade-in slide-in-from-bottom-1 duration-300" : undefined}>
                <span className="mr-1 text-emerald-300">›</span>
                {l}
              </p>
            ))}
            {revealed < totalLogs && <p className="animate-pulse text-emerald-300">▼</p>}
          </div>
        </div>

        {/* 결과 / 커맨드 — 관전 모드에선 로그 공개가 끝난 뒤에 패널을 전환한다 */}
        {canContinue ? (
          <div className="dq-window flex flex-wrap items-center justify-center gap-4 rounded-lg px-4 py-4">
            {battle.result === "win" && (
              <>
                <p className="text-sm tracking-widest text-emerald-300">VICTORY!</p>
                {battle.rewards && (
                  <p className="font-mono text-xs text-white/70">
                    EXP +{battle.rewards.exp} · G {battle.rewards.gold}
                    {battle.rewards.items.length > 0 &&
                      ` · ${battle.rewards.items.map((i) => `${i.name}×${i.count}`).join(", ")}`}
                  </p>
                )}
                {battle.rewards?.leveledUp && (
                  <p className="text-xs text-amber-300">레벨 업! Lv {battle.rewards.newLevel} (스킬 포인트 +{battle.rewards.skillPointsGained})</p>
                )}
                <Button size="sm" variant="outline" onClick={triggerContinue} className="ml-auto border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white">
                  계속 ({continueSeconds}초)
                </Button>
              </>
            )}
            {battle.result === "flee" && (
              <>
                <p className="text-sm tracking-widest text-white/80">무사히 도망쳤다!</p>
                <Button size="sm" variant="outline" onClick={triggerContinue} className="ml-auto border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white">
                  계속 ({continueSeconds}초)
                </Button>
              </>
            )}
            {battle.result === "lose" && (
              <p className="text-sm tracking-widest text-red-400">눈앞이 캄캄해졌다… 활동이 중단됩니다.</p>
            )}
          </div>
        ) : battle.auto ? (
          <div className="dq-window flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3">
            <Badge variant="secondary" className="animate-pulse border border-emerald-400/40 bg-transparent text-emerald-300">
              자동 진행 중 — 관전
            </Badge>
            <span className="text-[11px] text-white/50">자동 배틀 ON: 커맨드가 자동 수행됩니다</span>
          </div>
        ) : (
          <div className="dq-window flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg px-4 py-3">
            <button
              disabled={busy}
              onClick={() => onCommand({ type: "attack" })}
              className="group flex items-center gap-1.5 text-sm font-medium tracking-wide text-white disabled:opacity-50 enabled:hover:text-emerald-300"
            >
              <Sword className="size-3.5 opacity-70" /> 공격
              <span className="hidden animate-pulse text-emerald-300 group-enabled:group-hover:inline">▶</span>
            </button>
            {usableSkills.map((s) => (
              <button
                key={s.id}
                disabled={busy || (s.cost > 0 && emily.mp < s.cost)}
                onClick={() => onCommand({ type: "skill", skillId: s.id })}
                title={s.cost > 0 ? `MP ${s.cost}` : undefined}
                className="group flex items-center gap-1.5 text-sm font-medium tracking-wide text-white disabled:opacity-40 enabled:hover:text-emerald-300"
              >
                <Wand2 className="size-3.5 opacity-70" />
                {s.name}
                {s.cost > 0 && <span className="text-[11px] text-sky-300">(MP {s.cost})</span>}
                <span className="hidden animate-pulse text-emerald-300 group-enabled:group-hover:inline">▶</span>
              </button>
            ))}
            <button
              disabled={busy}
              onClick={() => onCommand({ type: "guard" })}
              className="group flex items-center gap-1.5 text-sm font-medium tracking-wide text-white disabled:opacity-50 enabled:hover:text-emerald-300"
            >
              <Shield className="size-3.5 opacity-70" /> 방어
              <span className="hidden animate-pulse text-emerald-300 group-enabled:group-hover:inline">▶</span>
            </button>
            {mpItems.map((it) => (
              <button
                key={it.id}
                disabled={busy || it.count <= 0 || emily.mp >= emily.maxMp}
                onClick={() => onCommand({ type: "item", objectId: it.id })}
                title={`MP +${herbMpAmount}`}
                className="group flex items-center gap-1.5 text-sm font-medium tracking-wide text-white disabled:opacity-40 enabled:hover:text-emerald-300"
              >
                🌿 {it.name} ×{it.count}
                <span className="hidden animate-pulse text-emerald-300 group-enabled:group-hover:inline">▶</span>
              </button>
            ))}
            <button
              disabled={busy}
              onClick={() => onCommand({ type: "flee" })}
              className="group flex items-center gap-1.5 text-sm font-medium tracking-wide text-white disabled:opacity-50 enabled:hover:text-emerald-300"
            >
              <Footprints className="size-3.5 opacity-70" /> 도망
              <span className="hidden animate-pulse text-emerald-300 group-enabled:group-hover:inline">▶</span>
            </button>
            <div className="ml-auto flex items-center gap-2">
              {skillPoints > 0 && upgradeTargets.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {upgradeTargets.map((t) => (
                    <button
                      key={t.id}
                      disabled={busy}
                      onClick={() => onUpgrade(t.id)}
                      className="rounded border border-white/30 px-1.5 py-0.5 text-[11px] text-amber-300 hover:bg-white/10 disabled:opacity-40"
                    >
                      {t.name} {t.rank > 0 ? `R${t.rank}→R${t.rank + 1}` : "해금"}
                    </button>
                  ))}
                </div>
              )}
              <Badge variant="secondary" className="border border-white/30 bg-transparent text-white/70">
                SP {skillPoints}
              </Badge>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
