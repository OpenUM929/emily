# 계획서 — 관리자 허브 통합 + 캐릭터 설정 창

> 상태: Pre-Done | 작성일: 2026-08-10
> 작업 유형: B (기능 개선/신규 기능)
> 선행: `C:\dev\emily\plans\2026\08\07_01_emily-event-scenes\07_01_emily-event-scenes.md`, `C:\dev\emily\plans\2026\08\07_02_emily-event-playback\07_02_emily-event-playback.md`

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-10 | 전체 | 최초 작성 |
| 2026-08-10 | §8 실행 로그 | 구현 완료, E2E 전체 통과로 Pre-Done 승격 |
| 2026-08-10 | §3, §8 | 관리자 모드를 `(game)` 라우트 그룹 밖으로 완전 분리 + 사이드바 링크 제거 |

---

## 요구사항 원자화

> 사용자 원문: ①이벤트 제작 메타데이터, 설정 등은 관리자 페이지를 만들고 해당 페이지에서 조작하게 해줘. ②내가 캐릭터 설정 창도 추가해달라고 했었어. 계획서를 다시 확인해줘. 그리고 이것 역시 관리자 페이지에서 볼 수 있어야해.
>
> 사용자 확정(질문 답변): ①캐릭터 설정 범위 = **NPC 레지스트리 전용**. ②관리자 구조 = **관리자 허브 통합**(`/admin` 랜드마크 + 하위 탭). ③"설정 등" = **게임 메타데이터 설정**(기존 메타데이터 편집기).

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | `/admin` 랜드마크 페이지가 존재하며 이벤트 제작/캐릭터 설정/메타데이터 3개 진입을 제공하는가? | Y | |
| 1.2 | 관리자 하위 탭 내비게이션(이벤트 제작/캐릭터 설정/메타데이터)이 현재 경로를 활성 표시하는가? | Y | |
| 1.3 | 사이드바의 "이벤트 제작"/"메타데이터"가 단일 "관리자"(`/admin`) 항목으로 통합되는가? | Y | |
| 2.1 | 캐릭터 설정 페이지(`/admin/characters`)가 별도 라우트로 존재하는가? | Y | |
| 2.2 | 캐릭터 설정에서 NPC 카테고리 CRUD, NPC CRUD, 등급별 스텟 상한 재조정·클램프, MBTI/특성/스텟 입력+랜덤을 수행할 수 있는가? | Y | |
| 2.3 | 이벤트 제작 화면(`/admin/events`)에서 NPC 탭이 제거되고, 스크립트 `@` 자동완성·검증용 NPC 데이터 로드가 유지되는가? | Y | |
| 2.4 | 캐릭터 설정 저장이 기존 `saveNpcsJson` 검증(등급 상한 초과 거부)을 통과하는가? | Y | |

---

## 1. 배경 및 목적

- **관리자 화면 분산**: 현재 관리자 기능은 `/admin/events`(이벤트 제작, `src/app/(game)/admin/events/page.tsx`)와 `/admin/metadata`(메타데이터, `src/app/(game)/admin/metadata/page.tsx`) 두 라우트로 분리되어 있고, 사이드바(`src/components/app-sidebar.tsx:26-27`)에도 "이벤트 제작"·"메타데이터"가 독립 항목으로 노출된다. 사용자는 "게임 관리 화면"을 한곳에서 제어하길 원한다.
- **캐릭터 설정이 숨겨져 있음**: 계획서 `07_01` §3.8은 이벤트 제작 화면의 **NPC 탭**으로 NPC 레지스트리(캐릭터 설정)를 제공하도록 설계했고, 현재 `src/components/event-editor.tsx:629-983`의 `NpcRegistryEditor`로 임베드되어 있다. 사용자가 요구한 "캐릭터 설정 창"은 이벤트 제작 화면 내부에 묻혀 있어 관리자 페이지에서 직접 볼 수 없다.
- **이번 작업의 목표**:
  1. **관리자 허브 통합**: `/admin` 랜드마크 페이지 + 하위 탭 내비게이션 + 사이드바 단일 "관리자" 항목으로 관리 기능을 한곳에 모은다.
  2. **캐릭터 설정 창 분리**: `NpcRegistryEditor`를 독립 컴포넌트로 추출해 `/admin/characters` 전용 페이지로 승격한다. 주인공 에밀리는 NPC 목록에 포함되어 있어 자연 커버된다.

