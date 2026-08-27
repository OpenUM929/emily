import { redirect } from "next/navigation";
import { EventScene } from "@/components/event-scene";
import { getBackgrounds, getNpcs } from "@/lib/metadata";
import { getFirstPendingEventForActiveSlot } from "@/lib/game/events";
import { hasActiveSlot } from "@/lib/game/slot";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  if (!(await hasActiveSlot())) redirect("/");

  const pending = await getFirstPendingEventForActiveSlot();
  if (!pending.event) redirect("/dashboard");

  return (
    <EventScene
      eventId={pending.event.event_id}
      eventName={pending.event.name}
      lines={pending.event.script}
      npcs={getNpcs()}
      backgrounds={getBackgrounds()}
    />
  );
}
