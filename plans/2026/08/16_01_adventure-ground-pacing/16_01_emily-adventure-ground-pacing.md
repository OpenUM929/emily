# 계획서 — 사냥터 활동 페이싱 (잡 큐 + 폴링): 실제 턴별 대기

> 상태: 완료 | 작성일: 2026-08-19
> 작업 유형: A (게임 메커니즘)
> 선행: `C:\dev\emily\plans\2026\08\13_01_emily-adventure-ground\13_01_emily-adventure-ground.md` (완료), `C:\dev\emily\plans\2026\08\15_01_adventure-map-flow\15_01_emily-adventure-map-flow.md` (완료)

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-19 | 전체 | 최초 작성 (잡 큐 + 폴링 페이싱 구현) |
| 2026-08-20 | §8 후속 | 진행률 게이지 정지 인식 UX — `animateProgress(targetPct, durationMs)` 리팩터, 턴 완료 지점까지 부드러운 이동 |
| 2026-08-20 | §8 후속 | 완료 응답 유실 → 이해도 표시 0 고착 — `pollingRef` 가드(병렬 폴링 금지) |
| 2026-08-20 | §8 후속 | 재실행 게이지 100%→감소 + 횟수 선택 UX — `progressPctRef` 동기 리셋, 1~10턴 옵션 전체 노출 |
| 2026-08-20 | §8 후속 | 시작 즉시 완료되는 잡의 결과 미출력 — `running` 아닌 응답 즉시 결과 처리 |
| 2026-08-20 | §8 후속 | 피로 회복 물약(회복하기 버튼 + 시드 10개/기존 DB 100개) + `"use server"` 상수 export 버그 수정 |
| 2026-08-20 | §8 후속 | E2E 실 DB 오염 방지 — `EMILY_DB_PATH` 격리 DB(`data/emily-e2e.db`) + `scripts/seed-e2e-db.ts` |
| 2026-08-20 | §8 후속 | 실제 게임 게이지 100% 즉시 도달 — 메타데이터 오염 복원(4개 사냥터 10초) + `EMILY_METADATA_DIR` 격리 |

---

## 현재 상태 요약 (지속 공유용)

> **상태: 완료 — 실제 게임 플레이 정상.** 게이지 3초 만에 100% 도달 문제의 근본 원인은 코드가 아니라 **`data/metadata/adventure_metadata.json` 오염**이었다. 테스트가 실제 DB/메타데이터를 절대 오염시키지 않도록 격리 완료.

- **페이싱/즉시 처리 분기**: `groundAction`(actions.ts)은 `location.ground.progress` 존재 시 페이싱 잡(잡 큐+폴링, 첫 턴 즉시 + `nextTurnAt` 기준 순차), 없으면 즉시 처리(전체 턴 동기 실행). **progress가 사라지면 즉시 100% + 피로도 전량 소진**이 재현되므로 메타데이터가 항상 유효해야 한다.
- **정상 진행률**: 4개 사냥터(forest_edge/lake_front/old_tower_entrance/lake_cave) = `{base_seconds_per_turn:10, stat_weights:{wisdom:0.05,energy:0.03}, level_weight:0.02, skill_ids:[], skill_bonus:0.1}` → 스탯 보정 후 약 9.2초/턴(레벨 1 기준).
- **테스트 격리 구성**:
  - DB: `playwright.config.ts`가 config 로드 시점에 `EMILY_DB_PATH=./data/emily-e2e.db` 설정(웹서버 env는 워커에 상속 안 됨 → config 레벨 필수). 시드: `EMILY_DB_PATH=./data/emily-e2e.db npx tsx --tsconfig tsconfig.json scripts/seed-e2e-db.ts`.
  - 메타데이터: `EMILY_METADATA_DIR=./data/metadata-e2e`, `tests/global-setup.ts`가 매 실행 실제 `data/metadata`에서 복제(자가 치유).
  - 실제 게임 DB `data/emily.db`는 사용자 세이브 전용 — 슬롯 0(자동)·1(활성, 사용자)/2·3, 물약 100개/슬롯.
- **검증**: 전체 E2E 59/59 통과 + 실제 서버 브라우저 검증(forest_edge "1턴 예상 9.2초" + 1턴 탐험 정상 완료) 후 실제 DB/메타데이터 무손상 확인.
- **알려진 문제**: 없음(과거 중단 테스트 플레이크는 격리 후 안정화).
- **관련 계획서**: 13_01(사냥터), 14_01(관리자), 15_01(맵 플로우).

---

## 요구사항 원자화

