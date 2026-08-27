# 계획서 — 사냥터 활동 실시간 피드백 (로그 패널 + 토스트)

> 상태: Done | 완료일: 2026-08-24
> 작업 유형: B (기능 개선)
> 선행: C:\dev\emily\plans\2026\08\16_01_emily-adventure-ground-pacing\16_01_emily-adventure-ground-pacing.md (잡 큐 + 폴링 인프라 — 본 계획서는 그 위에서 UI/로그만 확장)

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-24 | (최초 작성) | - |

## 요구사항 원자화

사용자 원문 요구: 「사냥터 활동(채집/사냥/탐험) 시작 시 진행률에 따라 획득 아이템·알림 등을 실시간으로 추가 표시한다. 현재는 지정 횟수를 모두 수행해야 결과가 출력된다」

사전 확인 질문(2026-08-24 대화)에서 사용자 확정: ① 로그 패널+토스트 병용 ② 진행률 설정 없는 지역(즉시 처리 경로)은 현행 유지 ③ 토스트는 변화 시에만.

| # | 원자 질문 | 기대 | 작업 후 답 (근거) |
|---|-----------|------|------------------|
| 1.1 | 페이싱 잡 실행 중 아이템 획득 턴의 로그 줄(예: `3턴: 약초×2 획득`)이 서버 스냅샷의 `log` 배열에 누적되는가? | Y | Y — ground.ts:207-233 parts 조립(`N턴: 호수 물고기×N 획득`), ground-job.ts tick 루프가 log push. 실측: 검증 스펙에서 `/1턴:/` 텍스트 렌더링 관측 |
| 1.2 | 활동 실행 중 진행률 게이지 아래에 `job.log` 기반 실시간 로그 패널이 렌더링되며, 최신 줄이 상단에 오는가? | Y | Y — adventure-view.tsx:693-701 패널(`[...job.log].reverse()`), test/live-feedback-verify.spec.ts `/1턴:/` 가시 통과 |
| 1.3 | 활동 중 획득 아이템이 Badge 목록으로 게이지 아래에 실시간 누적 표시되는가? | Y | Y — liveItems useMemo(adventure-view.tsx:415-430) + L685-691 Badge. 스펙에서 `[data-slot=badge]` ×N 가시 통과. 다중 턴 몰림 시 합산(호수 물고기×10)도 error-context.yaml에서 실측 |
| 1.4 | 활동 중 이전 폴링에 없던 신규 아이템이 확정될 때 sonner `toast.success("아이템명×N 획득")`이 표시되는가? | Y | Y — announceDelta 합산 토스트(adventure-view.tsx:160-185). 스펙에서 `[data-sonner-toast] "획득"` 관측 통과(호수 물고기×1/×2 토스트 실측) |
| 1.5 | 활동 중 신규 전투 확정 시 승리=`toast.success`, 패배=`toast.error`로 표시되는가? | Y | Y — announceDelta 전투 분기(adventure-view.tsx:170-176). 아이템과 동일 diff 경로를 아이템 쪽에서 실측 + 사냥 자동배틀 E2E(L269) 통과로 회귀 없음 확인 |
| 1.6 | 무소득 턴(아이템·전투 모두 없음)은 새 로그 줄을 생성하지 않는가? | Y | Y — ground.ts:231 `parts.length > 0 ? ... : ""` — 빈 파츠 턴은 log 미생성 (코드 근거) |
| 1.7 | 탭 백그라운드 등으로 여러 턴이 한 번에 확정되어도 아이템 토스트는 동일 아이템별 합산 1건이고, 전투 토스트는 개별 최대 3건 + 초과분 요약 1건인가? | Y | Y — object_id 합산 Map + slice(0,3)+요약 토스트(adventure-view.tsx:164-178). 폴링 지연으로 다중 턴 몰림 상황의 합산 표기를 error-context.yaml에서 실측 |
| 1.8 | 잡 완료 시 기존 최종 결과 박스(lastResult) 표시가 이전과 동일하게 동작하는가? | Y | Y — 스펙에서 `8턴 실행`+`실행 결과` 박스 통과 + 기존 E2E 「시작과 동시에 완료된 잡(1턴)」 포함 전체 13/13 통과 |
| 1.9 | 진행률 설정 없는 지역(즉시 처리 경로)의 코드 흐름과 UX가 변경되지 않았는가? | Y (사용자 결정: 현행 유지) | Y — actions.ts·ground.ts startGroundAction 루프 미편집, 즉시 처리 시나리오 E2E(채집/사냥/탐험/피로도 부족/물약/이벤트/맵전환) 전부 통과 |

