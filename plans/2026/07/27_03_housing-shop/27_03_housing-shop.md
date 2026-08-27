# 계획서 — Housing & Shop: 하우징, 상점, 인벤토리

> 상태: Todo | 작성일: 2026-07-27
> 작업 유형: B (기능 개선/신규 기능)
> 선행: 27_01_emily-mvp-prd

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-07-27 | 전체 | 최초 작성 |
| 2026-07-27 | 2. 현재 시스템 분석 | Server Actions 함수명 정정 (placeObject→placeItem, moveToSpace→upgradeSpace, clearAllObjects→clearPlacement) |

---

## 1. 배경 및 목적

PRD 문서(F003, F004, F005, F012)에 정의된 하우징/상점/인벤토리 기능들을 구현/개선하여,
오브젝트 구매 → 인벤토리 보관 → 하우징 배치로 이어지는 재화 소비 루프를 완성한다.

**범위**: 상점 페이지, 하우징 페이지, 인벤토리 페이지, 구매/배치/업그레이드 Server Actions

---

## 2. 현재 시스템 분석

- **상점 페이지**: `src/app/shop/[category]/page.tsx` — 카테고리별 상품 목록 표시, 구매 기능
- **하우징 페이지**: `src/app/housing/page.tsx` — 공간 그리드, 오브젝트 배치/이동/제거
- **인벤토리 페이지**: `src/app/inventory/page.tsx` — 보유 오브젝트 목록
- **Server Actions**: `src/app/actions.ts`
  - `buyObject(objectId)` — 오브젝트 구매
  - `placeItem(itemId, x, y)` — 오브젝트 배치
  - `moveItem(itemId, x, y)` — 오브젝트 이동
  - `unplaceItem(itemId)` — 오브젝트 제거 (인벤토리로 반환)
  - `upgradeSpace(spaceId)` — 공간 구매/이동 (구매 시 재화 차감, 기존 공간 배치 자동 초기화)
  - `clearPlacement()` — 전체 오브젝트 배치 해제
- **메타데이터**: `src/lib/metadata.ts` — `getCatalog()`, `getHousingSpaces()`, `getCatalogCategories()` 함수
- **컴포넌트**: 
  - `src/components/housing-board.tsx` — 하우징 보드 컴포넌트
  - `src/components/shop-catalog.tsx` — 상점 카탈로그 컴포넌트
  - `src/components/inventory-list.tsx` — 인벤토리 리스트 컴포넌트

**관련 파일/함수**:
- `src/app/actions.ts:62` — `buyObject()`: 재화 차감, 인벤토리 추가, 로그 기록
- `src/app/actions.ts:111` — `placeItem()`: 인벤토리 → 하우징 배치, 에너지 소모, 효과 적용
- `src/app/actions.ts:165` — `moveItem()`: 배치된 오브젝트 위치 변경
- `src/app/actions.ts:191` — `unplaceItem()`: 제거 → 인벤토리로 반환
- `src/app/actions.ts:203` — `clearPlacement()`: 전체 배치 해제
- `src/app/actions.ts:217` — `upgradeSpace()`: 공간 구매/이동, 재화 소비, 기존 배치 자동 초기화
- `src/lib/metadata.ts:128` — `getHousingSpaces()`: 전체 공간 목록 반환
- `src/lib/metadata.ts:140` — `getCatalog(category)`: 카테고리별 카탈로그 반환
- `src/db/schema.ts` — `inventory_items`, `owned_spaces` 테이블

---

## 3. 구현 상세

### 3.1 기능 F003: 오브젝트 구매

**현재 상태**: 구현 완료
- `buyObject()`: 상점에서 오브젝트 구매 → 인벤토리 추가, 재화 차감, 로그 기록
- 구매 완료 후 `toast.success()` 표시
- 재화 부족 시 버튼 비활성화

