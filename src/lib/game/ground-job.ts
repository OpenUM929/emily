import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { groundJobs } from "@/db/schema";
import { getMapGroundSettings, getMapLocation } from "@/lib/metadata";
import {
  computeSecondsPerTurn,
  type GroundActionType,
  type GroundJobSnapshot,
  type GroundRunResult,
} from "@/lib/game/adventure-defs";
import {
  applyGroundPostProcess,
  costFor,
  executeGroundTurn,
} from "@/lib/game/ground";
import {
  getAdventureState,
  getEmilyState,
  getFatigue,
  getGroundState,
  setAdventureState,
  setGroundState,
} from "@/lib/game/adventure";
import { logAction } from "@/lib/game/log";
import { refreshPendingEvents } from "@/lib/game/events";
import { autoSave, getActiveSlotId } from "@/lib/game/slot";

type JobRow = typeof groundJobs.$inferSelect;
type ItemGrant = { object_id: string; name: string; tier: string; count: number };
type BattleEntry = { encounterId: string; encounterName: string; result: "win" | "lose" };

/** 슬롯별 실행 직렬화 락 — 동시 폴링/취소/전투 커맨드의 중복 실행을 방지한다. */
const locks = new Map<number, Promise<void>>();
export function withGroundSlotLock<T>(slotId: number, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(slotId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  locks.set(slotId, run.then(() => undefined, () => undefined));
  return run;
}

const DEFAULT_SETTINGS = {
  fatigue_max: 100,
  fatigue_regen_per_minute: 1,
  understanding_max: 100,
  max_turns: 50,
};

function parseJson<T>(text: string | null, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export interface StartGroundJobResult {
  ok: boolean;
  message: string;
  snapshot?: GroundJobSnapshot;
}

/** 진행률 설정이 있는 지역의 사냥터 활동을 시간 페이싱 잡으로 시작한다. 첫 턴은 즉시 실행된다. */
export async function startGroundJob(
  slotId: number,
  locationId: string,
  action: GroundActionType,
  opts: { turns?: number; autoBattle?: boolean; stopAtUnderstandingMax?: boolean } = {}
): Promise<StartGroundJobResult> {
  const db = await getDb();
  const state = await getAdventureState(slotId);
  if (state.currentLocation !== locationId) {
    return { ok: false, message: "현재 위치의 지역에서만 활동할 수 있습니다." };
  }
  const location = getMapLocation(state.currentMap, locationId);
  const ground = location?.ground;
  const actionDef = ground?.actions[action];
  if (!location || !ground || !actionDef) {
    return { ok: false, message: "이 지역에서는 해당 활동을 할 수 없습니다." };
  }
  if (!ground.progress) {
    return { ok: false, message: "이 지역은 실시간 활동(잡 큐)을 지원하지 않습니다." };
  }

  // 고아 전투 자가 치료: active_battle이 남았지만 대기(paused) 잡이 없으면 회복 불가능한 상태 — 제거한다.
  if (state.active_battle) {
    const orphanPaused = await db
      .select({ id: groundJobs.id })
      .from(groundJobs)
      .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "paused")))
      .limit(1);
    if (orphanPaused.length === 0) {
      delete state.active_battle;
      await setAdventureState(slotId, state);
    }
  }
  if (state.active_battle) {
    return { ok: false, message: "진행 중인 전투를 먼저 해결해야 합니다." };
  }

  const existing = await db
    .select()
    .from(groundJobs)
    .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "running")))
    .limit(1);
  if (existing.length > 0) {
    return { ok: false, message: "이미 실행 중인 활동이 있습니다." };
  }
  const pausedJob = await db
    .select()
    .from(groundJobs)
    .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "paused")))
    .limit(1);
  if (pausedJob.length > 0) {
    return { ok: false, message: "전투 대기 중인 활동이 있습니다. 먼저 해결해 주세요." };
  }

  // 활동 시작 시 전투 MP를 full로 리셋 (전투 간에는 잔여 유지 — 물약 의미 부여)
  if (state.battle_mp !== undefined) {
    delete state.battle_mp;
    await setAdventureState(slotId, state);
  }

  const fatigue = await getFatigue(slotId);
  const emily = await getEmilyState(slotId);
  const secondsPerTurn = computeSecondsPerTurn(ground.progress, emily, emily.level);

  let totalTurns: number;
  if (opts.turns !== undefined) {
    totalTurns = opts.turns;
  } else {
    // 횟수 미지정(녹초까지·이해도 100까지)은 감당 가능한 턴 수로 상한을 둔다.
    // 남은 여유(100 - 피로도) 그대로를 턴 수로 쓰면(예: 100턴) 게이지·결과 텍스트가 실제와 어긋난다.
    const settings = getMapGroundSettings(state.currentMap) ?? DEFAULT_SETTINGS;
    const gs = await getGroundState(slotId, locationId);
    const costs = (["collect", "hunt", "explore"] as const)
      .filter((a) => ground.actions[a])
      .map((a) => costFor(ground.actions[a]!.fatigue_cost, gs.understanding));
    const minCost = costs.length ? Math.min(...costs) : 1;
    totalTurns = Math.min(settings.max_turns, Math.floor((fatigue.max - fatigue.current) / Math.max(1, minCost)));
    if (totalTurns < 1) totalTurns = 1;
  }

  const now = new Date().toISOString();
  await db.insert(groundJobs).values({
    slotId,
    locationId,
    action,
    status: "running",
    autoBattle: opts.autoBattle ?? true,
    stopAtUnderstandingMax: opts.stopAtUnderstandingMax ?? false,
    totalTurns,
    secondsPerTurn,
    nextTurnAt: now,
    createdAt: now,
    updatedAt: now,
  });

  const snapshot = await tickGroundJob(slotId);
  return { ok: true, message: `${totalTurns}턴 활동을 시작했습니다.`, snapshot: snapshot ?? undefined };
}