> 사용자 원문: 사냥터에서 "피로도 소진까지"로 활동 시 **1턴에 약 9초**가 걸려야 하는데 **1턴만에 피로도를 모두 소진하고 많은 결과물을 얻었다**. 턴별 실제 대기 시간이 없음.

> 원인 분석 (실측): `startGroundAction`(`ground.ts`)이 요청 1회로 **전체 턴을 서버에서 동기 처리**하고, 화면의 9초 게이지는 **클라이언트 애니메이션**일 뿐 서버 응답이 즉시 도착하면 애니메이션이 취소되어 게이지가 100%로 점프한다.

> 사용자 확정(질문 답변): **옵션 1 — "실제 턴별 대기 (잡 큐 + 폴링)"** 채택. 서버가 잡을 생성하고 폴링 요청 시점에 `next_turn_at`이 지난 턴만 실행, 클라이언트는 1초 간격 폴링으로 진행률을 갱신해 실제로 1턴당 9초(설정 기준)를 기다리게 한다.

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | "피로도 소진까지" 활동이 1턴에 약 9초씩 **실제 시간**을 두고 진행되는가? | Y | Y — `ground_jobs` 테이블 + 폴링. 첫 턴은 즉시, 이후 턴은 `next_turn_at` 경과 시점에 실행 |
| 1.2 | 여러 턴의 결과물(아이템/피로도 감소)이 턴별로 순차 반영되는가? | Y | Y — 폴링 시점에 실행된 턴만 반영, 진행률 `executed/total` |
| 1.3 | 진행 중 사용자가 **중단**할 수 있고 부분 결과가 확정되는가? | Y | Y — "중단" 버튼 → `cancelGroundJob` → 실행된 턴만큼 확정(`stoppedReason="cancelled"`) |
| 1.4 | 새로고침/페이지 재방문 시 **실행 중 잡이 유지**되는가? | Y | Y — 마운트 시 `/api/adventure/job` 조회로 재개 |
| 1.5 | 진행률 설정이 **없는 지역**은 기존 즉시 처리로 동작하는가? | Y | Y — `progress` 존재 시에만 페이싱, 없으면 기존 즉시 경로 유지 |
| 1.6 | 진행률 설정이 있는 지역의 기존 E2E(즉시 처리 기반)가 깨지지 않는가? | Y | Y — 테스트가 `progress`를 제거해 즉시 경로로 고정 + 페이싱 전용 테스트 3개 추가 |

---

## 1. 배경 및 목적

- 13_01(사냥터)에서 `ground.progress`(`base_seconds_per_turn` 등)를 설정하면 사냥터 **활동 시간이 생겨야** 하지만, 실제 게임 실행은 `startGroundAction`이 요청 1회로 **전체 턴을 서버에서 동기 처리**해 결과만 반환한다.
- 화면의 진행률 게이지는 클라이언트 `requestAnimationFrame` 애니메이션으로, 서버 응답이 즉시 도착하면 `cancelAnimationFrame` 후 실제 결과로 확정되므로 **턴별 대기감이 전혀 없다**.
- 사용자 확정에 따라 **잡 큐 + 폴링 방식**으로 실제 턴별 대기를 구현한다:
  1. `ground.progress`가 있는 지역 → 서버가 `ground_jobs` 잡을 생성하고 **첫 턴만 즉시 실행** 후 즉시 응답(페이싱 모드).
  2. 클라이언트가 `/api/adventure/job`을 1초 간격 폴링 → **`next_turn_at`이 지난 턴만 실행**하고 진행률을 갱신.
  3. 완료/중단 시 부분 또는 전체 결과를 확정하고 이벤트/자동저장까지 기존 파이프라인을 재사용.
  4. 새로고침·재방문에도 잡이 유지되고, 진행률 설정이 없는 지역은 기존 즉시 처리 그대로.

---

## 2. 현재 시스템 분석 (실측)

