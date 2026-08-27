# 에밀리 프로젝트 상세 기능 명세

> 상태: Todo | 작성일: 2026-08-05
> 기준: `05_01_emily-prd.md` (PRD v2) + 현재 코드베이스 실측 (`src/app/actions.ts`, `src/lib/game/*`, `src/components/*`)
> 범위: F001~F018 전 기능의 입력/출력, 검증 규칙, 오류 처리, 경계 조건, 수락 기준

## 수정 이력

| 날짜 | 변경 섹션 | 변경 요약 |
|------|-----------|-----------|
| 2026-08-05 | 전체 | 최초 작성 (F001~F018) |
| 2026-08-06 | F016/F017/F019, §4 save_slots | 자동 저장 슬롯(id 0) 규칙·가드·UI 상세 추가, 스냅샷 복사 주의사항(전역 PK·트랜잭션) 기록 |

---

## 0. 공통 규칙

### 0.1 액션 응답 포맷 (ActionResponse)

모든 서버 액션은 공통 응답 인터페이스를 따른다.

```
interface ActionResponse {
  ok: boolean;        // 성공 여부
  message: string;    // 사용자 표시 메시지
  newBadges?: string[]; // 신규 획득 배지 이름 목록 (있을 경우)
}
```

- `ok: true` → 토스트 성공 메시지 + 필요 시 `router.refresh()`
- `ok: false` → 토스트 오류 메시지 (스탯 변경 없음)

### 0.2 스탯 클램프 규칙

모든 스탯은 `clamp(value, 0, max)` 적용. 기본 max는 100 (effect_metadata의 `max_value` 우선).

### 0.3 에너지 한계(탈진) 임계값

- 에밀리 에너지가 **20 이하**일 때 에너지 소모 활동은 **거부**된다. (`exhaustThreshold = 20`)
- 거부 시 `persona_refusal_dialogue`가 있으면 그것을, 없으면 기본 메시지를 표시.

### 0.4 배지 판정 연계

- 구매/배치/휴식/스케줄 실행/공간 변경 액션은 종료 시 `logAction()`을 통해 **자동 배지 판정**(`checkBadges()`)을 수행.
- 신규 획득 배지가 있으면 `newBadges`에 이름 반환 + 알림 테이블에 `badge_earned` 기록.

### 0.5 저장(자동) 연계

- 스케줄 실행/구매/배치/이동/제거/해제/업그레이드/휴식/초기화 액션이 성공하면 **활성 슬롯에 자동 저장** 반영. (F016)

### 0.6 재검증(refresh)

- 액션 성공 시 `revalidatePath("/", "layout")` 호출. 스케줄 실행(`executeActivity`/`executeWeekly`)은 **클라이언트가 `router.refresh()`를 직접 호출**하므로 서버 재검증을 생략.

---

## 1. MVP 핵심 기능 상세

### F001 에밀리 상태 조회

**개요**: 에밀리의 스탯과 레벨/MBTI를 조회.

**입력**: 없음 (읽기 전용)

**출력** (`GameState.emily`):
| 필드 | 설명 | 범위 |
|------|------|------|
| name | 에밀리 이름 | TEXT |
| mbti | MBTI 유형 (4글자) | E/I·N/S·T/F·J/P |
| level | 레벨 | INTEGER ≥ 1 |
| energy | 에너지 | 0~100 |
| affection | 호감도 | 0~100 |
| knowledge | 지식 | 0~100 |
| wisdom | 지혜 | 0~100 |
| strength | 근력 | 0~100 |
| etherSensitivity | 에테르 감응 | 0~100 |
| selfControl | 자제심 | 0~100 |
| sensitivity | 감성 수치 | REAL 0~100 |

**처리 흐름**:
1. `emily_state`에서 `id=1` 행 조회
2. 없으면 → 오류 (게임 초기화 필요)

**UI**: 대시보드 게이지/수치 표시, 에너지 ≤ 20 시 부족 경고 배지.

**경계 조건**:
- 에너지 0 → 활동 거부 상태 표시
- 레벨업 임계값 도달 시 표시 강조 (현재 코드는 자동 레벨업 미구현)

**수락 기준**:
- 에밀리 스탯 6종 + MBTI + 레벨이 대시보드에 표시된다.
- 에너지 ≤ 20이면 경고가 표시된다.

---

### F002 사용자 상태 조회

**개요**: 사용자 레벨, 경험치, 재화, 관계 지표를 조회.

**입력**: 없음 (읽기 전용)

**출력** (`GameState.user`):
| 필드 | 설명 | 범위 |
|------|------|------|
| name | 사용자 이름 | TEXT |
| level | 레벨 | INTEGER ≥ 1 |
| experience | 경험치 | INTEGER ≥ 0 |
| energy | 에너지 | 0~100 |
| gold | 골드 | INTEGER ≥ 0 |
| ether | 에테르 | INTEGER ≥ 0 |
| crystal | 크리스탈 | INTEGER ≥ 0 |
| currentSpace | 현재 공간 ID | TEXT |
| trustLevel | 신뢰도 | 0~100 |
| understandingScore | 이해 점수 | 0~100 |
| compatibilityIndex | 호환 지수 | 0~100 |
| lastInteraction | 마지막 상호작용 | ISO 텍스트 |

