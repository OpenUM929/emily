<!-- BEGIN:project-rules -->
# 작업 시작 전 필수 체크 (MANDATORY — 모든 에이전트 공통)

1. 사용자 요청의 **작업 유형**을 파악한다 (UI/백엔드/DB/디버깅/Git/지침수정 등).
2. `clinerules/common/core/00-core.md`의 **작업 유형 분류표**에서 해당 유형을 찾는다.
3. 분류표가 가리키는 문서를 **Glob으로 존재 확인 후 읽고** 그 지침을 따른다.
   - 예: UI 변경 → `clinerules/common/core/04-design-change.md`, 백엔드 분석 → `clinerules/common/core/03-workflow.md`
4. 추측 금지 — 불명확하면 사용자에게 **"어느 문서를 봐야 합니까?"** 질문.

> 이 블록은 2026-06-04 CLAUDE.md에 추가된 체크가 Next.js 마이그레이션 중 유실되어 복구된 것이다.
<!-- END:project-rules -->

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