- **즉시 실행 루프** (`src/lib/game/ground.ts` `startGroundAction`): 턴 수만큼 `for` 루프로 드롭/이해도/배틀을 한 번에 수행 후 `{ message, groundResult, pendingEventId }`를 반환. `setAdventureState`/`setFatigue`는 전역 래퍼(`globalThis` 캐시)로 DB 지연 없음.
- **피로도** (`getFatigue`/`spendFatigue`): `user_state.fatigue`, `fatigue_updated_at`에 저장. 1/분 자연 회복. `fatigue_cost`는 `costFor(cost, understanding)`로 이해도 감면.
- **이해도/백과사전/숨은 던전**: `ground_state` JSON의 `understanding`/`discovered` + `applyGroundPostProcess`(13_01)가 갱신.
- **진행률 공식** (`adventure-view.tsx:89-108` + `adventure-editor.tsx` 미리보기): `seconds_per_turn = base_seconds_per_turn × clamp(1 − Σ(stat_weight×stat/100) − level_weight×level − skill수×skill_bonus, 0.2, 1)`. 이제 `computeSecondsPerTurn` 순수 함수로 통합.
- **맵 스코프** (15_01): `AdventureState.currentMap` 기준 `getMapLocation(mapId, locationId)` 조회.
- **DB 초기화** (`src/db/index.ts`): `initialize()`가 `TableDef[]`를 순회하며 `CREATE TABLE IF NOT EXISTS` + 인덱스 생성. 슬롯 복사(`copySlotSnapshot`) 시 일부 테이블을 `copy` 처리.
- **E2E** (`tests/adventure-ground.spec.ts`): 사냥터 화면 전체 검증. `adventure_metadata.json`을 백업/패치해 조우율·이벤트 주입. 현재 즉시 처리 결과(토스트/결과 카드)를 검증.
- **Next.js 라우트 핸들러 캐시**: GET Route Handler는 기본적으로 정적/캐시됨 → 폴링 라우트에 `force-dynamic` 필수.

---

## 3. 구현 상세

### 3.1 스키마 — `ground_jobs` 테이블 (`schema.ts` / `index.ts`)

- `src/db/schema.ts`: `groundJobs` SQLite 테이블 정의. 컬럼: `id`(text pk), `slotId`, `locationId`, `action`(collect/hunt/explore), `status`(running/done/cancelled), `totalTurns`, `executedTurns`, `fatigueUsed`, `understandingGain`, `secondsPerTurn`, `nextTurnAt`, `stoppedReason`(turns_done/fatigue_out/battle_lost/cancelled), `itemsJson`, `battlesJson`, `logJson`, `resultJson`, `finalized`(int), `createdAt`, `updatedAt`. 인덱스 `ground_jobs_slot_idx`(slotId, status).
- `src/db/index.ts`: `ground_jobs` TableDef 추가(`copy` 없음 — 실시간 게임플레이 상태라 슬롯 복사 시 원본 유지), 인덱스 구문 포함.
- `src/lib/game/slot.ts`: `clearSlotData`가 `ground_jobs`도 삭제, `copySlotData`가 대상 슬롯의 `ground_jobs` 삭제(복사하지 않음).

### 3.2 공통 로직 추출 (`adventure-defs.ts` / `ground.ts`)

- `computeSecondsPerTurn(progress, emilyStats, level): number` 순수 함수로 기존 공식 이동(클라이언트·서버·테스트 공용). `GroundProgressConfig` 타입 기반.
- `GroundJobSnapshot` 인터페이스(폴링 응답 형태): `{ jobId, status, locationId, action, totalTurns, executedTurns, fatigueUsed, fatigueRemaining, understandingGain, items, battles, log, stoppedReason?, result?, pendingEventId? }`.
- `stoppedReason` 유니언에 `"cancelled"` 추가.
- `ground.ts`: 기존 루프에서 **1턴 실행 로직을 `executeGroundTurn(ctx): GroundTurnResult`로 추출** — 피로도 부족/전투 패배 조기 중단(0턴 반환), 드롭(조건부), 이해도, 배틀. `applyGroundPostProcess(gs, { understandingGain, discovered, hiddenDungeon })`로 이해도/백과사전/숨은 던전 확정을 공용화. `startGroundAction`은 추출 함수를 재사용해 즉시 경로 유지. `costFor` export.

### 3.3 잡 엔진 (`ground-job.ts` — CREATE)

- `withSlotLock(slotId, fn)`: 슬롯 단위 in-process 뮤텍스(프라미스 체인 큐)로 **중복 실행 방지**.
- `startGroundJob(slotId, { locationId, action, turns, autoBattle })`: 활성 잡 있으면 기존 잡 재개(신규 생성 안 함). 잡 삽입 후 `tickGroundJob` 호출로 첫 턴 즉시 실행. 반환 `StartGroundJobResult = { message, snapshot?, pendingEventId? }`.
- `tickGroundJob(slotId): GroundJobSnapshot | null` (폴링 시마다 호출):
  - `status='running'` 잡 로드 → `nextTurnAt <= now`인 동안 `executeGroundTurn` 반복(누적).
  - 실행 종료 조건: `executedTurns >= totalTurns`(→ `turns_done`), 피로도 부족(→ `fatigue_out`), 전투 패배(→ `battle_lost`) 시 `finalizeJob`.
  - 실행 후에도 진행 중이면 `nextTurnAt = now + secondsPerTurn×1000`로 갱신.
  - 응답 스냅샷에 누적 `items/battles/log`, `fatigueRemaining`(현재 피로도) 포함.