/** 폴링 시 호출 — due 턴을 순차 실행하고 현재 스냅샷을 반환. 실행 중 잡이 없으면 null. */
export async function tickGroundJob(slotId: number): Promise<GroundJobSnapshot | null> {
  return withGroundSlotLock(slotId, () => tickGroundJobInternal(slotId));
}

/** 락 없는 틱 구현. 락 보유자(자기 자신/ battle-service)만 호출할 것. */
async function tickGroundJobInternal(slotId: number): Promise<GroundJobSnapshot | null> {
  {
    const db = await getDb();
    const [job] = await db
      .select()
      .from(groundJobs)
      .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "running")))
      .limit(1);

    if (!job) {
      // 전투 대기(paused) 잡은 틱하지 않고 현재 상태만 스냅샷으로 돌려준다.
      const [pausedJob] = await db
        .select()
        .from(groundJobs)
        .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "paused")))
        .limit(1);
      if (!pausedJob) return null;
      const advState = await getAdventureState(slotId);
      const fatigue = await getFatigue(slotId);
      return {
        jobId: pausedJob.id,
        status: "paused",
        locationId: pausedJob.locationId,
        action: pausedJob.action as GroundActionType,
        totalTurns: pausedJob.totalTurns,
        executedTurns: pausedJob.executedTurns,
        fatigueUsed: pausedJob.fatigueUsed,
        fatigueRemaining: fatigue.max - fatigue.current,
        understandingGain: pausedJob.understandingGain,
        items: parseJson<ItemGrant[]>(pausedJob.itemsJson, []),
        battles: parseJson<BattleEntry[]>(pausedJob.battlesJson, []),
        log: parseJson<string[]>(pausedJob.logJson, []),
        activeBattle: advState.active_battle,
      };
    }

    const state = await getAdventureState(slotId);
    const location = getMapLocation(state.currentMap, job.locationId);
    const ground = location?.ground;
    const actionDef = ground?.actions[job.action as GroundActionType];
    if (!location || !ground || !actionDef) {
      return await finalizeJob(slotId, job, {
        executedTurns: job.executedTurns,
        fatigueUsed: job.fatigueUsed,
        understandingGain: job.understandingGain,
        items: parseJson<ItemGrant[]>(job.itemsJson, []),
        battles: parseJson<BattleEntry[]>(job.battlesJson, []),
        log: parseJson<string[]>(job.logJson, []),
        gs: await getGroundState(slotId, job.locationId),
        stoppedReason: "not_started",
        status: "cancelled",
      });
    }
    const settings = getMapGroundSettings(state.currentMap) ?? DEFAULT_SETTINGS;

    let executed = job.executedTurns;
    let fatigueUsed = job.fatigueUsed;
    let understandingGain = job.understandingGain;
    const items = parseJson<ItemGrant[]>(job.itemsJson, []);
    const battles = parseJson<BattleEntry[]>(job.battlesJson, []);
    const log = parseJson<string[]>(job.logJson, []);
    let gs = await getGroundState(slotId, job.locationId);
    let stoppedReason: GroundRunResult["stoppedReason"] = "turns_done";
    let finished = false;
    let paused = false;

    while (executed < job.totalTurns && Date.now() >= new Date(job.nextTurnAt).getTime()) {
      if (job.stopAtUnderstandingMax && gs.understanding >= settings.understanding_max) {
        stoppedReason = "understanding_max";
        finished = true;
        break;
      }
      const res = await executeGroundTurn({
        slotId,
        location,
        action: job.action as GroundActionType,
        actionDef,
        settings,
        gs,
        turn: executed + 1,
        autoBattle: job.autoBattle,
        encounterMode: "pause",
      });
      if (res.stoppedReason === "fatigue_out") {
        stoppedReason = "fatigue_out";
        finished = true;
        break;
      }
      fatigueUsed += res.cost;
      executed++;
      if (res.items.length > 0) items.push(...res.items);
      if (res.battle) battles.push(res.battle);
      if (res.understandingGain > 0) understandingGain += res.understandingGain;
      if (res.understanding !== gs.understanding) gs = { ...gs, understanding: res.understanding };
      if (res.log) log.push(res.log);
      if (job.stopAtUnderstandingMax && gs.understanding >= settings.understanding_max) {
        stoppedReason = "understanding_max";
        finished = true;
        break;
      }
      if (res.pendingEncounter) {
        // 수동 배틀 대기 — 활성 전투는 adventure_state.active_battle에 저장되어 있다.
        log.push(`${executed}턴: ${res.pendingEncounter.monsterName} 조우! 전투를 해결하세요.`);
        paused = true;
        break;
      }
      if (res.stoppedReason === "battle_lost") {
        stoppedReason = "battle_lost";
        finished = true;
        break;
      }
      const nextAt = new Date();
      nextAt.setTime(nextAt.getTime() + Math.round(job.secondsPerTurn * 1000));
      job.nextTurnAt = nextAt.toISOString();
    }
    if (!paused && executed >= job.totalTurns && !finished) {
      finished = true;
      stoppedReason = "turns_done";
    }

    if (finished) {
      return await finalizeJob(slotId, job, {
        executedTurns: executed,
        fatigueUsed,
        understandingGain,
        items,
        battles,
        log,
        gs,
        stoppedReason,
        status: "done",
      });
    }

    // 진행 중/전투 대기 중 → 이해도 반영 + 진행 상태 저장 후 스냅샷 반환
    if (gs.understanding !== (await getGroundState(slotId, job.locationId)).understanding) {
      await setGroundState(slotId, job.locationId, gs);
    }
    const fatigue = await getFatigue(slotId);
    const advState = await getAdventureState(slotId);
    const nextStatus: "running" | "paused" = paused ? "paused" : "running";
    await db
      .update(groundJobs)
      .set({
        status: nextStatus,
        executedTurns: executed,
        fatigueUsed,
        understandingGain,
        itemsJson: JSON.stringify(items),
        battlesJson: JSON.stringify(battles),
        logJson: JSON.stringify(log),
        nextTurnAt: job.nextTurnAt,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(groundJobs.id, job.id));

    return {
      jobId: job.id,
      status: nextStatus,
      locationId: job.locationId,
      action: job.action as GroundActionType,
      totalTurns: job.totalTurns,
      executedTurns: executed,
      fatigueUsed,
      fatigueRemaining: fatigue.max - fatigue.current,
      understandingGain,
      items,
      battles,
      log,
      activeBattle: paused ? advState.active_battle : undefined,
    };
  }
}

