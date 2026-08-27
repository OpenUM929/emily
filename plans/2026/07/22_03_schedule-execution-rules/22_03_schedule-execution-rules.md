# 계획서 — 스케줄 실행 규칙 구현

> 상태: Todo | 작성일: 2026-07-22
> 작업 유형: B
> 선행: 22_01_schedule-weekly-add, 22_02_schedule-weekly-remove

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-22 | 최초 작성 | - |
| 2026-07-22 | 요구사항 원자화 / 실행 로그 | 지침 15.schedule-rules 위반 사항 수정 완료 (오늘의 실행 뷰 도입, 실행 버튼을 스케줄 섹션으로 이동, 주간 일괄 실행 제거) |

## 요구사항 원자화

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 스케줄 섹션은 오늘 날짜의 활동만 표시하는가? | Y | Y — `today-view`가 `currentSlotIndex`의 요일 AM/PM만 렌더 (schedule-planner.tsx) |
| 1.2 | 주간 계획에 실행된 활동은 ✓ 아이콘 + 비활성화 + 옅은 회색으로 표시되는가? | Y | Y — 주간 테이블 슬롯 `isExecuted` 시 `opacity-50 bg-muted` + `Check` + `line-through` |
| 1.3 | 현재 날짜는 자동으로 추적되는가? (수동 선택 없음) | Y | Y — `currentSlotIndex`로 자동 추적, 수동 요일 선택 UI 없음 |
| 1.4 | 오늘 AM+PM 완료 시 자동으로 다음 날로 전환되는가? | Y | Y — `moveToNextSlot` → `findNextExecutableSlot` |
| 1.5 | 스케줄에서 "주간계획 추가"가 가능한가? | Y | Y — 활동 카드 `add-<id>` 버튼 유지 |
| 1.6 | 실행된 활동의 실행 버튼은 비활성화되는가? | Y | Y — `run-<slot>` 버튼 `disabled={... isExecuted ...}`, [실행완료] 표시 |
| 1.7 | currentSlotIndex 변수로 1~14일차를 추적하는가? | Y | Y — state 유지, 카드 설명에 "N일차" 노출 |
| 1.8 | 14일차 완료 시 자동으로 다음 주로 전환되는가? | Y | Y — `areAllSlotsExecuted`(빈칸 포함 검사) 후 주차++·초기화 |

## 1. 배경 및 목적

현재 스케줄 시스템은 주간 계획 테이블에 7일 전체를 표시하는 방식입니다. 그러나 사용자 요구에 따라:

1. **스케줄 = 오늘의 실행 뷰**: 오늘 날짜의 활동만 표시
2. **주간 계획 = 상태 표시**: 실행된 활동은 ✓ + 비활성화 + 옅은 회색
3. **자동 날짜 추적**: 현재 날짜는 자동으로 추적 (수동 선택 없음)
4. **자동 전환**: 오늘 AM+PM 완료 시 자동으로 다음 날로 전환
5. **핵심 변수**: `currentSlotIndex`로 1~14일차 추적

## 2. 요구사항

1. 스케줄 섹션은 오늘 날짜의 활동만 표시
2. 주간 계획에 실행된 활동은 ✓ 아이콘 + 비활성화 + 옅은 회색
3. 현재 날짜는 자동 추적 (수동 선택 없음)
4. 오늘 AM+PM 완료 시 자동으로 다음 날로 전환
5. 스케줄에서 "주간계획 추가" 가능
6. 실행된 활동의 실행 버튼 비활성화
7. `currentSlotIndex` 변수로 1~14일차 추적
8. 14일차 완료 시 자동으로 다음 주로 전환

## 3. 현재 시스템 분석

**관련 파일/함수**:
- `src/components/schedule-planner.tsx` - 스케줄 플래너 메인 컴포넌트
  - `runSingle(activityId: string)` (49행): 단일 활동 실행
  - `runWeekly()` (79행): 주간 계획 일괄 실행
  - `weekly` state (42행): 주간 계획 데이터
  - `addToWeekly(activityId)` (63행): 주간 계획에 활동 추가
  - `DAYS` 상수 (29행): `["월", "화", "수", "목", "금", "토", "일"]`
  - `NONE` 상수 (30행): `"__none__"` - 빈칸 표시용

- `src/app/actions.ts` - 서버 액션
  - `executeActivity(activityId, timePeriod)` (280행): 단일 활동 실행

## 4. 구현 상세

### 4.1 변경 규모 판단
**큼** - 전체 UI 아키텍처 변경

### 4.2 데이터 구조 변경

**변경 파일**: `src/components/schedule-planner.tsx`