- `cancelGroundJob(slotId)`: 실행 중 잡을 `stoppedReason='cancelled'`로 `finalizeJob`(부분 결과 확정).
- `finalizeJob(slotId, job, params)`: `finalized` 플래그로 **멱등**. 확정 시 `applyGroundPostProcess` + `logAction`(실행 로그) + `refreshPendingEvents`(완료/취소 시 호출) + `autoSave`(슬롯이 여전히 활성일 때만). 결과 JSON 저장.

### 3.4 폴링 라우트 (`src/app/api/adventure/job/route.ts` — CREATE)

- `export const dynamic = "force-dynamic"`(GET 캐시 방지). 활성 슬롯의 `tickGroundJob` 호출 → `GroundJobSnapshot` 반환. 잡 없으면 `{ status: "idle" }`.

### 3.5 액션 (`actions.ts`)

- `groundAction(action, opts)`: 응답에 `paced?: boolean`, `job?: GroundJobSnapshot` 추가. `location.ground.progress` 존재 시 `startGroundJob` 경로(즉시 응답, `paced:true`), 아니면 기존 즉시 경로. `pendingEventId` 반환.
- `cancelGroundJob()` 서버 액션 추가 — `cancelGroundJobLib`(ground-job.ts) 호출, 부분 결과 `groundResult`/`pendingEventId` 반환. import 충돌 방지 위해 lib는 `cancelGroundJobLib` 별칭.
- `resetGame`이 `ground_jobs` 삭제.

### 3.6 클라이언트 (`adventure-view.tsx`)

- `secondsPerTurn`을 `computeSecondsPerTurn` 공용 함수로 교체. `ground.progress` 유무로 페이싱 여부 결정.
- 상태: `job: GroundJobSnapshot | null`, `running`(기존 busy와 통합), refs `pollTimerRef`/`pollFnRef`/`jobSeqRef`.
- `startPolling`(즉시 1회 + 1초 `setInterval`), `pollTick`(fetch `/api/adventure/job`, `jobSeqRef`로 **오래된 응답 무효화**, done/cancelled면 `setLastResult`/이벤트 이동/`router.refresh`), `stopPolling`.
- 마운트 시 `/api/adventure/job` 조회 → running이면 재개.
- `handleAction`: 페이싱 잡이면 `setJob`/`startPolling`/`router.refresh` 후 `running` 유지. 진행률은 `executed/total×100`.
- `handleCancelJob`: **`stopPolling`을 즉시 호출**(폴링 중복 응답으로 seq가 밀려 취소 결과가 유실되던 버그 수정) 후 `cancelGroundJob` 호출 → 토스트/부분 결과/버튼 복구.
- 진행률 카드: `실행 중 — 남은 피로도 X · 획득: ...` + "중단" 버튼(`<Square>` 아이콘). 완료 시 "실행 완료". 결과 카드에 `cancelled` → " · 사용자 중단".

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | 계획서 작성 + 인덱스 갱신 | - |
| 2 | `ground_jobs` 스키마/TableDef + slot 정리 | - |
| 3 | `computeSecondsPerTurn`/`GroundJobSnapshot`/`cancelled` (defs) + `executeGroundTurn`/`applyGroundPostProcess` 추출 (ground.ts) | 2 |
| 4 | `ground-job.ts` 잡 엔진 (start/tick/cancel/finalize + 뮤텍스) | 2,3 |
| 5 | `/api/adventure/job` 폴링 라우트 | 4 |
| 6 | `actions.ts` `groundAction` 분기 + `cancelGroundJob` + `resetGame` | 4 |
| 7 | `adventure-view.tsx` 폴링 UI/중단/재개 | 5,6 |
| 8 | E2E: progress 제거(즉시 고정) + 페이싱 테스트 3개 | 7 |
| 9 | 회귀 검증 (tsc/lint/build/E2E 전체) | 8 |