/** 일시정지(paused)된 잡을 실행 상태로 되돌리고 즉시 틱한다. 전투 승리/도망 후 호출된다. */
export async function resumeGroundJob(slotId: number): Promise<GroundJobSnapshot | null> {
  return withGroundSlotLock(slotId, () => resumePausedJobInternal(slotId));
}

/** 락 없는 재개 구현 — battle-service가 이미 슬롯 락을 보유한 상태에서 호출한다 (데드락 방지). */
export async function resumePausedJobInternal(slotId: number): Promise<GroundJobSnapshot | null> {
  const db = await getDb();
  const [job] = await db
    .select()
    .from(groundJobs)
    .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "paused")))
    .limit(1);
  if (!job) return null;
  const state = await getAdventureState(slotId);
  if (state.active_battle) return null;
  const now = new Date().toISOString();
  await db
    .update(groundJobs)
    .set({ status: "running", nextTurnAt: now, updatedAt: now })
    .where(eq(groundJobs.id, job.id));
  return await tickGroundJobInternal(slotId);
}

/** 실행 중(또는 전투 대기) 잡을 중단한다. 지금까지의 부분 결과로 확정한다. */
export async function cancelGroundJob(slotId: number): Promise<GroundJobSnapshot | null> {
  return withGroundSlotLock(slotId, async () => {
    const db = await getDb();
    const [job] = await db
      .select()
      .from(groundJobs)
      .where(and(eq(groundJobs.slotId, slotId), inArray(groundJobs.status, ["running", "paused"])))
      .limit(1);
    if (!job) return null;
    // 전투 대기 중 취소 시 활성 전투도 정리한다.
    const state = await getAdventureState(slotId);
    if (state.active_battle) {
      delete state.active_battle;
      await setAdventureState(slotId, state);
    }
    const gs = await getGroundState(slotId, job.locationId);
    return await finalizeJob(slotId, job, {
      executedTurns: job.executedTurns,
      fatigueUsed: job.fatigueUsed,
      understandingGain: job.understandingGain,
      items: parseJson<ItemGrant[]>(job.itemsJson, []),
      battles: parseJson<BattleEntry[]>(job.battlesJson, []),
      log: parseJson<string[]>(job.logJson, []),
      gs,
      stoppedReason: "cancelled",
      status: "cancelled",
    });
  });
}

