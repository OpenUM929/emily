import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emilyState, userState } from "@/db/schema";
import {
  DEFAULT_ADVENTURE_STATE,
  type AdventureState,
  type GroundState,
} from "@/lib/game/adventure-defs";
import { deriveEmilyCombat, type EmilyStatsRecord } from "@/lib/game/battle";
import { getEquipment, resolveEquippedBonuses } from "@/lib/game/equipment";
import {
  getMapGroundSettings,
  getMapLocation,
  getMapLocations,
} from "@/lib/metadata";
import { clamp } from "@/lib/game/state";
import { describeUnmet, evaluateUnlockConditions } from "@/lib/game/unlock";

export function parseAdventureState(json: string | null | undefined): AdventureState {
  if (!json) return { ...DEFAULT_ADVENTURE_STATE };
  try {
    const parsed = JSON.parse(json) as Partial<AdventureState>;
    // 존재하지 않는 맵 id는 기본 맵(main)으로 폴백한다.
    const requestedMap = parsed.currentMap ?? DEFAULT_ADVENTURE_STATE.currentMap;
    const requestedLocations = getMapLocationsForState(requestedMap);
    const currentMap = requestedLocations.length > 0 ? requestedMap : DEFAULT_ADVENTURE_STATE.currentMap;
    const mapLocations = getMapLocationsForState(currentMap);
    // 현재 위치가 활성 맵에 없으면 기본 위치(home)로 폴백한다.
    const currentLocation =
      parsed.currentLocation && mapLocations.some((l) => l.id === parsed.currentLocation)
        ? parsed.currentLocation
        : mapLocations.find((l) => l.id === "home")?.id ??
          mapLocations[0]?.id ??
          DEFAULT_ADVENTURE_STATE.currentLocation;
    const discoveredLocations = (parsed.discoveredLocations ?? []).filter((id) =>
      mapLocations.some((l) => l.id === id)
    );
    return {
      currentMap,
      currentLocation,
      discoveredLocations:
        discoveredLocations.length > 0
          ? discoveredLocations
          : DEFAULT_ADVENTURE_STATE.discoveredLocations,
      ground_state: parsed.ground_state ?? {},
      // 전투 시스템(24_02) 필드 보존 — 누락 시 활성 전투/보유 스킬/MP 이월이 소실된다.
      skills: parsed.skills,
      battle_mp: parsed.battle_mp,
      active_battle: parsed.active_battle,
      // 장착 장비 보존 — 누락 시 인벤토리 배지/전투 보너스가 소실된다.
      equipment: parsed.equipment,
      // 퀘스트 완료 이력 보존 — unlock 게이트(quest_complete)와 이벤트 트리거가 참조한다.
      completedQuests: parsed.completedQuests,
    };
  } catch {
    return { ...DEFAULT_ADVENTURE_STATE };
  }
}

function getMapLocationsForState(mapId: string) {
  return getMapLocations(mapId);
}

/** 활성 맵의 현재 설정. 맵이 없으면 기본값. */
function activeSettings(mapId: string) {
  return (
    getMapGroundSettings(mapId) ?? {
      fatigue_max: 100,
      fatigue_regen_per_minute: 1,
      understanding_max: 100,
      max_turns: 50,
    }
  );
}

export async function getAdventureState(slotId: number): Promise<AdventureState> {
  const db = await getDb();
  const [row] = await db
    .select({ adventureState: userState.adventureState })
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  return parseAdventureState(row?.adventureState);
}

export async function setAdventureState(slotId: number, state: AdventureState): Promise<void> {
  const db = await getDb();
  await db
  await db
    .update(userState)
    .set({ adventureState: JSON.stringify(state) })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
}

export async function getGroundState(slotId: number, locationId: string): Promise<GroundState> {
  const state = await getAdventureState(slotId);
  return state.ground_state[locationId] ?? { understanding: 0, discovered: [], completed_hunts: 0 };
}

export async function setGroundState(
  slotId: number,
  locationId: string,
  ground: GroundState
): Promise<void> {
  const state = await getAdventureState(slotId);
  state.ground_state[locationId] = ground;
  await setAdventureState(slotId, state);
}

/** 현재 위치 이동 검증 및 적용. 연결된 지역만 이동 가능하고, 해금 게이트(unlock/hidden_dungeon) 미충족 시 사유를 안내한다. */
export async function moveTo(slotId: number, locationId: string): Promise<{ ok: boolean; message: string }> {
  const state = await getAdventureState(slotId);
  const target = getMapLocation(state.currentMap, locationId);
  if (!target) return { ok: false, message: "존재하지 않는 지역입니다." };

  if (state.currentLocation === locationId) {
    return { ok: false, message: "이미 이 지역에 있습니다." };
  }
  const current = getMapLocation(state.currentMap, state.currentLocation);
  if (!current) return { ok: false, message: "현재 지역 정보를 찾을 수 없습니다." };

  const isConnected = current.connections.includes(locationId) || state.discoveredLocations.includes(locationId);
  if (!isConnected) return { ok: false, message: "연결되지 않은 지역입니다." };

  // 숨겨진 던전(구 방식): 개방 조건 확인 (해금된 백과사전 엔트리 또는 이해도 100%)
  const fromGround = current.ground;
  if (fromGround?.hidden_dungeon === locationId) {
    const gs = await getGroundState(slotId, current.id);
    const settings = activeSettings(state.currentMap);
    if (gs.understanding < settings.understanding_max) {
      // 신규 unlock 게이트가 같은 목적지를 정의했다면 그 판정을 우선한다(양쪽 OR).
      const gate = await evaluateUnlockConditions(target.unlock, slotId);
      if (!gate.ok) {
        return { ok: false, message: `${current.name}의 이해도가 100%가 되어야 입장할 수 있습니다.` };
      }
    }
  }

  // 통합 해금 게이트 — 미충족 시 부족 조건을 미리보기로 반환한다.
  if (target.unlock && target.unlock.length > 0) {
    const gate = await evaluateUnlockConditions(target.unlock, slotId);
    if (!gate.ok) {
      const detail = describeUnmet(gate.unmet);
      return { ok: false, message: `입장 조건이 부족합니다: ${detail}` };
    }
  }

  if (!state.discoveredLocations.includes(locationId)) {
    state.discoveredLocations.push(locationId);
  }
  state.currentLocation = locationId;
  await setAdventureState(slotId, state);
  return { ok: true, message: `${target.name}(으)로 이동했습니다.` };
}

