# 계획서 — Achievement & Admin: 배지 및 메타데이터 관리

> 상태: Todo | 작성일: 2026-07-27
> 작업 유형: B (기능 개선/신규 기능)
> 선행: 27_01_emily-mvp-prd

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-27 | 전체 | 최초 작성 |
| 2026-07-27 | 2. 현재 시스템 분석 | 함수명 정정 (checkAndAwardBadges→checkBadges) |
| 2026-07-27 | 3.1 F008 | 배지 진척도 표시 이미 구현됨 확인 (getBadgeProgress, Progress 바) |

---

## 1. 배경 및 목적

PRD 문서(F008, F013, F014)에 정의된 배지 시스템과 관리자 기능을 구현/개선하여,
사용자 성취감을 제공하고 게임 메타데이터를 효율적으로 관리할 수 있게 한다.

**범위**: 배지 페이지, 관리자 페이지, 배지 체크 엔진, 메타데이터 CRUD

---

## 2. 현재 시스템 분석

- **배지 페이지**: `src/app/badges/page.tsx` — 전체 배지 목록 표시
- **관리자 페이지**: `src/app/admin/metadata/page.tsx` — 메타데이터 파일 편집
- **배지 엔진**: `src/lib/game/badges.ts`
  - `checkBadges()`: 액션 후 배지 조건 체크 및 자동 획득 (logAction → checkBadges 호출)
  - `getBadgeProgress()`: 배지 진척도 조회 (획득/미획득 + 진척도 0~100%)
  - 조건: 스탯 임계값 도달, 활동 횟수, 오브젝트 수, 공간 업그레이드 등
- **메타데이터 편집기**: `src/components/metadata-editor.tsx` — JSON 편집 컴포넌트
- **메타데이터 로더**: `src/lib/metadata.ts` — JSON 파일 읽기/쓰기
- **DB 초기화**: `src/db/index.ts` — DDL 및 시드 데이터
- **리셋 스크립트**: `scripts/db-reset.ts` — 데이터베이스 리셋 CLI

**관련 파일/함수**:
- `src/app/badges/page.tsx:9` — `BadgesPage()`: 전체 배지 목록 렌더링, 진척도 Progress 바 표시
- `src/app/admin/metadata/page.tsx:6` — `MetadataAdminPage()`: 메타데이터 편집 UI
- `src/lib/game/badges.ts:154` — `checkBadges()`: 배지 체크 로직 (logAction에서 호출)
- `src/lib/game/badges.ts:182` — `getBadgeProgress()`: 배지 진척도 조회 (획득 여부 + 진척도)
- `src/lib/metadata.ts:165` — `getBadgeDefs()`: 배지 메타데이터 조회
- `src/lib/metadata.ts:100` — `saveMetadataFile()`: JSON 파일 저장
- `src/components/metadata-editor.tsx` — JSON 에디터 컴포넌트
- `src/db/index.ts:84` — `seed()`: DB 시드 데이터

---

## 3. 구현 상세

### 3.1 기능 F008: 배지 조회

**현재 상태**: 구현 완료
- 전체 배지 그리드 표시
- 획득/미획득 상태 구분 (획득 시 강조 표시, 미획득 시 회색조)
- 배지 획득 조건 표시
- **배지 진척도 표시**: `getBadgeProgress()`에서 진척도 계산 → `Progress` 바로 표시 (0~100%)
- 배지 자동 체크: `checkBadges()`가 `logAction()` 후 실행

**개선 필요 사항**:
- 배지 획득 애니메이션/효과 (팝업 등)

### 3.2 기능 F013: 메타데이터 관리

**현재 상태**: 구현 완료
- `data/metadata/` 폴더 내 JSON 파일 목록 표시
- 파일 선택 시 JSON 편집기 표시
- 저장 버튼으로 파일 저장

**개선 필요 사항**:
- JSON 편집 시 유효성 검증 (잘못된 형식 저장 방지)
- 편집 취소/되돌리기 기능

### 3.3 기능 F014: 데이터 초기화

**현재 상태**: 
- `src/app/actions.ts:318` — `resetGame()`: 모든 테이블 삭제 후 `seed()` 재실행
- 대시보드의 `DashboardActions` 컴포넌트에서 "게임 초기화" 버튼 (확인 대화상자)

**개선 필요 사항**:
- 초기화 전 백업 (현재 상태 JSON 저장)
- 초기화 후 결과 보고

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 | 기능 ID |
|------|-----------|------|---------|
| 1 | 배지 획득 팝업/애니메이션 | checkBadges() | F008 |
| 2 | JSON 편집 유효성 검증 | metadata-editor.tsx | F013 |
| 3 | 데이터 초기화 전 백업 기능 | resetGame() | F014 |

---

## 5. 영향도 분석

| 변경 파일 | 영향 범위 | 변경 내용 |
|-----------|-----------|-----------|
| `src/app/badges/page.tsx` | 배지 UI | 획득 애니메이션 추가 |
| `src/components/metadata-editor.tsx` | 관리자 UI | JSON 유효성 검증 |
| `src/lib/game/badges.ts` | 배지 엔진 | 변경 없음 (진척도 계산 이미 구현) |
| `src/app/actions.ts` | Server Actions | 초기화 전 백업 로직 추가 |

---

## 6. 테스트/검증 계획

- 배지: 조건 충족 시 자동 획득 확인, 진행률 정확성 확인
- 메타데이터 편집: 저장 후 재조회 시 변경 반영 확인, 잘못된 JSON 저장 차단 확인
- 데이터 초기화: 모든 테이블 초기화 확인, 백업 파일 생성 확인

---

## 7. 리스크 및 제약

- JSON 유효성 검증은 복잡한 스키마 검증까지는 어려움 (기본적인 형식 검증만)
- 배지 획득 애니메이션은 클라이언트 상태 관리 필요 (Server Component 제약)