/** 전투 대기(paused) 잡에 오버레이 전투의 결과를 누적한다 (실행 결과 패널/토스트용).
 *  battle-service가 이미 슬롯 락을 보유하므로 락 없이 동작한다 (데드락 방지). */
export async function recordBattleResult(
  slotId: number,
  encounter: { id: string; name: string },
  result: "win"
): Promise<void> {
  const db = await getDb();
  const [job] = await db
    .select()
    .from(groundJobs)
    .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "paused")))
    .limit(1);
  if (!job) return;
  const battles = parseJson<BattleEntry[]>(job.battlesJson, []);
  battles.push({ encounterId: encounter.id, encounterName: encounter.name, result });
  await db
    .update(groundJobs)
    .set({ battlesJson: JSON.stringify(battles), updatedAt: new Date().toISOString() })
    .where(eq(groundJobs.id, job.id));
}

/** 전투 대기(paused) 잡을 패배 확정으로 마무리한다. 수동 배틀에서 패배한 경우 호출.
 *  battle-service가 이미 슬롯 락을 보유하므로 락 없이 동작한다 (데드락 방지). */
export async function finalizePausedJobLost(
  slotId: number,
  encounter: { id: string; name: string }
): Promise<GroundJobSnapshot | null> {
  {
    const db = await getDb();
    const [job] = await db
      .select()
      .from(groundJobs)
      .where(and(eq(groundJobs.slotId, slotId), eq(groundJobs.status, "paused")))
      .limit(1);
    if (!job) return null;
    const gs = await getGroundState(slotId, job.locationId);
    const battles = parseJson<BattleEntry[]>(job.battlesJson, []);
    battles.push({ encounterId: encounter.id, encounterName: encounter.name, result: "lose" });
    return await finalizeJob(slotId, job, {
      executedTurns: job.executedTurns,
      fatigueUsed: job.fatigueUsed,
      understandingGain: job.understandingGain,
      items: parseJson<ItemGrant[]>(job.itemsJson, []),
      battles,
      log: parseJson<string[]>(job.logJson, []),
      gs,
      stoppedReason: "battle_lost",
      status: "done",
    });
  }
}

