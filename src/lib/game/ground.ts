import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emilyState, inventoryItems, userState } from "@/db/schema";
import {
  getMonster,
  getMapGroundSettings,
  getMapLocation,
  findCatalogObject,
  getSkills,
} from "@/lib/metadata";
import {
  getAdventureState,
  getEmilyCombatStats,
  getEmilyState,
  getGroundState,
  getFatigue,
  setAdventureState,
  setGroundState,
  spendFatigue,
} from "@/lib/game/adventure";
import {
  clamp,
} from "@/lib/game/state";
import {
  computeEncounterPlan,
  pickMonsterFromPlan,
  startBattle,
  runAutoBattle,
  type EmilyStatsRecord,
  type ResolveCtx,
} from "@/lib/game/battle";
import {
  ensureEmilySkills,
  resolveBattleTuning,
  type AdventureGroundSettings,
  type BestiaryEntry,
  type GroundActionDef,
  type GroundActionType,
  type GroundDropEntry,
  type GroundRunResult,
  type GroundState,
  type LocationDef,
  type MonsterDef,
} from "@/lib/game/adventure-defs";

const rand = (min: number, max: number): number =>
  Math.floor(Math.random() * (max - min + 1)) + min;

/** weight 기반 드롭 샘플링 (배열이 비면 undefined). */
function sampleDrop(entries: GroundDropEntry[]): GroundDropEntry | undefined {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  if (total <= 0) return undefined;
  let roll = Math.random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry;
  }
  return entries[entries.length - 1];
}

/** 백과사전 게이팅: 드롭 항목이 해금된 것인지 판정한다. */
function isDropUnlocked(
  entry: GroundDropEntry,
  understanding: number,
  entries: BestiaryEntry[]
): boolean {
  if (entry.min_understanding !== undefined && understanding < entry.min_understanding) {
    return false;
  }
  const beast = entries.find((b) => b.type === "item" && b.ref === entry.item);
  if (!beast) return true;
  return understanding >= beast.reveal;
}

/** 이해도에 따른 턴당 피로도 비용 계산: base × (1 - 이해도/100 × 0.5) */
export function costFor(base: number, understanding: number): number {
  return Math.max(1, Math.round(base * (1 - (understanding / 100) * 0.5)));
}

/** 에밀리 경험치/골드 지급 + 다중 레벨업(레벨당 스킬 포인트 +1). */
async function grantRewards(
  slotId: number,
  expGain: number,
  goldGain: number
): Promise<{ expGain: number; goldGain: number; leveledUp: boolean; newLevel: number; skillPointsGained: number }> {
  const db = await getDb();
  const [user] = await db
    .select()
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  const [emily] = await db
    .select()
    .from(emilyState)
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  if (!user || !emily) {
    return { expGain: 0, goldGain: 0, leveledUp: false, newLevel: emily?.level ?? 1, skillPointsGained: 0 };
  }

  let exp = user.experience + expGain;
  let level = emily.level;
  let skillPoints = emily.skillPoints ?? 0;
  let skillPointsGained = 0;
  while (exp >= (level + 1) * 100) {
    exp -= (level + 1) * 100;
    level += 1;
    skillPoints += 1;
    skillPointsGained += 1;
  }
  const leveledUp = level > emily.level;

  await db
    .update(userState)
    .set({ gold: user.gold + goldGain, experience: exp })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  if (leveledUp) {
    await db
      .update(emilyState)
      .set({ level, skillPoints })
      .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  }
  return { expGain, goldGain, leveledUp, newLevel: level, skillPointsGained };
}

/** 아이템 1회 획득 (인벤토리 insert). */
async function grantItem(slotId: number, objectId: string, count: number): Promise<{ object_id: string; name: string; tier: string; count: number } | null> {
  const obj = findCatalogObject(objectId);
  if (!obj) return null;
  const db = await getDb();
  for (let i = 0; i < count; i++) {
    await db.insert(inventoryItems).values({
      slotId,
      objectId: obj.object_id,
      name: obj.name,
      tier: obj.tier,
      category: obj.metadata.category,
      spatialVolume: obj.metadata.spatial_volume,
      createdAt: new Date().toISOString(),
    });
  }
  return { object_id: obj.object_id, name: obj.name, tier: obj.tier, count };
}

