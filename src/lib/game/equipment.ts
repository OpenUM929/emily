import { findCatalogObject } from "@/lib/metadata";

export type EquipSlot = "weapon" | "armor";

export interface EquippedState {
  weapon?: string;
  armor?: string;
}

export interface EquippedBonuses {
  attack: number;
  defense: number;
  speed: number;
  ether: number;
  mp: number;
}

const EMPTY_BONUS: EquippedBonuses = { attack: 0, defense: 0, speed: 0, ether: 0, mp: 0 };

export function getEquipment(adv: { equipment?: EquippedState }): EquippedState {
  return { weapon: adv.equipment?.weapon, armor: adv.equipment?.armor };
}

export function equipSlotOf(objectId: string): EquipSlot | null {
  const slot = findCatalogObject(objectId)?.metadata.slot;
  return slot === "weapon" || slot === "armor" ? slot : null;
}

export function resolveEquippedBonuses(equipped: EquippedState): EquippedBonuses {
  const total: EquippedBonuses = { ...EMPTY_BONUS };
  for (const id of [equipped.weapon, equipped.armor]) {
    if (!id) continue;
    const bonus = findCatalogObject(id)?.metadata.bonus;
    if (!bonus) continue;
    total.attack += bonus.attack ?? 0;
    total.defense += bonus.defense ?? 0;
    total.speed += bonus.speed ?? 0;
    total.ether += bonus.ether_sensitivity ?? 0;
    total.mp += bonus.mp ?? 0;
  }
  return total;
}