/** 현재 활성 슬롯의 피로도 상태 (시간 경과에 따라 자연 감소). 0 = 쌩쌩, max = 녹초. */
export async function getFatigue(slotId: number): Promise<{ current: number; max: number; updatedAt: string }> {
  const db = await getDb();
  const state = await getAdventureState(slotId);
  const settings = activeSettings(state.currentMap);
  const max = settings.fatigue_max;
  const [row] = await db
    .select({ fatigue: userState.fatigue, fatigueUpdatedAt: userState.fatigueUpdatedAt })
    .from(userState)
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  if (!row) return { current: 0, max, updatedAt: new Date().toISOString() };

  const stored = row.fatigue ?? 0;
  const updatedAt = row.fatigueUpdatedAt ?? new Date().toISOString();
  const elapsedMinutes = Math.max(0, (Date.now() - new Date(updatedAt).getTime()) / 60000);
  const decayed = Math.floor(elapsedMinutes * settings.fatigue_regen_per_minute);
  return { current: clamp(stored - decayed, 0, max), max, updatedAt };
}

/** 피로도 누적. 자연 감소를 먼저 반영한 뒤 amount만큼 쌓는다. */
export async function spendFatigue(slotId: number, amount: number): Promise<number> {
  const db = await getDb();
  const now = new Date().toISOString();
  const state = await getFatigue(slotId);
  const next = clamp(state.current + amount, 0, state.max);
  await db
    .update(userState)
    .set({ fatigue: next, fatigueUpdatedAt: now })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  return next;
}

/** 피로도 회복 (휴식/회복재/주간 전환 등). amount만큼 깎는다. */
export async function recoverFatigue(slotId: number, amount: number): Promise<number> {
  const db = await getDb();
  const now = new Date().toISOString();
  const state = await getFatigue(slotId);
  const next = clamp(state.current - amount, 0, state.max);
  await db
    .update(userState)
    .set({ fatigue: next, fatigueUpdatedAt: now })
    .where(and(eq(userState.slotId, slotId), eq(userState.id, 1)));
  return next;
}

/**
 * 에밀리 파생 전투 스탯. 공식은 battle.ts deriveEmilyCombat과 동일(단일 출처 유지).
 * mp는 활동 이월값 반영 전의 상한(maxMp)만 돌려준다.
 */
export async function getEmilyCombatStats(slotId: number): Promise<{
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  attack: number;
  magic: number;
  defense: number;
  speed: number;
}> {
  const db = await getDb();
  const [emily] = await db
    .select()
    .from(emilyState)
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  const level = emily?.level ?? 1;
  const stats: EmilyStatsRecord = {
    energy: emily?.energy ?? 50,
    affection: emily?.affection ?? 50,
    knowledge: emily?.knowledge ?? 50,
    wisdom: emily?.wisdom ?? 50,
    strength: emily?.strength ?? 20,
    ether_sensitivity: emily?.etherSensitivity ?? 50,
    self_control: emily?.selfControl ?? 50,
  };
  const adv = await getAdventureState(slotId);
  const bonus = resolveEquippedBonuses(getEquipment(adv));
  stats.ether_sensitivity += bonus.ether;
  const combat = deriveEmilyCombat(stats, level, bonus.mp);
  combat.attack += bonus.attack;
  combat.defense += bonus.defense;
  combat.speed += bonus.speed;
  return { ...combat };
}

/** 에밀리 7스탯 + 레벨 (진행률 예상 소요시간 공식 입력용). */
export async function getEmilyState(slotId: number): Promise<{
  level: number;
  energy: number;
  affection: number;
  knowledge: number;
  wisdom: number;
  strength: number;
  ether_sensitivity: number;
  self_control: number;
}> {
  const db = await getDb();
  const [emily] = await db
    .select()
    .from(emilyState)
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  return {
    level: emily?.level ?? 1,
    energy: emily?.energy ?? 85,
    affection: emily?.affection ?? 75,
    knowledge: emily?.knowledge ?? 45,
    wisdom: emily?.wisdom ?? 72,
    strength: emily?.strength ?? 20,
    ether_sensitivity: emily?.etherSensitivity ?? 65,
    self_control: emily?.selfControl ?? 85,
  };
}
