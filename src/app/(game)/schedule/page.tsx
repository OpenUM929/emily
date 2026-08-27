import { getGameState } from "@/lib/game/state";
import { getActivities, getTimePeriods } from "@/lib/metadata";
import { SchedulePlanner } from "@/components/schedule-planner";

export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  const state = await getGameState();
  const activities = getActivities();
  const periods = getTimePeriods();

  return (
    <SchedulePlanner
      activities={activities}
      periods={Object.values(periods).map((p) => ({ id: p.id, name: p.name }))}
      emily={{ name: state.emily.name, energy: state.emily.energy, affection: state.emily.affection }}
      userEnergy={state.user.energy}
      initialWeekNumber={state.user.weekNumber}
      initialWeeklyPlan={state.user.weeklyPlan}
    />
  );
}