**처리 흐름**:
1. `user_state`에서 `id=1` 행 조회
2. `currentSpace`를 `getSpace()`로 해석 — 메타데이터에 없으면 오류 throw ("하우징 메타데이터에 없는 공간입니다")

**수락 기준**:
- 사용자 재화/레벨/관계 지표가 대시보드에 표시된다.
- 현재 공간이 메타데이터에 없으면 오류 메시지로 안내된다.

---

### F003 오브젝트 구매

**개요**: 상점에서 카탈로그 오브젝트를 재화로 구매하여 인벤토리에 추가.

**입력**:
| 파라미터 | 타입 | 필수 | 설명 |
|----------|------|------|------|
| objectId | string | Y | 카탈로그 오브젝트 ID |

**성공 시 변경**:
- `user_state.gold` -= 가격.골드, `user_state.ether` -= 가격.에테르(있을 경우)
- `user_state.energy` -= 2 (클램프 0~100)
- `inventory_items`에 새 행 추가 (objectId, name, tier, category, spatialVolume, createdAt; placed=false)
- `action_logs`에 `object_purchased` 기록 (object_id, name, price)
- 배지 판정

**성공 메시지**: `"{name}을(를) 구매했습니다."`

**검증/오류 처리**:
| 조건 | 결과 |
|------|------|
| objectId가 카탈로그에 없음 | `ok:false` "존재하지 않는 오브젝트입니다." |
| 골드 부족 (`user.gold < price.gold`) | `ok:false` "재화가 부족합니다. (골드 X, 에테르 Y 필요)" |
| 에테르 부족 (`user.ether < etherCost`) | `ok:false` "재화가 부족합니다. (골드 X, 에테르 Y 필요)" |

**경계 조건**:
- `price.ether` 미정의 → 0 취급
- 재화 차감 후 인벤토리 삽입 실패 시 **부분 롤백 필요** (현재는 트랜잭션 미사용 — 개선 후보)

**UI**: 상점 페이지 오브젝트 카드의 [구매] 버튼. 재화 부족 시 버튼 비활성화. 성공 시 토스트.

**수락 기준**:
- 정상 구매 시 재화 차감 + 인벤토리 추가 + 로그 기록된다.
- 재화 부족 시 구매가 거부되고 메시지가 표시된다.

---

### F004 오브젝트 배치

**개요**: 보유 오브젝트를 현재 공간 그리드에 배치/이동/제거.

#### F004-1 배치 (placeItem)

**입력**: `itemId: number`, `x: number`, `y: number`

**성공 시 변경**:
- 해당 아이템 `placed=true, x, y`
- `emily_state.energy` -= 5 (클램프), `emily_state.affection` += 2 (클램프)
- `object_placed` 로그
- 배지 판정

**성공 메시지**: `"{name}을(를) (x, y)에 배치했습니다."`

**검증/오류 처리**:
| 조건 | 결과 |
|------|------|
| 아이템 없음 | `ok:false` "인벤토리에 없는 아이템입니다." |
| 현재 공간 정보 없음 | `ok:false` "현재 공간 정보를 찾을 수 없습니다." |
| 좌표가 그리드 범위 밖 (기본 5×4) | `ok:false` "좌표가 그리드(5×4)를 벗어났습니다." |
| 해당 칸에 다른 오브젝트 존재 | `ok:false` "해당 칸에는 이미 다른 오브젝트가 있습니다." |
| 등급별 배치 한도 초과 (max_tier_limits) | `ok:false` "{space}에는 {tier}급 오브젝트를 {n}개까지만 배치할 수 있습니다." |
| 공간 용량 초과 (사용 슬롯 + 점유량 > total_slots) | `ok:false` "공간 용량 초과입니다. (a+b > c)" |

#### F004-2 이동 (moveItem)

**입력**: `itemId: number`, `x: number`, `y: number`

**성공 시 변경**: 좌표 갱신, `emily_state.energy` -= 2

**검증/오류 처리**: (배치와 동일한 좌표/충돌 검증)
| 조건 | 결과 |
|------|------|
| 배치되지 않은 아이템 | `ok:false` "배치되지 않은 아이템입니다." |
| 좌표 범위 밖 / 칸 충돌 | F004-1과 동일 |

#### F004-3 제거(해제) (unplaceItem)

**입력**: `itemId: number`

**성공 시 변경**: `placed=false, x=null, y=null`

**오류**: 배치되지 않은 아이템 → `ok:false` "배치되지 않은 아이템입니다."

