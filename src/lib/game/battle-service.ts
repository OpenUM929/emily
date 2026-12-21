import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emilyState, inventoryItems } from "@/db/schema";
import {
  ensureEmilySkills,
  resolveBattleTuning,
  type BattleCommand,
  type BattleRewardsSummary,
  type BattleState,
} from "@/lib/game/adventure-defs";
import { resolvePlayerCommand, startBattle, type ResolveCtx } from "@/lib/game/battle";
import { getAdventureState, getEmilyCombatStats, getEmilyState, setAdventureState } from "@/lib/game/adventure";
import { findCatalogObject, getMapGroundSettings, getMapLocation, getMonster, getSkill } from "@/lib/metadata";
import { equipSlotOf, getEquipment } from "@/lib/game/equipment";
import { countInventoryItem } from "@/lib/game/state";
import { applyBattleVictory } from "@/lib/game/ground";
import { finalizePausedJobLost, recordBattleResult, withGroundSlotLock } from "@/lib/game/ground-job";
import type { GroundJobSnapshot } from "@/lib/game/adventure-defs";
import { describeUnmet, evaluateUnlockConditions } from "@/lib/game/unlock";
import { logAction } from "@/lib/game/log";
import { autoSave, getActiveSlotId } from "@/lib/game/slot";

export interface BattleActionResult {
  ok: boolean;
  message?: string;
  state?: BattleState;
  finished?: boolean;
  result?: "win" | "lose" | "flee";
  rewards?: BattleRewardsSummary;
  snapshot?: GroundJobSnapshot;
}

async function buildResolveCtx(slotId: number, locationId: string) {
  const adv = await getAdventureState(slotId);
  const owned = ensureEmilySkills(adv);
  const settings = getMapGroundSettings(adv.currentMap);
  const tuning = resolveBattleTuning(settings?.battle_settings);
  const emilyRow = await getEmilyState(slotId);
  const ctx: Omit<ResolveCtx, "mpItemAmount"> = {
    stats: emilyRow,
    level: emilyRow.level,
    rankOf: (id) => owned[id] ?? 0,
    getSkill: (id) => getSkill(id),
    tuning,
  };
  void locationId;
  return { ctx, owned, adv, tuning };
}

/** 수동 배틀 커맨드 해석 — 플레이어 행동 + 적 반격까지 1회 처리한다. */
export async function resolveBattleCommand(
  slotId: number,
  cmd: BattleCommand
): Promise<BattleActionResult> {
  return withGroundSlotLock(slotId, async () => {
    const adv = await getAdventureState(slotId);
    const bs = adv.active_battle;
    if (!bs) return { ok: false, message: "진행 중인 전투가 없습니다." };
    if (bs.finished) return { ok: false, message: "이미 종료된 전투입니다." };

    const { ctx: baseCtx, tuning } = await buildResolveCtx(slotId, bs.locationId);

    let mpItemAmount: number | undefined;
    if (cmd.type === "item") {
      const amount = tuning.mp_items[cmd.objectId];
      if (!amount) return { ok: false, message: "전투에서 사용할 수 없는 아이템입니다." };
      const db = await getDb();
      const [row] = await db
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(and(eq(inventoryItems.slotId, slotId), eq(inventoryItems.objectId, cmd.objectId)))
        .orderBy(asc(inventoryItems.id))
        .limit(1);
      if (!row) return { ok: false, message: "아이템이 없습니다." };
      await db.delete(inventoryItems).where(eq(inventoryItems.id, row.id));
      mpItemAmount = amount;
    }

    const next = resolvePlayerCommand(bs, cmd, { ...baseCtx, mpItemAmount });

    if (!next.finished) {
      adv.active_battle = next;
      await setAdventureState(slotId, adv);
      return { ok: true, state: next, finished: false };
    }

    // 종료: MP 이월 저장 + 활성 전투 정리
    adv.battle_mp = next.emily.mp;

    if (next.result === "lose") {
      delete adv.active_battle;
      await setAdventureState(slotId, adv);
      const lostSnapshot = await finalizePausedJobLost(slotId, { id: next.enemy.id, name: next.enemy.name });
      await logAction("battle_lost", { monster: next.enemy.id, round: next.round });
      await saveIfActive(slotId);
      return { ok: true, state: next, finished: true, result: "lose", snapshot: lostSnapshot ?? undefined };
    }

    let rewards: BattleRewardsSummary | undefined;
    if (next.result === "win") {
      rewards = await applyBattleVictory(slotId, next.enemy.id);
      next.rewards = rewards;
      next.logs.push(`경험치를 ${rewards.exp} 손에 넣었다!`);
      next.logs.push(`골드를 ${rewards.gold} 문 지불받았다!`);
      if (rewards.leveledUp) {
        next.logs.push(`레벨 업! Lv ${rewards.newLevel}이 되었다! (스킬 포인트 +${rewards.skillPointsGained})`);
      }
      await recordBattleResult(slotId, { id: next.enemy.id, name: next.enemy.name }, "win");
      await logAction("battle_won", { monster: next.enemy.id, round: next.round });

      // 연속 보스전(시련): 잔여 체인이 있으면 다음 상대로 이어진다.
      const chained = await advanceTrialChain(slotId, adv, next);
      if (chained) {
        return {
          ok: true,
          state: chained,
          finished: false,
          message: `${chained.enemy.name}이(가) 나타났다!`,
        };
      }
    } else {
      delete adv.active_battle;
      await setAdventureState(slotId, adv);
      await logAction("battle_fled", { monster: next.enemy.id });
    }

    delete adv.active_battle;
    await setAdventureState(slotId, adv);

    await saveIfActive(slotId);
    // 승리/도망 뒤에는 클라이언트가 결과를 보여 준 후 "계속"을 눌러 잡을 재개한다.
    // 즉시 재개하면 오버레이가 떠 있는 동안 활동이 끝나 "실행 완료"로 보일 수 있다.
    return { ok: true, state: next, finished: true, result: next.result, rewards };
  });
}

