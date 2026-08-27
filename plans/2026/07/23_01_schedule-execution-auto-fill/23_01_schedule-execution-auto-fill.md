# 계획서 — 스케줄 실행 시 주간 계획 자동 반영 + 주간 실행 버튼 복원

> 상태: In Progress | 작성일: 2026-07-23
> 작업 유형: B (기존 기능 수정)
> 선행: 22_03_schedule-execution-rules

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-23 | 최초 작성 | 실행 시 주간 계획 자동 반영 + 덮어쓰기 허용 |
| 2026-07-23 | 4.4 추가 | "주간 실행" 버튼 복원 (일괄 실행 지원) |

## 1. 배경 및 목적

기존 스케줄 시스템은 **계획 먼저 → 실행** 방식이었다. 즉, 주간 계획에 활동을 미리 넣어야만 실행 버튼이 활성화되었다.

사용자 요구에 따라 **실행 → 계획 자동 반영** 방식으로 변경한다:

- 현재 시간대(AM/PM) 카드의 실행 버튼이 계획과 무관하게 활성화
- 실행하면 주간 계획 슬롯에 자동 반영 + 실행 처리
- 이미 계획된 슬롯이 있어도 실행한 활동으로 덮어쓰기 허용
- 실행 후 해당 시간대 카드는 비활성화, 다음 시간대 카드만 활성화

## 2. 요구사항

| # | 요구사항 | 상세 |
|---|----------|------|
| 1 | **실행 버튼 자동 활성화** | 현재 탭(AM/PM)이 frontier 시간대와 일치하면 모든 카드 실행 버튼 활성화 |
| 2 | **실행 시 자동 반영** | 실행하면 frontier 슬롯에 활동 자동 기록 + executed: true |
| 3 | **덮어쓰기 허용** | 슬롯에 이미 활동이 있어도 실행한 활동으로 덮어쓰기 |
| 4 | **시간대 순차 실행** | 오전 실행 후 → 오후 카드만 활성화 |
| 5 | **빈칸 차단 유지** | 이전 슬롯이 비어있으면 다음 슬롯 실행 불가 (기존 규칙 유지) |
| 6 | **계획 편집 유지** | 드롭다운/주간계획 추가 버튼 그대로 유지 |
| 7 | **주간 실행 버튼** | 주간 계획 테이블 상단에 "주간 실행" 버튼 복원, frontier부터 순서대로 일괄 실행 |

## 3. 현재 시스템 분석

**변경 대상 파일**: `src/components/schedule-planner.tsx`

### 3.1 현재 동작 (변경 전)

```
1. 사용자가 "주간계획 추가" 또는 드롭다운으로 슬롯에 활동 배치
2. frontier 슬롯의 활동과 일치하는 카드의 실행 버튼만 활성화
3. 실행 시 해당 슬롯의 executed 플래그만 변경
```

### 3.2 문제점

- 실행 버튼이 활성화되려면 반드시 계획 먼저 필요
- "오늘 뭐 할까?" 하고 실행하려면 2단계 거쳐야 함
- 이미 계획한 활동과 다른 활동을 실행하고 싶을 때 불편

## 4. 구현 상세

### 4.1 `canExecute()` 수정

**변경 파일**: `src/components/schedule-planner.tsx` (라인 82-154)

```typescript
// 변경 전
const canExecute = (targetIndex: number, weeklyOverride?: typeof weekly): { allowed: boolean; reason?: string } => {
  const w = weeklyOverride ?? weekly;
  const { day, period } = indexToSlot(targetIndex);
  const slotData = w[day][period as "am" | "pm"];

  // 1. 슬롯에 활동이 없으면 실행 불가
  if (!slotData) {
    return { allowed: false, reason: "슬롯에 활동이 없습니다." };
  }
  // ... 나머지 규칙
};

// 변경 후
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

    if (!prevSlot) {
      return { allowed: false, reason: `이전 오후(${prevDay})에 활동이 없습니다.` };
    }
    if (prevSlot.executed) {
      return { allowed: true };
    }
    return { allowed: false, reason: `이전 오후(${prevDay})를 먼저 실행해야 합니다.` };
  }

  // 4. PM이면 같은 날 AM이 실행되었는지 확인
  if (period === "pm") {
    const amSlot = w[day]["am"];

    if (!amSlot) {
      return { allowed: false, reason: `${day}요일 오전에 활동이 없습니다.` };
    }
    if (amSlot.executed) {
      return { allowed: true };
    }
    return { allowed: false, reason: `${day}요일 오전을 먼저 실행해야 합니다.` };
  }

  return { allowed: true };
};
```

