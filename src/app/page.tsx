import { StartScreen } from "@/components/start-screen";
import { listSaveSlots } from "@/lib/game/slot";
import { getHousingSpaces } from "@/lib/metadata";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [slots, spaces] = await Promise.all([listSaveSlots(), getHousingSpaces()]);
  const auto = slots.find((s) => s.id === 0);
  // debug for e2e
  try {
    const fs = await import('fs');
    const path = await import('path');
    fs.writeFileSync(path.join(process.cwd(), 'data', 'debug-page.json'), JSON.stringify({ autoSummary: auto?.summary, hasSummary: !!auto?.summary, time: new Date().toISOString() }, null, 2));
  } catch {}
  const spaceNames = Object.fromEntries(spaces.map((s) => [s.space_id, s.name]));
  return <StartScreen slots={slots} spaceNames={spaceNames} />;
}
