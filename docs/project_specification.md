# 에밀리 프로젝트 기획 문서

## 1. 개요

에밀리 프로젝트는 AI 기반 가상 인테리어 디렉터 시뮬레이션 게임으로, 플레이어는 다양한 등급의 오브젝트를 배치하여 공간을 꾸미고, AI 캐릭터 '에밀리'와 상호작용하는 경험을 제공합니다.

## 2. 핵심 기능

### 2.1 오브젝트 시스템
- **등급별 분류**: S(전설), A(에픽), B(레어), C(일반) 등급 시스템
- **점유 시스템**: 각 오브젝트는 점유량(Occupancy)을 가지며 공간 용량을 소비
- **스탯 보너스**: 등급에 따라 감성과 에너지 스탯 보너스 제공

### 2.2 하우징 시스템
- **공간 등급**: 작은 단칸방(20pts), 도심 오피스텔(60pts), 교외 대저택(250pts)
- **그리드 기반 배치**: 2D 그리드 시스템으로 정확한 배치 구현
- **밀도 판정**: 공간 사용률이 90%를 초과하면 에밀리의 대사 변화

### 2.3 AI 에밀리 시스템
- **실시간 분석**: Gemini 2.5 Flash 모델 연동
- **감성 분석**: 0.0~1.0 범위의 감성 수치에 따라 설명문 형용사 밀도 조절
- **에너지 관리**: 활동 시 에너지 소모, 20 이하 시 행동 거부
- **기억 관리**: 110개 로그 초과 시 Fuzzy Memory 시스템으로 압축

## 3. 기술 스택

- **프레임워크**: Next.js 15 (App Router) + TypeScript
- **UI**: React 19 + TailwindCSS v4 + shadcn/ui + lucide-react
- **데이터 저장**: SQLite(libSQL) + Drizzle ORM — 게임 상태 / JSON 파일 — 정적 메타데이터
- **AI 연동**: Google Gemini 2.5 Flash (연동 예정 — LLM 컨텍스트 페이로드 생성까지 구현됨)

> Python Flask + Jinja 기반 이전 구현은 `legacy/`에 보존되어 있습니다.

## 4. 데이터 구조

### 4.1 오브젝트 JSON 스키마
```json
{
  "Object_ID": "string",
  "Name": "string", 
  "Tier": "S|A|B|C",
  "Metadata": {
    "Style_Tag": ["Antique", "Modern", "Vintage", "Minimal"],
    "Spatial_Volume": "number",
    "Unique_Soul": "string",
    "Price": { "Gold": "number", "Ether": "number" }
  },
  "Physical_Data": {
    "Pivot_Pos": { "x": 0, "y": 0, "z": 0 },
    "Interaction_Slots": [
      {
        "Slot_Type": "string",
        "Entry_Point": { "x": 0, "y": 0, "z": 0 },
        "Animation_Clip": "string"
      }
    ]
  }
}
```

### 4.2 하우징 메타데이터
- 공간별 수용 용량 및 등급 제한 정의
- 그리드 크기(X*Y) 및 배치 제약 사항 포함

## 5. 개발 로드맵

### v1~v3: 기본 시스템 구축
- 하우징 그리드 및 오브젝트 배치 로직
- 기본 AI 대화 시스템

### v4: AI 고도화
- Gemini 2.5 Flash 연동
- RAG Context 최적화
- 실시간 보이스 생성

### v5: 세부 기능 완성
- 등급별 세부 수치 정의
- 상호작용 슬롯 데이터 구조화
- 메모리 압축 시스템 구현

## 6. 현재 상태

✅ 파이썬 가상 환경 구축 및 Flask 설치 완료
📋 기획 문서 정리 및 기술 명세서 통합 완료

## 7. 향후 계획

1. Flask 백엔드 서버 구축
2. React 프론트엔드 개발
3. Gemini API 연동 구현
4. 3D 렌더링 엔진 연동
5. 사용자 인터페이스 디자인