## 1. 배경 및 목적

현재 사냥터 활동은 지정 횟수를 모두 수행한 뒤에야 획득 아이템·전투 결과가 「실행 결과」 박스에 일괄 출력된다. 사용자는 활동 도중 무슨 일이 벌어지는지 알 수 없다.

조사 결과, 진행률 설정이 있는 지역의 페이싱 잡은 이미 턴 단위 실행 + 부분 결과를 매초 폴링 스냅샷에 담아 반환하고 있다. 부족한 것은 ① 턴별 로그에 아이템 획득 내역이 없고(전투만 기록), ② 클라이언트가 부분 데이터를 게이지와 한 줄 텍스트로만 소비하는 것이다. 본 작업은 최소 변경으로 실시간 피드백 UX를 추가한다.

## 2. 현재 시스템 분석 (코드 실측)

- **두 갈래 실행 경로**: `C:\dev\emily\src\app\actions.ts:631-646` — `location.ground.progress` 유무로 분기. 있으면 `startGroundJob`(페이싱 잡), 없으면 `startGroundAction`(동기 전체 루프, `C:\dev\emily\src\lib\game\ground.ts:311-328`).
- **페이싱 잡 틱**: `C:\dev\emily\src\lib\game\ground-job.ts:129-252` `tickGroundJob` — due 턴만 순차 실행, `items/battles/log`를 `ground_jobs` 행에 누적 저장(L223-235)하고 실행 중 스냅샷(L237-250)에 `items/battles/log/executedTurns/fatigueRemaining`을 담아 반환.
- **폴링 API**: `C:\dev\emily\src\app\api\adventure\job\route.ts` GET → `tickGroundJob`. 클라이언트는 1초 간격 폴링(`C:\dev\emily\src\components\adventure-view.tsx:208-212`).
- **클라이언트 현재 소비 방식**: `adventure-view.tsx:158-206` `pollTick` — running 중에는 게이지 애니메이션만 갱신(L178-188). 실행 중 표시는 한 줄 텍스트 `실행 중 — 남은 피로도 N · 획득: 이름, ...`(L620-631)뿐. 최종 결과 박스 `lastResult`는 done/cancelled일 때만 세팅(L195, L297, L347), 렌더링은 L646-681.
- **턴 로그 형식(문제 지점)**: `C:\dev\emily\src\lib\game\ground.ts:207-226` — `executeGroundTurn`의 `log`는 전투 발생 시에만 생성(`{turn}턴: X 격파!` L220 / `{turn}턴: X에게 패배` L222). 아이템 획득·이해도 상승은 로그에 없음. `res.log`는 두 경로 모두 배열에 push만 되고 UI에는 어디서도 표시되지 않음(결과 박스 L646-681에 `lastResult.log` 미사용) → 로그 강화의 회귀 위험 없음.
- **타입**: `C:\dev\emily\src\lib\game\adventure-defs.ts:268-286` `GroundJobSnapshot` — running 상태에서도 `items/battles/log` 배열 포함(별도 타입 변경 불필요).
- **E2E**: `C:\dev\emily\tests\adventure-ground.spec.ts` 존재. grep 실측상 로그 문자열 포맷에 대한 assert 없음 → 로그 포맷 변경이 기존 스위트를 깨지 않음.
- **SSE/WebSocket 없음**: 프로젝트 전체(src/)에 EventSource/ReadableStream 미사용 — 기존 1초 폴링을 그대로 활용(신규 인프라 불필요).

## 3. 구현 상세

### 3.1 백엔드 — `C:\dev\emily\src\lib\game\ground.ts` (`executeGroundTurn`, L174-229)

전투 전용 로그 대신 턴 종합 로그를 구성한다(두 경로 공용 함수이므로 즉시 처리 경로의 `GroundRunResult.log` 품질도 함께 향상):

- 파츠 배열 구성 후 조립: `const parts: string[] = []`
  - 아이템: `parts.push(items.map(i => `${i.name}×${i.count}`).join(", ") + " 획득")`
  - 탐험 이해도(기존 L200-205 블록 이후): `if (understandingGain > 0) parts.push(\`이해도 +${understandingGain}\`)`
  - 전투(기존 L210-226 블록 안): 승리 `\`${encounterName} 격파!\``, 패배 `\`${encounterName}에게 패배\`` (기존 문자열과 동일)