---

## 2. 현재 시스템 분석 (실측)

- **관리자 라우팅**:
  - `src/app/(game)/admin/events/page.tsx` — `EventEditor` 렌더 (server component)
  - `src/app/(game)/admin/metadata/page.tsx` — `MetadataEditor` 렌더, `METADATA_CATEGORIES` 17종
  - 관리자 하위 공통 `layout.tsx`는 **존재하지 않음** — 신규 생성 필요
- **이벤트 제작 화면** (`src/components/event-editor.tsx`, 1191행):
  - 6탭: 기본 정보/트리거/NPC/배경/스크립트/미리보기 (325-333행)
  - `NpcRegistryEditor`(629-983행)가 NPC 레지스트리를 임베드. `emptyNpc`(72-88), `randInt`(985-987) 헬퍼 포함
  - 이벤트 목록·NPC·배경 데이터를 `loadEventsJson`/`loadNpcsJson`/`loadBgsJson`로 병렬 로드(106-125행)
  - 스크립트 `@` 자동완성(`computeMention`, 157-176)과 `validateScript`(151-154)가 `allNpcs`(131-134)에 의존 — **NPC 데이터 로드는 유지 필수**
- **서버 액션** (`src/app/actions.ts`):
  - `loadNpcsJson`(752-758)/`saveNpcsJson`(760-773) — `validateNpcFile`(662-676) → `validateNpc`(678-702, 등급 상한·스텟 키 화이트리스트 검증) 사용
  - `saveNpcsJson`은 `writeMetadata("npc", parsed)` → `invalidateMetadataCache()` → `refresh()` 수행
  - → **캐릭터 설정 분리에 서버 변경 불필요**
- **사이드바** (`src/components/app-sidebar.tsx`):
  - `NAV_ITEMS`(19-29)에 `/admin/events` "이벤트 제작"(26), `/admin/metadata` "메타데이터"(27) 존재
- **게임 레이아웃**: `src/app/(game)/layout.tsx`가 `GameShell`(사이드바+StatusBar)로 감싸고, 활성 슬롯·미재생 이벤트 게이트 수행. 관리자 하위 레이아웃은 중첩으로 추가 가능
- **UI 프리미티브**: `src/components/ui/`에 button/card/tabs/select/input/textarea/badge/checkbox 존재. 관리자 하위 내비는 radix `Tabs` 대신 Link 버튼 사용 권장(EventEditor 내부 탭과 `role="tab"` 충돌 방지)
- **테스트** (`tests/event-scenes.spec.ts`):
  - NPC 탭 사용 경로: 108행(`/admin/events` + `NPC` 탭 클릭), 160행(동일)
  - 배경 탭: 138행(`/admin/events` + `배경` 탭 클릭) — 이벤트 제작에 잔류 유지
  - 메타데이터: 260행(`/admin/metadata`) — 유지
- **Next.js**: `package.json` 기준 `next ^15.5.6`, `node_modules/next/dist/docs/` 폴더는 설치에 **존재하지 않음**(AGENTS.md 경고문이 이 환경엔 적용되지 않음). 표준 App Router 패턴 사용.

---

## 3. 구현 상세

### 3.1 관리자 허브 (레이아웃 + 랜드마크 + 사이드바)

- **CREATE `src/app/(game)/admin/layout.tsx`** — 관리자 하위 공통 레이아웃. 상단에 `<AdminNav />` 렌더 후 `{children}`.
- **CREATE `src/components/admin-nav.tsx`** (client):
  - `usePathname()`으로 활성 경로 판별, Link 버튼 스타일 탭 3개 렌더
  - 탭: 이벤트 제작(`/admin/events`) · 캐릭터 설정(`/admin/characters`) · 메타데이터(`/admin/metadata`)
  - 활성 조건: `pathname === href` 또는 `pathname.startsWith(href + "/")`
  - radix `Tabs` 컴포넌트 **미사용** (EventEditor/스크립트 미리보기의 내부 `role="tab"`과 충돌 방지)
