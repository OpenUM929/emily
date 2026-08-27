"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { Trophy, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { BadgeProgress } from "@/lib/game/badges";

interface NewBadgeToastProps {
  badgeName: string;
  icon: string;
}

function NewBadgeToast({ badgeName, icon }: NewBadgeToastProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative">
        <span className="text-2xl">{icon}</span>
        <Sparkles className="absolute -top-1 -right-1 size-3 text-yellow-400 animate-pulse" />
      </div>
      <div>
        <div className="font-semibold">배지 획득!</div>
        <div className="text-sm opacity-90">{badgeName}</div>
      </div>
    </div>
  );
}

interface BadgesPageClientProps {
  badges: BadgeProgress[];
  earnedCount: number;
  recentBadges: { name: string; icon: string }[];
}

export function BadgesPageClient({
  badges,
  earnedCount,
  recentBadges,
}: BadgesPageClientProps) {
  useEffect(() => {
    if (recentBadges.length > 0) {
      recentBadges.forEach((badge, i) => {
        setTimeout(() => {
          toast.custom(() => (
            <NewBadgeToast badgeName={badge.name} icon={badge.icon} />
          ), {
            duration: 4000,
            className: "badge-toast",
          });
        }, i * 500);
      });
    }
  }, [recentBadges]);

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="size-5 text-yellow-400" />
            배지
          </CardTitle>
          <CardDescription>
            {earnedCount}/{badges.length}개 획득
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {badges.map((badge) => (
          <Card
            key={badge.badge_id}
            className={cn(
              "transition-all duration-300",
              !badge.earned && "opacity-70 grayscale-[40%]",
            )}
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
