"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarPlus, Check, Copy, FileJson, Play, RotateCcw, X } from "lucide-react";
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
import { executeActivity, updateGameProgress } from "@/app/actions";

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];

interface SlotState {
  activityId: string;
  executed: boolean;
}

type Weekly = Record<string, { am: SlotState | null; pm: SlotState | null }>;

const emptyWeekly = (): Weekly => Object.fromEntries(DAYS.map((d) => [d, { am: null, pm: null }]));

/** DB에 저장된 weekly_plan JSON 파싱. null/비 JSON/형식 불일치면 null 반환(빈 계획 폴백). */
const parseWeeklyPlan = (raw: string | null): Weekly | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null) return null;
    for (const day of DAYS) {
      const slot = (parsed as Record<string, unknown>)[day];
      if (typeof slot !== "object" || slot === null) return null;
      const entry = slot as Record<string, unknown>;
      if (!("am" in entry) || !("pm" in entry)) return null;
    }
    return parsed as Weekly;
  } catch {
    return null;
  }
};

// Module-level persistence: survives RSC payload remounts on force-dynamic pages
let _savedWeekly: Weekly | null = null;
let _savedWeekNumber: number | null = null;

interface Props {
  activities: Activity[];
  periods: { id: string; name: string }[];
  emily: { name: string; energy: number; affection: number };
  userEnergy: number;
  initialWeekNumber: number;
  initialWeeklyPlan: string | null;
}