- **CREATE `src/app/(game)/admin/page.tsx`** — 랜드마크 페이지. 3개 카드(제목·설명·`Link` 진입 버튼)로 이벤트 제작/캐릭터 설정/메타데이터를 안내.
- **MODIFY `src/components/app-sidebar.tsx`**:
  - `NAV_ITEMS`에서 `/admin/events`(26), `/admin/metadata`(27) 행 제거
  - `/admin` "관리자" 단일 행 추가 (아이콘: 기존 `Database` 또는 `LayoutDashboard`로 교체, import 조정)

### 3.2 캐릭터 설정 화면 (NPC 레지스트리 분리)

- **CREATE `src/components/npc-registry-editor.tsx`** — 기존 `NpcRegistryEditor`(event-editor.tsx:629-983)를 **자기 완결형 클라이언트 컴포넌트**로 추출:
  - 기존 props(`file`/`setFile`/`save`/`pending`) 제거 → 내부에서 `loadNpcsJson` 로드, `saveNpcsJson` 저장
  - 상태: `file: NpcMetadataFile`, `loading`, `pending`(useTransition)
  - 기능 유지: 카테고리 추가/삭제, NPC 추가/삭제, 등급 Select(C~SSS) 선택 시 전체 스텟 `max` 상한 재조정·`current` 클램프(790-802행 로직), MBTI 4차원 입력+랜덤, 특성 콤마 구분 입력, 고정 스텟 7종(current/max 수동+🎲 개별+전체 랜덤), 이미지/색상/설명, **[NPC 저장]** 버튼
  - 헬퍼 `emptyNpc`/`randInt`와 타입·상수 import(`NpcDef`, `NpcGrade`, `NpcCategory`, `NpcMetadataFile`, `NpcStat`, `NPC_GRADES`, `NPC_GRADE_MAX`, `NPC_STAT_KEYS`, `NPC_STAT_LABELS`, `MBTI_DIMENSION_KEYS`, `MBTI_DIMENSION_LABELS`)를 함께 이동
- **CREATE `src/app/(game)/admin/characters/page.tsx`** — server component, `<NpcRegistryEditor />` 렌더.

### 3.3 이벤트 제작 화면 정리

- **MODIFY `src/components/event-editor.tsx`**:
  - NPC 탭 JSX(375-382행) 제거 → 5탭(기본 정보/트리거/배경/스크립트/미리보기) 유지
  - `NpcRegistryEditor`(629-983), `emptyNpc`(72-88), `randInt`(985-987) 제거
  - 불필요 import 정리: `Users`, `Dices`, `FolderPlus`(배경에서 미사용 시), NPC 관련 타입·상수(`NpcDef` 제외 가능 여부 확인 — `allNpcs` 타입이 `NpcDef[]`이므로 `NpcDef`는 유지)
  - **유지 필수**: `npcFile` 상태(96행)와 `loadNpcsJson`(109행) — `allNpcs`(131-134)가 스크립트 `@` 자동완성(`computeMention`)과 `validateScript`(151-154)에 사용되므로 NPC 데이터 로드는 남긴다. `saveNpcsJson` import는 제거(저장은 캐릭터 설정 페이지로 이동)
  - 배경 탭(`BgRegistryEditor`, 991-1191행)은 이벤트 제작에 잔류 — 스크립트 미리보기(`ScriptPreview`)와 결합도가 높아 이번 범위에서 분리하지 않음

### 3.4 테스트 갱신

- **MODIFY `tests/event-scenes.spec.ts`**:
  - 'NPC 등급·랜덤·카테고리 관리'(106-134행): `gotoWithRetry(page, '/admin/events')` + `NPC` 탭 클릭(108행) → **`gotoWithRetry(page, '/admin/characters')`**로 변경, 탭 클릭 제거. 나머지 검증 문구(등급 상한, 전체 랜덤, 카테고리 추가, NPC 저장 토스트) 동일 유지
  - '잘못된 NPC 스텟 저장 거부'(158-171행): 동일하게 `/admin/characters` 경로로 변경
  - '이벤트 생성·스크립트 검증·미리보기'(54-104행): NPC 자동완성 검증(88-89행) 그대로 동작(NPC 데이터 로드 유지) — 변경 없음
  - 배경 테스트(136-156행): `/admin/events` 유지 — 변경 없음
  - **신규**: 관리자 허브 검증 — `/admin` 진입 시 3개 카드 노출, `/admin/characters` 진입 시 캐릭터 설정 렌더 확인
