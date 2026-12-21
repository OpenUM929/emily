/**
 * 저장 슬롯 공용 상수/헬퍼.
 * 클라이언트 컴포넌트에서도 안전하게 임포트할 수 있도록 DB/서버 의존 없이 유지한다.
 */

/** 자동 저장 슬롯(고정 id 0). 수동 슬롯(1~3)과 별개로 항상 존재한다. */
export const AUTO_SLOT_ID = 0;

/** 자동 저장 슬롯 여부 (id 0 또는 slot_type=auto) */
export function isAutoSlot(slot: { id: number; slotType: string | null }): boolean {
  return slot.id === AUTO_SLOT_ID || slot.slotType === "auto";
}

/** 피로 회복 물약 아이템 id */
export const FATIGUE_POTION_ID = "ITM_FATIGUE_POTION";

/** 피로 회복 물약 1회 회복량 */
export const FATIGUE_POTION_RECOVER = 20;