export function SchedulePlanner({ activities, periods, emily, userEnergy, initialWeekNumber, initialWeeklyPlan }: Props) {
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const [period, setPeriod] = useState(periods[0]?.id ?? "AM");
  const [weekly, setWeekly] = useState<Weekly>(
    _savedWeekly ?? parseWeeklyPlan(initialWeeklyPlan) ?? emptyWeekly()
  );

  // 주차 카운터 (서버 값 우선, 세션 내 모듈 변수 보조)
  const [weekNumber, setWeekNumber] = useState<number>(_savedWeekNumber ?? initialWeekNumber);

  // Persist state to module-level vars so it survives RSC remounts
  _savedWeekly = weekly;
  _savedWeekNumber = weekNumber;

  // 턴 상태(주차/주간 계획)를 user_state에 영속화. 실패해도 로컬 진행은 유지되고 다음 변경에서 재동기화된다.
  const syncProgress = async (nextWeekly: Weekly, nextWeekNumber: number) => {
    await updateGameProgress({
      weekNumber: nextWeekNumber,
      weeklyPlan: JSON.stringify(nextWeekly),
    });
  };

  // 인덱스 → 요일+시간대 변환
  const indexToSlot = (index: number) => {
    const dayIndex = Math.floor((index - 1) / 2);  // 0~6
    const period = index % 2 === 1 ? "am" : "pm";   // 홀수=AM, 짝수=PM
    return { day: DAYS[dayIndex], period };
  };

  // 현재 슬롯 인덱스 (1~14)는 주간 계획에서 파생한다:
  // "프론티어" = 아직 (채워지고 실행)되지 않은 첫 슬롯. 이렇게 하면 헤더가
  // 절대로 이미 실행된 슬롯을 가리키지 않으며, 상태가 어긋날 여지가 없다.
  const findFrontier = (w: typeof weekly): number => {
    for (let i = 1; i <= 14; i++) {
      const { day, period } = indexToSlot(i);
      const slotData = w[day][period as "am" | "pm"];
      if (!slotData || !slotData.executed) return i;
    }
    return 14; // 14개 모두 실행됨(전환 직전의 일시적 상태) — 안전 폴백
  };
  const currentSlotIndex = findFrontier(weekly);

  // 실행 가능 여부 확인 (제약조건 검증)
  const canExecute = (targetIndex: number, weeklyOverride?: typeof weekly): { allowed: boolean; reason?: string } => {
    const w = weeklyOverride ?? weekly;
    const { day, period } = indexToSlot(targetIndex);
    const slotData = w[day][period as "am" | "pm"];
    
    // 1. 이미 실행되었으면 실행 불가
    if (slotData?.executed) {
      return { allowed: false, reason: "이미 실행된 슬롯입니다." };
    }
    
    // 2. 월요일 AM은 항상 실행 가능 (슬롯이 비어있어도)
    if (targetIndex === 1) {
      return { allowed: true };
    }
    
    // 3. AM이면 이전 슬롯(전날 PM)이 실행되었는지 확인
    if (period === "am") {
      const prevIndex = targetIndex - 1;
      const { day: prevDay, period: prevPeriod } = indexToSlot(prevIndex);
      const prevSlot = w[prevDay][prevPeriod as "am" | "pm"];
      
      // 이전 슬롯(PM)이 비어있으면 실행 불가 (빈칸 = 차단)
      if (!prevSlot) {
        return { allowed: false, reason: `이전 오후(${prevDay})에 활동이 없습니다.` };
      }
      
      // 이전 슬롯(PM)이 실행되었으면 실행 가능
      if (prevSlot.executed) {
        return { allowed: true };
      }
      
      // 이전 슬롯(PM)이 실행되지 않았으면 실행 불가
      return { allowed: false, reason: `이전 오후(${prevDay})를 먼저 실행해야 합니다.` };
    }
    
    // 4. PM이면 같은 날 AM이 실행되었는지 확인
    if (period === "pm") {
      const amSlot = w[day]["am"];
      
      // AM이 비어있으면 실행 불가 (빈칸 = 차단)
      if (!amSlot) {
        return { allowed: false, reason: `${day}요일 오전에 활동이 없습니다.` };
      }
      
      // AM이 실행되었으면 실행 가능
      if (amSlot.executed) {
        return { allowed: true };
      }
      
      // AM이 실행되지 않았으면 실행 불가
      return { allowed: false, reason: `${day}요일 오전을 먼저 실행해야 합니다.` };
    }
    
    return { allowed: true };
  };

  // 14개 슬롯 모두 실행되었는지 확인 (빈 슬롯이 있으면 미완료 — 규칙 §2.2-6)
  const areAllSlotsExecuted = (weeklyOverride?: typeof weekly): boolean => {
    const w = weeklyOverride ?? weekly;
    for (let i = 1; i <= 14; i++) {
      const { day, period } = indexToSlot(i);
      const slotData = w[day][period as "am" | "pm"];
      if (!slotData || !slotData.executed) {
        return false;
      }
    }
    return true;
  };

  const available = activities.filter((a) => a.time_period.includes(period));

  const runSingle = async (activityId: string) => {
    const { day, period: currentPeriod } = indexToSlot(currentSlotIndex);
    
    // 제약조건 검증
    const { allowed, reason } = canExecute(currentSlotIndex);
    if (!allowed) {
      toast.error(reason ?? "실행할 수 없습니다.");
      return;
    }
    
    // 실행 후 예상 상태를 미리 계산한다. currentSlotIndex는 weekly에서 파생되므로
    // weekly만 갱신하면 헤더/버튼이 자동으로 다음 프론티어로 이동한다.
    // 슬롯에 이미 활동이 있어도 실행한 활동으로 덮어쓰기
    const updatedWeekly = {
      ...weekly,
      [day]: {
        ...weekly[day],
        [currentPeriod as "am" | "pm"]: { activityId, executed: true },
      },
    };
    const willCompleteWeek = areAllSlotsExecuted(updatedWeekly);

    // The RSC payload arrives during the await (before the promise resolves), so we save
    // the expected state to module vars BEFORE the await. If execution fails, we restore.
    const prevSavedWeekly = _savedWeekly;
    const prevSavedWeekNumber = _savedWeekNumber;
    if (willCompleteWeek) {
      _savedWeekly = emptyWeekly();
      _savedWeekNumber = weekNumber + 1;
    } else {
      _savedWeekly = updatedWeekly;
    }

    setPending(true);
    try {
      const result = await executeActivity(activityId, currentPeriod.toUpperCase(), `${currentSlotIndex}-${day}-${currentPeriod.toUpperCase()}`);
      if (result.ok) {
        const summary = result.applied
          ?.filter((e) => e.delta !== 0)
          .map((e) => `${e.koreanName} ${e.delta > 0 ? "+" : ""}${e.delta}`)
          .join(", ");
        toast.success(`${result.message}${summary ? ` (${summary})` : ""}`);

        if (willCompleteWeek) {
          // 14개 모두 실행 완료 → 다음 주로 전환 (빈 주간 계획으로 초기화)
          setWeekly(emptyWeekly());
          setWeekNumber((prev) => prev + 1);
          await syncProgress(emptyWeekly(), weekNumber + 1);
          toast.success(`${weekNumber + 1}주차가 시작되었습니다!`);
        } else {
          // weekly 갱신만으로 현재 슬롯(프론티어)이 다음 위치로 이동
          setWeekly(updatedWeekly);
          await syncProgress(updatedWeekly, weekNumber);
        }

        // 활동 실행 상태를 확정한 뒤 트리거된 이벤트 재생으로 이동한다.
        // 이벤트가 발동해도 활동 결과(스탯 적용/실행 기록)가 유실되지 않아야 한다.
        if (result.pendingEventId) {
          router.push("/events");
        }
      } else {
        // Restore pre-execution state in module vars
        _savedWeekly = prevSavedWeekly;
        _savedWeekNumber = prevSavedWeekNumber;
        toast.error(result.refusalDialogue ?? result.message);
      }
    } finally {
      setPending(false);
    }
  };

  const addToWeekly = async (activityId: string) => {
    const currentSlot = period.toLowerCase() as "am" | "pm";
    
    for (const day of DAYS) {
      if (weekly[day][currentSlot] === null) {
        const nextWeekly = {
          ...weekly,
          [day]: { ...weekly[day], [currentSlot]: { activityId, executed: false } },
        };
        setWeekly(nextWeekly);
        await syncProgress(nextWeekly, weekNumber);
        toast.success(`${day}요일 ${period === "AM" ? "오전" : "오후"}에 추가되었습니다.`);
        return;
      }
    }
    toast.error("더 이상 빈칸이 없습니다.");
  };

  const resetWeeklyAll = async () => {
    const nextWeekly = emptyWeekly();
    setWeekly(nextWeekly);
    await syncProgress(nextWeekly, weekNumber);
    toast.success("주간 계획이 모두 초기화되었습니다.");
  };

  const resetWeeklyAm = async () => {
    const nextWeekly = Object.fromEntries(DAYS.map((d) => [d, { ...weekly[d], am: null }]));
    setWeekly(nextWeekly);
    await syncProgress(nextWeekly, weekNumber);
    toast.success("오전 주간 계획이 초기화되었습니다.");
  };

  const resetWeeklyPm = async () => {
    const nextWeekly = Object.fromEntries(DAYS.map((d) => [d, { ...weekly[d], pm: null }]));
    setWeekly(nextWeekly);
    await syncProgress(nextWeekly, weekNumber);
    toast.success("오후 주간 계획이 초기화되었습니다.");
  };

  const runWeekly = async () => {
    // frontier 슬롯에 활동이 없으면 실행 불가
    const { day: startDay, period: startPeriod } = indexToSlot(currentSlotIndex);
    const startSlot = weekly[startDay][startPeriod as "am" | "pm"];
    if (!startSlot) {
      toast.error("현재 슬롯에 활동이 없습니다. 드롭다운으로 먼저 계획해주세요.");
      return;
    }

    setPending(true);
    try {
      let currentIndex = currentSlotIndex;
      let executedCount = 0;
      // 로컬 복사본으로 루프 내 상태 추적 (setWeekly는 비동기)
      let localWeekly = { ...weekly };

      while (currentIndex <= 14) {
        const { day, period: p } = indexToSlot(currentIndex);
        const slot = localWeekly[day][p as "am" | "pm"];

        // 빈칸 또는 이미 실행됨 → 중단
        if (!slot || slot.executed) break;

        // 제약조건 검증 (로컬 복사본 전달)
        const { allowed, reason } = canExecute(currentIndex, localWeekly);
        if (!allowed) {
          if (executedCount > 0) {
            toast.info(`${executedCount}개 슬롯이 실행되었습니다. ${reason}`);
          } else {
            toast.error(reason ?? "실행할 수 없습니다.");
          }
          break;
        }

        // 서버 실행
        const result = await executeActivity(slot.activityId, p.toUpperCase(), `${currentIndex}-${day}-${p.toUpperCase()}`);
        if (!result.ok) {
          toast.error(result.refusalDialogue ?? result.message);
          break;
        }

        if (result.pendingEventId) {
          // 이벤트를 발동시킨 슬롯도 실행된 것으로 기록한 뒤 재생으로 이동한다.
          localWeekly = {
            ...localWeekly,
            [day]: { ...localWeekly[day], [p]: { ...slot, executed: true } },
          };
          setWeekly(localWeekly);
          await syncProgress(localWeekly, weekNumber);
          toast.info("이벤트가 발생했습니다.");
          router.push("/events");
          return;
        }

        // 로컬 복사본 업데이트 + React 상태 업데이트
        localWeekly = {
          ...localWeekly,
          [day]: { ...localWeekly[day], [p]: { ...slot, executed: true } },
        };
        setWeekly(localWeekly);

        executedCount++;
        currentIndex++;
      }

      if (executedCount > 0) {
        const msg = executedCount > 1 ? `${executedCount}개 슬롯이` : "1개 슬롯이";
        toast.success(`${msg} 실행되었습니다.`);
        await syncProgress(localWeekly, weekNumber);
      }
    } finally {
      setPending(false);
    }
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
                {weekNumber}주차 - {currentSlotIndex}일차 ({indexToSlot(currentSlotIndex).day}요일 {indexToSlot(currentSlotIndex).period === "am" ? "오전" : "오후"})
                · 진행률: {Math.round((currentSlotIndex / 14) * 100)}%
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

              // 실행 버튼: 현재 탭이 frontier 시간대와 일치且 제약 조건 통과 시 활성화
              const { day: currentDay, period: frontierPeriod } = indexToSlot(currentSlotIndex);
              const { allowed: canRun } = canExecute(currentSlotIndex);
              const isMatchPeriod = period.toLowerCase() === frontierPeriod;
              const isExecutable = canRun && isMatchPeriod;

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
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        data-testid={`add-${activity.id}`}
                        onClick={() => addToWeekly(activity.id)}
                      >
                        <CalendarPlus /> 주간계획 추가
                      </Button>
                      <Button
                        size="sm"
                        disabled={pending || !isExecutable}
                        data-testid={`run-${activity.id}`}
                        onClick={() => runSingle(activity.id)}
                      >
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
              <CardDescription>
                요일별 오전/오후 활동을 구성합니다. 드롭다운으로 계획 후 &quot;주간 실행&quot; 버튼으로 일괄 실행하거나, 스케줄 카드에서 개별 실행할 수 있습니다.
              </CardDescription>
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
                      const slotData = weekly[day][slot];
                      const isExecuted = slotData?.executed ?? false;
                      const options = activities.filter((a) =>
                        a.time_period.includes(periodId)
                      );
                      return (
                        <td key={slot} className="w-[45%] py-2 pr-3">
                          <div
                            data-testid={`plan-${DAYS.indexOf(day)}-${slot}`}
                            data-executed={isExecuted}
                            className={cn(
                              "flex items-center gap-1",
                              isExecuted && "opacity-50 bg-muted"  // 실행 완료 = 비활성화(옅은 회색)
                            )}
                          >
                            {slotData ? (
                              <>
                                <span className={cn(isExecuted && "line-through")}>
                                  {options.find(a => a.id === slotData.activityId)?.name ?? "알 수 없음"}
                                </span>
                                {isExecuted && <Check className="h-4 w-4 text-green-500" />}
                                {!isExecuted && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 shrink-0"
                                    onClick={async () => {
                                      const nextWeekly = {
                                        ...weekly,
                                        [day]: { ...weekly[day], [slot]: null },
                                      };
                                      setWeekly(nextWeekly);
                                      await syncProgress(nextWeekly, weekNumber);
                                      toast.success(`${day}요일 ${periodId === "AM" ? "오전" : "오후"} 활동이 제거되었습니다.`);
                                    }}
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                )}
                              </>
                            ) : (
                              <Select
                                value=""
                                onValueChange={async (value) => {
                                  const nextWeekly = {
                                    ...weekly,
                                    [day]: { ...weekly[day], [slot]: { activityId: value, executed: false } },
                                  };
                                  setWeekly(nextWeekly);
                                  await syncProgress(nextWeekly, weekNumber);
                                }}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="없음" />
                                </SelectTrigger>
                                <SelectContent>
                                  {options.map((a) => (
                                    <SelectItem key={a.id} value={a.id}>
                                      {a.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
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

        </CardContent>
      </Card>
    </div>
  );
}