/** 전투 승리 보상: 경험치/골드/드롭 지급 + 다중 레벨업. battle-service에서 호출된다. */
export async function applyBattleVictory(
  slotId: number,
  monsterId: string
): Promise<{
  exp: number;
  gold: number;
  items: { object_id: string; name: string; count: number }[];
  leveledUp?: boolean;
  newLevel?: number;
  skillPointsGained?: number;
}> {
  const mon = getMonster(monsterId);
  if (!mon) return { exp: 0, gold: 0, items: [] };
  const exp = rand(mon.rewards.exp_min, mon.rewards.exp_max);
  const gold = rand(mon.rewards.gold_min, mon.rewards.gold_max);

  const items: { object_id: string; name: string; count: number }[] = [];
  const drops = mon.rewards.drops ?? [];
  if (drops.length > 0) {
    const total = drops.reduce((s, d) => s + d.weight, 0);
    let roll = Math.random() * total;
    let chosen = drops[drops.length - 1];
    for (const d of drops) {
      roll -= d.weight;
      if (roll <= 0) {
        chosen = d;
        break;
      }
    }
    const granted = await grantItem(slotId, chosen.item, rand(chosen.min, chosen.max));
    if (granted) items.push({ object_id: granted.object_id, name: granted.name, count: granted.count });
  }

  const r = await grantRewards(slotId, exp, gold);
  return {
    exp,
    gold,
    items,
    leveledUp: r.leveledUp,
    newLevel: r.newLevel,
    skillPointsGained: r.skillPointsGained,
  };
}

export interface GroundActionOptions {
  turns?: number;
  autoBattle?: boolean;
  stopAtUnderstandingMax?: boolean;
}

/** 1턴 실행 컨텍스트 (즉시 처리/잡 큐 공용). */
export interface GroundTurnContext {
  slotId: number;
  location: LocationDef;
  action: GroundActionType;
  actionDef: GroundActionDef;
  settings: AdventureGroundSettings;
  /** 현재 지역 상태 (이해도 포함). 이번 턴의 이해도 반영분이 understanding에 담겨 반환된다. */
  gs: GroundState;
  /** 로그 메시지용 턴 번호 (1부터) */
  turn: number;
  /** 조우 시 자동 배틀 여부. true+headless면 즉시 해결, pause 모드에서는 battle.auto 플래그로 관전 진행 */
  autoBattle?: boolean;
  /**
   * 조우 처리 방식. "pause": active_battle 생성 후 잡 일시정지(잡 경로 전용).
   * "headless": 즉시 자동 해결(즉시 처리 모드 전용 — 수동 대기를 지원하지 않는다).
   */
  encounterMode?: "pause" | "headless";
}

/** 1턴 실행 결과. fatigue_out은 피로도 차감 없이 조기 종료를 의미한다. */
export interface GroundTurnResult {
  cost: number;
  items: { object_id: string; name: string; tier: string; count: number }[];
  battle?: { encounterId: string; encounterName: string; result: "win" | "lose" };
  /** 수동 배틀 대기 — 활성 전투가 adventure_state.active_battle에 저장된 상태 */
  pendingEncounter?: { monsterId: string; monsterName: string };
  /** 이번 턴 반영 후 이해도 (탐험 시 증가, 그 외엔 입력과 동일) */
  understanding: number;
  understandingGain: number;
  log: string;
  stoppedReason?: "fatigue_out" | "battle_lost" | "battle_encountered";
}

