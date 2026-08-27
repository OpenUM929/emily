import { getBadgeProgress } from "@/lib/game/badges";
import { getDb } from "@/db";
import { notifications } from "@/db/schema";
import { desc, gt } from "drizzle-orm";
import { getBadgeDefs } from "@/lib/metadata";
import { BadgesPageClient } from "@/components/badges-client";

export const dynamic = "force-dynamic";

async function getRecentBadgeNotifications() {
  const db = await getDb();
  const oneMinuteAgo = new Date(Date.now() - 60000).toISOString();
  const recentNotifications = await db
    .select()
    .from(notifications)
    .where(gt(notifications.createdAt, oneMinuteAgo))
    .orderBy(desc(notifications.createdAt));

  const badgeNotifications = recentNotifications.filter((n) => n.type === "badge_earned");
  const badgeDefs = getBadgeDefs();
  const badgeMap = new Map(badgeDefs.map((b) => [b.name, b]));

  return badgeNotifications
    .map((n) => {
      const match = n.message.match(/배지 획득: (.+) (.+)/);
      if (!match) return null;
      const icon = match[1];
      const name = match[2];
      const def = badgeMap.get(name);
      return { name, icon: def?.icon ?? icon };
    })
    .filter(Boolean) as { name: string; icon: string }[];
}

export default async function BadgesPage() {
  const [badges, recentBadges] = await Promise.all([
    getBadgeProgress(),
    getRecentBadgeNotifications(),
  ]);
  const earnedCount = badges.filter((b) => b.earned).length;

  return (
    <BadgesPageClient
      badges={badges}
      earnedCount={earnedCount}
      recentBadges={recentBadges}
    />
  );
}
