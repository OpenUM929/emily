# 계획서 — Schedule System: 스케줄 계획 및 실행

> 상태: Todo | 작성일: 2026-07-27
> 작업 유형: B (기능 개선/신규 기능)
> 선행: 27_01_emily-mvp-prd

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-27 | 전체 | 최초 작성 |
| 2026-07-27 | 2. 현재 시스템 분석 | Server Actions 함수명 정정 (saveSchedule→없음, executeSchedule→executeActivity, resetSchedule→클라리스트, autoFillSchedule→없음, removeScheduleSlot→클라리스트) |

---

## 1. 배경 및 목적

PRD 문서(F006, F007)에 정의된 스케줄 시스템을 구현/개선하여,
에밀리의 주간 스케줄을 계획하고 실행하여 스탯 변화를 유도하는 게임 루프를 완성한다.

**범위**: 스케줄 페이지, 주간 계획 CRUD, 스케줄 실행 엔진

---

## 2. 현재 시스템 분석

- **스케줄 페이지**: `src/app/schedule/page.tsx` — 주간 스케줄 계획 및 실행 UI
- **스케줄 컴포넌트**: `src/components/schedule-planner.tsx` — 스케줄 플래너 컴포넌트 (클라이언트 상태로 주간 계획 관리)
- **Server Actions**: `src/app/actions.ts`
  - `executeActivity(activityId, timePeriod, slotLabel)` — 개별 활동 실행
  - `executeWeekly(entries)` — 주간 계획 일괄 실행 (현재 UI에서는 사용 안 함)
- **메타데이터**: `src/lib/metadata.ts` — `getActivities()`, `getTimePeriods()` 함수
- **효과 엔진**: `src/lib/game/effects.ts` — `runActivity()` 함수 (Flask의 /schedule/execute와 /schedule/weekly 통합)
- **기존 계획서**:
  - `22_01_schedule-weekly-add` — 주간계획 추가 (Done, schedule-planner.tsx `addToWeekly` 구현)
  - `22_02_schedule-weekly-remove` — 슬롯 제거 (Done, schedule-planner.tsx X 버튼 구현)
  - `22_03_schedule-execution-rules` — 실행 규칙 (Done, schedule-planner.tsx `canExecute` 구현)
  - `23_01_schedule-execution-auto-fill` — 실행 시 자동 반영 (Done, schedule-planner.tsx module-level state persistence 구현)

**관련 파일/함수**:
- `src/app/actions.ts:280` — `executeActivity()`: 활동 실행, `runActivity()` 호출
- `src/app/actions.ts:302` — `executeWeekly()`: 주간 일괄 실행 (현재 UI 미사용)
- `src/lib/game/effects.ts:59` — `runActivity()`: 활동별 스탯 변화 적용, 에너지 소비, 경험치 획득, 배지 체크, 로그 기록
- `src/lib/metadata.ts:153` — `getActivities()`: 전체 활동 목록 반환
- `src/lib/metadata.ts:157` — `getTimePeriods()`: 시간대 목록 반환
- `src/components/schedule-planner.tsx:37` — module-level `_savedWeekly` 상태 지속성 (RSC remount 방지)
- `src/db/schema.ts` — `schedule_plans` 테이블 없음 (클라이언트 상태로 관리)

---

## 3. 구현 상세

### 3.1 기능 F006: 스케줄 계획 수립

**현재 상태**: 구현 완료
- 요일(월~일) × 시간대(AM/PM) = 14개 슬롯 (28개가 아님 — 2개 시간대)
- 각 슬롯에 활동 선택 드롭다운
- `addToWeekly()`: 빈 슬롯에 활동 추가 (클라이언트 상태)
- `resetWeeklyAll/Am/Pm()`: 초기화 (클라이언트 상태)
- X 버튼으로 개별 슬롯 제거 (클라이언트 상태)
- `canExecute()`: 실행 제약조건 검증 (이전 슬롯 실행 의무, 빈칸 차단)
- module-level `_savedWeekly` 상태로 RSC remount 방지

**개선 필요 사항**:
- 활동별 예상 효과 프리뷰 (선택 시 스탯 변화 미리보기)
- 스케줄 템플릿 저장/불러오기
- 요일별 활동 요약 통계 (예: "월요일: 운동 2회, 공부 1회")

### 3.2 기능 F007: 스케줄 실행

**현재 상태**: 구현 완료
- `executeActivity()`: `runActivity()` 호출 → 활동 효과 적용, 에너지 소비, 경험치 획득, 배지 체크, 로그 기록
- `runActivity()`에서 각 활동별 스탯 변화 적용 (`AppliedEffect[]` 반환)
- 에너지 소비 (활동별 `energy_cost.user` / `energy_cost.emily`)
- 배지 체크 (`checkBadges()` via `logAction()`)
- 실행 후 스탯 변화 표시 (toast 메시지에 요약)
- 에너지 부족 시 활동 거부 (`refusalDialogue` 표시)
- `canExecute()` 제약조건: 이전 슬롯 실행 의무, 빈칸 차단
- `runWeekly()`: 연속 실행 (빈칸/실패 시 중단)

**개선 필요 사항**:
- 실행 결과 상세 리포트 (슬롯별 변화량 요약)
- 실행 취소/롤백 기능 (DB 상태 스냅샷 필요)
- 실행 중단 조건 (에너지 0 도달 시)

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 | 기능 ID |
|------|-----------|------|---------|
| 1 | 활동별 예상 효과 프리뷰 (드롭다운 선택 시) | 없음 | F006 |
| 2 | 실행 결과 상세 리포트 UI | executeSchedule() | F007 |
| 3 | 스케줄 템플릿 저장/불러오기 | saveSchedule() | F006 |
| 4 | 실행 취소/롤백 기능 | executeSchedule() | F007 |
| 5 | 요일별 활동 요약 통계 | 없음 | F006 |

---

## 5. 영향도 분석

| 변경 파일 | 영향 범위 | 변경 내용 |
|-----------|-----------|-----------|
| `src/components/schedule-planner.tsx` | 스케줄 UI | 효과 프리뷰, 리포트, 템플릿, 통계 |
| `src/app/actions.ts` | Server Actions | 실행 취소/롤백 액션 추가 |
| `src/lib/game/effects.ts` | 효과 엔진 | 변경 없음 (필요시 예상 효과 계산 함수 추가) |
| `src/lib/game/state.ts` | 게임 상태 | 스케줄 템플릿 조회 함수 추가 |
| `src/db/schema.ts` | DB 스키마 | 템플릿 테이블 추가 가능 |

---

## 6. 테스트/검증 계획

- 주간 계획 저장/불러오기: 28개 슬롯 데이터 정확성 확인
- 스케줄 실행: 각 활동별 스탯 변화 정확성 확인, 에너지 소비 확인
- 자동 채우기: 빈 슬롯만 채워지는지 확인
- 실행 결과 리포트: 변화량이 실제 적용값과 일치하는지 확인
- E2E: 기존 `tests/schedule-*.spec.ts` 테스트 스위트 활용

---

## 7. 리스크 및 제약

- 실행 취소/롤백은 DB 트랜잭션 또는 상태 스냅샷 필요
- SQLite는 트랜잭션 지원하나 복잡한 롤백 로직은 추가 구현 필요
- 기존 `23_01_schedule-execution-auto-fill` 계획서와 중복/충돌 가능성 확인 필요