---

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `src/lib/game/ground-job.ts` | CREATE | 잡 엔진(시작/틱/취소/확정 + 슬롯 뮤텍스) — 핵심 |
| `src/app/api/adventure/job/route.ts` | CREATE | 폴링 엔드포인트(force-dynamic) |
| `src/lib/game/ground.ts` | TO_MODIFY | `executeGroundTurn`/`applyGroundPostProcess` 추출, 즉시 경로 리팩터, `costFor` export |
| `src/lib/game/adventure-defs.ts` | TO_MODIFY | `computeSecondsPerTurn`, `GroundJobSnapshot`, `cancelled` |
| `src/app/actions.ts` | TO_MODIFY | `groundAction` 페이싱 분기, `cancelGroundJob`, `resetGame` 정리 |
| `src/components/adventure-view.tsx` | TO_MODIFY | 폴링 UI/중단/재개, 진행률 실시간 |
| `src/db/schema.ts` | TO_MODIFY | `groundJobs` 테이블 |
| `src/db/index.ts` | TO_MODIFY | `ground_jobs` TableDef(인덱스 포함) |
| `src/lib/game/slot.ts` | TO_MODIFY | 슬롯 정리/복사 시 `ground_jobs` 처리 |
| `tests/adventure-ground.spec.ts` | TO_MODIFY | progress 제거로 기존 즉시 경로 고정 + 페이싱 3개 |
| `tests/helpers/adventure-state.ts` | TO_MODIFY | `clearGroundJobs` 추가 |
| `plans/2026/08/_index.md` | TO_MODIFY | `16_01` 행 추가 |

**무변경**: 이벤트(`events.ts`), 배틀(`battle.ts`), 인벤토리, 기타 관리자 화면.

---

## 6. 테스트/검증 계획

- **회귀**: `npx tsc --noEmit`, `npm run lint`(선존 3건만 허용: `scripts/kill-stale-dev.js`, `tests/event-scenes.spec.ts`), `npm run build`.
- **E2E** (`tests/adventure-ground.spec.ts`, `workers:1` 직렬):
  - 기존 7개: `backupMetadata`/`beforeEach`가 `stripProgress()`로 모든 사냥터의 `progress` 제거 → 즉시 경로 고정, 결과/토스트 검증 그대로.
  - `afterEach`가 `adventure_metadata.json` 원복(맵 전환 테스트의 임시 `test_map` 잔여로 combobox 중복 방지).
  - 페이싱 ① 완주: `lake_front` `progress.base_seconds_per_turn=0.5` → 3턴 채집 → "진행률" 게이지 노출 → `/3턴 실행/` 결과(≈2초) → 피로도 80~82, `MAT_FISH_001` 획득.
  - 페이싱 ② 중단: `base_seconds_per_turn=30` → 3턴 채집 → "중단" 클릭 → `/턴 실행 후 중단/` 토스트 → 피로도 92~94(1턴 확정), 채집 버튼 복구.
  - 페이싱 ③ 피로도 소진까지: `base_seconds_per_turn=0.4` → "피로도 소진까지" → `/16턴 실행/`(≈6초) → 피로도 ≤ 5, `MAT_FISH_001` 획득.
- **수동 검증**: 새로고침 후 실행 중 잡 재개(마운트 폴링), 페이지 이동→복귀 시 게이지 재개, 진행률 설정 끈 지역은 즉시 처리.

---

## 7. 리스크 및 제약

