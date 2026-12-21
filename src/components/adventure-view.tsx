"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Compass, MapPin, MoveRight, ShoppingBag, Swords, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buyObject, battleAction, cancelGroundJob, groundAction, moveTo, previewLocationGates, resumeGroundJob, startTrial, switchMap, upgradeSkill, useFatiguePotion as callUseFatiguePotion } from "@/app/actions";
import { BattleOverlay, type OverlaySkillMeta } from "@/components/adventure/battle-overlay";
import {
  computeSecondsPerTurn,
  type AdventureState,
  type BattleCommand,
  type BattleState,
  type GroundActionType,
  type GroundJobSnapshot,
  type GroundRunResult,
  type LocationDef,
} from "@/lib/game/adventure-defs";

interface EmilyStats {
  energy: number;
  affection: number;
  knowledge: number;
  wisdom: number;
  strength: number;
  ether_sensitivity: number;
  self_control: number;
}

interface AdventureViewProps {
  state: AdventureState;
  fatigue: { current: number; max: number };
  settings: {
    fatigue_max: number;
    fatigue_regen_per_minute: number;
    understanding_max: number;
    max_turns: number;
  };
  maps: { id: string; name: string }[];
  currentMapId: string;
  currentLocation: LocationDef | null;
  connections: LocationDef[];
  emilyStats: EmilyStats;
  emilyLevel: number;
  potionCount: number;
  shopObjects: { object_id: string; name: string; tier: string; metadata: { price: { gold: number; ether?: number }; description?: string; category: string } }[];
  /** 전투 MP 회복 아이템 보유 수 (object_id → count) */
  mpItemCounts?: Record<string, number>;
  mpItemNames?: Record<string, string>;
  /** 스킬 포인트 잔량 */
  skillPoints?: number;
  ownedSkills?: Record<string, number>;
  activeBattleInitial?: BattleState | null;
  skillCatalog?: { id: string; name: string; cost: number; max: number }[];
}

const ACTION_LABELS: Record<GroundActionType, string> = {
  collect: "채집 시작",
  hunt: "사냥 시작",
  explore: "탐험 시작",
};

const ACTION_KEYS: GroundActionType[] = ["collect", "hunt", "explore"];

/** 턴당 피로도 비용: base × (1 - 이해도/100 × 0.5), 최소 1 (ground.ts costFor와 동일) */
function costFor(base: number, understanding: number): number {
  return Math.max(1, Math.round(base * (1 - (understanding / 100) * 0.5)));
}

