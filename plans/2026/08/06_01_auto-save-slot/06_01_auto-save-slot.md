# 계획서 — 자동 저장 전용 슬롯 + 턴 자동 저장 + 용어 사전 + 시작 화면 게이트

> 상태: 완료 | 작성일: 2026-08-06
> 작업 유형: B (E 포함 — DB 마이그레이션)
> 선행: `C:\dev\emily\plans\2026\08\05_01_emily-prd\05_01_emily-prd.md`, `C:\dev\emily\plans\2026\08\05_03_turn-persistence\05_03_turn-persistence.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-06 | 최초 작성 | - |
| 2026-08-06 | §3.2, §4.1 | 실행 중 발견: `initialize()`의 자동 슬롯 보정을 **스냅샷 불완전(emily_state 누락)에도 재동기화**하도록 강화 (기존엔 user_state 존재만 확인) |
| 2026-08-06 | §4.1 | 실행 중 발견: `action_logs`/`inventory_items`/`notifications`의 **전역 autoincrement PK**로 스냅샷 복사 시 id 충돌 → 복사 시 id 제외 재발급 + **단일 트랜잭션**화 (`copySlotData`/`copySlotSnapshot`) |
| 2026-08-06 | §5 | 실행 중 발견: dev 서버+테스트 동시 쓰기 시 `SQLITE_BUSY` → `initialize()`에 `PRAGMA journal_mode=WAL`, `busy_timeout=5000`, `synchronous=NORMAL` 적용, `turn-reset.ts` 재시도 강화 |

---

## 요구사항 원자화

> 사용자 원문: ①턴 개념을 지침 용어 사전에 추가 ②턴 진행 시 자동 저장 ③저장 슬롯에 자동 저장 칸 추가(사용자 수동 저장 불가). + 이전 승인: 시작 화면 상시 표시.

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 턴·주차·오전/오후 등 게임 용어 사전이 `clinerules/core/16.glossary.md`로 신규 생성되고 `00-core.md` 분류표/문서 위치 표에 등록되는가? | Y | Y — 생성·등록 완료 |
| 1.2 | 용어 사전의 "턴" 정의가 "일자(오전/오후) 또는 스케줄로 인해 작업(활동 실행)이 진행되는 게임 시간 단위, 오전·오후 각각 1턴, 14턴=1주차"로 명시되는가? | Y | Y — 명시 완료 |
| 2.1 | 활동 실행(단일/주간)·주차 전환·주간 계획 변경 시 `autoSave()`가 **자동 슬롯(id 0)에 최신 스냅샷을 복사**하는가? | Y | Y — `copySlotData(activeId, 0)` 미러링 + id 재발급·트랜잭션화 |
| 2.2 | 자동 슬롯의 진행 요약(`summary`)이 갱신되어 시작 화면 [자동저장 불러오기] 버튼이 노출되고, 클릭 시 자동 슬롯 상태를 복원해 `/dashboard`로 진입하는가? | Y | Y — E2E 검증 통과 |
| 3.1 | 시작 화면·설정 저장/로드 탭에 자동 저장 전용 칸(카드)이 별도 표시되는가? | Y | Y — 자동 배지 카드 상단 고정 |
| 3.2 | 자동 저장 칸에 **수동 저장**이 불가능한가? (UI: 저장 버튼 부재 / 서버: `saveGame(0)` 거부) | Y | Y — UI·서버 이중 가드 |
| 3.3 | 자동 저장 칸이 **삭제 불가**한가? (UI: 삭제 버튼 부재 / 서버: `deleteSaveSlot(0)` 거부) | Y | Y — UI·서버 이중 가드 |
| 4.1 | `C:\dev\emily\src\app\page.tsx`가 활성 슬롯 존재 여부와 무관하게 항상 `StartScreen`을 렌더링하는가? | Y | Y — `hasActiveSlot()` 분기 제거 |
| 4.2 | 대시보드가 `C:\dev\emily\src\app\(game)\dashboard\page.tsx`(신규)로 분리되고 사이드바 홈 링크가 `/dashboard`로 변경되는가? | Y | Y — 완료 |

---

## 1. 배경 및 목적

- 현재 자동 저장은 활성(플레이 중) 슬롯의 메타데이터(`updatedAt`/`summary`/`isAutoSave`)만 갱신할 뿐, **별도 자동 저장 칸이 없다**. 사용자가 원하는 "자동 저장란"을 슬롯 목록에 추가한다.
- 턴(Turn) 개념이 게임 진행의 핵심 단위임에도 지침에 용어 사전이 없어 작업 지시·문서 간 용어 불일치 위험이 있다.
- 사용자 확정 사항:
  1. **스냅샷 미러 모델** — 자동 슬롯(고정 id 0)에 최신 스냅샷을 복사, 활성 슬롯이 실시간 데이터 보유 (구조 변경 최소화)
  2. 용어 사전은 **신규 `16.glossary.md`** 로 작성해 `00-core.md`에 등록
  3. 이전 승인분(시작 화면 상시 게이트 + `/dashboard` 분리)도 이번 작업에 포함

## 2. 현재 시스템 분석 (실측)

- `save_slots` 스키마 (`C:\dev\emily\src\db\schema.ts:4-12`): `id/name/createdAt/updatedAt/isAutoSave/summary/active`. id 1~3 재사용, `MAX_SLOTS=3` (`C:\dev\emily\src\lib\game\slot.ts:17`)
- DDL (`C:\dev\emily\src\db\index.ts:15-25`), 초기화 `initialize()` (`:227-266`), `seed()` (`:268-304`)
- `autoSave()` (`slot.ts:150-153`): `getActiveSlotId()` → `touchSlot(activeId, true)` — 메타데이터만 갱신
- `copySlotData(from,to)` (`slot.ts:123-148`): 7개 테이블(user/emily/ownedSpaces/inventoryItems/earnedBadges/actionLogs/notifications) 스냅샷 복사 — 이미 구현됨
- `deleteSlot` (`slot.ts:113-121`): 활성 슬롯만 삭제 거부
- 서버 액션 (`C:\dev\emily\src\app\actions.ts`): `newGame:60-101`, `saveGame:103-116`, `loadGame:118-126`, `deleteSaveSlot:128-136`, `updateGameProgress:401-414`(턴 영속화), `executeActivity:416-425`, `executeWeekly:439-452`, `resetGame:456-489`
- 페이지/컴포넌트: `page.tsx:9-20`(active→Dashboard, 아니면 StartScreen), `start-screen.tsx`(새 게임/슬롯 목록 로드), `settings-client.tsx`(저장/로드 탭: 203-272), `app-sidebar.tsx:19`(홈 `/`), `(game)/layout.tsx:12`(활성 없으면 `/` redirect)
- E2E: 스케줄 4파일 29개(`tests/schedule-execution.spec.ts` 13 / `schedule-weekly-add.spec.ts` 5 / `schedule-weekly-remove.spec.ts` 5 / `schedule-weekly-reset.spec.ts` 6), `tests/helpers/turn-reset.ts`(활성 슬롯 턴 상태 리셋)

## 3. DB 마이그레이션 (유형 E)

### 3.1 스키마 변경

`C:\dev\emily\src\db\schema.ts` — `saveSlots`에 컬럼 추가:
```ts
slotType: text("slot_type").notNull().default("manual"),
```

DDL (`C:\dev\emily\src\db\index.ts:15-25`):
```sql
CREATE TABLE IF NOT EXISTS save_slots (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_auto_save INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  active INTEGER NOT NULL DEFAULT 0,
  slot_type TEXT NOT NULL DEFAULT 'manual'
);
```

### 3.2 마이그레이션 전략 (앱 시작 시 자동)

- `initialize()`에 `ensureSaveSlotColumns(client)` 추가: `PRAGMA table_info(save_slots)`로 `slot_type` 없으면 `ALTER TABLE save_slots ADD COLUMN slot_type TEXT NOT NULL DEFAULT 'manual'` (기존 행 보존)
- 자동 슬롯 행(id 0)이 없으면 INSERT: `{ id: 0, name: "자동 저장", slotType: "auto", isAutoSave: true, active: false, ... }`
- 기존 DB 보정: 활성 수동 슬롯이 있고 자동 슬롯(0)에 `user_state` 데이터가 없으면 `copySlotData(activeId, 0)`로 최초 스냅샷 동기화 (기존 진행 → 자동저장 불러오기 즉시 동작)
- 기존 수동 슬롯 1~3은 `slot_type='manual'` 기본값 유지, `MAX_SLOTS=3` 변경 없음

## 4. 구현 상세 (유형 B)

### 4.1 서비스 계층 (`C:\dev\emily\src\lib\game\slot.ts`)

- `AUTO_SLOT_ID = 0` 상수 추가
- `autoSave()` 변경:
  1. `copySlotData(activeId, AUTO_SLOT_ID)` — 활성 슬롯 → 자동 슬롯 스냅샷 복사
  2. `touchSlot(AUTO_SLOT_ID, true)`
  3. `touchSlot(activeId, true)` (기존 동작 유지)
- `deleteSlot(slotId)`: `slot.id === AUTO_SLOT_ID || slot.slotType === 'auto'`이면 `throw` (자동 슬롯 삭제 거부)
- `isAutoSlot(slot)` 헬퍼 추가 (`slot.slotType === 'auto' || slot.id === AUTO_SLOT_ID`)
- `listSaveSlots()` 유지 (자동 슬롯 포함 반환, UI에서 분리 표시)

### 4.2 서버 액션 (`C:\dev\emily\src\app\actions.ts`)

- `saveGame(targetId)`: `isAutoSlot(target)`이면 `{ ok:false, message:"자동 저장 슬롯에는 수동 저장할 수 없습니다." }`
- `deleteSaveSlot(slotId)`: `isAutoSlot(slot)`이면 동일 거부 (이중 방어)
- `loadGame(slotId)`: 자동 슬롯 로드 시 `touchSlot(slotId, true)` (자동 표시 유지), 수동 슬롯은 기존대로 `touchSlot(slotId, false)`
- `newGame()`: 생성+활성화 후 `autoSave()` 호출 → 자동 슬롯에 새 게임 스냅샷 반영
- `newGame()` 덮어쓰기 후보(`:90-96`)에서 자동 슬롯 제외 (필터 `slotType !== 'auto'`)
- `resetGame()`: 초기화 후 `autoSave()` 호출 → 자동 슬롯 동기화
- 턴 자동 저장: 기존 `executeActivity`/`executeWeekly`/`updateGameProgress`의 `autoSave()` 호출이 새 스냅샷 로직으로 동작 → 충족

### 4.3 프론트엔드

- **`C:\dev\emily\src\app\page.tsx`**: `hasActiveSlot()` 분기 제거, 항상 `listSaveSlots()`+`getHousingSpaces()` 로드 후 `<StartScreen slots spaceNames />` 렌더
- **`C:\dev\emily\src\app\(game)\dashboard\page.tsx` 신규**: `<DashboardView />` 렌더 (라우트 가드는 기존 `(game)/layout.tsx:12`)
- **`C:\dev\emily\src\components\app-sidebar.tsx:19`**: 홈 `href: "/"` → `"/dashboard"`
- **`C:\dev\emily\src\components\start-screen.tsx`**:
  - 자동 슬롯(id 0)에 데이터(`summary` 비어있지 않음) 있으면 상단 주요 버튼 **[자동저장 불러오기]** 표시 → `loadGame(0)` 성공 후 `router.push("/dashboard")`
  - 슬롯 목록에서 자동 슬롯 카드 분리: "자동 저장" 배지 + 진행 요약 + "시스템이 자동으로 관리합니다. 수동 저장이 불가능합니다." 안내 + [불러오기] 버튼. 수동 슬롯 카드는 기존 [로드]/배지 유지
- **`C:\dev\emily\src\components\settings-client.tsx`** (저장/로드 탭):
  - 자동 슬롯 카드 상단 고정 (자동 배지·요약·updatedAt·안내 문구, **저장/삭제 버튼 없음**, [불러오기]만)
  - 수동 슬롯 1~3 기존 저장/로드/삭제 유지

### 4.4 지침 수정 — 용어 사전 (사용자 명시 요청)

- **`C:\dev\emily\clinerules\core\16.glossary.md` 신규**: 아래 용어 정의
  - **턴(Turn)**: 일자(오전/오후) 또는 스케줄로 인해 작업(활동 실행)이 진행되는 게임 시간 단위. 오전·오후 각각 1턴, 14턴(7일×2)=1주차. 활동 실행·주차 전환이 턴 진행이며 자동 저장 트리거
  - **주차(Week)**: 7일(요일별 오전/오후) 스케줄 진행 단위 (`user_state.week_number`)
  - **오전/오후(AM/PM)**: 하루의 시간대 단위, 각각 1턴
  - **활동(Activity)**: 오전/오후에 배치·실행되는 행동 (청소·산책·독서 등)
  - **스케줄(Schedule)**: 요일별 오전/오후 활동 배치표
  - **주간 계획(Weekly Plan)**: 14개 슬롯(월 AM~일 PM)의 활동 배치·실행 상태 (`user_state.weekly_plan`)
  - **슬롯(Slot)**: 주간 계획의 시간 단위(14개). 저장 슬롯의 하위 개념으로도 사용
  - **프론티어(Frontier)**: 다음 실행 대상이 되는 가장 이른 미실행 슬롯
  - **자동 저장**: 턴 진행(활동 실행·주차 전환) 성공 시 자동 슬롯에 최신 상태 스냅샷 저장
  - **저장 슬롯**: 수동 슬롯(3개, 사용자 저장) + 자동 저장 슬롯(1개, 시스템 전용, 수동 저장 불가)
- **`C:\dev\emily\clinerules\core\00-core.md`**: 작업 유형 분류표(`15.schedule-rules.md` 행 아래)와 핵심 규칙 문서 위치 표에 `16.glossary.md` 행 추가
- **`C:\dev\emily\clinerules\core\15.schedule-rules.md`**: §7 참조 문서 표에 용어 사전 링크 추가
- 지침 수정 절차(`08-guideline-modification/02.modification-procedure.md`): 새 규칙 추가 = 00-core.md 등록·중복 확인 — `15.schedule-rules.md`는 실행 규칙이므로 중복 아님, 용어 사전은 정의만 담당

## 5. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | 지침: `16.glossary.md` 생성 + `00-core.md`/`15.schedule-rules.md` 등록 | - |
| 2 | DB: `schema.ts` slotType 추가 + `db/index.ts` DDL/`ensureSaveSlotColumns`/자동 슬롯 INSERT/최초 스냅샷 보정 | - |
| 3 | `slot.ts`: `AUTO_SLOT_ID`·`autoSave` 스냅샷·`deleteSlot` 거부·`isAutoSlot` | 2 |
| 4 | `actions.ts`: `saveGame`/`deleteSaveSlot`/`loadGame`/`newGame`/`resetGame` 반영 | 3 |
| 5 | `page.tsx` 상시 StartScreen + `(game)/dashboard/page.tsx` 신규 + `app-sidebar` 홈 변경 | - |
| 6 | `start-screen.tsx` 자동저장 불러오기 + 자동 슬롯 카드 / `settings-client.tsx` 자동 저장 카드 | 4,5 |
| 7 | 테스트: `turn-reset.ts` 확장 + 신규 spec 2개 | 6 |
| 8 | 문서: PRD/기능스펙/`_index.md`/계획서 실행 로그 | 6 |

## 6. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `clinerules/core/16.glossary.md` | CREATE | 지침 용어 사전 |
| `clinerules/core/00-core.md`, `15.schedule-rules.md` | TO_MODIFY | 등록/링크 |
| `src/db/schema.ts`, `src/db/index.ts` | TO_MODIFY | slot_type + 자동 슬롯 시드/마이그레이션 |
| `src/lib/game/slot.ts` | TO_MODIFY | autoSave 스냅샷, 자동 슬롯 보호 |
| `src/app/actions.ts` | TO_MODIFY | 저장/로드/삭제 가드, newGame/resetGame 동기화 |
| `src/app/page.tsx` | TO_MODIFY | 항상 시작 화면 |
| `src/app/(game)/dashboard/page.tsx` | CREATE | 대시보드 |
| `src/components/app-sidebar.tsx`, `start-screen.tsx`, `settings-client.tsx` | TO_MODIFY | 홈 링크, 자동저장 불러오기, 자동 카드 |
| `tests/helpers/turn-reset.ts` + 스케줄 spec 4개 + 신규 spec 2개 | TO_MODIFY/CREATE | 격리 보강, 회귀/신규 검증 |

## 7. 테스트/검증 계획

- **회귀**: 스케줄 E2E 4파일 29개 (`npx playwright test tests/schedule-*.spec.ts --workers=1`), `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run verify:game`, `npm run verify:shop`
- **신규 `tests/start-screen.spec.ts`**:
  - `/` 접속 시 활성 슬롯 존재해도 시작 화면 표시
  - 자동 슬롯 데이터 존재 시 [자동저장 불러오기] 표시 → 클릭 → `/dashboard` 진입
  - 자동 슬롯 없으면 버튼 미표시
  - [새 게임 시작]/[로드] 회귀
- **신규 `tests/auto-save-slot.spec.ts`**:
  - 설정 저장/로드 탭에 자동 저장 카드 표시 + 저장/삭제 버튼 부재
  - `saveGame(0)`/`deleteSaveSlot(0)` 서버 거부 (직접 액션 호출 또는 검증 스크립트)
  - 활동 실행 후 자동 슬롯 `summary` 갱신·턴 상태 스냅샷 반영 확인
- `tests/helpers/turn-reset.ts`: 활성 슬롯 + 자동 슬롯(0) 모두 `week_number=1, weekly_plan=NULL`로 리셋하도록 확장

## 8. 리스크 및 제약

- 자동 슬롯 삭제·수동 저장은 **서버·UI 양쪽**에서 차단 (단일 경로 가드만 두면 우회 가능)
- `newGame` 덮어쓰기 로직에서 자동 슬롯 제외 누락 시 자동 슬롯이 삭제될 위험 — 필터 필수
- 스냅샷 복사가 7개 테이블을 매 턴 1~2회 수행(예: 단일 실행 시 `updateGameProgress`+`executeActivity` 각각 `autoSave`) — 로컬 SQLite 소규모 데이터라 허용. 필요 시 `updateGameProgress`의 autoSave 중복 호출 정리는 별도 후속으로
- `loadGame(0)`(continue) 후 자동 슬롯이 활성 슬롯이 되므로, 이후 수동 저장/자동 저장 흐름은 `copySlotData(0→0)` no-op으로 자연 수렴 (기존 로직 무수정 동작 확인 필요)
- 시작 화면 상시 게이트로 `/`가 시작 화면이 됨 — 기존 E2E 중 `/` 진입을 가정한 테스트는 없음을 확인(`page.goto('/schedule')`만 사용)

## 9. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-06 |
| 작업자 | opencode |
| 수행 명령어 | 지침·DB·서비스·액션·라우팅·UI·테스트 구현 후 `npx tsc --noEmit`, `npm run build`, `npm run verify:game`, `npm run verify:shop`, `npx playwright test --workers=1` |
| 산출물 경로 | `clinerules/core/16.glossary.md`(신규), `src/db/schema.ts`, `src/db/index.ts`, `src/lib/game/slot.ts`, `src/lib/game/slot-constants.ts`(신규), `src/app/actions.ts`, `src/app/page.tsx`, `src/app/(game)/dashboard/page.tsx`(신규), `src/components/app-sidebar.tsx`, `start-screen.tsx`, `settings-client.tsx`, `tests/helpers/turn-reset.ts`, `tests/helpers/db-state.ts`(신규), `tests/start-screen.spec.ts`(신규), `tests/auto-save-slot.spec.ts`(신규) |
| 핵심 수치 | 스케줄 E2E 29개 전부 통과 + 신규 E2E 8개(자동저장 3 + 시작화면 5) 통과 + 전체 E2E 37/37 통과, `verify:game`/`verify:shop` 통과, `tsc`/`build` 통과 |
| 실행 중 추가 수정 | ①`initialize()` 자동 슬롯 보정을 스냅샷 불완전(emily_state 누락)에도 재동기화 ②스냅샷 복사 시 전역 PK(id) 충돌 해결 + 단일 트랜잭션화 ③`PRAGMA journal_mode=WAL`/`busy_timeout` 적용으로 `SQLITE_BUSY` 플레이크 해소 ④`tests/helpers/db-state.ts`에 `withRetry`(SQLITE_BUSY 대비) |
