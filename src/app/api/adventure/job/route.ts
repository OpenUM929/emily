import { tickGroundJob } from "@/lib/game/ground-job";
import { getActiveSlotId } from "@/lib/game/slot";

export const dynamic = "force-dynamic";

/** 사냥터 페이싱 잡 상태 폴링. due 턴을 순차 실행한 뒤 현재 스냅샷을 반환한다. */
export async function GET() {
  try {
    const slotId = await getActiveSlotId();
    const snapshot = await tickGroundJob(slotId);
    return Response.json(snapshot ?? { status: "idle" });
  } catch (e) {
    return Response.json({ status: "error", message: e instanceof Error ? e.message : String(e) }, {
      status: 500,
    });
  }
}