**개선 필요 사항**:
- 구매 전 확인 대화상자 ("정말 구매하시겠습니까?")
- 구매 후 바로 배치 옵션 ("배치하러 가기" 버튼)
- 이미 보유한 오브젝트 구매 방지 (동일 object_id 중복 구매 허용 — 필요 시 추가)

### 3.2 기능 F004: 오브젝트 배치

**현재 상태**: 구현 완료
- `placeObject()`: 그리드 좌표 지정하여 배치
- `moveObject()`: 배치된 오브젝트 위치 변경
- `unplaceObject()`: 제거 → 인벤토리로 반환
- `clearAllObjects()`: 전체 제거

**개선 필요 사항**:
- 드래그 앤 드롭 배치 (현재 API 호출 방식)
- 배치 중 실시간 프리뷰
- 슬롯 부족 시 경고 메시지

### 3.3 기능 F005: 공간 업그레이드

**현재 상태**: 구현 완료
- `upgradeSpace()`: 공간 구매/이동, 재화 소비, 기존 공간 배치 자동 초기화 (새 그리드 벗어나는 오브젝트 인벤토리 복귀)
- 하우징 보드의 `UpgradeDialog`에서 공간 목록 표시 및 구매/이동 버튼 제공

**개선 필요 사항**:
- 업그레이드 비용/효과 UI 표시 (현재 다이얼로그에 보유 재화만 표시)
- 최대 레벨 도달 시 안내 (현재는 공간이 아닌 "구매/이동" 모델 — 모든 공간을 개별 구매)

### 3.4 기능 F012: 인벤토리 관리

**현재 상태**: 구현 완료
- 인벤토리 페이지에서 보유 오브젝트 그리드 표시
- 카테고리별 필터링
- 배치 상태 표시 (미배치/배치중)

**개선 필요 사항**:
- 오브젝트 상세 정보 모달
- 정렬 기능 (이름순/가격순/최근순)

---

## 4. 구현 순서

| 순서 | 작업 내용 | 의존 | 기능 ID |
|------|-----------|------|---------|
| 1 | 구매 확인 대화상자 추가 | 없음 | F003 |
| 2 | 중복 구매 방지 (이미 보유한 오브젝트 체크) | 없음 | F003 |
| 3 | 인벤토리 오브젝트 상세 정보 모달 | 없음 | F012 |
| 4 | 업그레이드 비용/효과 UI 표시 | 없음 | F005 |
| 5 | 하우징 드래그 앤 드롭 배치 (선택) | 기존 배치 시스템 | F004 |

---

## 5. 영향도 분석

| 변경 파일 | 영향 범위 | 변경 내용 |
|-----------|-----------|-----------|
| `src/app/actions.ts` | Server Actions | 중복 구매 체크 로직 추가 |
| `src/components/shop-catalog.tsx` | 상점 UI | 구매 확인 대화상자, 중복 상태 표시 |
| `src/components/housing-board.tsx` | 하우징 UI | 업그레이드 정보 표시 |
| `src/components/inventory-list.tsx` | 인벤토리 UI | 상세 모달, 정렬 기능 |
| `src/lib/game/state.ts` | 게임 상태 | 보유 오브젝트 ID 목록 반환 함수 |

---

## 6. 테스트/검증 계획

- 오브젝트 구매: 재화 차감 확인, 인벤토리 추가 확인, 중복 구매 차단 확인
- 오브젝트 배치/이동/제거: 그리드 좌표 정확성 확인, 인벤토리 상태 동기화 확인
- 공간 업그레이드: 레벨 증가 확인, 슬롯 확장 확인, 재화 소비 확인
- 인벤토리: 필터링 정상 동작 확인, 상세 정보 정상 표시 확인
- E2E: `tests/schedule-*` 참고하여 shop/housing E2E 테스트 추가 필요

---

## 7. 리스크 및 제약

- 드래그 앤 드롭은 shadcn/ui에 별도 라이브러리 필요 (`@dnd-kit` 등)
- 하우징 그리드는 현재 단순 그리드 — 복잡한 배치 로직은 이후 개선