**변경 포인트**:
- `if (!slotData)` 체크 제거 → 슬롯이 비어있어도 실행 가능
- `slotData.executed` 체크만 유지

### 4.2 `runSingle()` 수정

**변경 파일**: `src/components/schedule-planner.tsx` (라인 171-239)

```typescript
// 변경 전 (라인 175-179)
const targetSlot = weekly[day][currentPeriod as "am" | "pm"];
if (!targetSlot || targetSlot.activityId !== activityId) {
  toast.error("오늘의 스케줄과 일치하지 않습니다.");
  return;
}

// 변경 후 — 체크 제거, 자동 반영
```

```typescript
// 변경 전 (라인 194)
[currentPeriod as "am" | "pm"]: { ...targetSlot, executed: true },

// 변경 후 — 덮어쓰기 허용
[currentPeriod as "am" | "pm"]: { activityId, executed: true },
```

### 4.3 실행 버튼 활성화 로직 수정

**변경 파일**: `src/components/schedule-planner.tsx` (라인 360-364)

```typescript
// 변경 전
const isTodayActivity = currentSlotData?.activityId === activity.id;
const { allowed: canRun } = canExecute(currentSlotIndex);
const isExecutable = isTodayActivity && canRun;

// 변경 후
const { day: currentDay, period: frontierPeriod } = indexToSlot(currentSlotIndex);
const { allowed: canRun } = canExecute(currentSlotIndex);
const isMatchPeriod = period.toLowerCase() === frontierPeriod;
const isExecutable = canRun && isMatchPeriod;
```

**변경 포인트**:
- `isTodayActivity` 체크 제거 → 어떤 활동이든 실행 가능
- `isMatchPeriod` 체크 추가 → 현재 탭이 frontier 시간대와 일치해야 활성화

### 4.4 `runWeekly()` 함수 추가 + UI 버튼 복원

**변경 파일**: `src/components/schedule-planner.tsx`

#### 4.4.1 `runWeekly()` 함수

frontier부터 마지막 슬롯까지 순서대로 일괄 실행:

```typescript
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

    while (currentIndex <= 14) {
      const { day, period: p } = indexToSlot(currentIndex);
      const slot = weekly[day][p as "am" | "pm"];

      // 빈칸 또는 이미 실행됨 → 중단
      if (!slot || slot.executed) break;

      // 제약조건 검증
      const { allowed, reason } = canExecute(currentIndex);
      if (!allowed) {
        if (executedCount > 0) {
          toast.info(`${executedCount}개 슬롯이 실행되었습니다. ${reason}`);
        } else {
          toast.error(reason ?? "실행할 수 없습니다.");
        }
        break;
      }

      // 서버 실행
      const result = await executeActivity(slot.activityId, p.toUpperCase());
      if (!result.ok) {
        toast.error(result.refusalDialogue ?? result.message);
        break;
      }

      // 상태 업데이트
      setWeekly(prev => ({
        ...prev,
        [day]: { ...prev[day], [p]: { ...slot, executed: true } },
      }));

      executedCount++;
      currentIndex++;
    }

    if (executedCount > 0) {
      const summary = executedCount > 1 ? `${executedCount}개 슬롯이` : "1개 슬롯이";
      toast.success(`${summary} 실행되었습니다.`);
    }
  } finally {
    setPending(false);
  }
};
```

#### 4.4.2 UI에 버튼 추가

주간 계획 카드 헤더에 "주간 실행" 버튼 복원:

```jsx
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
```

#### 4.4.3 import에 `CalendarCheck` 추가