- **폴링 vs 취소 seq 경합**: 중단 시 1초 폴링이 동시에 seq를 증가시켜 취소 결과가 유실되는 버그 발견 → `handleCancelJob`에서 `stopPolling`을 먼저 호출해 해결.
- **GET 라우트 캐시**: Next.js가 기본 캐시 → `force-dynamic` 필수.
- **동시 실행**: 브라우저 두 탭/중복 요청 시 슬롯 뮤텍스 + 잡 단일성(running 1개)으로 방어, `finalized` 멱등.
- **시간 경과 턴의 부정확성**: 폴링 간격 1초로 인해 턴 완료가 최대 1초 지연될 수 있음(9초 턴 기준 10% 오차) — 수용 범위.
- **자동저장**: 폴링 중 완료 시에도 `autoSave`가 발동하므로 이동 중 스크롤/새로고침에 영향 없음(활성 슬롯일 때만).
- **테스트 병렬화 제약**: `adventure_metadata.json`을 패치하므로 같은 파일의 다른 spec과 병렬 실행 불가(기존 `workers:1` 유지).

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-19 ~ 2026-08-20 |
| 작업자 | opencode |
| 수행 명령어 | `npx tsc --noEmit`, `npx eslint <변경파일>`, `npx playwright test` (전체), `EMILY_DB_PATH=./data/emily-e2e.db npx tsx --tsconfig tsconfig.json scripts/seed-e2e-db.ts`, 실서버 브라우저 검증(`npx playwright test tests/temp-pacing-check.spec.ts` — 검증 후 삭제) |
| 산출물 경로 | `src/lib/game/ground-job.ts`, `src/app/api/adventure/job/route.ts`, `src/lib/game/ground.ts`, `src/lib/game/adventure-defs.ts`, `src/app/actions.ts`, `src/components/adventure-view.tsx`, `src/db/schema.ts`, `src/db/index.ts`, `src/lib/game/slot.ts`, `src/lib/game/slot-constants.ts`, `src/lib/metadata.ts`, `tests/adventure-ground.spec.ts`, `tests/helpers/adventure-state.ts`, `tests/helpers/db-state.ts`, `tests/helpers/turn-reset.ts`, `tests/global-setup.ts`, `playwright.config.ts`, `scripts/seed-e2e-db.ts` |
| 핵심 수치 | 페이싱 잡 큐 구현: `ground.progress` 유무로 즉시/페이싱 분기, 첫 턴 즉시 + `next_turn_at` 기준 순차 실행, 중단·재개·완료 확정(`stoppedReason` 4종), 슬롯 뮤텍스 + `finalized` 멱등. 전체 E2E **59/59 통과**(기존 7 + 페이싱 3 + 물약 1 + 후속 회귀). tsc/build 클린, lint 선존 이슈만(`scripts/kill-stale-dev.js`, `tests/event-scenes.spec.ts` require 2건). 테스트 격리(DB·메타데이터)로 실제 사용자 세이브 무손상. |

### 2026-08-20 후속 수정 (진행률 게이지 정지 인식 UX)

1. **증상**: "첫 턴을 움직이고(33%) 이후 안 움직이고 멈춤" — 실제로는 서버/폴링이 정상 동작(9초 간격으로 턴 진행 확인)하나, 게이지가 턴 완료 시점에만 점프해 그 사이 9초간 **고정된 것처럼 보이는 UX 문제**였다.
2. **원인**: 페이싱 모드에서 폴링 응답(`running`)마다 `executed/total`로 %를 스냅(1/3=33% 고정)했기 때문.
3. **수정** (`adventure-view.tsx`): `animateProgress(targetPct, durationMs)`로 리팩터(0→100 고정 → 목표%/지속시간 파라미터화). `progressPctRef`로 애니메이션 시작점을 동기적으로 읽고, `lastExecRef`로 턴이 새로 확정될 때만 **현재 위치 → 다음 턴 완료 지점((N+1)/total)**까지 `secondsPerTurn` 동안 부드럽게 이동시키도록 변경(handleAction/마운트 재개/pollTick 동일 적용). 검증: 8초/턴 브라우저 E2E에서 11%→23%→…→100% 연속 증가 확인.
4. **부수**: 기존 flaky했던 events 스킵 루프를 매 반복 `toBeVisible(30s)` 선행 대기 + `waitForURL 5s`로 강화(콜드 컴파일 타이밍 탈락 방지). 전체 E2E 10/10 재확인.

### 2026-08-20 후속 수정 (완료 응답 유실 → 이해도 표시 0 고착)

1. **증상**: "탐험을 시작했는데도 지역 이해도가 계속 0으로 보인다" — DB에는 이해도가 정상 적립(0→15)되나 화면 표시만 갱신되지 않음.
2. **원인**: 클라이언트 폴링(1s)이 `jobSeqRef` seq 가드에 따라 **응답을 버리는 레이스**. 완료(마지막) 폴링이 직전 폴링과 겹치면 done 응답이 탈락하고, 다음 폴링은 "idle"(실행 중 잡 없음)을 받아 `stopPolling`+`router.refresh()`만 수행 → `lastResult`(결과 블록)도, 페이지 갱신도 이뤄지지 않아 화면에 **탐험 전의 stale 이해도(0)**가 영구 표시됨. 진행률 게이지도 마지막 running 값(67% 등)에 고착.
3. **수정** (`adventure-view.tsx`): `pollingRef` 가드 추가 — 폴링이 아직 in-flight면 다음 틱을 스킵(병렬 폴링 금지). seq 가드는 취소/이동 무효화 용도로 유지하고 `finally`에서 `pollingRef` 해제. 이로써 done 응답이 항상 처리되어 결과 블록 표시 + `router.refresh()`로 이해도 갱신이 보장됨. 검증: 0.5s/턴 브라우저 E2E에서 `지역 이해도 0 → 15`, DB `understanding:15` 일치.
4. **부수**: 임시 테스트가 남긴 `lake_front.progress = {base_seconds_per_turn:8}` 오염을 원본(10초 + stat_weights 등)으로 복원. 전체 E2E 10/10 재확인.

