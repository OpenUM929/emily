# 계획서 — 스케줄 주간계획 자동채우기

> 상태: Done | 작성일: 2026-07-22 | 완료일: 2026-07-22
> 작업 유형: B
> 선행: 없음

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-22 | 최초 작성 | - |

## 요구사항 원자화

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 스케줄 카드에 "실행" 버튼 외에 "주간계획" 버튼이 표시되는가? | Y | Y — Playwright 테스트 "주간계획 버튼이 활동 카드에 표시된다" 통과 (tests/schedule-weekly-add.spec.ts:9) |
| 1.2 | "주간계획" 버튼을 누르면 현재 선택된 탭(AM/PM)의 주간 계획에 해당 활동이 채워지는가? | Y | Y — Playwright 테스트 "AM 탭에서 주간계획 버튼 클릭 시 월요일 AM에 활동이 추가된다" 통과 (tests/schedule-weekly-add.spec.ts:17) |
| 1.3 | 주간 계획 자동채우기는 월요일부터 순차적으로 빈칸만 채우는가? | Y | Y — addToWeekly 함수가 DAYS 배열을 순회하며 빈칸만 채움 (schedule-planner.tsx:63-77) |
| 1.4 | 이미 채워진 칸은 건너뛰고 다음 빈칸으로 이동하는가? | Y | Y — Playwright 테스트 "이미 채워진 칸은 건너뛰고 다음 빈칸에 추가된다" 통과 (tests/schedule-weekly-add.spec.ts:35) |
| 1.5 | 모든 슬롯이 채워져 있으면 사용자에게 알림이 표시되는가? | Y | Y — Playwright 테스트 "모든 슬롯이 채워져 있으면 알림이 표시된다" 통과 (tests/schedule-weekly-add.spec.ts:56) |
| 1.6 | Playwright 테스트가 자동으로 검증되는가? | Y | Y — 5개 테스트 전체 통과 (npx playwright test 결과: 5 passed) |

## 1. 배경 및 목적

현재 스케줄 화면에서는 활동 카드에 "실행" 버튼만 있어, 사용자가 주간 계획을 세우려면 하단의 주간 계획 테이블에서 수동으로 드롭다운을 선택해야 합니다. 이를 개선하여 각 활동 카드에서 "주간계획" 버튼을 통해 빠르게 주간 계획을 자동으로 채울 수 있는 기능을 추가합니다.

## 2. 요구사항

1. 스케줄 카드에 "주간계획" 버튼 추가
2. 현재 탭(AM/PM)에 해당하는 시간대의 주간 계획에 자동 채움
3. 월요일부터 순차적으로 빈칸만 채우기
4. 모든 슬롯이 채워져 있으면 알림 표시
5. Playwright를 통한 자동 검증

## 3. 현재 시스템 분석

**관련 파일/함수**:
- `src/components/schedule-planner.tsx:39-264` - SchedulePlanner 컴포넌트
  - `runSingle(activityId: string)` (49행): 단일 활동 실행
  - `weekly` state (42행): `Record<string, { am: string; pm: string }>` 형태의 주간 계획 데이터
  - `DAYS` 상수 (29행): `["월", "화", "수", "목", "금", "토", "일"]`
  - `NONE` 상수 (30행): `"__none__"` - 빈칸 표시용
  - `period` state (41행): 현재 선택된 시간대 (AM/PM)

## 4. 구현 상세

### 4.1 변경 규모 판단
**경량** - 단일 요소(버튼) 추가

### 4.2 프론트엔드 변경

**변경 파일**: `src/components/schedule-planner.tsx`

1. **import에 `CalendarPlus` 아이콘 추가** (4행)
2. **`addToWeekly` 함수 신규 생성** (runSingle 함수 아래)
3. **활동 카드에 "주간계획" 버튼 추가** (177-179행)

### 4.3 Playwright 검증

**테스트 파일**: `tests/schedule-weekly-add.spec.ts`

**검증 시나리오**:
1. 스케줄 페이지 접속
2. AM 탭에서 활동 카드의 "주간계획" 버튼 클릭
3. 주간 계획 테이블에서 월요일 AM 슬롯에 해당 활동이 채워졌는지 확인
4. 토스트 메시지 표시 확인
5. 기존 "실행" 버튼 동작 확인

## 5. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | Playwright 설치 (`@playwright/test`) | - |
| 2 | `CalendarPlus` 아이콘 import 추가 | - |
| 3 | `addToWeekly` 함수 생성 | - |
| 4 | 활동 카드 UI에 "주간계획" 버튼 추가 | 2, 3 |
| 5 | Playwright 테스트 작성 | 1, 4 |
| 6 | 테스트 실행 및 검증 | 5 |

## 6. 영향도 분석

| 파일 | 변경 유형 | 영향 범위 |
|------|-----------|-----------|
| `src/components/schedule-planner.tsx` | 수정 | 스케줄 화면 UI 및 로직 |
| `package.json` | 수정 | devDependencies에 @playwright/test 추가 |
| `tests/schedule-weekly-add.spec.ts` | 신규 | Playwright 테스트 |

## 7. 테스트/검증 계획

| 시나리오 | 기대 결과 | 검증 방법 |
|----------|-----------|-----------|
| AM 탭에서 "주간계획" 버튼 클릭 | 월요일 AM 빈칸에 해당 활동 채워짐 | Playwright |
| 빈칸 없이 모든 슬롯이 채워져 있을 때 클릭 | "더 이상 빈칸이 없습니다" 토스트 표시 | Playwright |
| 기존 "실행" 버튼 동작 | 이전과 동일하게 동작 | Playwright |

**Playwright 실행 명령어**:
```bash
npx playwright test tests/schedule-weekly-add.spec.ts
```

## 8. 리스크 및 제약

- **리스크**: 없음 (순수 UI 추가 기능)
- **제약**: 현재 탭(AM/PM)에만 해당 시간대의 활동이 채워짐

## 9. Playwright 설치 및 설정

**설치 명령어**:
```bash
npm install -D @playwright/test
npx playwright install chromium
```

**playwright.config.ts**:
```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
  },
  webServer: {
    command: 'npm run dev',
    port: 3000,
    reuseExistingServer: true,
  },
});
```

## 10. 실행 로그(수행일·작업자)

**수행일**: 2026-07-22
**작업자**: opencode

**수행 명령어**:
1. `npm install -D @playwright/test` — Playwright 설치
2. `npx playwright install chromium` — Chromium 브라우저 설치
3. `npx playwright test tests/schedule-weekly-add.spec.ts --reporter=list` — 테스트 실행

**변경 파일**:
- `src/components/schedule-planner.tsx` — 주간계획 버튼 추가
- `package.json` — devDependencies에 @playwright/test 추가
- `playwright.config.ts` — Playwright 설정 파일 신규 생성
- `tests/schedule-weekly-add.spec.ts` — Playwright 테스트 파일 신규 생성
- `plans/2026/07/22_01_schedule-weekly-add/22_01_schedule-weekly-add.md` — 계획서
- `plans/2026/07/_index.md` — 월별 인덱스
- `plans/2026/_index.md` — 연도별 인덱스

**테스트 결과**:
- 5 passed (18.4s)
- 테스트 명령어: `npx playwright test tests/schedule-weekly-add.spec.ts --reporter=list`