**성공 메시지**: `"{name}을(를) 인벤토리로 되돌렸습니다."`

#### F004-4 전체 해제 (clearPlacement)

**입력**: 없음

**성공 시 변경**: 모든 배치 아이템 `placed=false, x=null, y=null`, `emily_state.energy` -= 10

**성공 메시지**: "모든 오브젝트 배치를 해제했습니다."

**수락 기준**:
- 배치/이동/제거 시 좌표·충돌·용량·등급 한도 검증이 모두 동작한다.
- 배치/이동 시 에밀리 에너지가 소모된다.

---

### F005 공간 업그레이드

**개요**: 공간 구매/이사. 미보유 공간은 재화로 구매 후 이동.

**입력**: `spaceId: string`

**처리 흐름**:
1. `spaceId`가 메타데이터에 없으면 오류
2. `user.currentSpace === spaceId` → 오류 "이미 해당 공간에 있습니다."
3. 미보유 공간 → 구매 가격 검증 후 `owned_spaces`에 추가, 골드/에테르 차감
4. `currentSpace`를 spaceId로 변경
5. 새 그리드를 벗어나는 배치 아이템은 인벤토리로 복귀
6. `emily_state.energy` += 10, `affection` += 5 (클램프)
7. `space_moved`(보유) 또는 `space_upgraded`(신규) 로그 + 배지 판정

**검증/오류 처리**:
| 조건 | 결과 |
|------|------|
| 존재하지 않는 공간 | `ok:false` "존재하지 않는 공간입니다." |
| 현재 공간과 동일 | `ok:false` "이미 해당 공간에 있습니다." |
| 신규 구매 시 재화 부족 | `ok:false` "재화가 부족합니다. (골드 X, 에테르 Y 필요)" |

**성공 메시지**:
- 이동: `"{name}(으)로 이동했습니다."`
- 구매+이사: `"{name}을(를) 구매하고 이사했습니다!"`

**경계 조건**:
- 새 그리드가 이전보다 작을 때 경계 밖 아이템은 전부 인벤토리 복귀.

**수락 기준**:
- 신규 공간 구매 시 재화가 차감되고 보유 공간에 추가된다.
- 공간 이동 시 새 그리드를 벗어난 오브젝트가 인벤토리로 복귀된다.

---

### F006 스케줄 계획 수립

**개요**: 에밀리의 주간 스케줄(요일 × 오전/오후 = 14개 슬롯)을 계획.

**입력 (클라이언트 상태)**:
- 요일 7개(월~일) × 시간대 2개(AM/PM) = 14 슬롯
- 각 슬롯: `{ activityId: string | null, executed: boolean }`

**주요 규칙**:
1. 슬롯은 드롭다운에서 해당 시간대(`time_period` 포함) 활동만 선택 가능
2. 활동 카드의 [주간계획 추가]는 **첫 번째 빈 슬롯**에 자동 채움 (오전/오후 탭 기준)
3. 빈 슬롯은 "차단(block)" 역할 — 빈칸 이후 슬롯은 실행 불가
4. 슬롯 제거(X)는 미실행 슬롯만 가능
5. 주간 전체 / 오전 / 오후 각각 초기화 가능
6. 14개 슬롯 모두 실행되면 다음 주차(빈 계획)로 전환

**주차 관리**: 주차 카운터(`weekNumber`) 유지. 헤더에 "N주차 - M일차 (요일 오전/오후) · 진행률 X%".

**경계 조건**:
- 모듈 레벨 변수(`_savedWeekly`)로 RSC 리마운트 시에도 계획 상태 유지 (force-dynamic 페이지)
- 브라우저 새로고침 시 **계획이 유실됨** (DB 미저장) → 저장 시스템(F016)으로 해소

**수락 기준**:
- 14개 슬롯에 시간대별 활동만 선택된다.
- 빈 슬롯이 있으면 해당 슬롯 이후 실행이 차단된다.

---

### F007 스케줄 실행

**개요**: 계획된 활동을 단일 또는 주간으로 실행하여 스탯 변경.

#### F007-1 단일 실행 (executeActivity → runActivity)

**입력**: `activityId`, `timePeriod` ("AM"/"PM"), `slotLabel?`

**처리 흐름** (runActivity):
1. 활동 존재 확인, `time_period`에 해당 시간대 포함 확인
2. 에밀리 에너지 ≤ 20이고 활동의 에밀리 에너지 소모 > 0 → **거부** (refusalDialogue 포함)
3. 유저 에너지 < 소모 → 거부
4. 에밀리 에너지 < 소모 → 거부
5. 에너지 차감 (에밀리/유저) + `activity.effects` 적용 (effect_metadata `stat_mapping` 기반)
6. `schedule_executed` 로그 기록 (activity_id, activity_name, time_period, slot_label, effects)
7. 배지 판정