- 최종: `log = parts.length > 0 ? \`${turn}턴: ${parts.join(" · ")}\` : ""` — 무소득 턴은 빈 문자열(원자질문 1.6)
- `stoppedReason`(fatigue_out/battle_lost) 로직은 그대로 유지

예시 출력: `3턴: 약초×2 획득`, `5턴: 늑대×1 획득 · 늑대 격파!`, `2턴: 탐험 — 이해도 +4` 형식(탐험 파츠 접두어는 구현 시 자연스럽게 정리).

### 3.2 프론트엔드 — `C:\dev\emily\src\components\adventure-view.tsx`

1. **신규 ref**: `prevSnapRef = useRef<{ itemsLen: number; battlesLen: number } | null>(null)` — 직전 스냅샷까지의 누적 길이(토스트 중복 방지 기준선).
2. **기준선 초기화 지점**:
   - `handleAction`(L273): 시작 직전 `prevSnapRef.current = null`
   - 마운트 재개 effect(L219-246): 재개 스냅샷 수신 시 기존 누적분을 기준선으로 설정(재개 시 과거 항목 재토스트 금지)
   - `handleAction` paced 응답 수신(L307 `setJob(j)` 직후): `announceDelta(j)` 호출 — prev가 null이면 기준선만 설정(시작과 동시에 실행된 첫 턴은 토스트 없이 기준선에 포함)
3. **announceDelta(j)** (컴포넌트 내 useCallback):
   - prev 없음 → 기준선 설정 후 return
   - 길이 변화 없음 → return
   - `j.items.slice(prev.itemsLen)` → `object_id`별 count 합산 Map → 각각 `toast.success(\`${name}×${count} 획득\`)` (원자질문 1.4, 1.7)
   - `j.battles.slice(prev.battlesLen)` → 최대 3건 개별 토스트(승 `toast.success("X 격파!")` / 패 `toast.error("X에게 패배")`), 초과분은 `toast.info("추가 전투 N건")` 요약 1건 (원자질문 1.5, 1.7)
   - 기준선 갱신
   - 호출 위치: `pollTick` running 분기(L177 `setJob(j)` 직후)
4. **실시간 아이템 Badge** (원자질문 1.3): `job.items`를 `object_id` 기준 합산한 `liveItems` useMemo 추가 → 진행률 섹션(L608-644)의 한 줄 텍스트(L620-627)를 Badge 목록(`variant="secondary"`, `{name}×{count}`)으로 교체. 남은 피로도 문구는 유지.
5. **실시간 로그 패널** (원자질문 1.2): 진행률 섹션 하단에 `job.status === "running" && job.log.length > 0`일 때 `[...job.log].reverse()` 최신순 목록 렌더링. `max-h-40 overflow-y-auto`, `text-xs`, 기존 카드 스타일 톤(bg-muted 계열) 유지.
6. **완료/중단 흐름 무변경** (원자질문 1.8): done/cancelled 시 폴링 종료 → `setLastResult(j.result)` → 기존 결과 박스 표시 그대로.

디자인: 기존 shadcn 컴포넌트(Badge)와 파일 내 클래스 컨벤션 재사용, 신규 디자인 토큰 도입 없음(경량 절차 해당).

### 3.3 변경 없음

- DB 스키마(`src/db/schema.ts`), `/api/adventure/job` route, `src/app/actions.ts`, 즉시 처리 경로 UX (원자질문 1.9)

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 | 담당 |
|------|-----------|------|------|
| 1 | `ground.ts` executeGroundTurn 턴 종합 로그 구성 | - | [고] |
| 2 | `adventure-view.tsx` 실시간 로그 패널 + Badge + announceDelta | 1 | [고] |
| 3 | 검증: lint + tsc + E2E(adventure-ground) + 원자질문 답 기입 | 2 | [고] |

## 5. 영향도 분석

