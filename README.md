# 에밀리 프로젝트

AI 기반 가상 인테리어 디렉터 시뮬레이션 게임. 플레이어는 등급별 오브젝트를 배치해 공간을 꾸미고, AI 캐릭터 '에밀리'와 상호작용합니다.

## 기술 스택

| 영역 | 기술 |
|---|---|
| 프레임워크 | Next.js 15 (App Router), TypeScript, React 19 |
| UI | TailwindCSS v4, shadcn/ui, lucide-react |
| 게임 상태 저장 | SQLite (libSQL) + Drizzle ORM — `data/emily.db` (자동 생성) |
| 정적 게임 설정 | JSON 메타데이터 — `data/metadata/` |

## 실행

```bash
npm install
npm run dev       # http://localhost:3000
```

첫 요청 시 `data/emily.db`가 자동 생성되고 `data/metadata/`의 시드값으로 초기화됩니다.

```bash
npm run build         # 프로덕션 빌드
npm run db:reset      # 게임 상태를 초기 시드로 리셋
npm run verify:game   # 스케줄/효과/배지 로직 검증 (로컬 DB를 변경함)
npm run verify:shop   # 구매→배치→업그레이드 흐름 검증 (로컬 DB를 변경함)
```

## 프로젝트 구조

```
src/
  app/                # App Router 페이지 + 서버 액션(actions.ts)
    housing/          # 그리드 배치·공간 업그레이드
    shop/[category]/  # 카테고리별 상점 (6종)
    inventory/        # 보유 오브젝트 관리
    schedule/         # 활동 실행·주간 계획·LLM 컨텍스트
    badges/           # 배지 진행도
    admin/metadata/   # 메타데이터 JSON 편집기
  components/         # UI 컴포넌트 (components/ui = shadcn)
  db/                 # Drizzle 스키마·초기화·시드
  lib/
    metadata.ts       # data/metadata JSON 로더 (타입 포함)
    game/             # 게임 로직 (효과 엔진, 배지 판정, 상태 조회)
data/
  metadata/           # 정적 게임 설정 JSON (버전 관리 대상)
  emily.db            # 게임 상태 SQLite (gitignore)
docs/                 # 설계 문서 (archive/ = 과거 탐색 문서)
scripts/              # 검증·유틸 스크립트 (archive/ = 과거 실험 스크립트)
legacy/               # 이전 Flask 구현 (참고용 보존)
```

## Flask 버전 대비 주요 변경

- **이중 상태 모델 통합**: 세션 기반 `user`/`housing` 이중 인벤토리·이중 지갑을 단일 SQLite 스키마로 통합 — 구매한 오브젝트가 배치 화면에 나타나지 않던 구조적 버그 해결.
- **주간 스케줄 실행 복구**: 단일/주간 실행이 서로 다른 로직을 중복 구현하며 주간 쪽이 TypeError로 죽던 것을 `runActivity` 단일 코어로 통합.
- **스탯 초기화·클램핑**: 지식/지혜 등 에밀리 스탯이 미초기화 상태로 KeyError를 내던 문제 해결, 모든 스탯 변화에 0~최대치 클램핑 적용.
- **전역 가변 상태 제거**: 공간 업그레이드가 `housing_metadata.json`을 직접 덮어쓰던 것을 유저별 DB 상태로 이전. 메타데이터 저장은 화이트리스트 + JSON 검증 + 원자적 쓰기로 보호.
- **영속성**: 브라우저 세션이 아닌 SQLite에 저장되어 서버 재시작 후에도 상태 유지 (별도 저장/불러오기 불필요).

## 미구현 (다음 단계)

- Gemini API 실연동 — 현재는 스케줄 페이지에서 LLM 컨텍스트 페이로드 생성/복사까지 지원 (이전 버전과 동일한 수동 워크플로).
- 대화(conversation) 화면 — Flask 버전에도 백엔드가 없던 미완성 기능. LLM 연동과 함께 구현 권장.