```typescript
// 변경 전
const [weekly, setWeekly] = useState<Record<string, { am: string; pm: string }>>(
  Object.fromEntries(DAYS.map((d) => [d, { am: NONE, pm: NONE }]))
);

// 변경 후
interface SlotState {
  activityId: string;
  executed: boolean;
}

const [weekly, setWeekly] = useState<Record<string, { am: SlotState | null; pm: SlotState | null }>>(
  Object.fromEntries(DAYS.map((d) => [d, { am: null, pm: null }]))
);

// 핵심 변수: 현재 슬롯 인덱스 (1~14)
const [currentSlotIndex, setCurrentSlotIndex] = useState<number>(1);

// 주차 카운터
const [weekNumber, setWeekNumber] = useState<number>(1);
```

### 4.3 변환 함수 추가

**변경 파일**: `src/components/schedule-planner.tsx`

```typescript
// 인덱스 → 요일+시간대 변환
const indexToSlot = (index: number) => {
  const dayIndex = Math.floor((index - 1) / 2);  // 0~6
  const period = index % 2 === 1 ? "am" : "pm";   // 홀수=AM, 짝수=PM
  return { day: DAYS[dayIndex], period };
};

// 요일+시간대 → 인덱스 변환
const slotToIndex = (day: string, period: string) => {
  const dayIndex = DAYS.indexOf(day);  // 0~6
  const periodOffset = period === "am" ? 0 : 1;
  return dayIndex * 2 + periodOffset + 1;
};
```

### 4.4 핵심 함수 추가/수정

**변경 파일**: `src/components/schedule-planner.tsx`

```typescript
// 다음 슬롯으로 이동
const moveToNextSlot = () => {
  if (currentSlotIndex >= 14) {
    // 1주 완료 → 다음 주로 전환
    setCurrentSlotIndex(1);
    setWeekNumber((prev) => prev + 1);
    resetWeeklyAll();
    toast.success(`${weekNumber + 1}주차가 시작되었습니다!`);
  } else {
    setCurrentSlotIndex((prev) => prev + 1);
  }
};

// 단일 활동 실행 (수정)
const runSingle = (activityId: string) => {
  const { day, period } = indexToSlot(currentSlotIndex);
  
  // 오늘의 슬롯과 일치하는지 확인
  const targetSlot = weekly[day][period];
  if (!targetSlot || targetSlot.activityId !== activityId) {
    toast.error("오늘의 스케줄과 일치하지 않습니다.");
    return;
  }
  
  // 이미 실행되었는지 확인
  if (targetSlot.executed) {
    toast.error("이미 실행된 스케줄입니다.");
    return;
  }
  
  startTransition(async () => {
    const result = await executeActivity(activityId, period.toUpperCase());
    if (result.ok) {
      // 실행 상태 업데이트
      setWeekly((prev) => ({
        ...prev,
        [day]: {
          ...prev[day],
          [period]: { ...targetSlot, executed: true },
        },
      }));
      
      // 다음 슬롯으로 이동
      moveToNextSlot();
      
      const summary = result.applied
        ?.filter((e) => e.delta !== 0)
        .map((e) => `${e.koreanName} ${e.delta > 0 ? "+" : ""}${e.delta}`)
        .join(", ");
      toast.success(`${result.message}${summary ? ` (${summary})` : ""}`);
    } else {
      toast.error(result.refusalDialogue ?? result.message);
    }
  });
};
```

### 4.5 UI 변경

**변경 파일**: `src/components/schedule-planner.tsx`

#### 4.5.1 스케줄 섹션 (오늘의 실행 뷰)

```
┌─────────────────────────────────────────┐
│ {weekNumber}주차 - {currentSlotIndex}일차 ({day} {period})│
│ 진행률: {Math.round((currentSlotIndex / 14) * 100)}%      │
├─────────────────────────────────────────┤
│ 오늘: {day}요일                          │
│                                         │
│ [오전]                                   │
│ 활동: {amActivity}                      │
│ 버튼: [실행] → 실행后 [실행완료] (비활성화)│
│                                         │
│ [오후]                                   │
│ 활동: {pmActivity}                      │
│ 버튼: [실행] → 대기                      │
│                                         │
│ [주간계획 추가] 버튼                      │
└─────────────────────────────────────────┘
```

#### 4.5.2 주간 계획 테이블 (상태 표시)

| 요일 | 오전 (AM) | 오후 (PM) |
|------|-----------|-----------|
| 월 | 산책 ✓ | 독서 |
| 화 | 요가 | 운동 |
| 수 | 독서 | - |

