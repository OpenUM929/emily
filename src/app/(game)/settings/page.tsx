import { SettingsClient } from "@/components/settings-client";
import { listSaveSlots } from "@/lib/game/slot";
import { getHousingSpaces } from "@/lib/metadata";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [slots, spaces] = await Promise.all([listSaveSlots(), getHousingSpaces()]);
  const spaceNames = Object.fromEntries(spaces.map((s) => [s.space_id, s.name]));
  return <SettingsClient initialSlots={slots} spaceNames={spaceNames} />;
}
