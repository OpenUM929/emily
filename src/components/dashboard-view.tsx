import Link from "next/link";
import {
  Award,
  Battery,
  BedDouble,
  BookOpen,
  Brain,
  CalendarDays,
  Dumbbell,
  Heart,
  House,
  Package,
  ShoppingBag,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { getGameState, getRecentLogs, getNotifications } from "@/lib/game/state";
import { DashboardActions } from "@/components/dashboard-actions";
import { findCatalogObject, getLocation, getMonster, getQuestDef } from "@/lib/metadata";

const ACTION_LABELS: Record<string, string> = {
  emily_rested: "에밀리 휴식",
  object_purchased: "오브젝트 구매",
  object_placed: "오브젝트 배치",
  object_removed: "오브젝트 제거",
  schedule_executed: "스케줄 실행",
  space_upgraded: "공간 업그레이드",
  space_moved: "공간 이동",
  ground_action: "사냥터 활동",
  adventure_moved: "모험 이동",
  battle_won: "전투 승리",
  battle_lost: "전투 패배",
  battle_fled: "전투 도주",
  trial_started: "시련 시작",
  quest_completed: "퀘스트 완료",
  consumable_used: "소비 아이템 사용",
};

const GROUND_ACTION_LABELS: Record<string, string> = {
  collect: "채집",
  hunt: "사냥",
  explore: "탐색",
};

interface ActionDetails {
  [key: string]: unknown;
}

function getString(details: ActionDetails, key: string): string | undefined {
  const value = details[key];
  return typeof value === "string" ? value : undefined;
}

function getNumber(details: ActionDetails, key: string): number | undefined {
  const value = details[key];
  return typeof value === "number" ? value : undefined;
}

function formatLogDetail(actionType: string, details: ActionDetails): string {

  switch (actionType) {
    case "schedule_executed": {
      const effects = (details.effects as Array<{
        koreanName: string;
        delta: number;
        beforeValue?: number;
        afterValue?: number;
      }>) ?? [];
      const slotLabel = (details.slot_label as string) ?? `(${details.time_period})`;
      const effectStr = effects
        .map((e) => {
          if (e.beforeValue !== undefined && e.afterValue !== undefined) {
            return `${e.koreanName} ${e.delta > 0 ? "+" : ""}${e.delta}(${e.beforeValue}→${e.afterValue})`;
          }
          return `${e.koreanName} ${e.delta > 0 ? "+" : ""}${e.delta}`;
        })
        .join(", ");
      return `${slotLabel} ${details.activity_name}${effectStr ? ` - ${effectStr}` : ""}`;
    }
    case "object_purchased": {
      const price = details.price as { gold: number; ether?: number } | undefined;
      const goldStr = price?.gold ? `골드 ${price.gold}` : "";
      const etherStr = price?.ether ? `에테르 ${price.ether}` : "";
      const cost = [goldStr, etherStr].filter(Boolean).join(", ");
      return `${details.name}${cost ? ` (${cost})` : ""}`;
    }
    case "object_placed":
      return `${details.name} (${details.x}, ${details.y})`;
    case "object_removed":
      return `${details.name}`;
    case "emily_rested":
      return `에너지 +${details.energy_change}`;
    case "space_upgraded":
    case "space_moved":
      return details.name as string;
    case "ground_action": {
      const locationId = getString(details, "location_id");
      const action = getString(details, "action");
      const location = locationId ? getLocation(locationId)?.name ?? locationId : "알 수 없는 지역";
      const actionName = action ? GROUND_ACTION_LABELS[action] ?? action : "활동";
      const turns = getNumber(details, "turns");
      const items = Array.isArray(details.items)
        ? details.items
            .filter((item): item is { name: string; count: number } =>
              typeof item === "object" &&
              item !== null &&
              typeof (item as { name?: unknown }).name === "string" &&
              typeof (item as { count?: unknown }).count === "number"
            )
            .map((item) => `${item.name}×${item.count}`)
            .join(", ")
        : "";
      const battles = Array.isArray(details.battles)
        ? details.battles.filter((battle) => typeof battle === "object" && battle !== null).length
        : 0;
      const summary = [turns !== undefined ? `${turns}턴` : "", items ? `획득 ${items}` : "", battles ? `전투 ${battles}회` : ""]
        .filter(Boolean)
        .join(" · ");
      return `${location}에서 ${actionName}${summary ? ` — ${summary}` : ""}`;
    }
    case "battle_won":
    case "battle_lost":
    case "battle_fled": {
      const monsterId = getString(details, "monster");
      const monster = monsterId ? getMonster(monsterId)?.name ?? monsterId : "알 수 없는 몬스터";
      const round = getNumber(details, "round");
      const result = actionType === "battle_won" ? "승리" : actionType === "battle_lost" ? "패배" : "도주";
      return `${monster}과(와)의 전투 ${result}${round !== undefined ? ` · ${round}라운드` : ""}`;
    }
    case "trial_started": {
      const locationId = getString(details, "location");
      return `${locationId ? getLocation(locationId)?.name ?? locationId : "알 수 없는 지역"}의 시련에 도전`;
    }
    case "quest_completed": {
      const questId = getString(details, "quest");
      return questId ? getQuestDef(questId)?.name ?? questId : "퀘스트 완료";
    }
    case "consumable_used": {
      const objectId = getString(details, "object");
      return objectId ? `${findCatalogObject(objectId)?.name ?? objectId} 사용` : "소비 아이템 사용";
    }
    default:
      return "세부 정보가 기록되지 않았습니다.";
  }
}

function parseLogDetails(details: string | null): ActionDetails {
  if (!details) return {};

  try {
    const parsed: unknown = JSON.parse(details);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as ActionDetails)
      : {};
  } catch {
    return {};
  }
}