**검증/오류 처리**:
| 조건 | 결과 |
|------|------|
| 존재하지 않는 활동 | `ok:false` "존재하지 않는 활동입니다: {id}" |
| 시간대 불일치 | `ok:false` "{name}은(는) {period} 시간대에 할 수 없습니다." |
| 에밀리 탈진 (≤20, 에너지 소모>0) | `ok:false` "에밀리의 에너지가 부족해 활동을 거부했습니다. (x/20)" + refusalDialogue |
| 유저 에너지 부족 | `ok:false` "유저 에너지가 부족합니다. (x < y)" |
| 에밀리 에너지 부족 | `ok:false` "에밀리 에너지가 부족합니다. (x < y)" |

**성공 시**: `ActivityResult { ok, message, applied: [{key, koreanName, delta, target, beforeValue, afterValue}], activityName }`

**효과 적용 상세**:
- `stat_mapping`이 `EMILY_STAT_COLUMNS`에 있는 경우 → 에밀리 컬럼에 적용
- `stat_mapping`이 `USER_STAT_COLUMNS`에 있는 경우 → 유저 컬럼(trustLevel/understandingScore/compatibilityIndex)에 적용
- 매핑 없는 환경 효과(room_cleanliness 등) → `target: "none"`으로 기록만 남김

#### F007-2 주간 실행 (executeWeekly)

**입력**: `entries: [{ day, am?, pm? }]`

**처리 흐름**:
- 각 entry의 am/pm 활동을 순차 실행 (`runActivity` 호출)
- 각 실행 결과를 `WeeklyResult[]`로 반환
- 실패해도 이후 슬롯 계속 진행 (부분 실행)

**클라이언트 제약 검증** (SchedulePlanner):
| 조건 | 결과 |
|------|------|
| 이미 실행된 슬롯 | 실행 불가 "이미 실행된 슬롯입니다." |
| 월요일 AM | 항상 실행 가능 (빈 슬롯도 허용) |
| AM 실행 시 이전 날 PM 미실행/빈칸 | 실행 불가 "이전 오후({day})를 먼저 실행해야 합니다." / "이전 오후({day})에 활동이 없습니다." |
| PM 실행 시 같은 날 AM 미실행/빈칸 | 실행 불가 "{day}요일 오전을 먼저 실행해야 합니다." / "{day}요일 오전에 활동이 없습니다." |
| 주간 실행 시 frontier 슬롯 비어 있음 | "현재 슬롯에 활동이 없습니다." |
| 실행 중 활동 거부/실패 | 해당 지점에서 중단, 성공한 슬롯 수 안내 |

**성공 시**:
- 단일 실행: 토스트에 적용된 효과 요약 (예: "지식 +5, 호감도 +2")
- 주간 실행: "N개 슬롯이 실행되었습니다."
- 14개 모두 실행: "N+1주차가 시작되었습니다!" + 빈 계획으로 초기화

**수락 기준**:
- 에너지 부족/탈진 시 활동이 거부되고 거부 대사가 표시된다.
- 시간대 제약(오전 활동은 오전에만)이 적용된다.
- 주간 순차 실행 규칙이 준수된다.
- 14개 슬롯 완료 시 주차가 전환된다.

---

### F008 배지 조회

**개요**: 전체 배지 목록과 획득 상태/진행도를 조회.

**입력**: 없음

**출력** (`BadgeProgress[]`): 각 배지의 `{ badge_id, name, description, icon, color, criteria, earned, earnedAt, progress }`

**평가 기준 (criteria 종류)**:
| criteria | 판정 방식 |
|----------|-----------|
| action_type + count | 해당 액션 로그 누적 수 ≥ count (schedule_created는 schedule_executed 포함 별칭) |
| care_style | 행동 분석 결과와 일치 (structured/generous/caring/balanced/neutral) |
| trust_level | user.trustLevel ≥ 값 |
| understanding_score | user.understandingScore ≥ 값 |
| compatibility_index | user.compatibilityIndex ≥ 값 |
| first_object_purchased | 구매 로그 ≥ 1 |
| all_spaces_unlocked | 보유 공간 수 ≥ 전체 공간 수 |
| slot_utilization | 사용 슬롯/총 슬롯 비율(%) ≥ 값 |
| daily_interactions | 오늘 상호작용 수 ≥ 값 |
| max_energy_maintained | emily.energy ≥ 100 |
| max_affection_reached | emily.affection ≥ 100 |

**행동 분석** (`analyzeBehavior`):
- care_style: schedule/purchase/rest 중 가장 많은 액션으로 결정 (전부 0이면 balanced)
- interactionFrequency: total < 5 → low, < 15 → medium, 그 외 high

**UI**: 배지 페이지 그리드, 획득/미획득 상태 + 진행도 표시.

**수락 기준**:
- 모든 배지의 획득 여부와 진행도가 표시된다.
- 배지 조건이 만족되면 획득 처리되고 알림이 생성된다.

---

### F009 최근 활동 로그