**실행된 활동 스타일**:
- ✓ 아이콘 표시
- 비활성화 (opacity-50)
- 옅은 회색 배경

### 4.6 슬롯 렌더링 변경

**변경 파일**: `src/components/schedule-planner.tsx`

```typescript
// 슬롯 렌더링 (262행 부근)
{DAYS.map((day) => (
  <tr key={day} className={cn(
    "border-t",
    isToday(day) && "bg-muted/50"  // 오늘 날짜 강조
  )}>
    <td className="py-2 font-medium">{day}</td>
    {(["am", "pm"] as const).map((slot) => {
      const slotData = weekly[day][slot];
      const isExecuted = slotData?.executed ?? false;
      const isTodaySlot = isToday(day) && isCurrentPeriod(slot);
      
      return (
        <td key={slot} className="w-[45%] py-2 pr-3">
          <div className={cn(
            "flex items-center gap-1",
            isExecuted && "opacity-50 bg-muted"  // 실행 완료 시 옅은 회색
          )}>
            {slotData ? (
              <>
                <span className={cn(isExecuted && "line-through")}>
                  {getActivityName(slotData.activityId)}
                </span>
                {isExecuted && <Check className="h-4 w-4 text-green-500" />}
                {!isExecuted && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() => removeActivity(day, slot)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </>
            ) : (
              <span className="text-muted-foreground">없음</span>
            )}
          </div>
        </td>
      );
    })}
  </tr>
))}
```

## 5. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | `SlotState` 인터페이스 정의 | - |
| 2 | `currentSlotIndex`, `weekNumber` state 생성 | 1 |
| 3 | `indexToSlot`, `slotToIndex` 변환 함수 추가 | 1 |
| 4 | `moveToNextSlot` 함수 구현 | 2, 3 |
| 5 | `runSingle` 함수에 실행 상태 업데이트 로직 추가 | 3, 4 |
| 6 | 스케줄 섹션 UI 구현 (오늘의 활동만 표시) | 2, 5 |
| 7 | 주간 계획 테이블에 실행 상태 표시 로직 추가 | 5 |
| 8 | 자동 전환 로직 구현 | 4, 5 |
| 9 | Playwright 테스트 작성 | 6, 7, 8 |
| 10 | 테스트 실행 및 검증 | 9 |

## 6. 영향도 분석

| 파일 | 변경 유형 | 영향 범위 |
|------|-----------|-----------|
| `src/components/schedule-planner.tsx` | 수정 | 전체 스케줄 UI 및 로직 |
| `tests/schedule-execution.spec.ts` | 신규 | Playwright 테스트 |

## 7. 테스트/검증 계획

| 시나리오 | 기대 결과 | 검증 방법 |
|----------|-----------|-----------|
| 초기 상태: 스케줄에 월요일 AM/PM 표시 | 오늘: 월요일, 오전: 산책, 오후: 독서 | Playwright |
| 월요일 AM 실행 | ✓ 아이콘, 비활성화, 옅은 회색 | Playwright |
| 월요일 PM 실행 | 자동으로 화요일로 전환 | Playwright |
| 주간 계획 테이블에 실행 상태 표시 | 실행된 활동은 ✓ + 비활성화 | Playwright |
| "주간계획 추가" 버튼 동작 | 주간 계획에 활동 추가 | Playwright |
| 14일차 완료 시 전환 | 자동으로 다음 주로 전환 | Playwright |

**Playwright 실행 명령어**:
```bash
npx playwright test tests/schedule-execution.spec.ts
```

## 8. 리스크 및 제약

- **리스크**: 기존 데이터 구조와의 호환성 문제
- **제약**: 전체 UI 아키텍처 변경으로 인한 작업량 증가
- **해결 방안**: 기존 함수를 유지하면서 새로운 로직을 추가하는 방식으로 구현

## 9. 실행 로그(수행일·작업자)

**수행일**: 2026-07-22
**작업자**: opencode

**수행 명령어**:
1. `npx playwright test tests/schedule-execution.spec.ts --reporter=list` — 테스트 실행

**변경 파일**:
- `src/components/schedule-planner.tsx` — 실행 상태 관리 로직 추가
- `tests/schedule-execution.spec.ts` — Playwright 테스트 파일 신규 생성
- `plans/2026/07/22_03_schedule-execution-rules/22_03_schedule-execution-rules.md` — 계획서
- `plans/2026/07/_index.md` — 월별 인덱스
- `plans/2026/_index.md` — 연도별 인덱스

**테스트 결과**:
- 테스트 명령어: `npx playwright test tests/schedule-execution.spec.ts --reporter=list`