interface FinalizeParams {
  executedTurns: number;
  fatigueUsed: number;
  understandingGain: number;
  items: ItemGrant[];
  battles: BattleEntry[];
  log: string[];
  gs: { understanding: number; discovered: string[] };
  stoppedReason: GroundRunResult["stoppedReason"];
  status: "done" | "cancelled";
}

/** 잡 확정: 이해도/백과사전/숨은 던전 갱신 + 로그/이벤트/자동저장. 멱등(finalized 플래그). */
async function finalizeJob(
  slotId: number,
  job: JobRow,
  params: FinalizeParams
): Promise<GroundJobSnapshot> {
  const db = await getDb();
  if (job.finalized && job.resultJson) {
    const result = parseJson<GroundRunResult>(job.resultJson, null as never);
    return {
      jobId: job.id,
      status: job.status as "done" | "cancelled",
      locationId: job.locationId,
      action: job.action as GroundActionType,
      totalTurns: job.totalTurns,
      executedTurns: job.executedTurns,
      fatigueUsed: job.fatigueUsed,
      fatigueRemaining: result?.fatigueRemaining ?? 0,
      understandingGain: job.understandingGain,
      items: params.items,
      battles: params.battles,
      log: params.log,
      stoppedReason: job.stoppedReason as GroundRunResult["stoppedReason"],
      result,
    };
  }

  const state = await getAdventureState(slotId);
  const location = getMapLocation(state.currentMap, job.locationId);
  const settings = getMapGroundSettings(state.currentMap) ?? DEFAULT_SETTINGS;
  const ground = location?.ground;

  // 이해도/백과사전/숨은 던전 갱신
  if (ground && location) {
    const finalDiscovered = [
      ...params.gs.discovered,
      ...ground.bestiary.entries
        .filter((b) => params.gs.understanding >= b.reveal && !params.gs.discovered.includes(b.id))
        .map((b) => b.id),
    ];
    await applyGroundPostProcess(
      slotId,
      job.locationId,
      location,
      settings,
      params.gs.understanding,
      finalDiscovered
    );
  }

  const fatigueState = await getFatigue(slotId);
  const result: GroundRunResult = {
    ok: true,
    message: "",
    locationId: job.locationId,
    action: job.action as GroundActionType,
    turnsExecuted: params.executedTurns,
    fatigueUsed: params.fatigueUsed,
    fatigueRemaining: fatigueState.max - fatigueState.current,
    understandingGain: params.understandingGain,
    items: params.items,
    battles: params.battles,
    eventsTriggered: [],
    stoppedReason: params.stoppedReason,
    log: params.log,
  };

  let pendingEventId: string | undefined;
  try {
    await logAction("ground_action", {
      location_id: job.locationId,
      action: job.action,
      turns: params.executedTurns,
      items: params.items,
      battles: params.battles,
      stopped_reason: params.stoppedReason,
    });
    if (params.status === "done") {
      const added = await refreshPendingEvents(slotId);
      pendingEventId = added[0];
    }
    const isActive = await getActiveSlotId()
      .then((id) => id === slotId)
      .catch(() => false);
    if (isActive) await autoSave();
  } catch (e) {
    console.error("[ground-job] finalize side-effects failed:", e);
  }

  await db
    .update(groundJobs)
    .set({
      status: params.status,
      executedTurns: params.executedTurns,
      fatigueUsed: params.fatigueUsed,
      understandingGain: params.understandingGain,
      itemsJson: JSON.stringify(params.items),
      battlesJson: JSON.stringify(params.battles),
      logJson: JSON.stringify(params.log),
      stoppedReason: params.stoppedReason,
      resultJson: JSON.stringify(result),
      finalized: true,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(groundJobs.id, job.id));

  return {
    jobId: job.id,
    status: params.status,
    locationId: job.locationId,
    action: job.action as GroundActionType,
    totalTurns: job.totalTurns,
    executedTurns: params.executedTurns,
    fatigueUsed: params.fatigueUsed,
    fatigueRemaining: fatigueState.max - fatigueState.current,
    understandingGain: params.understandingGain,
    items: params.items,
    battles: params.battles,
    log: params.log,
    stoppedReason: params.stoppedReason,
    result,
    pendingEventId,
  };
}