**개요**: 사용자 액션에 대한 활동 로그 기록/표시.

**입력**: `logAction(actionType, details)` — 각 액션에서 자동 호출

**기록되는 액션 유형**:
| actionType | details | 발생 액션 |
|------------|---------|-----------|
| schedule_executed | activity_id, activity_name, time_period, slot_label, effects | 스케줄 실행 |
| emily_rested | energy_change | 에밀리 휴식 |
| object_purchased | object_id, name, price | 오브젝트 구매 |
| object_placed | name, x, y | 오브젝트 배치 |
| object_removed | object_id, name | 오브젝트 제거 |
| space_moved / space_upgraded | space_id, name | 공간 이동/업그레이드 |

**출력**: `getRecentLogs(limit)` — 최신순 정렬. 대시보드에 표시.

**수락 기준**:
- 각 주요 액션이 로그로 기록된다.
- 대시보드에 최근 로그가 최신순으로 표시된다.

---

### F010 알림 시스템

**개요**: 게임 이벤트에 대한 알림 표시.

**발생 시점**: 배지 획득 시 `type="badge_earned"`, `message="배지 획득: {icon} {name}"` 생성.

**출력**: `getNotifications(limit)` — 최신순. 대시보드에 표시.

**수락 기준**:
- 배지 획득 시 알림이 생성되어 대시보드에 표시된다.

---

## 2. MVP 필수 지원 기능 상세

### F011 에밀리 휴식

**입력**: 없음

**성공 시 변경**:
- `emily_state.energy` += 25 (클램프 0~100)
- `emily_state.affection` += 1 (클램프)
- `emily_rested` 로그 (energy_change: 25)
- 배지 판정

**성공 메시지**: "에밀리가 휴식을 취했습니다. (+25 에너지)"

**경계 조건**: 에너지 100 초과 시 100으로 클램프 (낭비 방지 표시 가능).

**수락 기준**:
- [에밀리 휴식] 클릭 시 에너지 +25, 호감도 +1 된다.
- 에너지가 100을 넘지 않는다.

---

### F012 인벤토리 관리

**개요**: 보유 오브젝트 목록 조회/필터링.

**입력**: 없음 (클라이언트 필터)

**출력** (`GameState.inventory`): 각 아이템의 `{ id, objectId, name, tier, category, spatialVolume, placed, x, y, rotation, createdAt }`

**UI**:
- 보유 오브젝트 그리드
- 카테고리별 필터
- 미배치/배치중 상태 표시

**수락 기준**:
- 보유 오브젝트가 표시되고 카테고리 필터가 동작한다.
- 배치 상태가 구분 표시된다.

---

### F013 메타데이터 관리

**개요**: 게임 메타데이터 JSON CRUD.

**접근 가능 카테고리 (화이트리스트)**: emily, housing, object, warehouse, schedule, effect, user, user_actions, user_badges, economy, animation, quest, system, memory_logs

**입력**:
| 파라미터 | 타입 | 필수 | 설명 |
|----------|------|------|------|
| category | string | Y | 화이트리스트 카테고리 |
| jsonText | string | Y | 편집할 JSON 텍스트 (저장 시) |

**처리 흐름**:
1. 카테고리 화이트리스트 검증 → 위반 시 "허용되지 않은 카테고리입니다."
2. JSON 파싱 → 실패 시 "JSON 문법 오류: {message}"
3. 구조 검증 (`validateMetadataStructure`):
   - housing: `housing_spaces` 배열, 각 항목의 space_id/name/capacity.total_slots 검증
   - object: `categories` 객체
   - schedule: `schedule_system.time_periods` 객체 + `activities` 배열
   - user_badges: `user_badges.badge_definitions` 배열
   - effect: `effects` 객체
4. 임시 파일 쓰기 후 rename (원자적 저장)
5. 메타데이터 캐시 무효화 (`invalidateMetadataCache`)
6. 성공 메시지: "{category} 메타데이터를 저장했습니다."

**경계 조건**:
- 파일명 규칙: user_actions/user_badges/memory_logs → `{category}.json`, 그 외 → `{category}_metadata.json`

**수락 기준**:
- 허용 카테고리만 접근 가능하다.
- 잘못된 JSON/구조는 저장 전 거부된다.
- 저장 후 게임이 새 메타데이터를 즉시 반영한다.

---

### F014 데이터 초기화

**입력**: 없음 (확인 대화상자 거침)

**처리 흐름**:
1. 7개 테이블(userState/emilyState/ownedSpaces/inventoryItems/actionLogs/earnedBadges/notifications) 전체 백업
2. 백업 파일 `data/backups/backup-{timestamp}.json` 저장
3. 전체 테이블 삭제 후 초기 시드(`seed(db)`) 재적용
4. 성공 메시지: "게임이 초기화되었습니다. 백업이 저장되었습니다." + `backupPath` 반환