export function AdventureView({
  state,
  fatigue,
  settings,
  maps,
  currentMapId,
  currentLocation,
  connections,
  emilyStats,
  emilyLevel,
  potionCount,
  shopObjects,
  mpItemCounts,
  mpItemNames,
  skillPoints = 0,
  ownedSkills,
  activeBattleInitial,
  skillCatalog,
}: AdventureViewProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [running, setRunning] = useState(false);
  const [activityPhase, setActivityPhase] = useState<"running" | "battle" | "finalizing" | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [turns, setTurns] = useState<number | "all" | "understanding">("understanding");
  const [autoBattle, setAutoBattle] = useState(true);
  const [lastResult, setLastResult] = useState<GroundRunResult | null>(null);
  const [showBestiary, setShowBestiary] = useState(true);
  const [job, setJob] = useState<GroundJobSnapshot | null>(null);
  const [battle, setBattle] = useState<BattleState | null>(activeBattleInitial ?? null);
  const [battling, setBattling] = useState(false);
  const [skillPts, setSkillPts] = useState(skillPoints);
  const animRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const jobSeqRef = useRef(0);
  const pollFnRef = useRef<() => void>(() => {});
  const progressPctRef = useRef(0);
  const lastExecRef = useRef<number | null>(null);
  const pollingRef = useRef(false);
  const prevSnapRef = useRef<{ itemsLen: number; battlesLen: number } | null>(null);
  /** 연쇄 조우: 방금 승리한 전투 뒤에 서버가 대기시킨 다음 전투 */
  const pendingNextRef = useRef<BattleState | null>(null);
  const battleRef = useRef<BattleState | null>(battle);
  battleRef.current = battle;

  const ground = currentLocation?.ground;
  const groundState = ground ? state.ground_state[currentLocation.id] : undefined;
  const understanding = groundState?.understanding ?? 0;
  const discovered = groundState?.discovered ?? [];

  /** 지도 진행률 설정 기준 1턴 예상 소요시간(초). progress 없으면 null. */
  const secondsPerTurn = useMemo(() => {
    const p = ground?.progress;
    if (!p) return null;
    return computeSecondsPerTurn(
      p,
      emilyStats as unknown as Record<string, number>,
      emilyLevel
    );
  }, [ground?.progress, emilyStats, emilyLevel]);

  /** 활성 활동 중 최저 유효 피로도 비용 → 횟수 상한 */
  const minCost = useMemo(() => {
    if (!ground) return 0;
    const costs = ACTION_KEYS.filter((a) => ground.actions[a])
      .map((a) => costFor(ground.actions[a]!.fatigue_cost, understanding));
    return costs.length ? Math.min(...costs) : 0;
  }, [ground, understanding]);
  const maxFeasibleTurns = minCost > 0 ? Math.floor((fatigue.max - fatigue.current) / minCost) : 0;
  const selectedRunMode = turns === "understanding" && understanding >= 100 ? "all" : turns;
  const stopsAtUnderstandingMax = selectedRunMode === "understanding";
  const targetTurns = typeof selectedRunMode === "number" ? selectedRunMode : maxFeasibleTurns;

  useEffect(() => {
    progressPctRef.current = progressPct;
  }, [progressPct]);

  useEffect(() => {
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const animateProgress = useCallback((targetPct: number, durationMs: number) => {
    if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    const start = performance.now();
    const from = progressPctRef.current;
    const step = (now: number) => {
      const t = durationMs > 0 ? Math.min(1, (now - start) / durationMs) : 1;
      const v = from + (targetPct - from) * t;
      setProgressPct(v);
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else animRef.current = null;
    };
    animRef.current = requestAnimationFrame(step);
  }, []);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    jobSeqRef.current++;
  }, []);

  /** 스냅샷 간 신규 확정분만 추출해 토스트로 알린다. 첫 호출은 기준선 설정만 하고 알리지 않는다. */
  const announceDelta = useCallback((j: GroundJobSnapshot) => {
    const prev = prevSnapRef.current;
    if (!prev) {
      prevSnapRef.current = { itemsLen: j.items.length, battlesLen: j.battles.length };
      return;
    }
    if (j.items.length === prev.itemsLen && j.battles.length === prev.battlesLen) return;
    const merged = new Map<string, { name: string; count: number }>();
    for (const it of j.items.slice(prev.itemsLen)) {
      const e = merged.get(it.object_id);
      if (e) e.count += it.count;
      else merged.set(it.object_id, { name: it.name, count: it.count });
    }
    merged.forEach((v) => toast.success(`${v.name}×${v.count} 획득`));
    const newBattles = j.battles.slice(prev.battlesLen);
    newBattles.slice(0, 3).forEach((b) =>
      b.result === "win"
        ? toast.success(`${b.encounterName} 격파!`)
        : toast.error(`${b.encounterName}에게 패배`)
    );
    if (newBattles.length > 3) toast.info(`추가 전투 ${newBattles.length - 3}건`);
    prevSnapRef.current = { itemsLen: j.items.length, battlesLen: j.battles.length };
  }, []);

  const pollTick = useCallback(async () => {
    // 이전 폴링이 아직 응답을 기다리는 중이면 스킵해 응답 유실(턴/완료 결과 손실)을 막는다.
    if (pollingRef.current) return;
    pollingRef.current = true;
      const seq = ++jobSeqRef.current;
      try {
        const res = await fetch("/api/adventure/job", { cache: "no-store" });
        const snap = (await res.json()) as
          | GroundJobSnapshot
          | { status: "idle" | "error"; message?: string };
        if (seq !== jobSeqRef.current) return;
        if (!snap || snap.status === "idle" || snap.status === "error") {
              stopPolling();
        setRunning(false);
        setJob(null);
        router.refresh();
        return;
      }
      const j = snap as GroundJobSnapshot;
      setJob(j);
      if (j.status === "paused") {
        // 수동 배틀 대기 — 오버레이가 닫혀 있을 때만 재개(백업 경로; 연쇄 개봉은 커맨드 응답이 직접 전달)
        announceDelta(j);
        if (j.activeBattle && (!battleRef.current || battleRef.current.finished)) setBattle(j.activeBattle);
        setActivityPhase(j.activeBattle ? "battle" : "finalizing");
        return;
      }
      if (j.status === "running") {
        setActivityPhase("running");
        announceDelta(j);
        setBattle((prev) => (prev && !prev.finished ? null : prev));
        // 턴이 새로 확정될 때마다 다음 턴 완료 지점까지 부드럽게 게이지를 이동시킨다.
        if (j.executedTurns !== lastExecRef.current) {
          lastExecRef.current = j.executedTurns;
          const target = Math.min(100, ((j.executedTurns + 1) / j.totalTurns) * 100);
          animateProgress(
            target,
            secondsPerTurn !== null ? Math.max(500, secondsPerTurn * 1000) : 1000
          );
        }
        return;
      }
      // done / cancelled → 폴링 종료
      stopPolling();
      setJob(null);
      setRunning(false);
      setActivityPhase(null);
      setBattle(null);
      setProgressPct(Math.min(100, (j.executedTurns / j.totalTurns) * 100));;
      if (j.result) setLastResult(j.result);
      if (j.pendingEventId) {
        router.push("/events");
        return;
      }
      router.refresh();
    } catch {
      // 일시적 네트워크 오류 → 다음 폴링에서 재시도
    } finally {
      pollingRef.current = false;
    }
  }, [router, stopPolling, animateProgress, secondsPerTurn, announceDelta]);

  const startPolling = useCallback(() => {
    if (pollTimerRef.current !== null) return;
    pollFnRef.current();
    pollTimerRef.current = window.setInterval(() => pollFnRef.current(), 1000);
  }, []);

  useEffect(() => {
    pollFnRef.current = pollTick;
  }, [pollTick]);

  // 마운트 시 실행 중/전투 대기 잡이 있으면 재개 (새로고침 후에도 유지)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/adventure/job", { cache: "no-store" });
        const snap = (await res.json()) as
          | GroundJobSnapshot
          | { status: string };
        if (cancelled || !snap) return;
        if (snap.status !== "running" && snap.status !== "paused") return;
        const j = snap as GroundJobSnapshot;
        setRunning(true);
        setJob(j);
        setActivityPhase(j.status === "paused" ? (j.activeBattle ? "battle" : "finalizing") : "running");
        if (j.activeBattle && !battleRef.current) setBattle(j.activeBattle);
        prevSnapRef.current = { itemsLen: j.items.length, battlesLen: j.battles.length };
        lastExecRef.current = j.executedTurns;
        if (j.status === "paused") {
          // 전투 대기 복원 — 게이지를 실제 진행분으로 고정
          if (animRef.current !== null) {
            cancelAnimationFrame(animRef.current);
            animRef.current = null;
          }
          const pinned = Math.min(100, (j.executedTurns / j.totalTurns) * 100);
          setProgressPct(pinned);
          progressPctRef.current = pinned;
        } else {
          const target = Math.min(100, ((j.executedTurns + 1) / j.totalTurns) * 100);
          animateProgress(
            target,
            secondsPerTurn !== null ? Math.max(500, secondsPerTurn * 1000) : 1000
          );
        }
        startPolling();
      } catch {
        // 무시 — 실행 중이 아니면 자연스럽게 idle
      }
    })();
    return () => {
      cancelled = true;
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMove = (locationId: string) => {
    setProgressPct(0);
    startTransition(async () => {
      const res = await moveTo(locationId);
      if (res.ok) {
        toast.success(res.message);
        setLastResult(null);
      } else {
        toast.error(res.message);
      }
      router.refresh();
    });
  };

  // 연결 지역의 해금 게이트 상태 (조건 미리보기) — connections가 바뀔 때 조회
  const [gateInfo, setGateInfo] = useState<Record<string, { ok: boolean; unmet: string[] }>>({});
  const connKey = useMemo(
    () => connections.map((c) => `${c.id}:${(c.unlock ?? []).length}`).join("|"),
    [connections]
  );
  useEffect(() => {
    if (!connections.length) return;
    let cancelled = false;
    previewLocationGates(connections.map((c) => c.id))
      .then((info) => {
        if (!cancelled) setGateInfo((prev) => ({ ...prev, ...info }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connKey]);

  const handleStartTrial = () => {
    startTransition(async () => {
      const res = await startTrial();
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      router.refresh();
    });
  };

  const handleSwitchMap = (mapId: string) => {
    setProgressPct(0);
    setLastResult(null);
    startTransition(async () => {
      const res = await switchMap(mapId);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      router.refresh();
    });
  };

  const handleAction = (action: GroundActionType) => {
    // 게이지 목표: 이해도/녹초 도달은 남은 여유 기준 추정 턴 수로 계산
    const totalSeconds = secondsPerTurn !== null ? secondsPerTurn * Math.max(1, targetTurns) : 0;
    const animMs = totalSeconds > 0 ? Math.max(300, totalSeconds * 1000) : 1500;

    lastExecRef.current = null;
    prevSnapRef.current = null;
    setRunning(true);
    setActivityPhase("running");
    setProgressPct(0);
    // setState는 비동기 → animateProgress가 이전 완료 잡의 100%를 시작점으로 읽는 것을 방지 (ref 즉시 리셋)
    progressPctRef.current = 0;
    animateProgress(100, animMs);

    startTransition(async () => {
      let res;
      try {
        res = await groundAction(action, {
          turns: typeof selectedRunMode === "number" ? selectedRunMode : undefined,
          autoBattle,
          stopAtUnderstandingMax: stopsAtUnderstandingMax,
        });
      } catch {
        if (animRef.current !== null) cancelAnimationFrame(animRef.current);
        stopPolling();
        setJob(null);
        setRunning(false);
        setActivityPhase(null);
        toast.error("서버 응답이 지연됩니다. 다시 시도해 주세요.");
        router.refresh();
        return;
      }
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
      if (res.ok && res.paced && res.job) {
        const j = res.job;
        if (j.status === "paused" && j.activeBattle) {
          // 시작 첫 턴에서 즉시 조우 — 낙관 게이지를 중단하고 실제 진행분으로 고정한다.
          if (animRef.current !== null) {
            cancelAnimationFrame(animRef.current);
            animRef.current = null;
          }
          const pinned = Math.min(100, (j.executedTurns / j.totalTurns) * 100);
          setProgressPct(pinned);
          progressPctRef.current = pinned;
          toast.info(`${j.activeBattle.enemy.name} 조우!`);
          setJob(j);
          setActivityPhase("battle");
          announceDelta(j);
          setBattle(j.activeBattle);
          lastExecRef.current = j.executedTurns;
          startPolling();
          router.refresh();
          return;
        }
        if (j.status !== "running") {
          // 시작과 동시에 완료된 잡(1턴 지정 / 첫 턴 녹초 등) → 폴링 없이 즉시 결과 반영
          stopPolling();
          setJob(null);
          setRunning(false);
          setProgressPct(Math.min(100, (j.executedTurns / j.totalTurns) * 100));
          if (j.result) setLastResult(j.result);
          if (j.pendingEventId) {
            router.push("/events");
            return;
          }
          router.refresh();
          return;
        }
        // 진행률 설정이 있는 지역 → 실시간 페이싱 잡. 폴링으로 완료를 추적한다.
        toast.success(res.message);
        setJob(j);
        announceDelta(j);
        setLastResult(null);
        // 첫 턴 확정 → 다음 턴 완료 지점까지 부드럽게 게이지를 진행시킨다.
        lastExecRef.current = j.executedTurns;
        const target = Math.min(100, ((j.executedTurns + 1) / j.totalTurns) * 100);
        animateProgress(
          target,
          secondsPerTurn !== null ? Math.max(500, secondsPerTurn * 1000) : 1000
        );
        startPolling();
        router.refresh();
        return; // running 유지
      }
      if (res.ok) {
        toast.success(res.message);
        setLastResult(res.groundResult ?? null);
        // 서버 응답 도착 시 실제 결과로 % 확정
        const executed = res.groundResult?.turnsExecuted ?? 0;
        setProgressPct(Math.min(100, (executed / Math.max(1, targetTurns)) * 100));
        if (res.pendingEventId) {
          setRunning(false);
          router.push("/events");
          return;
        }
      } else {
        toast.error(res.message);
        // 전투 미해결로 차단된 경우 — 오버레이를 즉시 복원해 해결 경로를 연다.
        if (res.battle) {
          setBattle(res.battle);
          if (animRef.current !== null) {
            cancelAnimationFrame(animRef.current);
            animRef.current = null;
          }
          const pinned = Math.min(
            100,
            (job?.executedTurns ?? 0) * 100 / Math.max(1, job?.totalTurns ?? 1)
          );
          setProgressPct(pinned);
          progressPctRef.current = pinned;
          setRunning(false);
        }
      }
      setRunning(false);
      router.refresh();
    });
  };

  const handleCancelJob = () => {
    stopPolling(); // 폴링 중지 + 진행 중 폴링 결과 무효화
    setRunning(false);
    setActivityPhase(null);
    setBattle(null);
    startTransition(async () => {
      const res = await cancelGroundJob();
      setJob(null);
      if (res.ok) {
        toast.success(res.message);
        if (res.groundResult) setLastResult(res.groundResult);
        if (res.pendingEventId) {
          router.push("/events");
          return;
        }
      } else {
        toast.error(res.message);
      }
      router.refresh();
    });
  };

  const handleUsePotion = () => {
    if (potionCount === 0 || busy) return;
    startTransition(async () => {
      const res = await callUseFatiguePotion();
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      router.refresh();
    });
  };

  const handleShopBuy = (objectId: string) => {
    if (!currentLocation) return;
    startTransition(async () => {
      const res = await buyObject(objectId, currentLocation.id);
      if (res.ok) {
        toast.success(res.message);
        res.newBadges?.forEach((n) => toast.info(`🏆 배지 획득: ${n}`));
      } else toast.error(res.message);
      router.refresh();
    });
  };

  /** 수동 배틀 커맨드 — 플레이어 행동 + 적 반격을 서버에서 1회 처리 */
  const handleBattleCommand = (cmd: BattleCommand) => {
    if (battling || !battle) return;
    setBattling(true);
    (async () => {
      try {
        // dev/환경 이슈로 서버액션 응답이 지연되면 잠금 해제 후 폴링 상태에 복귀한다.
        const res = await Promise.race([
          battleAction(cmd),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 15000)),
        ]);
        if (!res) {
          toast.error("응답이 지연됩니다. 상태를 갱신하는 중…");
          return;
        }
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        if (res.battle) setBattle(res.battle);
        if (res.battleFinished) {
          setActivityPhase(res.battleResult === "lose" ? null : job ? "finalizing" : null);
          if (res.battleResult === "win") toast.success("전투 승리!");
          if (res.battleResult === "flee") toast.info("도망에 성공했다.");
          // 활동이 이 전투로 종료된 경우(패배/잔여 턴 소진) 최종 결과를 패널로 반영한다.
          if (res.job?.result) {
            const r = res.job.result;
            setLastResult({ ...r, eventsTriggered: res.job.pendingEventId ? [res.job.pendingEventId] : [] });
          }
          if (res.job) {
            setJob(res.job);
            if (res.job.status === "running") {
              announceDelta(res.job);
              lastExecRef.current = res.job.executedTurns;
              animateProgress(
                Math.min(100, ((res.job.executedTurns + 1) / res.job.totalTurns) * 100),
                secondsPerTurn !== null ? Math.max(500, secondsPerTurn * 1000) : 1000
              );
            }
          }
          // 연쇄 조우 — 계속 클릭 시 다음 전투를 즉시 연다 (폴링 재개 불필요)
          pendingNextRef.current =
            res.job?.status === "paused" ? res.job.activeBattle ?? null : null;
          if (res.battleRewards?.leveledUp) {
            toast.success(`레벨 업! Lv ${res.battleRewards.newLevel} · 스킬 포인트 +${res.battleRewards.skillPointsGained}`);
            setSkillPts((p) => p + (res.battleRewards?.skillPointsGained ?? 0));
          }
          router.refresh();
        }
      } finally {
        setBattling(false);
      }
    })();
  };

  const handleUpgradeSkill = (skillId: string) => {
    if (battling) return;
    setBattling(true);
    (async () => {
      try {
        const res = await upgradeSkill(skillId);
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(res.message);
        setSkillPts((p) => Math.max(0, p - 1));
        router.refresh();
      } finally {
        setBattling(false);
      }
    })();
  };

  const battleCmdRef = useRef(handleBattleCommand);
  battleCmdRef.current = handleBattleCommand;

  const handleBattleContinue = () => {
    const next = pendingNextRef.current;
    pendingNextRef.current = null;
    if (next) {
      setActivityPhase("battle");
      setBattle(next);
      return;
    }

    if (!job) {
      setBattle(null);
      setActivityPhase(null);
      router.refresh();
      return;
    }

    setActivityPhase("finalizing");
    setBattling(true);
    startTransition(async () => {
      try {
        const res = await resumeGroundJob();
        if (!res.ok || !res.job) {
          toast.error(res.message);
          return;
        }
        setBattle(null);
        setJob(res.job);
        if (res.job.status === "running") {
          setActivityPhase("running");
          setRunning(true);
          lastExecRef.current = res.job.executedTurns;
          startPolling();
        } else if (res.job.status === "paused" && res.job.activeBattle) {
          setActivityPhase("battle");
          setRunning(true);
          setBattle(res.job.activeBattle);
          lastExecRef.current = res.job.executedTurns;
          startPolling();
        } else {
          setActivityPhase(null);
          setRunning(false);
          if (res.job.result) setLastResult(res.job.result);
        }
        router.refresh();
      } finally {
        setBattling(false);
      }
    });
  };

  // 관전(자동 배틀 ON) — 오버레이가 열려 있으면 커맨드를 대신 수행한다.
  useEffect(() => {
    if (!battle || battle.finished || !battle.auto || battling) return;
    const t = setTimeout(() => {
      const needHeal =
        battle.emily.hp / battle.emily.maxHp < 0.35 &&
        (ownedSkills?.SK_SELF_HEAL ?? 0) >= 1 &&
        battle.emily.mp >= (skillCatalog?.find((s) => s.id === "SK_SELF_HEAL")?.cost ?? Infinity);
      battleCmdRef.current(
        needHeal ? { type: "skill", skillId: "SK_SELF_HEAL" } : { type: "attack" }
      );
    }, 950);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle, battling]);

  const busy = pending || running;
  const bestiaryEntries = ground?.bestiary.entries ?? [];

  /** 실행 중 누적 획득 아이템을 object_id별로 합산해 표시용으로 변환 */
  const liveItems = useMemo(() => {
    if (!job || job.status !== "running") return [];
    const merged: { object_id: string; name: string; count: number }[] = [];
    const index = new Map<string, number>();
    for (const it of job.items) {
      const i = index.get(it.object_id);
      if (i !== undefined) merged[i] = { ...merged[i], count: merged[i].count + it.count };
      else {
        index.set(it.object_id, merged.length);
        merged.push({ object_id: it.object_id, name: it.name, count: it.count });
      }
    }
    return merged;
  }, [job]);

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Compass className="size-5" /> 모험
            </span>
            {maps.length > 1 && (
              <Select
                value={currentMapId}
                onValueChange={handleSwitchMap}
                disabled={busy}
              >
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {maps.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </CardTitle>
          <CardDescription>마을과 그 너머의 사냥터를 탐험하세요.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-start justify-between gap-4 rounded-lg border bg-muted/40 p-4">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <MapPin className="size-4 text-primary" /> {currentLocation?.name ?? "알 수 없는 지역"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {currentLocation?.description ?? ""}
              </p>
              <Badge variant="secondary" className="mt-2">
                {currentLocation?.region ?? ""}
              </Badge>
            </div>
          </div>

          {/* 이동 */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-muted-foreground">이동:</span>
            {connections.length === 0 && (
              <span className="text-sm text-muted-foreground">연결된 지역이 없습니다.</span>
            )}
            {connections.map((loc) => {
              const gate = gateInfo[loc.id];
              const locked = gate ? !gate.ok : false;
              return (
                <Button
                  key={loc.id}
                  variant={locked ? "ghost" : "outline"}
                  size="sm"
                  disabled={busy || locked}
                  title={
                    gate && !gate.ok
                      ? `입장 조건: ${gate.unmet.join(", ")}`
                      : loc.trial
                        ? "시련 도전이 가능한 특수 지역"
                        : undefined
                  }
                  className={locked ? "opacity-50" : undefined}
                  onClick={() => handleMove(loc.id)}
                >
                  <MoveRight className="size-3.5" />
                  {loc.name}
                  {locked && <span aria-hidden>🔒</span>}
                </Button>
              );
            })}
          </div>

          {/* 시련(연속 보스전) 도전 */}
          {currentLocation?.trial && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
              <div>
                <p className="text-sm font-semibold">⚔ 시련 — {currentLocation.trial.chain.length}연전</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  순서대로 등장하는 강적을 모두 물리치면 고유 보상이 주어진다. 도전 중 패배 시 입구로 돌아온다.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={handleStartTrial} disabled={busy}>
                <Swords className="size-3.5" /> 시련 도전
              </Button>
            </div>
          )}

          {/* 피로도 */}
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium">피로도</span>
              <span className="flex items-center gap-2 text-muted-foreground">
                {fatigue.current} / {fatigue.max} · 자연 감소 {settings.fatigue_regen_per_minute}/분
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={handleUsePotion}
                  disabled={busy || potionCount === 0}
                >
                  회복하기 ({potionCount})
                </Button>
              </span>
            </div>
            <Progress value={(fatigue.current / fatigue.max) * 100} />
          </div>

          {ground && (
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">지역 이해도</span>
                <span className="text-muted-foreground">
                  {understanding} / {settings.understanding_max}
                </span>
              </div>
              <Progress value={(understanding / settings.understanding_max) * 100} />
            </div>
          )}
        </CardContent>
      </Card>

      {currentLocation?.shop?.enabled && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShoppingBag className="size-4" /> {currentLocation.shop.name || "상점"}
            </CardTitle>
            <CardDescription>
              {(currentLocation.shop.allowedCategories?.length ?? 0) > 0 ? `카테고리: ${currentLocation.shop.allowedCategories!.join(", ")}` : "전체 카테고리"} ·{" "}
              {(currentLocation.shop.allowedTiers?.length ?? 0) > 0 ? `등급: ${currentLocation.shop.allowedTiers!.join(", ")}` : "전체 등급"} · {shopObjects.length}개 상품
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {shopObjects.length === 0 ? (
              <p className="text-sm text-muted-foreground">판매 중인 상품이 없습니다. 관리자에서 카테고리·등급·상품을 설정하세요.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {shopObjects.map((obj) => (
                  <div key={obj.object_id} className="flex items-center justify-between rounded-lg border p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {obj.name} <Badge variant="outline" className="ml-1">{obj.tier}</Badge>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{obj.metadata.description ?? ""}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {obj.metadata.price.gold.toLocaleString()}G {obj.metadata.price.ether ? `+ ${obj.metadata.price.ether}E` : ""}
                      </p>
                    </div>
                    <Button size="sm" disabled={pending} onClick={() => handleShopBuy(obj.object_id)}>
                      <ShoppingBag /> 구매
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {ground && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Swords className="size-4" /> 사냥터 활동
              </CardTitle>
              <CardDescription>
                활동할수록 피로도가 쌓입니다. 몬스터 조우 시 자동 배틀을 진행합니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="flex flex-wrap items-end gap-4">
                <div className="grid gap-2">
                  <label className="text-sm font-medium">횟수</label>
                  <Select
                    value={String(selectedRunMode)}
                    onValueChange={(v) => setTurns(v === "all" || v === "understanding" ? v : Number(v))}
                    disabled={busy}
                  >
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n}턴
                        </SelectItem>
                      ))}
                      <SelectItem value="understanding" disabled={understanding >= 100}>이해도 100까지</SelectItem>
                      <SelectItem value="all">지칠 때까지</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2 pb-1">
                  <Checkbox
                    id="auto-battle"
                    checked={autoBattle}
                    onCheckedChange={(v) => setAutoBattle(v === true)}
                    disabled={busy}
                  />
                  <label htmlFor="auto-battle" className="text-sm font-medium">
                    자동 배틀
                  </label>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {ACTION_KEYS.map((action) => {
                  const def = ground.actions[action];
                  if (!def) return null;
                  const effectiveCost = costFor(def.fatigue_cost, understanding);
                  const insufficient = fatigue.current + effectiveCost > fatigue.max;
                  return (
                    <Button
                      key={action}
                      variant="outline"
                      className="flex-col items-start gap-1.5 py-4 h-auto"
                      disabled={busy || insufficient}
                      onClick={() => handleAction(action)}
                    >
                      <span className="text-base font-semibold">{ACTION_LABELS[action]}</span>
                      <span className="text-xs text-muted-foreground">
                        피로도 +{effectiveCost} · 몬스터 조우{" "}
                        {def.encounter_rate !== undefined
                          ? `${Math.round(def.encounter_rate * 100)}%`
                          : "-"}
                      </span>
                      {secondsPerTurn !== null && (
                        <span className="text-xs text-muted-foreground">
                          1턴 예상 {secondsPerTurn.toFixed(1)}초 · 총{" "}
                          {(secondsPerTurn * Math.max(1, targetTurns)).toFixed(0)}초
                        </span>
                      )}
                      {insufficient && (
                        <span className="text-xs text-destructive">휴식 필요</span>
                      )}
                    </Button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                {stopsAtUnderstandingMax
                  ? "이해도 100까지 실행합니다. 이해도가 이미 100이면 지칠 때까지 실행합니다."
                  : "선택한 횟수 또는 지칠 때까지 실행합니다."}
              </p>

              {/* 진행률 게이지 (진행률 설정 없음: 클라이언트 애니메이션, 100% = 요청 턴 전체 완료) */}
              {(running || progressPct > 0) && (
                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">진행률</span>
                    <span className="text-muted-foreground">
                      {job && job.status === "running"
                        ? `${job.executedTurns}/${job.totalTurns}턴 · ${Math.round(progressPct)}%`
                        : job && job.status === "paused"
                          ? `${job.executedTurns}/${job.totalTurns}턴 · 일시정지`
                          : `${Math.round(progressPct)}%`}
                    </span>
                  </div>
                  <Progress value={progressPct} />
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {activityPhase === "battle"
                        ? "전투 중"
                        : activityPhase === "finalizing"
                          ? "전투 마무리 중"
                        : running && job && job.status === "running"
                        ? `실행 중 — 남은 피로도 ${job.fatigueRemaining}`
                        : running
                          ? "실행 중 — 모든 이동·활동이 일시 중지됩니다."
                          : "실행 완료"}
                    </span>
                    {job && job.status === "running" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleCancelJob}
                      >
                        <Square className="size-3.5" /> 중단
                      </Button>
                    )}
                  </div>
                  {job && job.status === "running" && liveItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {liveItems.map((item) => (
                        <Badge key={item.object_id} variant="secondary">
                          {item.name}×{item.count}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {job && job.status === "running" && job.log.length > 0 && (
                    <div className="max-h-40 overflow-y-auto rounded-lg border bg-muted/20 p-3">
                      <ul className="grid gap-1 text-xs text-muted-foreground">
                        {[...job.log].reverse().map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {lastResult && (
                <div className="rounded-lg border bg-muted/30 p-4 text-sm">
                  <p className="font-medium">실행 결과</p>
                  <p className="mt-1 text-muted-foreground">
                    {lastResult.turnsExecuted}턴 실행 · 피로도 +{lastResult.fatigueUsed}
                    {lastResult.stoppedReason === "fatigue_out" && " · 녹초가 되어 중단"}
                    {lastResult.stoppedReason === "understanding_max" && " · 이해도 100 달성"}
                    {lastResult.stoppedReason === "battle_lost" && " · 전투 패배로 중단"}
                    {lastResult.stoppedReason === "cancelled" && " · 사용자 중단"}
                  </p>
                  {lastResult.understandingGain > 0 && (
                    <p className="mt-1 text-muted-foreground">
                      이해도 +{lastResult.understandingGain}
                    </p>
                  )}
                  {lastResult.items.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {lastResult.items.map((item, idx) => (
                        <Badge key={`${item.object_id}-${idx}`} variant="secondary">
                          {item.name}×{item.count}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {lastResult.battles.length > 0 && (
                    <p className="mt-2 text-muted-foreground">
                      전투:{" "}
                      {lastResult.battles
                        .map((b) => `${b.encounterName} ${b.result === "win" ? "승" : "패"}`)
                        .join(", ")}
                    </p>
                  )}
                  {lastResult.eventsTriggered.length > 0 && (
                    <p className="mt-2 text-primary">새 이벤트가 발생했습니다.</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle
                className="flex cursor-pointer items-center justify-between text-base"
                onClick={() => setShowBestiary((v) => !v)}
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="size-4" /> 백과사전
                </span>
                <Badge variant="secondary">
                  {discovered.length}/{bestiaryEntries.length} 해금
                </Badge>
              </CardTitle>
            </CardHeader>
            {showBestiary && (
              <CardContent className="grid gap-2">
                <p className="text-xs text-muted-foreground">
                  미해금 항목은 채집/사냥 드롭에서 제외됩니다. 탐험으로 이해도를 높여 해금하세요.
                </p>
                {bestiaryEntries.map((entry) => {
                  const unlocked = discovered.includes(entry.id);
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {unlocked ? entry.name : "???"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {unlocked
                            ? entry.description ?? ""
                            : `이해도 ${entry.reveal} 이상에서 해금`}
                        </p>
                      </div>
                      <Badge variant={unlocked ? "default" : "secondary"}>
                        {entry.type === "monster" ? "몬스터" : entry.type === "dungeon" ? "던전" : "아이템"}
                      </Badge>
                    </div>
                  );
                })}
              </CardContent>
            )}
          </Card>
        </>
      )}

      {battle && (
        <BattleOverlay
          battle={battle}
          busy={battling}
          emilyLevel={emilyLevel}
          usableSkills={(skillCatalog ?? [])
            .filter((s) => (ownedSkills?.[s.id] ?? 0) >= 1)
            .map((s) => ({ id: s.id, name: s.name, cost: s.cost }) as OverlaySkillMeta)}
          skillPoints={skillPts}
          upgradeTargets={(skillCatalog ?? [])
            .filter((s) => (ownedSkills?.[s.id] ?? 0) < s.max)
            .map((s) => ({ id: s.id, name: s.name, rank: ownedSkills?.[s.id] ?? 0 }))}
          onUpgrade={handleUpgradeSkill}
          mpItems={Object.entries(mpItemCounts ?? {}).map(([id, count]) => ({
            id,
            count,
            name: mpItemNames?.[id] ?? id,
          }))}
          herbMpAmount={8}
          onCommand={handleBattleCommand}
          onClose={handleBattleContinue}
        />
      )}
    </div>
  );
}
