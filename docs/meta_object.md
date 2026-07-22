📂 에밀리 프로젝트: 핵심 메타데이터 및 시스템 사양서

본 문서는 에밀리 시스템의 물리적 구현과 데이터 처리를 위한 상세 메타데이터 구조를 정의합니다.

1. 오브젝트 메타데이터 (Object Metadata Structure)

모든 가구 및 소품은 다음의 JSON 구조를 따르며, 에밀리의 LLM은 이를 기반으로 '심미안' 판정을 내립니다.

{
  "Object_ID": "OBJ_LIB_001",
  "Name": "낡은 마법서 선반",
  "Tier": "A",
  "Metadata": {
    "Style_Tag": ["Antique", "Magic", "Wooden"],
    "Spatial_Volume": 6,          // 하우징 슬롯 점유량
    "Unique_Soul": "과거 대마법사가 남긴 흔적이 서린 유물", // 지혜/지식 스탯 시 노출
    "Durability": 100,
    "Price": { "Gold": 500, "Ether": 50 }
  },
  "Physical_Data": {
    "Pivot_Pos": {"x": 0, "y": 0, "z": 0},
    "Rotation": {"x": 0, "y": 90, "z": 0},
    "Interaction_Slots": [
      {
        "Slot_Type": "Read",
        "Entry_Point": {"x": 1.2, "y": 0, "z": 0}, // 에밀리가 접근할 위치
        "Seat_Pos": null,
        "Animation_Clip": "ANI_READ_STANDING"
      }
    ]
  },
  "Condition": {
    "Affection_Min": 30,         // 상호작용에 필요한 최소 호감도
    "Quest_ID_Required": "Q_LIBRARIAN_01" 
  }
}


2. 하우징 시스템 및 공간 메타데이터 (Housing & Environment)

하우징 공간은 에밀리의 '심미적 만족도'와 '휴식 효율'을 결정하는 물리적 환경입니다.

2.1 공간 제약 및 배치 로직

Total_Slots: 60 (오브젝트의 Spatial_Volume 합계가 이를 초과할 수 없음)

Placement_Rules:

S급 오브젝트: 공간당 최대 1개 (공간의 테마를 결정하는 Anchor)

A급 오브젝트: 공간당 최대 3개

Aesthetic_Score (심미안 점수) 계산:

Style_Tag 일치도 (예: Antique 태그가 많을수록 가점)

Spatial_Density (배치된 부피 합 / Total_Slots): 0.7~0.8이 가장 '아늑함', 0.9 이상은 '난잡함' 판정.

3. 에밀리 메타데이터 (Emily Status & State)

에밀리의 실시간 상태와 스탯은 LLM의 행동 결정(Decision Making)에 직접 반영됩니다.

3.1 상태 메타데이터 (Status Data)

항목

변수명

설명

에너지

Energy_Point

0~100. 20 미만 시 '피로' 상태, 행동 거부 확률 증가.

청결도

Hygiene

0~100. 낮을수록 대사에서 불만 섞인 은유 발생.

포만감

Fullness

0~100.

호감도

Affection

플레이어와의 관계 레벨. 대사의 친밀도 결정.

3.2 행동 제어 명령 세트 (Engine Command Chain)

LLM이 판단 후 물리 엔진에 전달하는 최종 Output 형식입니다.

MOVE_TO(Object_ID, Entry_Point)

ROTATE_TO(Target_Vector)

PLAY_ANIM(Animation_Clip, Duration)

EMOTION_FX(Emotion_ID)

4. 기억 관리 메타데이터 (Memory & RAG Metadata)

4.1 기억 로그 구조

{
  "Log_ID": "MEM_1024",
  "Timestamp": "2026-01-29T13:00:00",
  "Event_Tier": "B",
  "Content": "플레이어가 선물해준 낡은 책을 선반에 정리했다.",
  "Emotional_Impact": 5,
  "Is_Anchor": false  // true일 경우 압축 대상에서 제외
}


압축 알고리즘: 로그가 110개 쌓이면, Is_Anchor: false인 로그 중 가장 오래된 10개를 골라 Summary_Text로 병합하고 원본 데이터는 DB에서 'Archived' 처리.

5. 경제 시스템 연동 (Economy Data)

Ether (에테르): 특수 오브젝트(S/A급) 및 스탯 강화(명상)에 사용.

Gold (골드): 일반 소품 및 하우징 확장, 일상 소비재 구매에 사용.

수급 로직: 에밀리의 Quest_Reward 및 플레이어의 Gift를 통해 충전.