**수락 기준**:
- 초기화 전 자동 백업 파일이 생성된다.
- 초기화 후 게임이 초기 시드 상태로 복귀한다.

---

## 3. 저장/로드/설정 시스템 상세

### F015 새 게임 시작

**개요**: 초기 시드 데이터로 새 육성을 시작.

**입력**: 없음 (클라이언트: 슬롯 선택 + 확인)

**처리 흐름**:
1. 활성 슬롯(진행 데이터) 존재 여부 확인
2. 진행 데이터 존재 시 → "기존 진행이 덮어써집니다" 확인 대화상자
3. 확정 시 기존 활성 슬롯 데이터 삭제 (백업 후)
4. 초기 시드(`seed`) 적용 → 새 슬롯 생성(active=true)
5. 대시보드로 이동

**경계 조건**:
- 슬롯 3개 모두 사용 중이면 빈 슬롯 없음 → 가장 오래된 슬롯 덮어쓰기 확인 또는 슬롯 선택 UI 제공

**수락 기준**:
- 기존 진행이 있을 때 확인 없이 삭제되지 않는다.
- 새 게임 시작 후 초기 상태로 대시보드 진입한다.

---

### F016 게임 저장

**개요**: 진행 상태를 슬롯에 저장. 자동 + 수동.

#### F016-1 자동 저장

**트리거** (성공한 주요 액션 직후):
- 스케줄 실행 (단일/주간)
- 오브젝트 구매 / 배치 / 이동 / 제거 / 전체 해제
- 공간 업그레이드(구매/이동)
- 에밀리 휴식
- 데이터 초기화

**동작**: 활성 슬롯(수동)의 최신 상태를 **자동 저장 슬롯(id 0)**에 미러링.
- `copySlotData(activeId, 0)` + `touchSlot(0, true)` + `touchSlot(activeId, true)`
- 활성 슬롯이 이미 자동 저장 슬롯(id 0)이면 복사 생략 (자기 참조 방지), touchSlot만 수행
- 자동 저장 슬롯의 턴 상태(user_state weekNumber/weeklyPlan)는 활성 슬롯과 동일하게 유지 (프런티어 규칙 보존)

**스냅샷 복사 시 주의사항**:
- `action_logs`, `inventory_items`, `notifications`의 `id`는 **전역 autoincrement PK**이므로 복사 시 `id`를 제외하고 재발급한다 (기존 행과 PK 충돌 방지)
- 전체 복사는 **단일 트랜잭션**(`db.transaction`)으로 수행해 부분 쓰기로 인한 비정합 상태를 방지한다

#### F016-2 수동 저장

**입력**: `slotId` (설정 화면 [저장/로드] 탭에서 선택)

**동작**:
1. 선택 슬롯에 현재 상태 스냅샷 저장
2. 해당 슬롯을 활성 슬롯으로 변경 (`active=true`, `isAutoSave=false`)
3. 성공 토스트

**저장 대상 스냅샷** (PRD §저장 데이터 정의):
- user_state (턴 상태 포함: 주차 `weekNumber`, 주간 계획 `weeklyPlan`) / emily_state / owned_spaces / inventory_items(좌표 포함) / earned_badges / action_logs / notifications
- 각 행에 `slotId` 부여

**턴 상태 영속화** (2026-08-05 추가):
- 주차(`weekNumber`)와 주간 계획(`weeklyPlan`)은 `user_state`에 저장된다.
- 주간 계획 배치 변경(추가/제거/초기화), 단일/주간 실행, 주차 전환 시 서버 액션 `updateGameProgress`가 호출되어 즉시 영속화된다.
- 스케줄 화면 로드 시 서버 값으로 초기화되며, `currentSlotIndex`는 주간 계획에서 파생되므로 별도 저장하지 않는다.
- `weeklyPlan`이 null/손상(비 JSON)이면 빈 계획으로 폴백한다.

**경계 조건**:
- 자동 저장은 **활성 슬롯**에만 반영
- 수동 저장 시 다른 슬롯에 저장하면 활성 슬롯이 변경됨

**수락 기준**:
- 주요 액션 후 자동 저장된다.
- 수동 저장 시 선택한 슬롯에 저장되고 활성 슬롯이 변경된다.

---

### F017 게임 로드

**개요**: 저장 슬롯에서 상태를 복원.

**입력**: `slotId`

**처리 흐름**:
1. 슬롯 목록 조회 (슬롯명, 저장 시각, 자동/수동 배지, 진행 요약: 에밀리 레벨/골드/에테르/현재 공간)
2. 로드 확정 확인 (미저장 변경사항 유실 안내)
3. 선택 슬롯의 스냅샷으로 7개 테이블 상태 교체 (`slotId` 필터로 복원)
4. 해당 슬롯을 활성 슬롯으로 설정
5. 대시보드로 이동