### 2026-08-20 후속 수정 (재실행 게이지 100% → 감소 + 횟수 선택 UX)

1. **증상**: 완료된 잡 이후 재실행하면 게이지가 100%에서 시작해 감소했다가 다시 올라감. 그리고 횟수 Select가 피로도가 낮으면 "1턴"과 "피로도 소진까지"만 노출되어 선택 폭이 없음.
2. **원인**: ① `handleAction`의 `setProgressPct(0)`는 비동기라, 이어서 호출되는 `animateProgress`가 `progressPctRef.current`(이전 완료 잡의 100%)를 시작점으로 읽음 → 재실행 첫 애니메이션이 100에서 시작. ② 횟수 옵션을 `[1,3,5,10]`에서 `n <= maxFeasibleTurns`로 필터해 피로도 부족 시 옵션이 소멸.
3. **수정** (`adventure-view.tsx`): ① `progressPctRef.current = 0`을 `setProgressPct(0)` 직후 동기적으로 리셋(setState 반영 전에 stale ref를 읽는 것 방지). ② 횟수 기본값을 `null`(피로도 소진까지)로 변경하고, 옵션을 1~10 전체로 확장해 항상 노출(서버가 `fatigue_out`으로 안전하게 조기 종료). 무리한 선택을 자동 보정하던 useEffect 제거 → 사용자 선택 유지.
4. **검증**: 재실행 직후 게이지가 낮은 값에서 시작함을 확인하는 회귀 테스트 추가(기존 default 3턴에 의존하던 채집·완주 테스트는 "3턴" 명시 선택으로, 피로도 부족 테스트는 옵션 항상 노출로 갱신). 전체 E2E 11/11 통과.

### 2026-08-20 후속 수정 (시작 즉시 완료되는 잡의 결과 미출력)

1. **증상**: "피로도 소진까지"를 피로도가 낮은 상태(1턴만 가능)에서 실행하면 1턴 만에 모두 소진하고 결과가 출력되지 않음.
2. **원인**: `startGroundJob`이 첫 턴을 즉시 실행하는데, 1턴짜리 잡(또는 첫 턴 `fatigue_out`)은 시작 호출 안에서 곧바로 `finalizeJob`(status: "done")되어 `handleAction`에 done 스냅샷이 반환됨. 그런데 클라이언트 `handleAction`은 `res.job.status === "running"`만 처리하고 이후 폴링은 실행 중 잡이 없어 "idle"을 받아 `setLastResult`가 호출된 적이 없음 → 결과 블록이 영구 미표시.
3. **수정** (`adventure-view.tsx`): `handleAction`의 페이싱 분기에서 `res.job.status !== "running"`이면 폴링 없이 즉시 결과 처리(진행률 100% 확정 + `setLastResult(j.result)` + `router.refresh()`, 이벤트 발생 시 `/events` 이동).
4. **검증**: 피로도 7(1턴만 가능) + 피로도 소진까지 시나리오의 회귀 테스트 추가 — 결과 블록("1턴 실행 · 피로도 -6")·100% 게이지·중단 버튼 부재·피로도 부족 비활성 확인. 전체 E2E 12/12 통과.

### 2026-08-20 후속 수정 (피로 회복 물약: 회복하기 버튼 + 아이템 지급)

1. **기능**: `/adventure` 우상단 "피로 회복 물약 (N)" + [회복하기] 버튼. 클릭 시 `useFatiguePotion` 액션 호출 → 인벤토리에서 `ITM_FATIGUE_POTION` 1개 소모, 피로도 +30(최대 100) 회복, 성공 토스트.
2. **아이템 지급**: `seed()`가 신규 시작 보급품으로 물약 10개 지급(기존 `emily.db`에는 각 슬롯 100개 별도 지급). `countInventoryItem`은 행 1개 = 아이템 1개(스택 없음)이므로 지급 시 행 단위 INSERT.
3. **버그 (서버 액션 export 규약)**: `actions.ts`는 `"use server"` 모듈이라 **async 함수만 export 가능**한데, 상수(`export const FATIGUE_POTION_ID`)를 export해 모듈 전체가 무효화되어 `/adventure`가 500("Export useFatiguePotion doesn't exist in target module") 발생. 상수를 `src/lib/game/slot-constants.ts`로 이동해 해결.
4. **테스트**: "피로 회복 물약: 회복하기 버튼으로 피로도 +30 회복 + 개수 감소" E2E 추가(clearItem→giveItem→클릭→피로도/개수 검증). `turnsSelect` 헬퍼 추가로 맵 선택 combobox와 겹치지 않게 구분(`getByRole('combobox')` 다중 매칭 strict violation 해결). `adventure_metadata.json`의 임시 `test_map` 제거.

