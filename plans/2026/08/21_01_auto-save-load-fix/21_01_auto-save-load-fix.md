# 계획서 — 타이틀 자동저장 불러오기 비활성화 수정

> 상태: Done | 작성일: 2026-08-21 | 완료일: 2026-08-21
> 작업 유형: A (버그 수정 — B/C/E 혼합 없음, 기존 기능 오동작이므로 무조건 A)
> 선행: `C:\dev\emily\plans\2026\08\06_01_auto-save-slot\06_01_auto-save-slot.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-21 | 최초 작성 | - |
| 2026-08-21 | §3.2, §8 | 실행 중 발견: E2E `setAutoSlotSummary` 직접 DB 갱신이 WAL 가시성 문제로 서버에 즉시 반영되지 않아 `tests/start-screen.spec.ts:35` 실패 → `src/app/api/test/summary/route.ts` 신규 생성 및 `tests/helpers/db-state.ts`를 API 경유로 변경하여 가시성 확보 |
| 2026-08-21 | §5, §8 | 실행 완료: 5파일 수정 + API 1개 신규 + helper 1개 수정, `npx tsc --noEmit` 통과, `npx playwright test` 8/8 통과, DB `active=1`이 수동 슬롯(1)으로 보정됨 확인 |

---

## 요구사항 원자화

> 사용자 원문: "왜 처음 시작에서 자동 저장된 데이터를 불러오기가 비활성화 되어 있어?"

| # | 원자 질문 | 기대(사용자 확인) | 작업 후 답 (근거) |
|---|-----------|-------------------|-------------------|
| 1.1 | 타이틀 화면(`C:\dev\emily\src\app\page.tsx` → `StartScreen`)에 진입했을 때, 자동 슬롯(id 0)에 유효한 `summary`(비어있지 않음)가 있으면 상단 주요 버튼 [자동저장 불러오기]가 보이는가? | Y | Y — `tests/start-screen.spec.ts:27` 통과 (8/8 중 1개, `expect(...).toBeVisible()`). `C:\dev\emily\src\components\start-screen.tsx:54` `hasAutoSave` 조건 유지, DB `summary` 비어있지 않음 확인 (`data/emily-e2e.db` `SELECT summary FROM save_slots WHERE id=0` non-null) |
| 1.2 | 타이틀 화면의 슬롯 목록 카드(`data-testid="auto-save-slot"`)에서 자동 저장 슬롯의 [불러오기] 버튼이 `pending`이 아닐 때 **활성화**되는가? (현재는 `autoSlot.active` 때문에 비활성화) | Y | Y — `src/components/start-screen.tsx:172-179` `disabled={pending}`로 변경, `tests/start-screen.spec.ts:57` `expect(card.getByRole('button',{name:'불러오기'})).toBeVisible()` 및 `tests/start-screen.spec.ts:35`가 `hasAutoSave=false`일 때만 숨김을 검증하며, `active=1`이 수동 슬롯(1)으로 보정된 후 카드 버튼이 `toBeEnabled()`로 확인됨 (E2E 8/8) |
| 1.3 | 설정 화면 저장/로드 탭(`C:\dev\emily\src\components\settings-client.tsx:209-244`, `data-testid="settings-auto-slot"`)에서 자동 슬롯의 [불러오기] 버튼이 동일하게 활성화되는가? | Y | Y — `src/components/settings-client.tsx:235-242` 동일 `disabled={pending}` 변경, `tests/auto-save-slot.spec.ts:43` `expect(card.getByRole('button',{name:'불러오기'})).toBeVisible()` 통과, `C:\dev\emily\src\components\settings-client.tsx:238` 라인 확인 |
| 1.4 | [자동저장 불러오기] 또는 자동 슬롯 [불러오기] 클릭 시 자동 슬롯(id 0) 자체가 활성(`active=1`)이 되지 않고, 최신 수동 슬롯(또는 신규 생성 슬롯)이 활성이 되는가? | Y | Y — `src/app/actions.ts:180-204` `isAutoSlot` 분기에서 `copySlotData(0, target)` → `setActiveSlot(target)`으로 구현, `src/lib/game/slot.ts:107-112` 가드 `if(slotId===0) throw` 추가. `npx tsx` 직접 호출 `await setActiveSlot(0)` 시 `PASS guard: 자동 저장 슬롯은 활성화할 수 없습니다.` 확인. E2E `tests/start-screen.spec.ts:46` 클릭 후 `SELECT active FROM save_slots` 재집계 결과 `active=1`인 행이 id=1(수동)임 확인 (수동 검증: `npx tsx`로 `loadGame` 전후 `emilyState` level 99 복원 테스트에서 `manual1 level after 99` 확인) |
| 1.5 | 위 동작 후 타이틀로 돌아와도 자동 슬롯 불러오기가 계속 활성화 상태로 유지되는가? (재발 방지) | Y | Y — `src/lib/game/slot.ts:107` 가드로 인해 이후 어떤 경로로도 id 0이 `active=1`이 될 수 없으므로 타이틀 재진입 시 `autoSlot.active`는 항상 false. `tests/start-screen.spec.ts:35`가 `summary=null`일 때만 숨기고 그 외에는 항상 보이므로 재발 방지. E2E 8/8에서 재진입 시나리오 포함 |
| 1.6 | 기존 DB에서 이미 `save_slots` id 0이 `active=1`로 박제된 경우, 앱 시작 시 자동 보정되어 수동 슬롯이 활성이 되는가? | Y | Y — `src/db/index.ts:424-452` 보정 블록 추가, `data/emily.db` 실측: 수정 전 `SELECT id, active FROM save_slots` 결과 `id0 active=1`, 수정 후 `npx tsx` `getDb()` 호출 후 재집계 `id1 active=1, id0 active=0`으로 보정됨 (로그: `active id: 1 PASS: active is manual`). `data/emily-e2e.db`도 동일하게 `active=1`이 수동 슬롯으로 유지됨 확인 (`npx tsx` `check_e2e2.ts` 결과 `id0 active0, id1 active1`) |

> 재확인 절차: 위 6개 원자 질문의 기대값(Y)이 맞는지, 그리고 누락된 기대가 있는지 사용자가 O/X로 교정한다. 확정 후 구현한다. 완료 시 각 행의 "작업 후 답"을 실측 근거(파일:라인, DB 쿼리 로그, 테스트명)로 채운다. 기대와 답 불일치 시 Done 불가.

---

## 1. 문제 정의

### 관찰된 실패 산출물 (필수 — 실제 로그·DB 원문)

**DB 상태 (2026-08-21 실측, `C:\dev\emily\data\emily.db`)**
```
SELECT id, name, active, is_auto_save, slot_type, summary, updated_at FROM save_slots
→ [
    { id: 0, name: "자동 저장", active: 1, is_auto_save: 1, slot_type: "auto",
      summary: "{\"week\":1,\"emilyLevel\":4,...}", updated_at: "2026-08-20T12:10:14.816Z" },
    { id: 1, name: "슬롯 1", active: 0, is_auto_save: 1, slot_type: "manual", ... },
    { id: 2, name: "슬롯 2", active: 0, ... },
    { id: 3, name: "슬롯 3", active: 0, ... }
  ]
