# 주간 계획 초기화 버튼

> 상태: Doing | 작성일: 2026-07-22

## 1. 목표 (Goal)

주간 계획 테이블 상단에 3개의 초기화 버튼을 추가하여, 사용자가 빠르게 주간 계획을 리셋할 수 있도록 합니다.

- **주간 초기화**: 모든 슬롯(오전+오후)을 "없음"으로 초기화
- **주간 오전 초기화**: 오전(AM) 슬롯만 "없음"으로 초기화
- **주간 오후 초기화**: 오후(PM) 슬롯만 "없음"으로 초기화

## 2. 배경 (Context)

현재 주간 계획의 슬롯을 제거하려면 각 슬롯의 X 버튼을 하나씩 클릭해야 합니다. 14개 슬롯을 모두 초기화하려면 14번의 클릭이 필요합니다. 이를 해결하기 위해 일괄 초기화 버튼을 제공합니다.

## 3. 작업 대상 파일

- `src/components/schedule-planner.tsx` — UI 변경 및 상태 초기화 로직 추가
- `tests/schedule-weekly-reset.spec.ts` — Playwright 테스트 신규 생성

## 4. 변경 사항 (Changes)

### 4.1 schedule-planner.tsx

**위치**: 216-218줄 (주간 실행 버튼이 있는 영역)

**현재 코드**:
```tsx
<Button disabled={pending} onClick={runWeekly}>
  <CalendarCheck /> 주간 실행
</Button>
```

**변경 코드**:
```tsx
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

### 4.2 상태 초기화 함수 추가

```tsx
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
```

### 4.3 import 추가

```tsx
import { RotateCcw } from "lucide-react";
```

## 5. 테스트 계획

| # | 테스트 케이스 | 검증 내용 |
|---|--------------|-----------|
| 1 | 주간 초기화 버튼 클릭 시 모든 슬롯이 "없음"으로 초기화 | 7일 × 2(AM/PM) = 14개 슬롯 모두 NONE |
| 2 | 주간 오전 초기화 버튼 클릭 시 오전 슬롯만 초기화 | 7일 AM 슬롯 = NONE, PM 슬롯은 유지 |
| 3 | 주간 오후 초기화 버튼 클릭 시 오후 슬롯만 초기화 | 7일 PM 슬롯 = NONE, AM 슬롯은 유지 |
| 4 | 초기화 후 토스트 메시지 표시 | 적절한 토스트 메시지 확인 |
| 5 | 기존 기능(주간 실행, 주간계획 추가) 정상 동작 | 회귀 테스트 |

**테스트 실행 명령어**:
```bash
npx playwright test tests/schedule-weekly-reset.spec.ts
```

## 6. 확인 질문

1. **아이콘 사용**: 주간 초기화 버튼에 `RotateCcw` 아이콘을 사용할까요, 아니면 텍스트만 사용할까요?
2. **버튼 스타일**: 오전/오후 초기화 버튼은 `outline` 스타일로 할까요, 아니면 다른 스타일이 좋을까요?
3. **토스트 메시지**: 위의 토스트 메시지 텍스트가 적절한가요?

## 7. 리스크 및 제약

- **리스크**: 없음 (순수 UI 추가 기능)
- **제약**: 없음
