{
  "housing_spaces": [
    {
      "space_id": "house_rank_01",
      "name": "작은 단칸방",
      "description": "좁지만 아늑한 나만의 첫 공간. 최소한의 가구만 배치할 수 있습니다.",
      "capacity": {
        "total_slots": 20,
        "max_tier_limits": {
          "S": 0,
          "A": 1,
          "B": 10,
          "C": "unlimited"
        },
        "_comment": "단칸방은 S급 가구를 수용할 만큼의 공간적 기운이 부족함을 설정함"
      },
      "economics": {
        "purchase_price": { "gold": 5000, "ether": 0 },
        "maintenance_cost": { "gold": 100 }
      },
      "visual_info": {
        "grid_size": { "x": 5, "y": 4 },
        "default_ambiance": "Cramped",
        "render_layer_depth": 1
      }
    },
    {
      "space_id": "house_rank_02",
      "name": "도심 오피스텔",
      "description": "어느 정도 여유가 생긴 용사의 보금자리. 취미 생활을 위한 가구를 들일 수 있습니다.",
      "capacity": {
        "total_slots": 60,
        "max_tier_limits": {
          "S": 1,
          "A": 3,
          "B": "unlimited",
          "C": "unlimited"
        }
      },
      "economics": {
        "purchase_price": { "gold": 50000, "ether": 200 },
        "maintenance_cost": { "gold": 500 }
      },
      "visual_info": {
        "grid_size": { "x": 10, "y": 8 },
        "default_ambiance": "Modern",
        "render_layer_depth": 2
      }
    },
    {
      "space_id": "house_rank_03",
      "name": "교외 대저택",
      "description": "전설적인 용사에게 어울리는 거대한 저택. 다수의 성물과 대형 가구를 자유롭게 배치합니다.",
      "capacity": {
        "total_slots": 250,
        "max_tier_limits": {
          "S": 3,
          "A": 10,
          "B": "unlimited",
          "C": "unlimited"
        }
      },
      "economics": {
        "purchase_price": { "gold": 500000, "ether": 2000 },
        "maintenance_cost": { "gold": 2500 }
      },
      "visual_info": {
        "grid_size": { "x": 25, "y": 20 },
        "default_ambiance": "Majestic",
        "render_layer_depth": 3
      }
    }
  ],
  "system_rules": {
    "calculation_logic": "current_occupied_slots = sum(object.occupancy_weight)",
    "tier_restriction_logic": "if (current_tier_count >= space.max_tier_limits[tier]) block_placement()",
    "expansion_path": "Text_Based_Slots -> 2D/3D_Grid_Cells"
  }
}