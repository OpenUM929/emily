"use client";

import { useState, useTransition } from "react";
import { CalendarCheck, CalendarPlus, Copy, FileJson, Play, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { Activity } from "@/lib/metadata";
import { executeActivity, executeWeekly, type WeeklyResult } from "@/app/actions";

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const NONE = "__none__";

interface Props {
  activities: Activity[];
  periods: { id: string; name: string }[];
  emily: { name: string; energy: number; affection: number };
  userEnergy: number;
}

export function SchedulePlanner({ activities, periods, emily, userEnergy }: Props) {
  const [pending, startTransition] = useTransition();
  const [period, setPeriod] = useState(periods[0]?.id ?? "AM");
  const [weekly, setWeekly] = useState<Record<string, { am: string; pm: string }>>(
    Object.fromEntries(DAYS.map((d) => [d, { am: NONE, pm: NONE }]))
  );
  const [weeklyResults, setWeeklyResults] = useState<WeeklyResult[]>([]);

  const available = activities.filter((a) => a.time_period.includes(period));

  const runSingle = (activityId: string) =>
    startTransition(async () => {
      const result = await executeActivity(activityId, period);
      if (result.ok) {
        const summary = result.applied
          ?.filter((e) => e.delta !== 0)
          .map((e) => `${e.koreanName} ${e.delta > 0 ? "+" : ""}${e.delta}`)
          .join(", ");
        toast.success(`${result.message}${summary ? ` (${summary})` : ""}`);
      } else {
        toast.error(result.refusalDialogue ?? result.message);
      }
    });

  const addToWeekly = (activityId: string) => {
    const currentSlot = period.toLowerCase() as "am" | "pm";
    
    for (const day of DAYS) {
      if (weekly[day][currentSlot] === NONE) {
        setWeekly((prev) => ({
          ...prev,
          [day]: { ...prev[day], [currentSlot]: activityId },
        }));
        toast.success(`${day}요일 ${period === "AM" ? "오전" : "오후"}에 추가되었습니다.`);
        return;
      }
    }
    toast.error("더 이상 빈칸이 없습니다.");
  };

  const runWeekly = () => {
    const entries = DAYS.map((day) => ({
      day,
      am: weekly[day].am === NONE ? undefined : weekly[day].am,
      pm: weekly[day].pm === NONE ? undefined : weekly[day].pm,
    })).filter((e) => e.am || e.pm);
    if (entries.length === 0) return toast.error("주간 계획이 비어 있습니다.");
    startTransition(async () => {
      const results = await executeWeekly(entries);
      setWeeklyResults(results);
      const ok = results.filter((r) => r.result.ok).length;
      toast.info(`주간 스케줄 실행 완료: 성공 ${ok} / 전체 ${results.length}`);
    });
  };

  const resetWeeklyAll = () => {
    setWeekly(Object.fromEntries(DAYS.map((d) => [d, { am: NONE, pm: NONE }])));
    toast.success("주간 계획이 모두 초기화되었습니다.");
  };

  const resetWeeklyAm = () => {
    setWeekly((prev) =>
      Object.fromEntries(DAYS.map((d) => [d, { ...prev[d], am: NONE }]))
    );
    toast.success("오전 주간 계획이 초기화되었습니다.");
  };

  const resetWeeklyPm = () => {
    setWeekly((prev) =>
      Object.fromEntries(DAYS.map((d) => [d, { ...prev[d], pm: NONE }]))
    );
    toast.success("오후 주간 계획이 초기화되었습니다.");
  };

  const llmPayload = JSON.stringify(
    {
      request_type: "schedule_recommendation",
      emily: { name: emily.name, energy: emily.energy, affection: emily.affection },
      user: { energy: userEnergy },
      available_activities: activities.map((a) => ({
        id: a.id,
        name: a.name,
        time_period: a.time_period,
        energy_cost: a.energy_cost,
        effects: Object.fromEntries(
          Object.entries(a.effects).map(([k, v]) => [k, v.value])
        ),
      })),
      expected_response: {
        response_type: "weekly_schedule",
        weekly_plan: "[{day, am_activity_id, pm_activity_id}]",
        emily_dialogue: "string",
      },
    },
    null,
    2
  );

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>스케줄</CardTitle>
              <CardDescription>
                에밀리 에너지 {emily.energy}/100 · 유저 에너지 {userEnergy}/100
                {emily.energy <= 20 && " — 에너지가 20 이하면 에밀리가 활동을 거부합니다"}
              </CardDescription>
            </div>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  <FileJson /> LLM 컨텍스트
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>LLM 프롬프트 페이로드</DialogTitle>
                  <DialogDescription>
                    외부 LLM에 스케줄 추천을 요청할 때 사용하는 컨텍스트입니다.
                  </DialogDescription>
                </DialogHeader>
                <pre className="max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs">
                  {llmPayload}
                </pre>
                <Button
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(llmPayload);
                    toast.success("클립보드에 복사했습니다.");
                  }}
                >
                  <Copy /> 복사
                </Button>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Tabs value={period} onValueChange={setPeriod}>
            <TabsList>
              {periods.map((p) => (
                <TabsTrigger key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {available.map((activity) => {
              const blocked =
                emily.energy < activity.energy_cost.emily ||
                userEnergy < activity.energy_cost.user;
              return (
                <Card key={activity.id} className={cn(blocked && "opacity-60")}>
                  <CardContent className="grid gap-2 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{activity.name}</span>
                      <Badge variant="outline">
                        ⚡ 유저 {activity.energy_cost.user} · 에밀리 {activity.energy_cost.emily}
                      </Badge>
                    </div>
                    <p className="min-h-10 text-sm text-muted-foreground">
                      {activity.description}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      효과:{" "}
                      {Object.entries(activity.effects)
                        .map(([k, v]) => `${k} ${v.value > 0 ? "+" : ""}${v.value}`)
                        .join(", ")}
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={pending} onClick={() => addToWeekly(activity.id)}>
                        <CalendarPlus /> 주간계획 추가
                      </Button>
                      <Button size="sm" disabled={pending} onClick={() => runSingle(activity.id)}>
                        <Play /> 실행
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">주간 계획</CardTitle>
              <CardDescription>요일별 오전/오후 활동을 고른 뒤 일괄 실행합니다.</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button disabled={pending} onClick={runWeekly}>
                <CalendarCheck /> 주간 실행
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={resetWeeklyAll}>
                <RotateCcw /> 주간 초기화
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={resetWeeklyAm}>
                오전 초기화
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={resetWeeklyPm}>
                오후 초기화
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="w-14 pb-2">요일</th>
                  <th className="w-[45%] pb-2">오전 (AM)</th>
                  <th className="w-[45%] pb-2">오후 (PM)</th>
                </tr>
              </thead>
              <tbody>
                {DAYS.map((day) => (
                  <tr key={day} className="border-t">
                    <td className="py-2 font-medium">{day}</td>
                    {(["am", "pm"] as const).map((slot) => {
                      const periodId = slot.toUpperCase();
                      const options = activities.filter((a) =>
                        a.time_period.includes(periodId)
                      );
                      return (
                        <td key={slot} className="w-[45%] py-2 pr-3">
                          <div className="flex items-center gap-1">
                            <Select
                              value={weekly[day][slot]}
                              onValueChange={(value) =>
                                setWeekly((prev) => ({
                                  ...prev,
                                  [day]: { ...prev[day], [slot]: value },
                                }))
                              }
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NONE}>없음</SelectItem>
                                {options.map((a) => (
                                  <SelectItem key={a.id} value={a.id}>
                                    {a.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {weekly[day][slot] !== NONE && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 shrink-0"
                                onClick={() => {
                                  setWeekly((prev) => ({
                                    ...prev,
                                    [day]: { ...prev[day], [slot]: NONE },
                                  }));
                                  toast.success(`${day}요일 ${periodId === "AM" ? "오전" : "오후"} 활동이 제거되었습니다.`);
                                }}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {weeklyResults.length > 0 && (
            <div className="grid gap-1.5 rounded-md border p-3 text-sm">
              {weeklyResults.map((r, i) => (
                <p key={i} className={cn(!r.result.ok && "text-destructive")}>
                  {r.day} {r.period}: {r.result.message}
                </p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
