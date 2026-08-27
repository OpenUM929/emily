# Playwright 시나리오 테스트 보고서 — 2026-08-27

## 범위

Playwright는 테스트 전용 SQLite DB(`data/emily-e2e.db`)와 메타데이터 복제본
(`data/metadata-e2e`)을 사용한다. 실제 게임 저장 데이터와 메타데이터는 변경하지 않는다.

총 **74개** 시나리오가 수집된다. 이번에 `tests/application-navigation.spec.ts`를 추가하여
기존에 직접 E2E 진입을 보장하지 않던 화면도 포함했다.

| 영역 | 검증 시나리오 |
| --- | --- |
| 시작/저장 | 시작 화면, 자동 저장 노출·불러오기, 자동 저장 미러링 |
| 스케줄 | 주간 계획 추가·삭제·초기화, 실행 순서 제약, 일괄 실행, 주차 전환 |
| 모험/사냥터 | 이동, 채집·탐험·사냥, 피로도, 아이템 회복, 이벤트, 페이싱 |
| 전투 | 자동/수동 전투, 새로고침 복원, 도망, 패배, 스킬 해금, 전투 엔진 단위 규칙 |
| 이벤트/관리 | 이벤트 제작·미리보기·재생, NPC 검증, 메타데이터 편집, 지도 레이아웃 |
| 전체 화면 진입 (신규) | 플레이어 메뉴 8개와 관리자 탭 9개의 링크 대상·화면 렌더링·클라이언트 오류 여부 |

## 실행 결과

| 명령 | 결과 | 증거 |
| --- | --- | --- |
| `npx playwright test --list` | 통과 | 11개 파일, 74개 테스트 수집 |
| `npx playwright test tests/application-navigation.spec.ts` | 통과 | 2/2 — 플레이어 8개·관리자 9개 화면 진입 |
| `npx playwright test tests/adventure-battle.spec.ts` | 통과 | 11/11 — 전투 엔진 및 자동/수동/도망/패배 흐름 |
| `npx eslint tests/application-navigation.spec.ts` | 통과 | 신규 테스트 정적 검사 완료 |
| `npx tsc --noEmit` | 보류 | `plans/2026/08/24_01_ground-live-feedback/test/`의 기존 상대 import 3개가 누락되어 실패. 이번 변경 파일과 무관 |

## 안정화 변경

자동 전투와 도망 시나리오는 비동기 전투 종료를 기다리는 폴링 반복 횟수가 부족하면
마지막 `계속` 버튼이 남은 상태로 종료될 수 있었다. `adventure-battle.spec.ts`의 반복 한도를
30/40회에서 120회로 늘려, 화면 상태가 실제로 `실행 결과`로 전환될 때까지 대기하도록 했다.

## 실행 방법

```powershell
npm.cmd test
# 또는
npx.cmd playwright test
```

PowerShell 실행 정책상 `npm` 대신 `npm.cmd`를 사용한다.

## 잔여 위험

- 전체 74개를 한 번에 실행하면 사냥터 페이싱 시나리오가 길게 실행된다. CI에서는 충분한 작업 시간과 단일 worker 설정을 유지한다.
- TypeScript 전체 검사는 위의 기존 `plans/` 테스트 fixture import를 정리하기 전까지는 통과하지 않는다.