/** 단일 턴 실행: 피로도 누적 → 드롭 → 탐험 이해도 → (사냥/탐험) 동적 조우 확률로 배틀 분기. */
export async function executeGroundTurn(ctx: GroundTurnContext): Promise<GroundTurnResult> {
  const { slotId, location, action, actionDef, settings, gs, turn, autoBattle = false, encounterMode = "headless" } = ctx;
  let understanding = gs.understanding;

  const cost = costFor(actionDef.fatigue_cost, understanding);
  const fatigue = await getFatigue(slotId);
  if (fatigue.current + cost > fatigue.max) {
    return { cost, items: [], understanding, understandingGain: 0, log: "너무 지쳤습니다. 휴식이 필요합니다.", stoppedReason: "fatigue_out" };
  }
  await spendFatigue(slotId, cost);

  const items: { object_id: string; name: string; tier: string; count: number }[] = [];
  const dropTable = (actionDef.drop_table ?? []).filter((d) =>
    isDropUnlocked(d, understanding, location.ground!.bestiary.entries)
  );
  if (dropTable.length > 0) {
    const sampled = sampleDrop(dropTable);
    if (sampled) {
      const bonus = understanding >= settings.understanding_max ? 1 : 0;
      const count = rand(sampled.min, sampled.max) + bonus;
      const granted = await grantItem(slotId, sampled.item, count);
      if (granted) items.push(granted);
    }
  }

  let understandingGain = 0;
  if (action === "explore") {
    const gain = rand(location.ground!.understanding_gain.min, location.ground!.understanding_gain.max);
    understanding = clamp(understanding + gain, 0, settings.understanding_max);
    understandingGain = gain;
  }

  let battle: { encounterId: string; encounterName: string; result: "win" | "lose" } | undefined;
  let pendingEncounter: { monsterId: string; monsterName: string } | undefined;
  let rewardLine: string | undefined;
  let stoppedReason: "fatigue_out" | "battle_lost" | "battle_encountered" | undefined;
  if ((action === "hunt" || action === "explore") && location.ground) {
    const tuning = resolveBattleTuning(settings.battle_settings);
    const adv = await getAdventureState(slotId);
    const owned = ensureEmilySkills(adv);
    adv.skills = owned;
    const candidates = location.ground.bestiary.entries
      .filter((b) => b.type === "monster" && understanding >= b.reveal)
      .map((b) => getMonster(b.ref))
      .filter((m): m is MonsterDef => m !== undefined);

    let rate = actionDef.encounter_rate ?? 0;
    if (action === "explore") rate *= 0.3;

    const emilyRow = await getEmilyState(slotId);
    const plan = computeEncounterPlan({
      candidates,
      danger: location.danger ?? 1,
      rate,
      emilyLevel: emilyRow.level,
      stats: emilyRow,
      ownedSkills: owned,
      getSkill: (id) => getSkills().find((s) => s.skill_id === id),
      tuning,
    });

    if (plan && Math.random() < plan.pTotal) {
      const monster = getMonster(pickMonsterFromPlan(plan));
      if (monster) {
        const combat = await getEmilyCombatStats(slotId);
        const mkCtx = (): ResolveCtx => ({
          stats: emilyRow as EmilyStatsRecord,
          level: emilyRow.level,
          rankOf: (id) => owned[id] ?? 0,
          getSkill: (id) => getSkills().find((s) => s.skill_id === id),
          tuning,
        });
        const bs = startBattle(
          { monster, locationId: location.id, action, emilyCombat: combat, carryMp: adv.battle_mp },
          mkCtx()
        );
        if (encounterMode === "pause") {
          // 잡 경로 — 자동/수동 모두 오버레이로 진행. auto 플래그는 클라이언트 관전 자동 진행용.
          bs.auto = autoBattle;
          adv.active_battle = bs;
          await setAdventureState(slotId, adv);
          pendingEncounter = { monsterId: monster.id, monsterName: monster.name };
          stoppedReason = "battle_encountered";
        } else {
          // 즉시 처리 모드 — 수동 대기 없이 머리 없이 자동 해결한다.
          const resolved = runAutoBattle(bs, mkCtx());
          adv.battle_mp = resolved.emily.mp;
          await setAdventureState(slotId, adv);
          if (resolved.result === "win") {
            const rewards = await applyBattleVictory(slotId, monster.id);
            battle = { encounterId: monster.id, encounterName: monster.name, result: "win" };
            rewardLine = `경험치 +${rewards.exp}, 골드 +${rewards.gold}`;
            if (rewards.leveledUp) {
              rewardLine += ` — 레벨 업! Lv ${rewards.newLevel} (스킬 포인트 +${rewards.skillPointsGained})`;
            }
          } else {
            battle = { encounterId: monster.id, encounterName: monster.name, result: "lose" };
            stoppedReason = "battle_lost";
          }
        }
      }
    }
  }

  const parts: string[] = [];
  if (items.length > 0) {
    parts.push(items.map((i) => `${i.name}×${i.count}`).join(", ") + " 획득");
  }
  if (understandingGain > 0) {
    parts.push(`탐험 — 이해도 +${understandingGain}`);
  }
  if (battle) {
    parts.push(
      battle.result === "win"
        ? `${battle.encounterName} 격파!`
        : `${battle.encounterName}에게 패배`
    );
  }
  if (rewardLine) {
    parts.push(rewardLine);
  }
  const log = parts.length > 0 ? `${turn}턴: ${parts.join(" · ")}` : "";

  return { cost, items, battle, pendingEncounter, understanding, understandingGain, log, stoppedReason };
}

