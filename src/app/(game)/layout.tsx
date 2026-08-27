import { redirect } from "next/navigation";
import { GameShell } from "@/components/game-shell";
import { hasActiveSlot } from "@/lib/game/slot";
import { hasPendingEventsForActiveSlot } from "@/lib/game/events";

export const dynamic = "force-dynamic";

export default async function GameLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!(await hasActiveSlot())) redirect("/");
  // 재생할 이벤트가 남아 있으면 게임 화면 진입을 가로막고 /events로 보낸다.
  if (await hasPendingEventsForActiveSlot()) redirect("/events");
  return <GameShell>{children}</GameShell>;
}
