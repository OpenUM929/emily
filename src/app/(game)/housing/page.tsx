import { getGameState } from "@/lib/game/state";
import { getHousingSpaces } from "@/lib/metadata";
import { HousingBoard } from "@/components/housing-board";

export const dynamic = "force-dynamic";

export default async function HousingPage() {
  const state = await getGameState();
  const spaces = getHousingSpaces();

  return (
    <HousingBoard
      currentSpace={state.currentSpace}
      spaces={spaces}
      ownedSpaceIds={state.ownedSpaceIds}
      inventory={state.inventory}
      usedSlots={state.usedSlots}
      gold={state.user.gold}
      ether={state.user.ether}
    />
  );
}