```typescript
import { CalendarCheck, CalendarPlus, Copy, FileJson, Play, RotateCcw, X } from "lucide-react";
```

## 5. 테스트 수정

### 5.1 `tests/schedule-execution.spec.ts`

| 테스트 | 변경 내용 |
|--------|-----------|
| 라인 99-107: "현재 슬롯의 활동이 아닌 카드의 실행 버튼은 비활성화" | **수정** → "현재 시간대 탭이 frontier와 일치할 때만 활성화" |
| 라인 109-112: "빈 슬롯 상태: 모든 실행 버튼 비활성화" | **수정** → "빈 슬롯 상태에서도 현재 탭 카드 실행 버튼 활성화" |
| 라인 46-58: "월 AM 실행 시 주간 계획의 월 오전이 비활성화" | **수정** → plan 없이 바로 실행 |
| 라인 84-97: "빈칸 PM → 다음 날 AM 차단" | **유지** |
| 라인 114-125: "14개 슬롯 모두 실행 시 자동 전환" | **수정** → plan 없이 바로 실행 |
| **신규** | "주간 실행 버튼이 표시된다" |
| **신규** | "주간 실행: 드롭다운으로 계획 후 일괄 실행" |
| **신규** | "주간 실행: 빈 슬롯에서 에러 메시지" |

### 5.2 `tests/schedule-weekly-add.spec.ts`

| 테스트 | 변경 내용 |
|--------|-----------|
| 라인 73-81: "기존 실행 버튼은 정상 동작한다" | **유지** → 계획 추가 후 실행 여전히 동작 |

## 6. 시나리오 정리

| 시나리오 | 동작 |
|----------|------|
| 월 AM 빈칸 + "청소" 실행 | 슬롯 = {청소, executed: true}, frontier → 월 PM, **오전 카드 비활성화** |
| 월 AM에 "세탁" 계획 + "청소" 실행 | 슬롯 = {청소, executed: true} (덮어쓰기), frontier → 월 PM |
| 월 AM 실행 후 "산책" 실행 | **불가** — 오전 카드 실행 버튼 비활성화 |
| 월 PM 빈칸 + 화 AM "운동" 계획 | 화 AM 실행 불가 (월 PM 빈칸 = 차단) |
| 월~수 실행 + 목~일 드롭다운 계획 | 드롭다운으로 계획 → 순서대로 실행 |
| **주간 실행: 월~일 드롭다운 계획 + 버튼 클릭** | **frontier부터 순서대로 일괄 실행** |
| **주간 실행: 빈 슬롯에서 버튼 클릭** | **에러: "현재 슬롯에 활동이 없습니다"** |

## 7. 변경하지 않는 것

- `addToWeekly()` — 주간계획 추가 버튼 그대로 유지
- 주간 계획 테이블 드롭다운 — 모든 빈 슬롯에 편집 가능
- `findFrontier()` — 변경 불필요
- `areAllSlotsExecuted()` — 변경 불필요
- 초기화 버튼들 — 변경 불필요

## 8. 영향도 분석

| 파일 | 변경 유형 | 영향 범위 |
|------|-----------|-----------|
| `src/components/schedule-planner.tsx` | 수정 | 실행 로직 + UI 활성화 로직 + runWeekly 추가 |
| `tests/schedule-execution.spec.ts` | 수정 | 실행 규칙 테스트 + 주간 실행 테스트 추가 |
| `clinerules/core/15.schedule-rules.md` | 수정 | 스케줄 규칙 문서 |

## 9. 테스트/검증 계획

```bash
npx playwright test tests/schedule-execution.spec.ts --reporter=list
npx playwright test tests/schedule-weekly-add.spec.ts --reporter=list
npx playwright test tests/schedule-weekly-remove.spec.ts --reporter=list
npx playwright test tests/schedule-weekly-reset.spec.ts --reporter=list
```

## 10. 리스크 및 제약

- **리스크**: 기존 테스트 다수 수정 필요
- **제약**: 실행 버튼 활성화 로직 변경으로 인한 UI 동작 변화
- **해결 방안**: 기존 함수를 최소한으로 변경, 테스트 먼저 수정 후 검증