async function saveIfActive(slotId: number): Promise<void> {
  try {
    const isActive = await getActiveSlotId().then((id) => id === slotId).catch(() => false);
    if (isActive) await autoSave();
  } catch (e) {
    console.error("[battle-service] autoSave failed:", e);
  }
}

/**
 * 시련(연속 보스전) 체인 진행. 직전 전투에서 잔여 chain이 있으면 다음 몬스터로 새 전투를 만들어
 * adventure_state.active_battle에 적재하고 그 상태를 반환한다. 체인이 끝났으면 null.
 * HP/MP는 직전 상태를 이월하며(중간 회복은 아이템 사용), 효과·방어 플래그는 초기화된다.
 */
async function advanceTrialChain(
  slotId: number,
  adv: Awaited<ReturnType<typeof getAdventureState>>,
  finished: BattleState
): Promise<BattleState | null> {
  const rest = finished.chain ?? [];
  if (rest.length === 0) {
    // 시련 완료 — 보상 아이템 지급
    if (finished.trialItem) {
      await grantTrialReward(slotId, finished.trialItem);
      if (finished.trialTitle) finished.logs.push(`칭호 「${finished.trialTitle}」을(를) 손에 넣었다!`);
    }
    return null;
  }
  const monster = getMonster(rest[0]);
  if (!monster) return null;
  const { ctx } = await buildResolveCtx(slotId, finished.locationId);
  const nextBattle = startBattle(
    { monster, locationId: finished.locationId, action: "hunt", emilyCombat: finished.emily, carryMp: finished.emily.mp },
    ctx
  );
  nextBattle.chain = rest.slice(1);
  nextBattle.trialTitle = finished.trialTitle;
  nextBattle.trialItem = finished.trialItem;
  adv.battle_mp = nextBattle.emily.mp;
  adv.active_battle = nextBattle;
  await setAdventureState(slotId, adv);
  return nextBattle;
}

/** 시련 클리어 보상 아이템 지급 (인벤 insert — ground.grantItem과 동일 패턴). */
async function grantTrialReward(slotId: number, objectId: string): Promise<void> {
  const obj = findCatalogObject(objectId);
  if (!obj) return;
  const db = await getDb();
  await db.insert(inventoryItems).values({
    slotId,
    objectId,
    name: obj.name,
    tier: obj.tier,
    category: obj.metadata.category,
    spatialVolume: obj.metadata.spatial_volume ?? 1,
    placed: false,
    createdAt: new Date().toISOString(),
  });
}

/**
 * 특수 스테이지(시련) 도전 시작 — 현재 위치의 trial 체인 첫 몬스터와 전투를 개시한다.
 */
export async function startTrialService(
  slotId: number
): Promise<{ ok: boolean; message?: string; state?: BattleState }> {
  return withGroundSlotLock(slotId, async () => {
    const adv = await getAdventureState(slotId);
    if (adv.active_battle) return { ok: false, message: "이미 진행 중인 전투가 있습니다." };
    const loc = getMapLocation(adv.currentMap, adv.currentLocation);
    if (!loc?.trial || loc.trial.chain.length === 0) {
      return { ok: false, message: "이 지역에서 진행할 수 있는 시련이 없습니다." };
    }
    const gate = await evaluateUnlockConditions(loc.unlock, slotId);
    if (!gate.ok) {
      return { ok: false, message: `도전 조건이 부족합니다: ${describeUnmet(gate.unmet)}` };
    }
    const first = getMonster(loc.trial.chain[0]);
    if (!first) return { ok: false, message: "시련 구성에 오류가 있습니다 (몬스터를 찾을 수 없음)." };
    const { ctx } = await buildResolveCtx(slotId, loc.id);
    const combat = await getEmilyCombatStats(slotId);
    const bs = startBattle(
      { monster: first, locationId: loc.id, action: "hunt", emilyCombat: combat, carryMp: adv.battle_mp },
      ctx
    );
    bs.chain = loc.trial.chain.slice(1);
    bs.trialTitle = loc.trial.rewards?.title;
    bs.trialItem = loc.trial.rewards?.item;
    adv.battle_mp = bs.emily.mp;
    adv.active_battle = bs;
    await setAdventureState(slotId, adv);
    await logAction("trial_started", { location: loc.id });
    return { ok: true, state: bs };
  });
}