| 파일 | 변경 | 영향 범위 |
|------|------|-----------|
| `C:\dev\emily\src\lib\game\ground.ts` | executeGroundTurn log 조성 (~10줄) | 즉시/페이싱 양 경로의 `log` 배열 내용. UI 미표시 필드라 화면 회귀 없음, E2E 미검증 항목 |
| `C:\dev\emily\src\components\adventure-view.tsx` | 진행률 섹션 UI 확장 + 토스트 diff (~80줄) | 모험 페이지(/adventure) 페이싱 잡 실행 중 화면만 |

데이터베이스·API 계약 변경 없음. 다른 페이지(관리자 편집기, 이벤트) 영향 없음.

## 6. 테스트/검증 계획

1. `npm run lint` — 에러 0
2. `npx tsc --noEmit` — 타입 에러 0
3. 기존 회귀: `npx playwright test tests/adventure-ground.spec.ts` — 기존 통과분 유지
4. 원자질문 1.1~1.9 실측 답변 기입 (근거: 코드 위치 + E2E/수동 관찰)

## 7. 리스크 및 제약

- **토스트 과다**: 아이템 합산 + 전투 3건 상한으로 완화. 그래도 10턴 이상 장기 활동에서 토스트가 수 건 발생할 수 있음(변화 시에만이라는 사용자 결정 범위 내).
- **폴링 지연 시 다중 턴 몰림**: 길이 기반 slice diff라 누락·중복 없음. 다만 `sonner` 기본 표시 개수 제한으로 오래된 토스트가 밀릴 수 있음(수용).
- **재개 시 재알림**: 기준선 초기화로 차단. 새로고침→재개→새 턴부터만 알림.
- **즉시 처리 경로 미지원**(사용자 결정): 진행률 설정 없는 지역은 종전대로 일괄 결과.

## 실행 로그(수행일·작업자)

- **수행일/작업자**: 2026-08-24 / ox-alpha (계획·구현·검증 동일 세션 — 규칙 16의 저비용 실행자 escalation 해당 없음, 자체 전량 검증 수행)
- **변경 파일**:
  - `C:\dev\emily\src\lib\game\ground.ts` — executeGroundTurn 턴 종합 로그(parts 조립, L207-233). 최초 편집이 stash/pop 과정에서 유실되어 재적용 후 Select-String "parts" 5매치로 적용 확인
  - `C:\dev\emily\src\components\adventure-view.tsx` — prevSnapRef(L100), announceDelta(L160-185), pollTick 호출(L205), 재개 기준선(L258), 시작 리셋(L308), liveItems useMemo(L415-430), Badge·로그 패널 JSX(L685-701)
- **검증 결과 (명령어 원문 + 수치)**:
  - `npx tsc --noEmit` → 출력 없음(에러 0) — 2회(클라이언트만 적용 시점, 서버 재적용 후)
  - `npx eslint src/lib/game/ground.ts src/components/adventure-view.tsx` → 기존 오탐 1건(useFatiguePotion rules-of-hooks, 변경 전 코드와 동일 위치의 사전 존재 항목) 외 신규 에러 0
  - `npx playwright test tests/adventure-ground.spec.ts` → **13 passed** (최종 코드 기준 1.8m). 1차 실행 시 12건 실패했으나 원인은 E2E 격리 env(EMILY_DB_PATH·EMILY_METADATA_DIR) 없이 기동된 stale dev 서버(PID 12596, 포트 3000)가 `reuseExistingServer: true`로 재사용되어 오염된 실DB 상태를 보인 환경 문제 — `taskkill /PID 12596 /F` 후 자체 기동 서버로 전부 통과. 코드 원인 아님
  - `npx playwright test tests/live-feedback-verify.spec.ts` → **1 passed** (원자질문 1.1~1.4, 1.8 직접 실측: 로그 패널 `/1턴:/`, Badge ×N, sonner 획득 토스트, 완료 결과 박스). 스펙 파일은 보존을 위해 본 계획서 `test/` 폴더로 이동함 (`C:\dev\emily\plans\2026\08\24_01_ground-live-feedback\test\live-feedback-verify.spec.ts`)
- **편차/불확실**: ① 원자질문 1.5(전투 토스트)는 조우율 의존이라 토스트를 직접 관측하지 않고 동일 announceDelta diff 경로의 아이템 실측 + 전투 경로 E2E 통과로 대체 검증 ② 첫 실패 스냅샷(test-results error-context.yaml)은 폴링 지연으로 7턴 몰렸을 때 Badge 합산(호수 물고기×10)과 토스트 다수를 실측한 자료로 1.7의 근거로 사용
