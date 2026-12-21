# 서브에이전트 카탈로그 — 에밀리 프로젝트

> 정의가 아니라 **카탈로그(나침반)** 다. 규칙 본문은 담지 않는다 (`23-compass-rule.md` CMP-3).
> 정의를 추가·삭제하면 같은 변경 단위에서 이 문서를 갱신한다.

## 구성 (5개 — 작성/검증 짝 구조)

| 정의 | 역할 | 도구 | 짝 |
|------|------|------|-----|
| `orchestrator.md` | 작업 유형 판별·라우팅 | 읽기 + 위임 | — |
| `scenario-writer.md` | 시나리오·대사·이벤트 씬 | Write(문서) | ↔ game-verifier |
| `quest-designer.md` | 메타데이터 JSON·밸런스 명세 | Write(데이터 명세) | ↔ game-verifier |
| `game-developer.md` | Next.js 구현·DB·수정 | Write/Edit(코드) | ↔ game-verifier |
| `game-verifier.md` | 측정·3층 정합성 대조 | **읽기 전용** | 모든 작성 역할의 짝 |

## 라우팅 순서 (복합 요청)

```
orchestrator → scenario-writer → quest-designer → game-developer → game-verifier
```

역방향 시작 금지: 구현이 시나리오를 끌고 가지 않도록 한다.

## 공통 규약

- 0단계: `clinerules/common/core/28-agent-bootstrap.md` 읽기
- 정의 본문은 도메인 전용 정의(AGT-10) — 이식 시 제외 대상으로 분류
- 에밀리 고유 점검 목록은 `domain-locks.md`로 외재화 (미생성 상태 — 각 정의는
  "없으면 건너뛰고 보고"로 동작)
- 검증 역할은 읽기 전용 + 확신도 태깅 (`26-agent-definitions.md` AGT-6, §3)
