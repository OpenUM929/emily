import { getActiveSlotId } from "@/lib/game/slot";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emilyState } from "@/db/schema";
import { getAdventureState, getEmilyState, getFatigue } from "@/lib/game/adventure";
import { countInventoryItem } from "@/lib/game/state";
import { getAdventureMaps, getAllCatalogObjects, getMapLocation, getMapGroundSettings, getShopInventory, getSkills } from "@/lib/metadata";
import { resolveBattleTuning } from "@/lib/game/adventure-defs";
import { AdventureView } from "@/components/adventure-view";
import { FATIGUE_POTION_ID } from "@/lib/game/slot-constants";

export const dynamic = "force-dynamic";

export default async function AdventurePage() {
  const slotId = await getActiveSlotId();
  const maps = getAdventureMaps();
  const state = await getAdventureState(slotId);
  const [fatigue, emily, potionCount] = await Promise.all([
    getFatigue(slotId),
    getEmilyState(slotId),
    countInventoryItem(slotId, FATIGUE_POTION_ID),
  ]);

  const currentMap = maps.find((m) => m.id === state.currentMap) ?? maps[0];
  const settings = getMapGroundSettings(currentMap?.id ?? "main") ?? {
    fatigue_max: 100,
    fatigue_regen_per_minute: 1,
    understanding_max: 100,
    max_turns: 50,
  };
  const tuning = resolveBattleTuning(settings.battle_settings);
  const mpItemCounts = Object.fromEntries(
    await Promise.all(
      Object.keys(tuning.mp_items).map(async (id) => [id, await countInventoryItem(slotId, id)] as const)
    )
  );
  const currentLocation = currentMap
    ? getMapLocation(currentMap.id, state.currentLocation)
    : undefined;
  const connections = (currentLocation?.connections ?? [])
    .map((id) => (currentMap ? getMapLocation(currentMap.id, id) : undefined))
    .filter((l): l is NonNullable<typeof l> => !!l);

  const shopObjects = currentLocation?.shop?.enabled ? getShopInventory(currentLocation.shop, getAllCatalogObjects()) : [];

  return (
    <AdventureView
      state={state}
      fatigue={fatigue}
      settings={settings}
      maps={maps.map((m) => ({ id: m.id, name: m.name }))}
      currentMapId={currentMap?.id ?? ""}
      currentLocation={currentLocation ?? null}
      connections={connections}
      emilyStats={emily}
      emilyLevel={emily.level}
      potionCount={potionCount}
      shopObjects={shopObjects}
      mpItemCounts={mpItemCounts}
      mpItemNames={Object.fromEntries(
        Object.keys(tuning.mp_items).map((id) => {
          const obj = getAllCatalogObjects().find((o) => o.object_id === id);
          return [id, obj?.name ?? id];
        })
      )}
      skillPoints={(await getSkillPoints(slotId)) ?? 0}
      ownedSkills={state.skills ?? {}}
      activeBattleInitial={state.active_battle ?? null}
      skillCatalog={getSkills().map((s) => ({
        id: s.skill_id,
        name: s.name,
        cost: s.cost?.energy ?? 0,
        max: s.max_level,
      }))}
    />
  );
}

async function getSkillPoints(slotId: number): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ sp: emilyState.skillPoints })
    .from(emilyState)
    .where(and(eq(emilyState.slotId, slotId), eq(emilyState.id, 1)));
  return row?.sp ?? 0;
}