**검증/오류 처리**:
| 조건 | 결과 |
|------|------|
| 존재하지 않는 슬롯 | 오류 "존재하지 않는 저장 슬롯입니다." |
| 손상된 스냅샷 | 복원 실패 메시지 + 백업 데이터 안내 |

**수락 기준**:
- 슬롯 목록에 저장 정보가 표시된다.
- 로드 시 해당 슬롯의 전체 상태가 복원된다.

---

### F018 게임 설정

**개요**: 게임 플레이 편의 설정.

**설정 옵션**:
| 옵션 | 타입 | 기본값 | 설명 |
|------|------|--------|------|
| 소리/효과음 | boolean | on | 효과음 재생 여부 |
| 텍스트 속도 | number | 중간 | 대화/텍스트 표시 속도 |
| 대화 스킵 | boolean | off | 대화 넘기기 활성화 |

**저장**: 설정은 로컬(브라우저 localStorage) 또는 별도 설정 테이블에 저장. (PRD 기준: 설정 데이터는 저장 슬롯과 분리)

**수락 기준**:
- 설정 변경 후 앱 재방문 시 유지된다.
- 설정 화면에서 수동 저장 기능으로 연결된다.

---

### F019 자동 저장 슬롯

**개요**: 진행 상태를 상시 보존하는 시스템 전용 슬롯(id 0, `slotType=auto`).

**특징**:
| 항목 | 내용 |
|------|------|
| 슬롯 id | 0 (고정, `AUTO_SLOT_ID`) |
| slotType | `auto` (기존/신규 행은 `manual`) |
| 수동 저장 | **거부** — `saveGame(0)` → `ok:false` "자동 저장 슬롯에는 수동 저장할 수 없습니다." |
| 삭제 | **거부** — `deleteSaveSlot(0)` → `ok:false` "자동 저장 슬롯은 삭제할 수 없습니다." |
| 새 게임 덮어쓰기 후보 | 제외 — `newGame` 슬롯 3개 한도 판정은 `!isAutoSlot`만 대상 |
| 불러오기 | `loadGame(0)` → 자동 상태 표시 유지(`touchSlot(0, true)`), 진행 중 슬롯 이어가기 |
| UI 표시 | 시작 화면 + 설정 저장/로드 탭 **최상단**에 자동 배지("자동 저장") 카드. 저장/삭제 버튼 없음, [불러오기]만 |
| 노출 조건 | `summary`가 있을 때 시작 화면에 [자동저장 불러오기] 버튼 표시 (데이터 없으면 숨김) |

**초기화 보정** (`initialize`):
- 자동 저장 슬롯 행이 없으면 생성 (id 0, name "자동 저장", slotType auto, active false)
- 자동 슬롯 스냅샷이 **불완전하면**(user_state 또는 emily_state 누락) 활성 수동 슬롯 또는 최신 수동 슬롯에서 재동기화
- 레거시 DB(수동 슬롯 1개, 자동 슬롯 없음)도 첫 실행 시 자동 슬롯 + 스냅샷 보정

**수락 기준**:
- 자동 저장 슬롯에 수동 저장/삭제가 거부된다.
- 활동 실행 후 자동 슬롯의 턴 상태(user_state)가 활성 슬롯과 동일하다.
- 시작 화면/설정 화면에 자동 저장 카드가 자동 배지와 함께 표시된다.
- [자동저장 불러오기] 클릭 시 `/dashboard`로 이동한다.

---

## 4. 저장 시스템 데이터 모델 확장 (구현 상세)

### save_slots 테이블

```
CREATE TABLE save_slots (
  id INTEGER PRIMARY KEY,           -- 0: 자동 저장 전용, 1~3: 수동
  name TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  isAutoSave INTEGER DEFAULT 0,     -- 0: 수동, 1: 자동
  summary TEXT,                     -- JSON: { week, emilyLevel, gold, ether, currentSpace }
  active INTEGER DEFAULT 0,         -- 1: 현재 활성 슬롯
  slotType TEXT DEFAULT 'manual'    -- 'manual' | 'auto'
);
```

**slotType 구분**:
- `auto`: id 0, 시스템 전용. 수동 저장/삭제 불가. 자동 저장 미러링 대상.
- `manual`: id 1~3, 사용자 슬롯. 수동 저장/삭제/새 게임 덮어쓰기 대상.
- `isAutoSave`(행 상태)와 `slotType`(슬롯 유형)을 분리. 자동 슬롯은 항상 `isAutoSave=true`. 수동 슬롯도 자동 저장 미러링 후 `isAutoSave=true`가 될 수 있음.

**마이그레이션**:
- 기존 DB에 `slot_type` 컬럼 추가 (`ensureSaveSlotColumns`) — 기존 행은 `'manual'`로 백필
- 자동 슬롯(id 0)이 없으면 생성
- 기존 활성 수동 슬롯 데이터가 자동 슬롯에 없으면 최초 스냅샷 복사

### 상태 테이블 slotId 확장