- **E2E 실행 시 주의**: `backupMetadata`/`restoreMetadata`(13-24행)가 `npc_metadata.json` 등 실제 파일을 백업·복원하므로 NPC 저장 테스트가 파일을 오염시키지 않음 — 기존 구조 그대로 유효

### 3.5 문서 갱신

- **CREATE `C:\dev\emily\plans\2026\08\10_01_emily-admin-hub\10_01_emily-admin-hub.md`** — 본 계획서
- **MODIFY `C:\dev\emily\plans\2026\08\_index.md`** — `10_01_emily-admin-hub` 행 추가 (상태 `Todo`)
- `07_01` §3.8의 "NPC 탭" 설명은 본 계획서에서 캐릭터 설정 페이지로 승격되었음을 명시(기존 문서 수정은 07_01 상태가 Todo이므로 인덱스에 반영만, 본문 직접 수정은 선택)

### 3.6 관리자 모드 완전 분리 (추가 확정)

- 사용자 추가 요구: "관리자로 별도로 들어갈 페이지 정보 안내 + 관리자 모드를 에밀리 게임 화면과 완전히 분리"
- **라우트 이동**: `src/app/(game)/admin/*` → `src/app/admin/*` (라우트 그룹 밖, 최상위 라우트)
  - 기존 `(game)/layout.tsx`의 게임 게이트(활성 슬롯 없으면 `/` 리다이렉트, 미재생 이벤트 있으면 `/events` 리다이렉트)와 GameShell(게임 사이드바) 종속에서 **완전 해제**
  - URL은 라우트 그룹이 경로에 반영되지 않으므로 그대로 `/admin`, `/admin/events`, `/admin/characters`, `/admin/metadata`
- **관리자 전용 레이아웃** (`src/app/admin/layout.tsx`): "관리자 모드" 헤더(ShieldCheck 아이콘) + `AdminNav` 하위 탭 + "게임 화면으로 돌아가기" 링크(`/`) + 독립 `max-w-6xl` main 컨테이너
- **사이드바 분리**: `src/components/app-sidebar.tsx`에서 "관리자" 항목 완전 제거 → 게임 화면 UI에 관리자 진입점 없음. 관리자 진입은 `/admin` URL 직접 접근만
- **랜드마크 페이지** (`src/app/admin/page.tsx`): 진입 경로 `/admin` 안내 + 하위 탭별 URL 코드 표시
- **테스트 분리 반영**: 관리자 describe들의 게임 전용 beforeEach(`setActiveSlot`/`resetTurnState`) 제거 → 게임 상태(활성 슬롯/이벤트 잔여)와 무관하게 동작함을 검증

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 |
|------|-----------|------|
| 1 | `src/components/npc-registry-editor.tsx` 추출 + `src/app/(game)/admin/characters/page.tsx` 생성 | - |
| 2 | `src/components/event-editor.tsx` NPC 탭 제거·import 정리 (NPC 데이터 로드 유지) | 1 |
| 3 | `src/components/admin-nav.tsx` + `src/app/(game)/admin/layout.tsx` + `src/app/(game)/admin/page.tsx` 생성 | 1,2 |
| 4 | `src/components/app-sidebar.tsx` 관리자 단일 항목 통합 | 3 |
| 5 | `tests/event-scenes.spec.ts` NPC 경로 변경 + 관리자 허브 검증 추가 | 1~4 |
| 6 | `plans/2026/08/_index.md` 갱신 | - |
| 7 | 검증 (tsc·lint·build·E2E) | 5,6 |

---

## 5. 영향도 분석

| 파일 | 변경 | 영향 |
|------|------|------|
| `src/components/npc-registry-editor.tsx` | CREATE | 캐릭터 설정 (기존 NpcRegistryEditor 추출) |
| `src/app/(game)/admin/characters/page.tsx` | CREATE | 캐릭터 설정 라우트 |
| `src/app/(game)/admin/layout.tsx` | CREATE | 관리자 하위 공통 레이아웃 |
| `src/app/(game)/admin/page.tsx` | CREATE | 관리자 랜드마크 |
| `src/components/admin-nav.tsx` | CREATE | 관리자 하위 탭 내비 |
| `src/components/event-editor.tsx` | TO_MODIFY | NPC 탭 제거, import 정리 (자동완성 데이터 유지) |
| `src/components/app-sidebar.tsx` | TO_MODIFY | 관리자 단일 항목 통합 |
| `tests/event-scenes.spec.ts` | TO_MODIFY | NPC 경로 `/admin/characters` + 허브 검증 |
| `plans/2026/08/_index.md` | TO_MODIFY | 인덱스 갱신 |