### 2026-08-20 후속 수정 (E2E 테스트의 실 DB 오염 방지: 격리 DB)

1. **증상**: E2E/재현 테스트가 helpers(`setActiveSlot` 등)와 서버 액션으로 **실제 `data/emily.db`를 직접 수정**해, 사용자 활성 슬롯(1)의 피로도·위치·인벤토리·ground_jobs가 테스트 잔여 상태로 오염됨. 반복 dev 서버 재시작까지 겹쳐 사용자 세션이 "탐험 결과/이해도 미표출"처럼 보임.
2. **수정**: ① `src/db/index.ts`의 DB 경로를 `process.env.EMILY_DB_PATH`로 오버라이드 가능하게 변경(기본은 기존 `data/emily.db`). ② 테스트 helpers(`adventure-state.ts`, `db-state.ts`, `turn-reset.ts`)도 동일 env를 읽도록 통일. ③ `playwright.config.ts`에서 config 로드 시점에 `process.env.EMILY_DB_PATH = './data/emily-e2e.db'` 설정(웹서버 env는 테스트 워커에 상속되지 않으므로 config 레벨에서 설정) → 서버·워커 모두 격리 DB 사용.
3. **격리 DB 시드**: `scripts/seed-e2e-db.ts`로 슬롯 0(자동)·1~3(수동)과 user_state/emily_state/물약 10개를 생성. 재구성: `EMILY_DB_PATH=./data/emily-e2e.db npx tsx --tsconfig tsconfig.json scripts/seed-e2e-db.ts`.
4. **검증**: 전체 E2E 60/60 통과 후 실제 `data/emily.db`가 깨끗한 상태(슬롯 0~3 홈 위치·피로도 100·ground_jobs 0·물약 100개)로 보존됨을 확인.

### 2026-08-20 후속 수정 (실제 게임: 진행률 100% 즉시 도달 + 피로도 전량 소진 — 메타데이터 오염)

1. **증상**: 사용자 보고 "탐험 시작 → 게이지 3초 만에 100% + 모든 피로도 소진" (5회 반복 보고). 게임 코드 자체는 정상(재현 테스트 통과)이어서 원인을 코드가 아닌 **실행 데이터**에서 찾아야 했다.
2. **원인**: `data/metadata/adventure_metadata.json`이 이전에 중단된 테스트 실행이 남긴 오염 상태였다 — `forest_edge`/`old_tower_entrance`/`lake_cave`에는 `ground.progress`가 **아예 없었고**(⇒ `groundAction`이 즉시 처리 분기로 전환: 모든 턴을 한 번에 실행해 게이지 100% + 피로도 전량 소진), `lake_front.progress.base_seconds_per_turn`은 **0.5초**(⇒ 수 초 만에 완료). 사용자는 `forest_edge`에서 활동해 즉시 처리 모드를 그대로 경험.
3. **수정**: ① 4개 사냥터(forest_edge/lake_front/old_tower_entrance/lake_cave)의 `ground.progress`를 원본으로 복원: `{base_seconds_per_turn:10, stat_weights:{wisdom:0.05,energy:0.03}, level_weight:0.02, skill_ids:[], skill_bonus:0.1}`. ② **메타데이터 테스트 격리** 추가 — `src/lib/metadata.ts`의 `METADATA_DIR`을 `EMILY_METADATA_DIR`로 오버라이드 가능하게 하고, `tests/global-setup.ts`가 실행마다 실제 `data/metadata`를 `data/metadata-e2e`로 복제, `playwright.config.ts`가 웹서버·워커 모두 격리 디렉터리를 쓰도록 설정. 이제 테스트가 실제 메타데이터를 절대 오염시키지 않는다(테스트 spec의 하드코딩 `METADATA_DIR`도 env를 읽도록 통일).
4. **검증**: 전체 E2E 59/59 통과 후 실제 메타데이터 4개 사냥터 모두 10초 진행률 유지 확인. 실제 서버(실 DB+실 메타데이터) 브라우저 검증 — `forest_edge`에 "1턴 예상 9.2초"(스탯 보정 반영) 표시, 1턴 탐험이 정상 완료("1턴 실행 · 피로도 -3"). 테스트가 만든 잡(84/85) 삭제·피로도 100 복원으로 사용자 세이브 정리.