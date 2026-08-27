# 계획서 — 스케줄 턴(주차/주간 계획) 영속화

> 상태: 완료 | 작성일: 2026-08-05
> 작업 유형: B (E 포함 — DB 마이그레이션)
> 선행: `plans/2026/08/05_01_emily-prd/05_01_emily-prd.md`, `plans/2026/08/05_02_emily-functional-spec/05_02_emily-functional-spec.md`, `plans/2026/07/22_03_schedule-execution-rules/22_03_schedule-execution-rules.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-05 | 최초 작성 | - |
| 2026-08-05 | 전체 | 수행 완료 (검증 통과) |

---

## 요구사항 원자화

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 주차(`weekNumber`)와 주간 계획(`weekly`)이 `user_state`에 영속되는가? | Y | **Y** — user_state에 `week_number`/`weekly_plan` 컬럼 추가. 임시 스크립트로 UPDATE 후 조회 확인 |
| 1.2 | `currentSlotIndex`는 별도 컬럼 없이 `weekly_plan`에서 파생되는가? (실측: `findFrontier`가 weekly에서 프론티어 계산) | Y | **Y** — `findFrontier(weekly)` 파생 유지, 별도 컬럼 없음. 주간 계획만 저장하면 자동 파생 |
| 1.3 | 새로고침/서버 재시작 후 스케줄 화면이 저장된 주차+주간 계획을 복원하는가? | Y | **Y** — 임시 E2E로 검증: 주간계획 추가→reload→월 AM 활동 복원, 14개 실행→2주차 전환→reload→2주차 유지 |
| 1.4 | 주간 계획 배치 변경(추가/제거/초기화)과 활동 실행 시 서버에 즉시 반영되는가? | Y | **Y** — `updateGameProgress`가 6개 지점(추가/제거/Select/초기화 3종/단일·주간 실행)에서 호출. E2E 29개 중 실행/제거/초기화 테스트 통과 |
| 1.5 | 수동 저장(`saveGame`) 시 턴 상태가 대상 슬롯에 스냅샷 복사되는가? (`copySlotData`가 `user_state` 전체 행을 복사) | Y | **Y** — 임시 스크립트로 `copySlotData` 검증: 슬롯 2에 `week:3`+weeklyPlan 복사 확인 |
| 1.6 | 시작 화면/설정 화면 진행 요약에 주차가 표시되는가? | Y | **Y** — `buildSummary` 요약 JSON에 `week` 포함 ("week":3 확인). 요약 소비처(start/settings)는 기존대로 필드 표시 |
| 1.7 | `weekly_plan`이 null/손상(비 JSON)이면 빈 계획으로 폴백하는가? | Y | **Y** — `parseWeeklyPlan`이 null/비 JSON/형식 불일치 시 null 반환 → `emptyWeekly()` 폴백. 신규 DB(null)에서 정상 표시 확인 |

---

## 1. 배경 및 목적

게임의 진행 시점(턴) = **주차(`weekNumber`) + 주간 계획(`weekly`)**이다. 주간 계획은 7일×AM/PM 14개 슬롯 각각에 `{ activityId, executed }`를 담으며, 현재 위치(`currentSlotIndex`)는 주간 계획에서 파생된다(스케줄 규칙 §1.2, §1.3).

**현재 문제**: 이 셋이 `src/components/schedule-planner.tsx`의 **모듈 레벨 변수**(`_savedWeekly`, `_savedWeekNumber`)와 `useState`로만 유지되어 **브라우저 새로고침·서버 재시작·다른 기기 접속 시 전부 사라진다.** 실행 결과만 `action_logs`에 남고, 주차·계획·미실행 배치는 영속되지 않는다. 저장 시스템(스냅샷 복사 7개 테이블)에도 턴 정보가 없어, 저장/로드 후에도 주차가 초기화된 상태로 이어진다.

이 작업은 턴 상태를 `user_state`에 영속화하여 저장/로드 시스템에 자동으로 포함되게 한다.

---

## 2. 현재 시스템 분석 (실측)

**관련 파일/함수**:

- `src/components/schedule-planner.tsx`
  - `_savedWeekly`, `_savedWeekNumber` 모듈 변수 (37~38행) — RSC remount 시에만 유지, 새로고침 시 소실
  - `weekly` state 초기화: `_savedWeekly ?? 빈 계획` (50~52행)
  - `weekNumber` state 초기화: `_savedWeekNumber` (55행)
  - `currentSlotIndex = findFrontier(weekly)` 파생 (71~79행) — **별도 저장 불필요**
  - `runSingle(activityId)` (153~215행): `executeActivity` 호출 → 성공 시 `setWeekly`/주간 전환(`weekNumber+1`, 빈 계획) + 모듈 변수 갱신
  - `addToWeekly(activityId)` (217~231행): 첫 빈칸에 `{ activityId, executed: false }` 추가
  - `resetWeeklyAll/Am/Pm` (233~250행): 슬롯 초기화
  - `runWeekly()` (252~311행): frontier부터 일괄 실행 (`executeActivity` 반복)
  - 주간 계획 테이블 Select로 활동 선택 (526~545행), X 버튼으로 제거 (513~522행)
- `src/app/actions.ts`
  - `executeActivity(activityId, timePeriod, slotLabel?)` (400~409행): 성공 시 `autoSave()`
  - `executeWeekly(entries)` (423~436행): 성공 시 `autoSave()`
  - `autoSave`는 `touchSlot(slotId, true)` — `save_slots` 메타(updatedAt/summary)만 갱신
- `src/lib/game/slot.ts`
  - `buildSummary(slotId)` (44~56행): `user_state`/`emily_state` 읽어 요약 JSON 생성
  - `touchSlot` (59~65행), `copySlotData(from, to)` (109~133행): `user_state` **전체 행 복사** → 새 컬럼은 자동 포함
  - `clearSlotData` (87~96행): `user_state` 행 삭제 → 새 컬럼 자동 포함
- `src/lib/game/state.ts`
  - `GameState.user: UserRow` (`userState.$inferSelect`, 21~22행) — 스키마에 컬럼 추가 시 자동 포함
  - `getGameState()` (31~59행): `userState` 전체 select
- `src/app/(game)/schedule/page.tsx`
  - `getGameState()` 결과를 `SchedulePlanner` props로 전달 (현재 emily/userEnergy만 전달)
- `src/db/schema.ts`
  - `userState` 테이블 (15~34행): 스탯/재화/공간/신뢰도 등 13개 컬럼, PK(slot_id, id)
- `src/db/index.ts`
  - `CREATE TABLE user_state` DDL (38~56행), `initialize()` (214~248행) — 레거시→신규 재구축·기본 슬롯 생성, `seed()` (250~285행)

**결론**: `user_state`에 `week_number`, `weekly_plan` 컬럼만 추가하면 ① `copySlotData`(수동 저장), ② `clearSlotData`(삭제/리셋), ③ `getGameState`(페이지 로드)가 전부 자동 반영된다. 서버 동기화 액션과 클라이언트 초기화 로직만 추가하면 된다.

---

## 3. 구현 상세

### 3.1 DB 스키마 (type-e)

`src/db/schema.ts` `userState`에 컬럼 2개 추가:

```ts
weekNumber: integer("week_number").notNull().default(1),
weeklyPlan: text("weekly_plan"),  // JSON 직렬화된 주간 계획, null=빈 계획
```

**weekly_plan JSON 형식** (`Record<"월"|...|"일", { am: SlotState|null; pm: SlotState|null }>`, `SlotState = { activityId: string; executed: boolean }`):

```json
{
  "월": { "am": { "activityId": "ACT_STUDY", "executed": false }, "pm": null },
  "화": { "am": null, "pm": null }
}
```

### 3.2 마이그레이션 전략 (type-e)

`src/db/index.ts`:
- **신규 DDL**: `CREATE TABLE user_state` 문에 `week_number INTEGER NOT NULL DEFAULT 1`, `weekly_plan TEXT` 추가
- **기존 DB(앱 시작 시 자동)**: `initialize()`에서 `columnNames(client, "user_state")` 확인 후 `week_number`가 없으면 아래 2문 실행 (rebuildTable 재구축 불필요):
  - `ALTER TABLE user_state ADD COLUMN week_number INTEGER NOT NULL DEFAULT 1`
  - `ALTER TABLE user_state ADD COLUMN weekly_plan TEXT`
- **seed()**: `userState` insert에 `weekNumber: 1` 명시 (`weeklyPlan`은 생략 → null). 완전 신규 DB도 1주차로 시작.
- 기존 데이터 처리: 기존 슬롯은 `DEFAULT 1`로 1주차 + `weekly_plan` null(빈 계획) 유지. 기존 진행 데이터 소실 없음.

### 3.3 백엔드

`src/app/actions.ts` — 새 서버 액션 추가:

```ts
export async function updateGameProgress(input: {
  weekNumber: number;
  weeklyPlan: string | null;
}): Promise<ActionResponse>
```

동작:
1. `getActiveSlotId()`로 활성 슬롯 확인
2. `user_state`의 `week_number`/`weekly_plan` 갱신 (where slotId, id=1)
3. `autoSave()` 호출 (touchSlot → buildSummary에 주차 포함 반영)
4. `refresh()`
5. `{ ok: true, message: "진행 상태를 저장했습니다." }` 반환

`src/lib/game/slot.ts` `buildSummary()` — summary JSON에 주차 추가:

```ts
week: user.weekNumber,
```

→ 시작 화면(`src/components/start-screen.tsx`)/설정 화면(`src/components/settings-client.tsx`)의 요약 표시에서 주차 활용 가능(표시 추가는 선택).

### 3.4 프론트엔드

`src/app/(game)/schedule/page.tsx` — `SchedulePlanner` props에 추가:

```tsx
initialWeekNumber={state.user.weekNumber}
initialWeeklyPlan={state.user.weeklyPlan}
```

`src/components/schedule-planner.tsx`:

1. **Props 확장**: `initialWeekNumber: number`, `initialWeeklyPlan: string | null`
2. **모듈 변수 초기값 변경**: `let _savedWeekNumber: number | null = null` (기존 `= 1` → null로 구분 가능하게)
3. **초기 state 우선순위** (서버 값 우선, 세션 내 모듈 변수 보조):
   - `weekly`: `_savedWeekly ?? parseWeeklyPlan(initialWeeklyPlan) ?? 빈 계획`
   - `weekNumber`: `_savedWeekNumber ?? initialWeekNumber`
   - `parseWeeklyPlan`: `initialWeeklyPlan`을 `JSON.parse` → 실패/형식 오류 시 `null` (폴백)
4. **서버 동기화**: `weekly`/`weekNumber`가 변경되는 모든 지점에서 새 값으로 `updateGameProgress` 호출:
   - `runSingle` 성공 후 (주간 전환 시 `weekNumber+1` + 빈 계획을 전달)
   - `runWeekly` 완료 후
   - `addToWeekly` 추가 후
   - 주간 계획 테이블 Select 활동 선택 후 (526~545행의 `setWeekly`)
   - 슬롯 X 버튼 제거 후 (513~522행의 `setWeekly`)
   - `resetWeeklyAll`/`resetWeeklyAm`/`resetWeeklyPm` 초기화 후
   - `weekly_plan` 전달은 현재 weekly를 `JSON.stringify`한 문자열
5. **모듈 변수 유지**: 렌더링 시 `_savedWeekly = weekly; _savedWeekNumber = weekNumber` 기존 로직 유지 (RSC remount fallback)

### 3.5 문서 업데이트

`plans/2026/08/05_02_emily-functional-spec/05_02_emily-functional-spec.md` — F016 게임 저장 데이터에 "턴(주차, 주간 계획)" 항목 추가. `plans/2026/08/_index.md`에 `05_03_turn-persistence` 행 추가.

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | `src/db/schema.ts` — `userState`에 `weekNumber`, `weeklyPlan` 컬럼 추가 | - |
| 2 | `src/db/index.ts` — DDL 컬럼 추가 + `initialize()`에 ALTER TABLE 마이그레이션 + `seed()`에 `weekNumber: 1` | 1 |
| 3 | `src/lib/game/slot.ts` — `buildSummary`에 `week` 포함 | 1 |
| 4 | `src/app/actions.ts` — `updateGameProgress` 서버 액션 추가 | 1 |
| 5 | `src/app/(game)/schedule/page.tsx` — props(`initialWeekNumber`, `initialWeeklyPlan`) 전달 | 1 |
| 6 | `src/components/schedule-planner.tsx` — 초기화(서버 값 우선) + 6개 지점 서버 동기화 | 4, 5 |
| 7 | 기능스펙 `05_02_emily-functional-spec.md` 문서 갱신 + `plans/2026/08/_index.md` 인덱스 갱신 | 6 |
| 8 | 검증 (아래 §6) | 1~7 |

---

## 5. 영향도 분석

| 파일 | 변경 유형 | 영향 범위 |
|------|-----------|-----------|
| `src/db/schema.ts` | 수정 | `userState` 스키마 확장. `UserRow`/`GameState.user` 타입 자동 확장 → 사용처는 컴파일러 검증 |
| `src/db/index.ts` | 수정 | 신규 DDL + ALTER TABLE 마이그레이션 + seed. `rebuildTable` 로직 변경 없음 |
| `src/lib/game/slot.ts` | 수정 | `buildSummary` 요약에 `week` 추가 (기존 필드 유지 — 하위 호환) |
| `src/app/actions.ts` | 수정 | `updateGameProgress` 신규 추가. 기존 액션 무변경 |
| `src/app/(game)/schedule/page.tsx` | 수정 | props 2개 추가 전달 |
| `src/components/schedule-planner.tsx` | 수정 | 초기화 + 서버 동기화. UI 구조 무변경 |
| `src/lib/game/state.ts` | 무변경 | `UserRow` 자동 확장으로 충분 |
| `src/lib/game/slot.ts` `copySlotData`/`clearSlotData` | 무변경 | `user_state` 전체 행 복사/삭제라 새 컬럼 자동 포함 |
| `scripts/verify-game.ts`, `scripts/verify-shop.ts` | 영향 확인 | `user_state` select/insert — 컬럼 확장은 호환. 검증에서 재확인 |
| `tests/*.spec.ts` (schedule 4파일) | 회귀 확인 | 주간 계획/실행 UI 동작 유지 확인 |
| `plans/2026/08/05_02_emily-functional-spec/05_02_emily-functional-spec.md`, `plans/2026/08/_index.md` | 수정 | 문서/인덱스 |

---

## 6. 테스트/검증 계획

| 시나리오 | 기대 결과 | 검증 방법 |
|----------|-----------|-----------|
| 기존 DB 실행 시 마이그레이션 | `user_state`에 `week_number`(기본 1), `weekly_plan`(null) 컬럼 생성, 기존 데이터 유지 | `PRAGMA table_info(user_state)` 확인 + 임시 스크립트 |
| 주간 계획 추가→새로고침 | 배치된 활동이 복원 | Playwright (임시 `tests/zz-turn-persistence.spec.ts`) |
| 활동 실행→주차 전환→새로고침 | 주차 증가·빈 계획 복원 | Playwright |
| 수동 저장/로드 | 턴 상태(주차/계획)가 스냅샷 복사·복원됨 | 임시 tsx 스크립트 (`updateGameProgress` → `saveGame` → 조회) |
| `weekly_plan` null/손상 | 빈 계획으로 표시, 크래시 없음 | Playwright + 유닛 확인 |
| 기존 기능 회귀 | 스케줄 E2E 29개, verify:game/shop, tsc, build 통과 | `npx playwright test`, `npm run verify:game`, `npm run verify:shop`, `npx tsc --noEmit`, `npm run build` |

---

## 7. 리스크 및 제약

- **JSON 파싱 실패**: `weekly_plan`이 손상(비 JSON)되면 `parseWeeklyPlan`이 null 반환 → 빈 계획 폴백. 검증 시나리오로 확인.
- **모듈 변수 ↔ 서버 값 우선순위**: 서버 값 우선으로 통일. 같은 세션 내 `_savedWeekly`는 RSC remount 보조로 유지. 이중 소스로 인한 불일치는 "모든 변경 시 서버 동기화"로 해소.
- **`updateGameProgress` 호출 빈도**: 배치 변경마다 서버 왕복이 늘지만 로컬 SQLite라 비용 미미.
- **E2E 병렬 실행**: 기존 4개 스케줄 테스트가 단일 DB를 공유하는 경쟁 문제(기존 이슈) — 단독 실행으로 검증.
- **데이터 손실 없음**: ALTER TABLE ADD COLUMN이므로 기존 슬롯 데이터는 유지.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-05 |
| 작업자 | opencode |
| 수행 명령어 | `npx tsc --noEmit` · `npm run lint` · `npm run build` · `npm run verify:game` · `npm run verify:shop` · `npx playwright test` (스케줄 4파일 29개) · 임시 스크립트(`verify-turn-migration`/`verify-turn-save`) · 임시 E2E(`zz-turn-persistence` 2개) |
| 산출물 경로 | `src/db/schema.ts`, `src/db/index.ts`, `src/lib/game/slot.ts`, `src/app/actions.ts`, `src/app/(game)/schedule/page.tsx`, `src/components/schedule-planner.tsx`, `tests/helpers/turn-reset.ts`(신규), 스케줄 spec 4개(beforeEach 리셋 추가), 기능스펙 `05_02_emily-functional-spec.md` |
| 핵심 수치 | 마이그레이션 PASS · updateGameProgress/buildSummary/copySlotData PASS · 스케줄 E2E 29/29 통과 · 턴 영속화 E2E 2/2 통과 · tsc/build/verify:game/verify:shop 통과 |
| 특이사항 | E2E 15개가 턴 영속화로 인한 상태 누적(이전 테스트 잔재 복원)으로 실패 → `tests/helpers/turn-reset.ts`를 만들어 4개 spec의 beforeEach에서 활성 슬롯 턴 상태를 리셋하여 격리. 기존 DB(컬럼 없음) 마이그레이션 시 데이터 손실 없음 확인. dev 서버 종료 후 DB는 초기 시드 상태로 리셋 |