/** 활동 종료 후처리 (즉시 처리/잡 큐 공용): 이해도·백과사전 해금·숨은 던전 개방을 영속화. */
export async function applyGroundPostProcess(
  slotId: number,
  locationId: string,
  location: LocationDef,
  settings: AdventureGroundSettings,
  understanding: number,
  discovered: string[]
): Promise<void> {
  const ground = location.ground;
  if (!ground) return;
  const gs = await getGroundState(slotId, locationId);
  const changed =
    gs.understanding !== understanding || gs.discovered.length !== discovered.length;
  if (changed) {
    await setGroundState(slotId, locationId, { ...gs, understanding, discovered });
  }
  // 숨겨진 던전 개방 (이해도 100%)
  if (ground.hidden_dungeon && understanding >= settings.understanding_max) {
    const adv = await getAdventureState(slotId);
    if (!adv.discoveredLocations.includes(ground.hidden_dungeon)) {
      adv.discoveredLocations.push(ground.hidden_dungeon);
      await setAdventureState(slotId, adv);
    }
  }
}

/** 사냥터 자동 반복 실행. 지정 횟수·피로도 소진·이해도 최대치 중 선택한 조건까지 실행한다. */
export async function startGroundAction(
  slotId: number,
  locationId: string,
  action: GroundActionType,
  opts: GroundActionOptions = {}
): Promise<GroundRunResult> {
  const base: GroundRunResult = {
    ok: false,
    message: "",
    locationId,
    action,
    turnsExecuted: 0,
    fatigueUsed: 0,
    fatigueRemaining: 0,
    understandingGain: 0,
    items: [],
    battles: [],
    eventsTriggered: [],
    stoppedReason: "not_started",
    log: [],
  };

  const state = await getAdventureState(slotId);
  if (state.currentLocation !== locationId) {
    return { ...base, message: "현재 위치의 지역에서만 활동할 수 있습니다." };
  }

  const location = getMapLocation(state.currentMap, locationId);
  const ground = location?.ground;
  const actionDef = ground?.actions[action];
  if (!location || !ground || !actionDef) {
    return { ...base, message: "이 지역에서는 해당 활동을 할 수 없습니다." };
  }

  const settings = getMapGroundSettings(state.currentMap) ?? {
    fatigue_max: 100,
    fatigue_regen_per_minute: 1,
    understanding_max: 100,
    max_turns: 50,
  };
  let gs = await getGroundState(slotId, locationId);
  const discovered = [...gs.discovered];
  const items: { object_id: string; name: string; tier: string; count: number }[] = [];
  const battles: GroundRunResult["battles"] = [];
  const log: string[] = [];
  let fatigueUsed = 0;
  let understandingGain = 0;
  let stoppedReason: GroundRunResult["stoppedReason"] = "turns_done";

  // 횟수 미지정은 맵 상한까지 허용하되 피로도 소진·이해도 도달 시 루프가 중단된다.
  const maxTurns = opts.turns ?? settings.max_turns;
  let turnsExecuted = 0;

  for (let turn = 1; turn <= maxTurns; turn++) {
    if (opts.stopAtUnderstandingMax && gs.understanding >= settings.understanding_max) {
      stoppedReason = "understanding_max";
      break;
    }
    // 즉시 처리 모드는 수동 배틀 대기 없이 자동 해결한다 (수동은 실시간 잡 지역 전용).
    const res = await executeGroundTurn({ slotId, location, action, actionDef, settings, gs, turn, autoBattle: true });
    if (res.stoppedReason === "fatigue_out") {
      stoppedReason = "fatigue_out";
      break;
    }
    fatigueUsed += res.cost;
    turnsExecuted++;
    if (res.items.length > 0) items.push(...res.items);
    if (res.battle) battles.push(res.battle);
    if (res.understandingGain > 0) understandingGain += res.understandingGain;
    if (res.understanding !== gs.understanding) gs = { ...gs, understanding: res.understanding };
    if (res.log) log.push(res.log);
    if (opts.stopAtUnderstandingMax && gs.understanding >= settings.understanding_max) {
      stoppedReason = "understanding_max";
      break;
    }
    if (res.stoppedReason === "battle_lost") {
      stoppedReason = "battle_lost";
      break;
    }
  }

  // 이해도/백과사전/숨은 던전 후처리
  const finalDiscovered = [
    ...discovered,
    ...ground.bestiary.entries
      .filter((b) => gs.understanding >= b.reveal && !discovered.includes(b.id))
      .map((b) => b.id),
  ];
  await applyGroundPostProcess(
    slotId,
    locationId,
    location,
    settings,
    gs.understanding,
    finalDiscovered
  );

  const fatigueState = await getFatigue(slotId);
  return {
    ok: true,
    message: "",
    locationId,
    action,
    turnsExecuted,
    fatigueUsed,
    fatigueRemaining: fatigueState.max - fatigueState.current,
    understandingGain,
    items,
    battles,
    eventsTriggered: [],
    stoppedReason,
    log,
  };
}