| 테이블 | 추가 컬럼 | 의미 |
|--------|-----------|------|
| user_state | slotId INTEGER NULL | 소속 슬롯 |
| user_state | weekNumber INTEGER DEFAULT 1 | 턴 상태: 현재 주차 |
| user_state | weeklyPlan TEXT NULL | 턴 상태: 주간 계획 (JSON) |
| emily_state | slotId INTEGER NULL | 소속 슬롯 |
| owned_spaces | slotId INTEGER NULL | 소속 슬롯 |
| inventory_items | slotId INTEGER NULL | 소속 슬롯 |
| earned_badges | slotId INTEGER NULL | 소속 슬롯 |
| action_logs | slotId INTEGER NULL | 소속 슬롯 |
| notifications | slotId INTEGER NULL | 소속 슬롯 |

**마이그레이션 규칙**: `slotId IS NULL`인 기존 데이터는 레거시 단일 데이터로 간주. 최초 실행 시 기본 슬롯으로 이전.

**스냅샷 저장/복원 규칙**:
- 저장: 활성 슬롯의 `slotId`로 각 테이블 데이터를 덮어쓰기 (INSERT OR REPLACE)
- 복원: `slotId = 선택 슬롯`인 행만 로드. 활성 슬롯은 항상 1개 유지.

---

## 5. 오류 코드 요약

| 코드/조건 | 표시 메시지 | 관련 기능 |
|-----------|------------|-----------|
| 존재하지 않는 오브젝트 | 존재하지 않는 오브젝트입니다. | F003 |
| 재화 부족 | 재화가 부족합니다. (골드 X, 에테르 Y 필요) | F003, F005 |
| 그리드 범위 밖 | 좌표가 그리드({X}×{Y})를 벗어났습니다. | F004 |
| 칸 충돌 | 해당 칸에는 이미 다른 오브젝트가 있습니다. | F004 |
| 등급 한도 초과 | {space}에는 {tier}급 오브젝트를 {n}개까지만 배치할 수 있습니다. | F004 |
| 용량 초과 | 공간 용량 초과입니다. (a+b > c) | F004 |
| 미배치 아이템 | 배치되지 않은 아이템입니다. | F004 |
| 존재하지 않는 활동 | 존재하지 않는 활동입니다: {id} | F007 |
| 시간대 불일치 | {name}은(는) {period} 시간대에 할 수 없습니다. | F007 |
| 에밀리 탈진 | 에밀리의 에너지가 부족해 활동을 거부했습니다. (x/20) + 거부 대사 | F007 |
| 유저/에밀리 에너지 부족 | 유저/에밀리 에너지가 부족합니다. (x < y) | F007 |
| 이미 실행된 슬롯 | 이미 실행된 슬롯입니다. | F007 |
| 순차 실행 제약 | 이전 오후({day})를 먼저 실행해야 합니다. 등 | F007 |
| 메타데이터 비허용 카테고리 | 허용되지 않은 카테고리입니다. | F013 |
| JSON 문법 오류 | JSON 문법 오류: {message} | F013 |
| 구조 검증 실패 | {항목}이(가) 필요합니다/아닙니다. | F013 |
| 존재하지 않는 슬롯 | 존재하지 않는 저장 슬롯입니다. | F017 |

---

## 6. 수락 테스트 요약 (E2E 후보)

1. **새 게임 → 대시보드**: 시작 화면에서 새 게임 시작 → 초기 상태 대시보드 진입
2. **구매 → 재화 차감**: 골드/에테르 부족 시 구매 거부
3. **배치 제약**: 그리드 밖/충돌/용량/등급 한도 시 거부
4. **공간 이동**: 신규 공간 구매 → 보유 공간 추가, 경계 밖 아이템 인벤토리 복귀
5. **스케줄 실행**: 탈진 거부 + 거부 대사 표시, 시간대 제약, 순차 실행 규칙, 주차 전환
6. **배지 획득**: 조건 달성 시 배지 + 알림 생성
7. **자동 저장**: 활동 실행 후 자동 슬롯(id 0)의 턴 상태가 활성 슬롯과 동일 (미러링)
8. **수동 저장/로드**: 슬롯 선택 저장 → 다른 슬롯 로드 → 상태 복원
9. **설정 유지**: 설정 변경 후 재접속 시 유지
10. **데이터 초기화**: 백업 파일 생성 + 초기 시드 복귀
11. **시작 화면 게이트**: 활성 슬롯이 존재해도 `/`는 시작 화면, 홈은 `/dashboard`
12. **자동저장 불러오기**: 자동 슬롯 summary 존재 시 버튼 노출 → 클릭 시 `/dashboard` 이동
13. **자동 카드 제약**: 시작/설정 화면 자동 카드에 저장/삭제 버튼 부재, 수동 카드와 대조
14. **자동 슬롯 가드**: `saveGame(0)`/`deleteSaveSlot(0)` 거부 (서버 검증)
