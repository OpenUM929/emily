# 계획서 — Core Game Loop: 대시보드 및 상태 관리

> 상태: Todo | 작성일: 2026-07-27
> 작업 유형: B (기능 개선/신규 기능)
> 선행: 27_01_emily-mvp-prd

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-27 | 전체 | 최초 작성 |
| 2026-07-27 | 3.5 F011 | 휴식 에너지 회복량 +20→+25로 정정 (실제 코드: actions.ts:51) |
| 2026-07-27 | 3.4 F010 | 알림 `type` 컬럼 언급 추가 (실제 스키마: notifications.type) |

---

## 1. 배경 및 목적

PRD 문서(F001, F002, F009, F010, F011)에 정의된 Core Game Loop 기능들을 구현/개선하여,
대시보드 페이지에서 에밀리와 사용자의 상태를 종합적으로 표시하고, 활동 로그와 알림을 통해
게임 피드백을 제공하며, 에밀리 휴식 액션을 통해 에너지 관리가 가능하게 한다.

**범위**: 대시보드 페이지, 게임 상태 엔진, 활동 로그 시스템, 알림 시스템

---

## 2. 현재 시스템 분석

- **대시보드 페이지**: `src/app/page.tsx` — 에밀리 6종 스탯 게이지, 사용자 스탯, 최근 활동 로그 8개, 알림 5개, 바로가기 카드 표시 중
- **게임 상태**: `src/lib/game/state.ts` — `getGameState()`, `getRecentLogs()`, `getNotifications()` 함수 제공
- **게임 액션**: `src/app/actions.ts` — `rest()`, `buyObject()` 등 server actions
- **효과 엔진**: `src/lib/game/effects.ts` — `applyActivityEffects()`, `applyObjectEffects()` 함수
- **배지 엔진**: `src/lib/game/badges.ts` — `checkAndAwardBadges()` 함수
- **로그**: `src/lib/game/log.ts` — `logAction()` 함수

**관련 파일/함수**:
- `src/app/page.tsx:82` — `DashboardPage()`: 대시보드 메인 컴포넌트
- `src/app/actions.ts:15` — `rest()`: 에밀리 휴식 액션
- `src/lib/game/state.ts:1` — `getGameState()`: 전체 게임 상태 조회
- `src/lib/game/state.ts:30` — `getRecentLogs(count)`: 최근 액션 로그 조회
- `src/lib/game/state.ts:50` — `getNotifications(count)`: 알림 조회
- `src/lib/game/log.ts:1` — `logAction(actionType, details)`: 액션 로그 기록
- `src/components/dashboard-actions.tsx` — 대시보드 액션 버튼 컴포넌트
- `src/components/status-bar.tsx` — 상단 상태바 컴포넌트

---

## 3. 구현 상세

### 3.1 기능 F001: 에밀리 상태 조회

**현재 상태**: 구현 완료 (대시보드에 6종 스탯 게이지 표시 중)

**개선 필요 사항**:
- 스탯 변화 추세 표시 (최근 N회 변화량)
- 에너지 부족 시 시각적 경고 강화 (현재 텍스트 경고만 있음)

### 3.2 기능 F002: 사용자 상태 조회

**현재 상태**: 구현 완료 (레벨, 경험치, 에너지, 신뢰도, 이해 점수, 호환 지수 표시)

**개선 필요 사항**:
- 경험치 게이지바 추가 (현재 숫자만 표시)
- 레벨업 조건 표시

### 3.3 기능 F009: 최근 활동 로그

**현재 상태**: 구현 완료
- `ACTION_LABELS` 맵으로 액션 타입별 한글 레이블 표시
- `formatLogDetail()` 함수로 액션별 상세 정보 포맷팅
- `schedule_executed` 케이스: 효과 델타 및 전/후값 표시
- `object_purchased` 케이스: 구매 가격 표시
- `object_placed`/`object_removed` 케이스: 위치/이름 표시
- `emily_rested` 케이스: 에너지 변화량 표시

**개선 필요 사항**:
- 로그 필터/검색 기능 (액션 타입별 필터)
- 더 많은 로그 로드 (무한 스크롤 또는 "더보기")

### 3.4 기능 F010: 알림 시스템

**현재 상태**:
- `notifications` 테이블에 `type` 컬럼 (예: `badge_earned`)과 `message` 컬럼 저장
- 대시보드에 최대 5개 표시
- 배지 획득 시 자동 알림 생성 (`checkBadges()` → `notifications` insert)

**개선 필요 사항**:
- 알림 읽음 상태 관리
- 알림 자동 삭제 (오래된 알림)

### 3.5 기능 F011: 에밀리 휴식

**현재 상태**:
- `src/app/actions.ts:45` — `restEmily()`: 에너지 +25 회복, 호감도 +1, 로그 기록
- 대시보드의 `DashboardActions` 컴포넌트에서 버튼 제공 (UI: "+25" 표시)

**개선 필요 사항**:
- 휴식 쿨다운 (연속 휴식 방지)
- 휴식 애니메이션/피드백 강화

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 | 기능 ID |
|------|-----------|------|---------|
| 1 | 에너지 부족 경고 시각화 개선 (게이지 색상 + 아이콘) | 없음 | F001 |
| 2 | 사용자 경험치 게이지바 추가 | 없음 | F002 |
| 3 | 에밀리 휴식 쿨다운 구현 | actions.ts | F011 |
| 4 | 최근 활동 로그 "더보기" 기능 | 없음 | F009 |
| 5 | 알림 읽음 상태 및 자동 정리 | 없음 | F010 |

---

## 5. 영향도 분석

| 변경 파일 | 영향 범위 | 변경 내용 |
|-----------|-----------|-----------|
| `src/app/page.tsx` | 대시보드 UI | 경고 시각화, 경험치 게이지, 로그 더보기 |
| `src/app/actions.ts` | Server Actions | 휴식 쿨다운 로직 추가 |
| `src/lib/game/state.ts` | 게임 상태 | 알림 읽음 상태 쿼리 추가 |
| `src/lib/game/log.ts` | 로그 시스템 | 변경 없음 (필요시 로그 필터 함수 추가) |
| `src/components/dashboard-actions.tsx` | UI 컴포넌트 | 휴식 버튼 상태 표시 |

---

## 6. 테스트/검증 계획

- 대시보드 페이지 렌더링: 모든 스탯 게이지 정상 표시 확인
- 에밀리 휴식: 에너지 +20 증가 확인, 쿨다운 동작 확인
- 활동 로그: 액션 수행 후 로그 기록 확인
- 알림: 배지 획득 시 알림 생성 확인

---

## 7. 리스크 및 제약

- 휴식 쿨다운 구현 시 Server Action 상태 관리 필요 (DB 또는 메모리)
- 현재 SQLite 기반이므로 동시성 이슈는 없음