/** 스킬 포인트로 미보유 스킬 해금 또는 랭크 업 (모두 1포인트). */
export async function upgradeSkillService(
  slotId: number,
  skillId: string
): Promise<{ ok: boolean; message: string; newRank?: number }> {
  const def = getSkill(skillId);
  if (!def) return { ok: false, message: "존재하지 않는 스킬입니다." };

  const db = await getDb();
  const [emily] = await db
    .select()
    .from(emilyState)
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  if (!emily) return { ok: false, message: "캐릭터 상태를 찾을 수 없습니다." };
  const points = emily.skillPoints ?? 0;
  if (points < 1) return { ok: false, message: "스킬 포인트가 부족합니다." };

  const adv = await getAdventureState(slotId);
  const skills = ensureEmilySkills(adv);
  const cur = skills[skillId] ?? 0;
  if (cur >= def.max_level) return { ok: false, message: `${def.name}은(는) 이미 최대 랭크입니다.` };
  if (cur === 0 && typeof def.required_level === "number" && emily.level < def.required_level) {
    return { ok: false, message: `${def.name} 습득에는 Lv ${def.required_level} 이상이 필요합니다. (현재 ${emily.level})` };
  }
  const nextRank = cur + 1;

  skills[skillId] = nextRank;
  adv.skills = skills;
  await setAdventureState(slotId, adv);
  await db
    .update(emilyState)
    .set({ skillPoints: points - 1 })
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  await saveIfActive(slotId);

  const label = cur === 0 ? "해금" : `랭크 ${nextRank}`;
  return { ok: true, message: `${def.name} ${label} 완료 (포인트 -1)`, newRank: nextRank };
}

/** 장비 장착 — 인벤토리 보유 검증 후 슬롯에 기록한다. */
export async function equipItemService(
  slotId: number,
  objectId: string
): Promise<{ ok: boolean; message: string }> {
  const obj = findCatalogObject(objectId);
  if (!obj || obj.metadata.category !== "equipment") {
    return { ok: false, message: "장착할 수 있는 장비가 아닙니다." };
  }
  const slot = equipSlotOf(objectId);
  if (!slot) return { ok: false, message: "장착 슬롯을 알 수 없는 장비입니다." };
  if ((await countInventoryItem(slotId, objectId)) < 1) {
    return { ok: false, message: "보유하지 않은 장비입니다." };
  }

  const adv = await getAdventureState(slotId);
  const equipped = { ...getEquipment(adv) };
  if (equipped[slot] === objectId) {
    return { ok: false, message: `${obj.name}은(는) 이미 장착 중입니다.` };
  }
  equipped[slot] = objectId;
  adv.equipment = equipped;
  await setAdventureState(slotId, adv);
  await saveIfActive(slotId);
  return { ok: true, message: `${obj.name} 장착 완료` };
}

/** 장비 해제 — 슬롯을 비운다 (인벤토리 수량은 그대로). */
export async function unequipItemService(
  slotId: number,
  slot: string
): Promise<{ ok: boolean; message: string }> {
  if (slot !== "weapon" && slot !== "armor") {
    return { ok: false, message: "알 수 없는 장비 슬롯입니다." };
  }
  const adv = await getAdventureState(slotId);
  const equipped = { ...getEquipment(adv) };
  const current = equipped[slot];
  if (!current) return { ok: false, message: "해당 슬롯에 장착된 장비가 없습니다." };
  delete equipped[slot];
  adv.equipment = equipped;
  await setAdventureState(slotId, adv);
  await saveIfActive(slotId);
  const obj = findCatalogObject(current);
  return { ok: true, message: `${obj?.name ?? current} 해제 완료` };
}

/** 지역의 현재 위치 유효성 확인용 — 전투 중 지역 검증에 재사용 */
export async function currentBattleLocation(slotId: number): Promise<string | null> {
  const adv = await getAdventureState(slotId);
  if (!adv.active_battle) return null;
  const loc = getMapLocation(adv.currentMap, adv.active_battle.locationId);
  return loc ? loc.id : null;
}