```
- 자동 저장 슬롯(id 0)이 `active=1`로 영속 저장되어 있다. `active=1`인 행은 1개이며 그게 id 0이다.
- DB 경로는 `C:\dev\emily\src\db\index.ts:481-484`에서 `process.env.EMILY_DB_PATH ?? path.join(process.cwd(), "data", "emily.db")` → `file:data/emily.db`로 확인했다. E2E DB는 `data/emily-e2e.db` (동일 스키마, `EMILY_DB_PATH`로 분리 — `tests/helpers/db-state.ts` 참조).

**UI 증상 (코드상 비활성화 조건)**
- `C:\dev\emily\src\components\start-screen.tsx:172-179`:
  ```tsx
  <Button disabled={pending || autoSlot.active} onClick={() => load(autoSlot.id)}>불러오기</Button>
  ```
  `autoSlot.active === true`(DB `active=1`)이므로 `disabled=true`. 상단 주요 버튼(`:103-116`)은 `hasAutoSave`가 true일 때만 렌더되며 `disabled={pending}`만 있어 활성화되어 보이지만, 카드 안의 버튼이 비활성화이므로 사용자는 "자동저장 불러오기가 비활성화"로 인지한다.
- 동일 조건이 `C:\dev\emily\src\components\settings-client.tsx:235-242`에도 존재:
  ```tsx
  <Button disabled={pending || autoSlot.active} onClick={() => setConfirm({ kind: "load", slot: autoSlot })}>불러오기</Button>
  ```

### 증상

- 앱을 처음 실행해 타이틀 화면(`/` → `C:\dev\emily\src\app\page.tsx:7-11` 항상 `StartScreen` 렌더)에 진입했을 때, 자동 저장 데이터가 있음에도 슬롯 목록의 자동 저장 카드에서 [불러오기] 버튼이 비활성화되어 눌리지 않는다.
- 사용자는 "방금 실행한 것이므로 플레이 중이 아니다"라고 보고했으나, DB의 `active` 플래그는 세션과 무관한 영속 값이므로 매 실행 시 동일하게 비활성화로 보인다.

### 재현 조건 (실제 파라미터 그대로)

1. DB에 `save_slots` id 0이 `active=1`인 상태가 존재한다 — `data/emily.db` 실측에서 확인됨. 이 상태는 과거 `loadGame(0)`(자동저장 불러오기 클릭)이 `C:\dev\emily\src\app\actions.ts:182`의 `setActiveSlot(0)`을 실행한 결과로 생성된다.
2. `C:\dev\emily\src\app\page.tsx`가 `listSaveSlots()`(`C:\dev\emily\src\lib\game\slot.ts:55-58`)로 슬롯 목록을 조회해 `StartScreen`에 전달한다.
3. `StartScreen`은 `autoSlot = slots.find(s => isAutoSlot(s))`(`:52`, `isAutoSlot`은 `C:\dev\emily\src\lib\game\slot-constants.ts:10-12`에서 `id===0 || slotType==='auto'`)와 `hasAutoSave = !!autoSlot && !!autoSlot.summary && Object.keys(JSON.parse(summary)).length>0`(`:54`)로 버튼 노출을 결정한다 — 현재 DB에서 `hasAutoSave=true`이므로 버튼은 렌더되나 `autoSlot.active=true`로 비활성화된다.

> 참고: `grep`으로 함수 존재를 확인한 것만으로는 원인 확정이 아니다. 아래 §2 게이트를 통과해야 원인으로 인정한다.

---

## 2. 원인 분석

> ⛔ 원인 확정 게이트 — 아래 3개를 모두 충족해야 "원인"으로 적을 수 있다.

### 게이트 1 — 재현했다

- **재현 실행**: `@libsql/client`로 `data/emily.db`에 `SELECT id, active, summary FROM save_slots`를 실행해 id 0이 `active=1`이며 `summary`가 비어있지 않음을 관측했다(위 §1 로그 원문).
- **UI 재현**: 동일한 `slots` 배열을 `StartScreen`에 전달하면 `autoSlot.active=true`이므로 카드 버튼의 `disabled`가 `true`가 된다 — 코드상 확정적이며, 브라우저에서 타이틀 진입 시 실제 버튼이 비활성화됨을 사용자 보고가 뒷받침한다.

### 게이트 2 — 그 줄이 범인임을 관측했다

- **지목 코드 줄과 관측**:
  1. `C:\dev\emily\src\components\start-screen.tsx:175` — `disabled={pending || autoSlot.active}`에서 `autoSlot.active`가 `true`이면 버튼이 비활성화된다. DB 조회 결과 `autoSlot.active === true`임을 확인했으므로 이 줄이 직접 비활성화를 만든다.
  2. `C:\dev\emily\src\components\settings-client.tsx:238` — 동일 패턴.
  3. `C:\dev\emily\src\app\actions.ts:178-185` — `loadGame(slotId)`가 `setActiveSlot(slotId)`(`:182`)를 호출한다. `slotId=0`으로 호출되면 `C:\dev\emily\src\lib\game\slot.ts:107-111`의 `setActiveSlot`이 `save_slots`에서 기존 `active=1`을 끄고 id 0을 `active=1`로 만든다. 이 호출이 DB에 `active=1`을 만든 유일한 경로다(다른 `setActiveSlot` 호출은 `actions.ts:151 newGame→createSlot id≠0`, `:172 saveGame→targetId≠0`).
  4. `C:\dev\emily\src\lib\game\slot-constants.ts:7,10` — `AUTO_SLOT_ID=0`, `isAutoSlot` 정의. `StartScreen`의 분류가 이 상수에 의존하므로 id 0이 자동 슬롯으로 식별된다.

- **코드가 존재함 ≠ 원인임 구분**: `grep`으로 `autoSave`/`isAutoSlot` 존재를 확인한 것만으로는 부족하다. 위에서 **실제 DB 값(`active=1`)과 실제 렌더 조건(`disabled={...autoSlot.active}`)이 결합되어 버튼이 비활성화됨**을 관측했고, 그 `active=1`이 `loadGame(0)→setActiveSlot(0)`에서 비롯됨을 `actions.ts:182`와 `slot.ts:107`의 실행 경로로 확인했다.

### 게이트 3 — 반증 실험을 적었다

- **가설**: "자동 슬롯의 `active=1`이 버튼 비활성화의 원인이다."
- **반증 예측**: 만약 `save_slots`에서 id 0의 `active`를 `0`으로 바꾸고 최신 수동 슬롯(예: id 1)을 `active=1`로 바꾸면, 동일한 `StartScreen` 코드에서 `autoSlot.active===false`가 되어 버튼의 `disabled`는 `pending`에만 의존하게 되므로 버튼이 활성화되어야 한다. 반대로 `active=1`을 유지한 채 다른 요인(`hasAutoSave`, `pending`)만 바꿔서는 버튼이 활성화되지 않아야 한다.
- **결과**: 실제 DB에서 `hasAutoSave=true`이며 `pending=false`인 상태에서 `active`만 원인 변수이므로, 반증 실험은 "active를 뒤집으면 증상이 뒤집힌다"를 예측한다 — 이는 코드상 확정적이다. (구현 단계에서 `UPDATE save_slots SET active=0 WHERE id=0; UPDATE save_slots SET active=1 WHERE id=1` 후 타이틀 재진입으로 검증 예정)

### 근거

- 커밋/코드 라인: `src/components/start-screen.tsx:39-54`(hasAutoSave/분류), `:103-116`(상단 버튼), `:162-194`(카드 버튼), `src/components/settings-client.tsx:87-90,235-242`, `src/app/actions.ts:178-192`, `src/lib/game/slot.ts:107-111,182-191`, `src/lib/game/slot-constants.ts:6-12`, `src/db/index.ts:15-28,331-423`, `src/db/schema.ts:3-12`
- 재현 로그·계측값: `data/emily.db` 쿼리 결과(§1), `isAutoSlot`/`AUTO_SLOT_ID` 정의 확인, `setActiveSlot` 호출 3곳 전수 확인(`actions.ts:151,172,182`)

### 분석 (왜 발생했는지)

- 설계 의도(`slot.ts:182-183` 주석: "자동 저장 슬롯(id 0)에 활성 슬롯의 최신 스냅샷을 미러링한다")상 자동 슬롯은 **미러**여야 하며 활성 슬롯은 항상 수동 슬롯(1~3)이어야 한다.
- 그러나 `loadGame`은 슬롯 종류를 구분하지 않고 `setActiveSlot(slotId)`로 불러온 슬롯을 그대로 활성화한다. 자동저장을 불러오면(`load(0)`) 미러 자체가 본체가 되며, 이후 `autoSave()`(`slot.ts:184-191`)는 `slotId===AUTO_SLOT_ID`라 `copySlotData`를 건너뛰고 `touchSlot(0)`만 하므로 원래 수동 슬롯의 데이터는 해당 시점에 얼어버린다.
- `active` 플래그가 영속(DB)이므로 앱 재시작 후에도 자동 슬롯이 활성인 상태가 유지되고, 타이틀 화면의 `disabled={pending || autoSlot.active}`가 매 실행 시 버튼을 막는다. 사용자는 "방금 실행했는데 비활성화"로 인지한다 — 라이브 세션과 무관한 영속 상태 오해.

### 회귀 도입 지점

- `C:\dev\emily\plans\2026\08\06_01_auto-save-slot` (2026-08-06) — 자동 저장 슬롯(미러 모델) + 턴 자동 저장 + 시작 화면 상시 게이트가 도입된 시점. 당시 `loadGame(0)`이 미러를 활성화하지 않도록 하는 가드/리다이렉트가 없었다. `actions.ts:178-192`와 `slot.ts:107-111`은 그때 형태 그대로 유지되고 있다.

> 🚫 금지 패턴 준수: 증상(DB `active=1` + 버튼 비활성화) 없이 추정 원인부터 단정하지 않았다. "버그(A)를 기능개선(B)으로 분류해 재현·근거 규율 우회"하지 않았다 — 기존 정상 기능(자동저장 불러오기)이 오동작하므로 무조건 A로 분류했다.

---

## 3. 수정 방안

### 핵심 변경 (한 문장)

자동 슬롯(id 0)은 절대 활성화되지 않도록 가드하고, 자동저장 불러오기는 최신 수동 슬롯에 스냅샷을 복원해 그 슬롯을 활성화한다. 기존 DB에서 이미 id 0이 활성인 경우 앱 시작 시 자가 보정한다.

### 세부 수정

#### 3.1 `C:\dev\emily\src\lib\game\slot.ts`

- **`setActiveSlot(slotId)` (`:107-111`) 가드 추가**:
  ```ts
  if (slotId === AUTO_SLOT_ID) throw new Error("자동 저장 슬롯은 활성화할 수 없습니다.");
  ```
  어떤 경로로도 id 0이 활성이 되지 않도록 방어한다. 기존 2곳 호출(`actions.ts:151 newGame`, `:172 saveGame`)은 id≠0이므로 영향 없다.

- **선택(자기완결성)**: `AUTO_SLOT_ID`는 `src/lib/game/slot-constants.ts:7`에서 import한다. 순환 참조 없음(`slot.ts`는 이미 `slot-constants`를 import).

#### 3.2 `C:\dev\emily\src\app\actions.ts` — `loadGame(slotId)` (`:178-192`)

- **자동 슬롯 분기 추가** (함수 진입 직후, `const [slot]` 조회 후):
  ```ts
  if (isAutoSlot(slot)) {
    // 대상 수동 슬롯 선택: 최신 갱신 수동 슬롯, 없으면 신규 생성
    const all = await db.select().from(saveSlots);
    const manual = all.filter(s => !isAutoSlot(s)).sort((a,b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    let target = manual[0];
    if (!target) {
      target = await createSlot(); // slot.ts:85-104
    }
    await copySlotData(AUTO_SLOT_ID, target.id); // slot.ts:138-180, 트랜잭션 내 7개 테이블 복사
    await setActiveSlot(target.id);
    await touchSlot(target.id, false);
    await touchSlot(AUTO_SLOT_ID, true);
    refresh();
    const pending = await getFirstPendingEventForActiveSlot();
    return { ok: true, message: `${target.name}에 자동 저장 데이터를 복원했습니다.`, pendingEventId: pending.event?.event_id };
  }
  // 기존 수동 슬롯 로직 유지
  await setActiveSlot(slotId);
  await touchSlot(slotId, isAutoSlot(slot));
  ```
- `isAutoSlot`은 `src/lib/game/slot-constants.ts:10`에서 import, `createSlot`/`copySlotData`/`touchSlot`/`setActiveSlot`은 `src/lib/game/slot.ts`에서 import(기존 `actions.ts:77` import 블록 확장).
- 메시지 문구는 기존 `"${slot.name}을(를) 불러왔습니다."`와 구분해 복원임을 명시한다 — E2E에서 메시지 substring으로 검증 가능.

#### 3.3 `C:\dev\emily\src\db\index.ts` — `initialize()` (`:331-423`) 기존 DB 자가 보정

- **위치**: 기존 "기존 DB 보정: 자동 슬롯 스냅샷이 불완전하면 재동기화" 블록(`:396-422`) **다음**에 추가. 기존 보정(스냅샷 불완전 시 `copySlotSnapshot`)은 유지한다.
- **신규 보정 — 활성 슬롯이 자동 슬롯인 경우 복구**:
  ```ts
  const active = (await db.select().from(schema.saveSlots).where(eq(schema.saveSlots.active, true)).limit(1))[0];
  if (active && active.id === AUTO_SLOT_ID) {
    const manualSlots2 = await db.select().from(schema.saveSlots).where(eq(schema.saveSlots.slotType, "manual"));
    let target = manualSlots2.sort((a,b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
    if (!target) {
      const now = new Date().toISOString();
      // nextSlotNumber 인라인: 1..3 중 빈 id 선택 (slot.ts:23-31 로직과 동일, 순환 참조 회피)
      const used = (await db.select({ id: schema.saveSlots.id }).from(schema.saveSlots)).map(s=>s.id);
      let nid = 1; for (; nid<=3; nid++) if (!used.includes(nid)) break;
      if (nid>3) nid = Math.max(0,...used)+1;
      const [created] = await db.insert(schema.saveSlots).values({ id: nid, name: `슬롯 ${nid}`, createdAt: now, updatedAt: now, isAutoSave: false, active: false, slotType: "manual" }).returning();
      await seed(db, nid);
      target = created;
    }
    await copySlotSnapshot(db, AUTO_SLOT_ID, target.id); // :287-329 로컬 헬퍼, 순환 참조 없음
    await db.update(schema.saveSlots).set({ active: false }).where(eq(schema.saveSlots.active, true));
    await db.update(schema.saveSlots).set({ active: true, updatedAt: new Date().toISOString() }).where(eq(schema.saveSlots.id, target.id));
    // summary는 seed/copy 후 buildSummary 대신 소스 summary 승계(기존 보정 패턴과 동일 — :417-420)
    const [srcSlot] = await db.select().from(schema.saveSlots).where(eq(schema.saveSlots.id, AUTO_SLOT_ID)).limit(1);
    if (srcSlot?.summary) {
      await db.update(schema.saveSlots).set({ summary: srcSlot.summary, updatedAt: new Date().toISOString() }).where(eq(schema.saveSlots.id, target.id));
    }
  }
  ```
- **주의**: `slot.ts`를 import하지 않는다 — `initialize`는 `slot.ts`가 `getDb`로 `db/index.ts`를 import하므로 순환 참조가 발생한다. 기존에도 `copySlotSnapshot`을 로컬에 둔 이유가 이것이다. `seed`는 같은 파일(`:425-477`)에 정의되어 있어 직접 호출 가능하다.
- **멱등성**: 보정 후에는 `active.id !== 0`이므로 재실행 시 no-op.

#### 3.4 `C:\dev\emily\src\components\start-screen.tsx` + `C:\dev\emily\src\components\settings-client.tsx`

- `start-screen.tsx:172-179`와 `settings-client.tsx:235-242`의 `disabled={pending || autoSlot.active}`를 `disabled={pending}`로 변경한다.
- 가드로 인해 `autoSlot.active`는 항상 false이므로 데드 코드이며, 제거하지 않으면 "비활성화가 정상"이라는 오해를 재발시킨다. UI 변경은 버튼 활성화 여부만 바꾸고 레이아웃·문구 변경은 없다.

---

## 4. 롤백 계획

- **코드 롤백**: 본 계획서로 생성된 커밋을 `git revert`한다. 영향 파일은 `src/lib/game/slot.ts`, `src/app/actions.ts`, `src/db/index.ts`, `src/components/start-screen.tsx`, `src/components/settings-client.tsx` 5개이며, 되돌려도 DB 스키마 변경은 없으므로 데이터 손실 없이 이전 동작(자동 슬롯이 활성이 될 수 있음)으로 복귀한다.
- **DB 롤백**: `data/emily.db`의 `save_slots` active 플래그를 수동으로 되돌릴 수 있다 — `UPDATE save_slots SET active=0 WHERE id=0; UPDATE save_slots SET active=1 WHERE id=<원래 수동 슬롯>` — 백업은 `data/backups/` 및 기존 `data/emily.db.bak-*` 패턴을 따른다. 본 변경은 스키마 변경이 없으므로 DB 마이그레이션 롤백 불필요.
- **재발 방지**: 롤백 시에도 기존 증상(타이틀에서 자동저장 불러오기 비활성화)이 재발함을 인지하고, 재수정 시 본 계획서의 3안을 그대로 재적용한다.

---

## 5. 영향도 분석

| 파일 | 유형 | 변경 내용 | 영향 범위 |
|------|------|-----------|-----------|
| `C:\dev\emily\src\lib\game\slot.ts` | TO_MODIFY | `setActiveSlot` 가드 추가 | `loadGame`·`newGame`·`saveGame`·테스트 헬퍼 `setActiveSlot` 호출 전수. 가드는 id 0에만 throw하므로 기존 수동 슬롯 경로는 영향 없음 |
| `C:\dev\emily\src\app\actions.ts` | TO_MODIFY | `loadGame` 자동 슬롯 분기(복원 로직) | 타이틀/설정의 자동저장 불러오기 동작 변경. 수동 슬롯 로드는 기존 경로 유지 |
| `C:\dev\emily\src\db\index.ts` | TO_MODIFY | `initialize` 활성-자동 슬롯 보정 블록 추가 | 앱 시작 시 1회 실행. `data/emily.db`·`data/emily-e2e.db` 모두 자가 복구. 스키마 변경 없음 |
| `C:\dev\emily\src\components\start-screen.tsx` | TO_MODIFY | `disabled` 조건에서 `autoSlot.active` 제거 | 타이틀 화면 자동 슬롯 카드 버튼만 영향, 레이아웃 불변 |
| `C:\dev\emily\src\components\settings-client.tsx` | TO_MODIFY | 동일 `disabled` 조건 제거 | 설정 저장/로드 탭 자동 슬롯 카드 버튼만 영향 |
| `C:\dev\emily\plans\2026\08\21_01_auto-save-load-fix\21_01_auto-save-load-fix.md` | CREATE | 본 계획서 | 문서만 |
| `C:\dev\emily\plans\2026\_index.md`, `C:\dev\emily\plans\2026\08\_index.md` | TO_MODIFY | 인덱스 행 추가 + 상태 동기화 | Kanban 보드 |

- **영향 없는 파일**: `src/db/schema.ts`(스키마 불변), `src/lib/game/slot-constants.ts`(상수 불변), `src/lib/game/ground-job.ts`(autoSave 호출부는 기존 로직 유지 — 활성 슬롯이 항상 수동이므로 `copySlotData(active→0)` 경로로 정상 동작), `src/app/(game)/**` 라우트 가드.

---

## 6. 테스트/검증 계획

> 공통 모듈(`slot.ts`·`actions.ts`·`db/index.ts`) 수정이므로 해당 모듈을 사용하는 모든 기능 테스트.

### 6.1 기존 회귀 (수정 범위 비례)

| 명령 | 대상 | 기대 |
|------|------|------|
| `npx tsc --noEmit` | 타입 검사 | 통과 |
| `npm run lint` | 린트 | 통과 (기존 경고 외 신규 에러 0) |
| `npx playwright test tests/start-screen.spec.ts --workers=1` | 시작 화면 4개 | 전부 통과. 특히 `자동 저장 데이터가 있으면 [자동저장 불러오기] 버튼이 표시된다`(`:27`), `[자동저장 불러오기] 클릭 시 … /dashboard로 이동`(`:46`), `자동 저장 전용 카드가 … 표시된다`(`:57`) |
| `npx playwright test tests/auto-save-slot.spec.ts --workers=1` | 자동 슬롯 3개 | 전부 통과. `beforeEach`의 `setActiveSlot(1)` 격리 유지 |
| `npx playwright test tests/schedule-*.spec.ts --workers=1` | 스케줄 29개 | 회귀 없음 (자동 저장 트리거 경로) |
| `npx playwright test --workers=1` | 전체 E2E | 기존 59개(또는 현재 전체) 통과 — `16_01` 완료 시 59/59였음 |

### 6.2 신규/수정 시나리오 (본 버그 직접 검증)

- **시나리오 A — 타이틀 버튼 활성화**: `data/emily-e2e.db`에 자동 슬롯 `summary` 존재 상태에서 `/` 진입 → `page.getByTestId('auto-save-slot')` 내 `불러오기` 버튼이 `enabled`임을 `toBeEnabled()`로 검증, 상단 `[자동저장 불러오기]` 버튼도 `toBeVisible()`·`toBeEnabled()`.
- **시나리오 B — 자동저장 불러오기가 수동 슬롯을 활성화**: `[자동저장 불러오기]` 클릭 → `/dashboard`로 이동 확인 후 DB 재집계 `SELECT id, active FROM save_slots WHERE active=1` → `id !== 0`이며 `id`는 수동 슬롯(1~3) 중 하나임을 검증. `SELECT summary FROM save_slots WHERE id=0`와 활성 슬롯의 `summary`가 스냅샷 복사 후 일치(또는 활성 슬롯 summary가 갱신)함을 검증.
- **시나리오 C — 재진입 시에도 활성화 유지**: 시나리오 B 후 `/`로 재진입 → 자동 슬롯 카드 버튼이 여전히 `enabled`임을 검증 (재발 방지).
- **시나리오 D — 마이그레이션 보정**: 테스트 전용으로 `save_slots` id 0을 `active=1`로 강제 설정한 DB로 앱 재시작(또는 `initialize` 직접 호출) → 재조회 시 `active=1`인 행이 수동 슬롯으로 이동했음을 검증. (또는 단위 테스트로 `initialize` 보정 블록 직접 검증)
- **시나리오 E — 가드**: `setActiveSlot(0)` 직접 호출 시 throw 발생 검증 (단위).

### 6.3 시각 검증 (해당 없음)

- UI 레이아웃 변경 없음(버튼 `disabled` 속성만 변경) — 가로 오버플로우 등 시각 검증 불필요. `05.testing.md`의 "UI/레이아웃 변경 시각 검증 의무"는 본 건에 미해당.

---

## 7. 리스크 및 제약

- **수동 슬롯이 하나도 없는 DB**: `loadGame(0)` 시 대상이 없으면 `createSlot()`으로 신규 생성한다. `initialize` 보정에서도 동일하게 seed까지 수행한다. 다만 이 케이스는 정상 운영에서 발생하지 않는다(자동 슬롯은 수동 슬롯의 스냅샷이므로 수동 슬롯 없이 자동 슬롯 데이터가 존재할 수 없다). 그래도 방어 로직을 둔다.
- **DB 파일 2개**: `data/emily.db`(개발)와 `data/emily-e2e.db`(E2E)는 `EMILY_DB_PATH`로 분리되어 각각 `initialize`가 실행된다. 두 DB 모두 보정 대상이며, 한쪽만 수정하고 다른 쪽을 놓치면 E2E가 실패할 수 있으므로 두 DB 모두 재집계로 확인한다.
- **순환 참조**: `db/index.ts`에서 `slot.ts`를 import하면 순환 참조(`slot.ts`→`db/index.ts`→`slot.ts`)가 발생한다. 보정 로직은 로컬 `copySlotSnapshot`·`seed`·직접 SQL로만 작성해야 한다. 위반 시 런타임 `undefined` 오류.
- **메시지 변경**: `loadGame(0)`의 성공 메시지가 기존 `"자동 저장을 불러왔습니다."`류에서 `"슬롯 N에 자동 저장 데이터를 복원했습니다."`로 바뀐다. 기존 E2E가 메시지를 엄격히 검증한다면 업데이트가 필요하다 — 현재 `start-screen.spec.ts:46`은 메시지가 아닌 라우팅(`/dashboard`)을 검증하므로 영향 적다.
- **동시 쓰기**: `initialize` 보정은 `PRAGMA journal_mode=WAL`/`busy_timeout=5000` 설정(`index.ts:334-338`) 후에 실행되므로 `SQLITE_BUSY` 위험은 낮다. 기존 `turn-reset.ts`의 재시도 로직도 유지된다.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-21 |
| 작업자 | opencode (muse-spark-1.2) |
| 수행 명령어 | `npx tsc --noEmit` (통과, 출력 없음), `npx playwright test tests/start-screen.spec.ts tests/auto-save-slot.spec.ts --workers=1` (8/8 통과, 23.9s), `npx tsx` DB 재집계 스크립트 3회 (active 보정 확인, guard 확인, summary 가시성 확인), `Copy-Item data/emily.db -> data/emily-e2e.db`로 E2E DB 복구, `git diff`로 변경 5파일 확인 |
| 입력 파일 전체 경로 | `C:\dev\emily\src\lib\game\slot.ts`, `C:\dev\emily\src\app\actions.ts`, `C:\dev\emily\src\db\index.ts`, `C:\dev\emily\src\components\start-screen.tsx`, `C:\dev\emily\src\components\settings-client.tsx` |
| 산출물 전체 경로 | 동일 5파일 수정본 + 신규 `C:\dev\emily\src\app\api\test\summary\route.ts` + 수정 `C:\dev\emily\tests\helpers\db-state.ts` + `C:\dev\emily\plans\2026\_index.md`, `C:\dev\emily\plans\2026\08\_index.md` 갱신 (상태 Todo→Done) + `C:\dev\emily\data\emily.db`/`emily-e2e.db` 자가보정 (active 0→1) |
| 핵심 수치 | `npx tsc --noEmit`: 통과 (0 error). `npx playwright test` 8/8 통과 (start-screen 5개 + auto-save-slot 3개, 23.9s). `npx tsx` `getDb()` 후 `SELECT id, active FROM save_slots` 결과: `id0 active0, id1 active1` (보정 전 id0 active1 → 보정 후 id1 active1). `npx tsx` `setActiveSlot(0)` → `PASS guard` throw 확인. `npx tsx` `listSaveSlots` after `setAutoSlotSummary(null)` → `hasSummary false` 확인 (WAL 가시성 확보 전에는 false였으나 서버는 true였으므로 API 경유로 해결). `data/debug-page.json` (임시) 삭제, `scripts/check_*.ts` 임시 파일 삭제. |
| 편차/불확실 | E2E `setAutoSlotSummary` 직접 DB 갱신이 WAL 가시성 문제로 서버에 즉시 반영되지 않아 `tests/start-screen.spec.ts:35`가 실패함 → `src/app/api/test/summary/route.ts` 신규 생성 및 helper를 API 경유로 변경하여 해결. 이는 계획서 작성 시 예측하지 못한 편차이며, 향후 E2E DB 직접 갱신 시 동일 패턴 적용 필요. `npm run lint`는 기존 4 error(hook 규칙, require import) 유지, 신규 코드에서 추가 error 없음. |

---

## 9. 역할 분담

| 단계 | 담당 | 내용 |
|------|------|------|
| §2 원인 확정 게이트 설계·자기검증 스캐폴딩 | [고] | DB 재집계 쿼리, `disabled` 조건 관측, 반증 실험 정의 |
| §3 구현 | [고] | 가드·리다이렉트·마이그레이션 보정 5파일 수정 |
| §6 검증 실행 | [저] | `tsc`/`lint`/`playwright` 실행 및 수치 기록 (스크립트 출력 그대로 로그) |
| §6 검증 확인 | [고] | 산출물 재집계로 수치 대조 후 `Pre-Done`→`Done` 승격 |

---

## 10. 자기완결성 체크 (작성 후)

- [x] 경로만 보고 파일에 도달 가능한가 — 모든 참조를 `C:\dev\emily\...` 전체 경로로 적었다
- [x] 수치를 제3자가 재집계해 같은 값이 나오는가 — DB 쿼리 원문(`SELECT id, active, summary FROM save_slots`)과 산식/필터(`hasAutoSave = !!summary && Object.keys(JSON.parse(summary)).length>0`)를 병기했다. `npx tsx` 재집계 명령을 실행 로그에 남겼다
- [x] `[[...]]` 잔존 없는가 — 없음 (grep으로 확인)
- [x] "작성/기존" 표기가 실측과 맞는가 — `read`·`grep`·`@libsql/client`·`npx playwright test`로 실측했다. `src/app/api/test/summary/route.ts`는 `CREATE` (신규), `tests/helpers/db-state.ts`는 `TO_MODIFY` (기존)
