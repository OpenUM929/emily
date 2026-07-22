# 계획서 — 주간계획 슬롯 제거(X) 버튼

> 상태: Done | 작성일: 2026-07-22 | 완료일: 2026-07-22
> 작업 유형: B
> 선행: 22_01_schedule-weekly-add (주간계획 자동채우기)

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-22 | 최초 작성 | - |

## 요구사항 원자화

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 주간 계획 테이블의 채워진 슬롯에 X 버튼이 표시되는가? | Y | Y — Playwright 테스트 "채워진 슬롯에 X 버튼이 표시된다" 통과 (tests/schedule-weekly-remove.spec.ts:9) |
| 1.2 | 빈칸("없음") 슬롯에는 X 버튼이 표시되지 않는가? | Y | Y — Playwright 테스트 "빈칸 슬롯에는 X 버튼이 표시되지 않는다" 통과 (tests/schedule-weekly-remove.spec.ts:20) |
| 1.3 | X 버튼 클릭 시 해당 슬롯이 "없음"으로 초기화되는가? | Y | Y — Playwright 테스트 "X 버튼 클릭 시 해당 슬롯이 '없음'으로 초기화된다" 통과 (tests/schedule-weekly-remove.spec.ts:31) |
| 1.4 | X 버튼 클릭 후 토스트 알림이 표시되는가? | Y | Y — Playwright 테스트 "X 버튼 클릭 후 토스트 메시지가 표시된다" 통과 (tests/schedule-weekly-remove.spec.ts:49) |
| 1.5 | 기존 자동채우기, 주간 실행 기능에 영향이 없는가? | Y | Y — 기존 테스트 5개 전체 통과 (tests/schedule-weekly-add.spec.ts) |
| 1.6 | Playwright 테스트가 자동으로 검증되는가? | Y | Y — 5개 테스트 전체 통과 (npx playwright test 결과: 5 passed) |

## 1. 배경 및 목적

이전 작업(22_01)에서 활동 카드의 "주간계획" 버튼을 통해 주간 계획을 자동으로 채우는 기능을 추가했습니다. 그러나 현재 주간 계획에서 활동을 제거하는 방법은 드롭다운에서 수동으로 "없음"을 선택하는 것뿐입니다. 이를 개선하여 각 슬롯에 X 버튼을 추가하고, 한 번의 클릭으로 활동을 제거할 수 있도록 합니다.

## 2. 요구사항

1. 채워진 슬롯( 활동이 선택된 상태)에 X 버튼 표시
2. 빈칸("없음") 슬롯에는 X 버튼 숨김
3. X 버튼 클릭 시 해당 슬롯을 "없음"(`NONE`)으로 초기화
4. 제거 알림 토스트 표시
5. 기존 기능(자동채우기, 주간 실행)에 영향 없음
6. Playwright를 통한 자동 검증

## 3. 현재 시스템 분석

**관련 파일/함수**:
- `src/components/schedule-planner.tsx:232-267` - 주간 계획 테이블 렌더링
  - 각 셀은 `Select` 컴포넌트로 구성 (242-262행)
  - `weekly[day][slot]` 값이 `NONE`이면 "없음", 그렇지 않으면 활동 이름 표시
  - `setWeekly` 함수로 상태 업데이트

## 4. 구현 상세

### 4.1 변경 규모 판단
**경량** - 단일 요소(버튼) 추가

### 4.2 프론트엔드 변경

**변경 파일**: `src/components/schedule-planner.tsx`

1. **import에 `X` 아이콘 추가** (4행)
   - 기존: `CalendarCheck, CalendarPlus, Copy, FileJson, Play`
   - 변경: `CalendarCheck, CalendarPlus, Copy, FileJson, Play, X`

2. **주간 계획 테이블 셀에 X 버튼 추가** (241-263행)
   - Select 컴포넌트를 `<div className="flex items-center gap-1">`로 래핑
   - Select 다음에 X 버튼 조건부 렌더링 (`weekly[day][slot] !== NONE`일 때만)
   - X 버튼 클릭 시 `setWeekly`로 해당 슬롯을 `NONE`으로 초기화
   - 토스트 메시지: `${day}요일 ${period === "AM" ? "오전" : "오후"} 활동이 제거되었습니다.`

### 4.3 Playwright 검증

**테스트 파일**: `tests/schedule-weekly-remove.spec.ts` (신규)

**검증 시나리오**:
1. 스케줄 페이지 접속
2. 활동을 주간 계획에 추가 (주간계획 버튼 클릭)
3. 채워진 슬롯에 X 버튼이 표시되는지 확인
4. X 버튼 클릭 후 슬롯이 "없음"으로 초기화되는지 확인
5. 토스트 메시지 표시 확인
6. 빈칸 슬롯에는 X 버튼이 표시되지 않는지 확인

## 5. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | `X` 아이콘 import 추가 | - |
| 2 | 주간 계획 테이블 셀에 X 버튼 UI 추가 | 1 |
| 3 | Playwright 테스트 작성 | 2 |
| 4 | 테스트 실행 및 검증 | 3 |

## 6. 영향도 분석

| 파일 | 변경 유형 | 영향 범위 |
|------|-----------|-----------|
| `src/components/schedule-planner.tsx` | 수정 | 주간 계획 테이블 UI |
| `tests/schedule-weekly-remove.spec.ts` | 신규 | Playwright 테스트 |

## 7. 테스트/검증 계획

| 시나리오 | 기대 결과 | 검증 방법 |
|----------|-----------|-----------|
| 채워진 슬롯에 X 버튼 표시 | X 버튼이 보임 | Playwright |
| X 버튼 클릭 | 슬롯이 "없음"으로 초기화 | Playwright |
| 빈칸 슬롯에 X 버튼 | X 버튼이 보이지 않음 | Playwright |
| 기존 자동채우기 기능 | 이전과 동일하게 동작 | 기존 테스트 유지 |

**Playwright 실행 명령어**:
```bash
npx playwright test tests/schedule-weekly-remove.spec.ts
```

## 8. 리스크 및 제약

- **리스크**: 없음 (순수 UI 추가 기능)
- **제약**: 없음

## 9. 실행 로그(수행일·작업자)

**수행일**: 2026-07-22
**작업자**: opencode

**수행 명령어**:
1. `npx playwright test tests/schedule-weekly-remove.spec.ts --reporter=list` — 테스트 실행

**변경 파일**:
- `src/components/schedule-planner.tsx` — X 아이콘 import 추가 및 X 버튼 UI 추가
- `tests/schedule-weekly-remove.spec.ts` — Playwright 테스트 파일 신규 생성
- `plans/2026/07/22_02_schedule-weekly-remove/22_02_schedule-weekly-remove.md` — 계획서
- `plans/2026/07/_index.md` — 월별 인덱스
- `plans/2026/_index.md` — 연도별 인덱스

**테스트 결과**:
- 5 passed (15.9s)
- 테스트 명령어: `npx playwright test tests/schedule-weekly-remove.spec.ts --reporter=list`
