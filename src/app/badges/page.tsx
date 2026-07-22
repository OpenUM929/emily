import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { getBadgeProgress } from "@/lib/game/badges";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function BadgesPage() {
  const badges = await getBadgeProgress();
  const earnedCount = badges.filter((b) => b.earned).length;

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle>배지</CardTitle>
          <CardDescription>
            {earnedCount}/{badges.length}개 획득
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {badges.map((badge) => (
          <Card
            key={badge.badge_id}
            className={cn(!badge.earned && "opacity-70 grayscale-[40%]")}
          >
            <CardContent className="grid gap-2 p-4">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{badge.icon}</span>
                <span className="flex-1 truncate font-medium">{badge.name}</span>
                {badge.earned && <Badge>획득</Badge>}
              </div>
              <p className="min-h-10 text-sm text-muted-foreground">{badge.description}</p>
              <div className="flex items-center gap-2">
                <Progress value={badge.progress} className="flex-1" />
                <span className="text-xs tabular-nums text-muted-foreground">
                  {badge.progress}%
                </span>
              </div>
              {badge.earnedAt && (
                <p className="text-xs text-muted-foreground">
                  획득일 {badge.earnedAt.slice(0, 10)}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
