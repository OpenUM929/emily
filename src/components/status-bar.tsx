import { Battery, Coins, Gem, Heart, MapPin } from "lucide-react";
import { getGameState } from "@/lib/game/state";
import { Badge } from "@/components/ui/badge";

export async function StatusBar() {
  const { user, emily, currentSpace, usedSlots } = await getGameState();

  const stats = [
    { icon: Battery, label: "에밀리 에너지", value: `${emily.energy}/100` },
    { icon: Heart, label: "호감도", value: `${emily.affection}/100` },
    { icon: Coins, label: "골드", value: user.gold.toLocaleString() },
    { icon: Gem, label: "에테르", value: user.ether.toLocaleString() },
  ];

  return (
    <header className="sticky top-0 z-10 flex flex-wrap items-center gap-x-5 gap-y-2 border-b bg-background/95 px-6 py-3 backdrop-blur">
      <Badge variant="secondary" className="gap-1.5">
        <MapPin className="size-3.5" />
        {currentSpace.name}
        <span className="text-muted-foreground">
          {usedSlots}/{currentSpace.capacity.total_slots}
        </span>
      </Badge>
      {stats.map(({ icon: Icon, label, value }) => (
        <span key={label} className="flex items-center gap-1.5 text-sm">
          <Icon className="size-4 text-muted-foreground" />
          <span className="text-muted-foreground">{label}</span>
          <span className="font-medium tabular-nums">{value}</span>
        </span>
      ))}
    </header>
  );
}