**서버 변경 없음**: `src/app/actions.ts`의 `loadNpcsJson`/`saveNpcsJson`/`validateNpcFile` 재사용.

---

## 6. 테스트/검증 계획

- **E2E** (`tests/event-scenes.spec.ts`):
  - 캐릭터 설정: `/admin/characters`에서 NPC 등급 선택 → 스텟 상한 재조정, 전체 랜덤, 카테고리 추가, 저장 토스트
  - 등급 상한 초과 저장 거부: `/admin/characters`에서 max 입력 클램프 후 저장 성공
  - 이벤트 제작: `/admin/events`에서 스크립트 `@` 자동완성(에밀리 노출) + 미리보기 + 저장 (회귀)
  - 관리자 허브: `/admin` 랜드마크 3카드, `/admin/characters` 진입
- **회귀**: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npx playwright test tests/event-scenes.spec.ts`(단독), `npx playwright test --workers=1`(전체 44건 그린 유지)
- **수동 확인**: `/admin` → 하위 탭 이동, 캐릭터 설정 저장 후 `/admin/events` 스크립트 자동완성 동작, `/admin` 직접 진입 시 리다이렉트 없음

---

## 7. 리스크 및 제약

- **NPC 데이터 로드 유지 누락**: `event-editor.tsx`에서 `npcFile`/`loadNpcsJson`을 제거하면 `@` 자동완성과 `validateScript`가 깨짐 → 3.3절에 명시한 유지 필수 항목을 지킨다.
- **`role="tab"` 충돌**: 관리자 하위 내비에 radix `Tabs`를 쓰면 EventEditor/스크립트 미리보기 내부 탭과 Playwright 선택자(`getByRole('tab')`)가 충돌 → Link 버튼 스타일로 구현해 회피.
- **기존 테스트 경로 의존**: `tests/event-scenes.spec.ts`가 `/admin/events` 내 NPC 탭을 직접 조작하므로 경로 변경 누락 시 실패 → 3.4절 순서로 갱신.
- **이미지 자산 없음**: NPC 이미지는 경로 문자열로만 저장, 재생 시 이니셜 폴백 — 기존 동작 유지(변경 없음).
- **범위 제한**: 배경 레지스트리(`BgRegistryEditor`)는 이번 작업에서 이벤트 제작 화면에 잔류. 추후 별도 분리가 필요하면 후속 계획서로 처리.

---

## 8. 실행 로그 (수행 후 작성)

| 항목 | 내용 |
|------|------|
| 수행일 | 2026-08-10 |
| 작업자 | opencode |
| 수행 명령어 | `npx tsc --noEmit` → `npm run lint` → `npm run build` → `npx playwright test tests/event-scenes.spec.ts` → `npx playwright test --workers=1` |
| 산출물 경로 | `src/components/npc-registry-editor.tsx`, `src/app/admin/characters/page.tsx`, `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`, `src/components/admin-nav.tsx`, `src/components/event-editor.tsx`, `src/components/app-sidebar.tsx`, `tests/event-scenes.spec.ts` |
| 핵심 수치 | tsc 통과 / build 통과(46개 라우트, `/admin`·`/admin/characters` 루트 레벨 이동) / event-scenes 9건 통과 / 전체 회귀 **46건 그린** |
| 수행 중 교정 | ① 최초 E2E 실행 시 재사용 중이던 stale dev 서버가 500을 반환 → 서버 재시작 후 해결. ② `event-editor.tsx`에서 `NpcDef` 타입이 미사용이 되어 lint 경고 발생 → import 제거. ③ 초기 작성한 허브 테스트의 `getByRole('heading')`은 CardTitle(div)와 불일치 → `getByText`로 수정. ④ 관리자 분리: `(game)/admin` → `src/app/admin` 최상위 이동, 사이드바 관리자 링크 제거, 관리자 테스트에서 게임 beforeEach 제거. ⑤ 라우트 이동 후에도 첫 이벤트 테스트가 로딩 상태("이벤트 데이터를 불러오는 중…")에서 멈춤 → 로딩 완료 대기 추가(콜드 스타트 경쟁 조건 보강) |