export async function DashboardView() {
  const [state, logs, notes] = await Promise.all([
    getGameState(),
    getRecentLogs(8),
    getNotifications(5),
  ]);
  const { user, emily, earnedBadgeIds } = state;

  const emilyStats = [
    { icon: Battery, label: "에너지", value: emily.energy, max: 100 },
    { icon: Heart, label: "호감도", value: emily.affection, max: 100 },
    { icon: BookOpen, label: "지식", value: emily.knowledge, max: 100 },
    { icon: Brain, label: "지혜", value: emily.wisdom, max: 100 },
    { icon: Dumbbell, label: "근력", value: emily.strength, max: 100 },
    { icon: Wand2, label: "에테르 감응", value: emily.etherSensitivity, max: 100 },
  ];

  const shortcuts = [
    { href: "/housing", label: "하우징", desc: "오브젝트 배치와 공간 관리", icon: House },
    { href: "/shop", label: "상점", desc: "가구·소품 구매", icon: ShoppingBag },
    { href: "/inventory", label: "인벤토리", desc: "보유 오브젝트 관리", icon: Package },
    { href: "/schedule", label: "스케줄", desc: "에밀리의 하루 계획", icon: CalendarDays },
  ];

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-5 text-primary" />
              {emily.name}
              <Badge variant="outline">{emily.mbti}</Badge>
              <Badge variant="secondary">Lv.{emily.level}</Badge>
            </CardTitle>
            <CardDescription>견습 용사 · 감성 수치 {emily.sensitivity.toFixed(2)}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {emilyStats.map(({ icon: Icon, label, value, max }) => (
              <div key={label} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-3">
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Icon className="size-4" />
                  {label}
                </span>
                <Progress value={(value / max) * 100} />
                <span className="text-right text-sm tabular-nums">{value}</span>
              </div>
            ))}
            {emily.energy <= 20 && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                에너지가 20 이하라 에밀리가 활동을 거부합니다. 휴식이 필요해요.
              </p>
            )}
            <DashboardActions />
          </CardContent>
        </Card>

        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{user.name}</CardTitle>
              <CardDescription>
                Lv.{user.level} · 경험치 {user.experience} · 에너지 {user.energy}/100
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-3 text-sm">
              <Stat label="신뢰도" value={user.trustLevel} />
              <Stat label="이해 점수" value={user.understandingScore} />
              <Stat label="호환 지수" value={user.compatibilityIndex} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Award className="size-4" /> 알림
              </CardTitle>
            </CardHeader>
            <CardContent>
              {notes.length === 0 ? (
                <p className="text-sm text-muted-foreground">새 알림이 없습니다.</p>
              ) : (
                <ul className="grid gap-2 text-sm">
                  {notes.map((n) => (
                    <li key={n.id} className="flex items-center justify-between gap-2">
                      <span>{n.message}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {n.createdAt.slice(5, 10)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                획득 배지 {earnedBadgeIds.length}개 ·{" "}
                <Link className="underline" href="/badges">
                  전체 보기
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {shortcuts.map(({ href, label, desc, icon: Icon }) => (
          <Link key={href} href={href}>
            <Card className="h-full transition-colors hover:border-primary/50 hover:bg-accent/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Icon className="size-4 text-primary" /> {label}
                </CardTitle>
                <CardDescription>{desc}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BedDouble className="size-4" /> 최근 활동
          </CardTitle>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">아직 활동 기록이 없습니다.</p>
          ) : (
            <ul className="grid gap-1.5 text-sm">
              {logs.map((log) => (
                <li key={log.id} className="flex items-center justify-between gap-2">
                  <span>
                    <span className="text-muted-foreground">[{ACTION_LABELS[log.actionType] ?? log.actionType}]</span>
                    {" "}
                    {formatLogDetail(log.actionType, parseLogDetails(log.details))}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {log.createdAt.slice(0, 16).replace("T", " ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border p-3 text-center">
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
