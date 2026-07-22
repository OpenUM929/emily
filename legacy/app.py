from flask import Flask, render_template, request, jsonify, session, redirect, url_for
import json
import os
import random
from datetime import datetime

app = Flask(__name__)
app.secret_key = 'emily_secret_key'

# 데이터 파일 경로
DATA_DIR = 'backend/metadata'
EMILY_DATA = os.path.join(DATA_DIR, 'emily_metadata.json')
HOUSING_DATA = os.path.join(DATA_DIR, 'housing_metadata.json')
OBJECT_DATA = os.path.join(DATA_DIR, 'object_metadata.json')
WAREHOUSE_DATA = os.path.join(DATA_DIR, 'warehouse_metadata.json')
USER_ACTIONS_DATA = os.path.join(DATA_DIR, 'user_actions.json')
USER_BADGES_DATA = os.path.join(DATA_DIR, 'user_badges.json')
USER_METADATA_DATA = os.path.join(DATA_DIR, 'user_metadata.json')

# 초기 데이터 로드
def load_data(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        return json.load(f)

def save_data(filepath, data):
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

# 세션 초기화
def init_session():
    if 'user' not in session:
        # 메타데이터에서 기본값 로드
        user_metadata = load_data(USER_METADATA_DATA)
        user_base = user_metadata['user_metadata']['user']
        
        session['user'] = {
            'user_id': user_base['user_id'],
            'name': user_base['name'],
            'level': user_base['level'],
            'experience': user_base['experience'],
            'energy': user_base['energy']['current'],
            'resources': user_base['resources'],
            'housing': {
                'current_space': user_base['housing']['current_space'],
                'owned_spaces': user_base['housing']['owned_spaces'],
                'inventory': []
            },
            'actions': {
                'action_log': [],
                'relationship_metrics': {
                    'trust_level': 50,
                    'understanding_score': 50,
                    'compatibility_index': 50,
                    'last_interaction': None
                },
                'behavior_patterns': {
                    'preferred_actions': [],
                    'interaction_frequency': 'low',
                    'care_style': 'neutral'
                }
            },
            'badges': {
                'earned_badges': [],
                'badge_progress': {},
                'total_badges': 0
            },
            'notifications': [],
            'affection': user_base['affection']['current']
        }
    if 'emily' not in session:
        session['emily'] = {
            'name': '에밀리',
            'energy': 85,
            'affection': 75,
            'mbti': 'INFP',
            'level': 1
        }
    if 'housing' not in session:
        session['housing'] = {
            'current_space': 'house_rank_01',
            'owned_spaces': ['house_rank_01'],
            'objects': [],
            'gold': 1000,
            'ether': 50
        }

# 데이터 로드
housing_metadata = load_data(HOUSING_DATA)
object_metadata = load_data(OBJECT_DATA)
warehouse_metadata = load_data(WAREHOUSE_DATA)

@app.route('/')
def index():
    init_session()
    # 현재 하우징 정보 추가
    current_space = housing_metadata['housing_spaces'][0]
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == session['housing']['current_space']:
            current_space = space
            break
    
    return render_template('menu.html', 
                         current_space=current_space,
                         emily=session['emily'],
                         housing=session['housing'],
                         objects=session['housing']['objects'])

@app.route('/schedule/start', methods=['POST'])
def start_schedule():
    init_session()
    # 일정 진행 로직
    session['emily']['energy'] -= 15
    session['emily']['affection'] += 3
    session.modified = True
    
    # 행동 기록
    log_user_action(
        action_type='schedule_created',
        action_data={
            'schedule_name': '청소',
            'duration': 60,
            'difficulty': 'medium'
        },
        emily_response={
            'energy_change': -15,
            'affection_change': +3,
            'mood': 'determined'
        }
    )
    
    return jsonify({
        'success': True,
        'message': '일정을 진행했습니다. 에밀리가 열심히 청소를 시작했어요!',
        'emily': session['emily']
    })

@app.route('/emily/rest', methods=['POST'])
def rest_emily():
    init_session()
    # 휴식 로직
    session['emily']['energy'] += 25
    session['emily']['affection'] += 1
    session.modified = True
    
    # 행동 기록
    log_user_action(
        action_type='emily_rested',
        action_data={
            'rest_duration': 30,
            'rest_type': 'comfortable'
        },
        emily_response={
            'energy_change': +25,
            'affection_change': +1,
            'mood': 'relaxed'
        }
    )
    
    return jsonify({
        'success': True,
        'message': '에밀리가 편안한 휴식을 취했어요. 에너지가 회복되었습니다!',
        'emily': session['emily']
    })

@app.route('/housing')
def housing():
    init_session()
    current_space = housing_metadata['housing_spaces'][0]  # 기본값: 단칸방
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == session['user']['housing']['current_space']:
            current_space = space
            break
    
    # 현재 티어 제한 정보 미리 계산
    current_tier_limits = {}
    for tier in ['S', 'A', 'B', 'C', 'D', 'F']:
        current_tier_limits[tier] = current_space['capacity']['max_tier_limits'].get(tier, 0)
    
    # ASCII 그리드 생성
    ascii_grid = generate_ascii_grid(current_space, session['user']['housing']['inventory'])
    
    return render_template('housing.html', 
                         current_space=current_space,
                         objects=session['user']['housing']['inventory'],
                         emily=session['emily'],
                         user=session['user'],
                         available_objects=object_metadata['objects'],
                         ascii_grid=ascii_grid,
                         housing_metadata=housing_metadata,
                         current_tier_limits=current_tier_limits)

@app.route('/shop/<category>')
def shop(category):
    """상점 페이지"""
    init_session()
    current_space = housing_metadata['housing_spaces'][0]  # 기본값: 단칸방
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == session['user']['housing']['current_space']:
            current_space = space
            break
    
    # 현재 티어 제한 정보 미리 계산
    current_tier_limits = {}
    for tier in ['S', 'A', 'B', 'C', 'D', 'F']:
        current_tier_limits[tier] = current_space['capacity']['max_tier_limits'].get(tier, 0)
    
    # 카테고리에 따라 다른 객체 목록 제공
    if category == 'furniture':
        # 가구상점: 기존 하우징 객체들
        available_objects = object_metadata['categories']['furniture']['objects']
        page_title = "🪑 가구상점"
        page_description = "기본 생활 및 공간 구성 가구들을 구매할 수 있습니다."
    elif category == 'accessory':
        # 악세사리상점: object_metadata.json의 accessory 카테고리
        available_objects = object_metadata['categories']['accessory']['objects']
        page_title = "💎 악세사리상점"
        page_description = "장식 및 분위기 조성을 위한 악세사리들을 구매할 수 있습니다."
    else:
        return "Invalid category", 404
    
    # ASCII 그리드 생성
    ascii_grid = generate_ascii_grid(current_space, session['user']['housing']['inventory'])
    
    return render_template('shop.html', 
                         current_space=current_space,
                         objects=session['user']['housing']['inventory'],
                         emily=session['emily'],
                         user=session['user'],
                         available_objects=available_objects,
                         category=category,
                         page_title=page_title,
                         page_description=page_description,
                         ascii_grid=ascii_grid,
                         housing_metadata=housing_metadata,
                         current_tier_limits=current_tier_limits)

@app.route('/placement/<category>')
def placement(category):
    """배치 페이지"""
    init_session()
    current_space = housing_metadata['housing_spaces'][0]  # 기본값: 단칸방
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == session['user']['housing']['current_space']:
            current_space = space
            break
    
    # 현재 티어 제한 정보 미리 계산
    current_tier_limits = {}
    for tier in ['S', 'A', 'B', 'C', 'D', 'F']:
        current_tier_limits[tier] = current_space['capacity']['max_tier_limits'].get(tier, 0)
    
    # 카테고리에 따라 다른 객체 목록 제공
    if category == 'furniture':
        # 가구배치: 현재 보유한 가구들
        available_objects = [obj for obj in session['user']['housing']['inventory'] if obj.get('category') == 'furniture']
        page_title = "🪑 가구배치"
        page_description = "구매한 가구들을 공간에 배치할 수 있습니다."
    elif category == 'accessory':
        # 악세사리배치: 현재 보유한 악세사리들
        available_objects = [obj for obj in session['user']['housing']['inventory'] if obj.get('category') == 'accessory']
        page_title = "✨ 악세사리배치"
        page_description = "구매한 악세사리들을 공간에 배치할 수 있습니다."
    else:
        return "Invalid category", 404
    
    # ASCII 그리드 생성
    ascii_grid = generate_ascii_grid(current_space, session['user']['housing']['inventory'])
    
    return render_template('placement.html', 
                         current_space=current_space,
                         objects=session['user']['housing']['inventory'],
                         emily=session['emily'],
                         user=session['user'],
                         available_objects=available_objects,
                         category=category,
                         page_title=page_title,
                         page_description=page_description,
                         ascii_grid=ascii_grid,
                         housing_metadata=housing_metadata,
                         current_tier_limits=current_tier_limits)

@app.route('/inventory')
def inventory():
    init_session()
    current_space = housing_metadata['housing_spaces'][0]  # 기본값: 단칸방
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == session['housing']['current_space']:
            current_space = space
            break
    
    return render_template('inventory.html', 
                         current_space=current_space,
                         objects=session['housing']['objects'],
                         emily=session['emily'],
                         available_objects=object_metadata['objects'],
                         housing_metadata=housing_metadata,
                         housing=session['housing'])

@app.route('/badges')
def badges():
    init_session()
    return render_template('badges.html', 
                         user=session['user'],
                         emily=session['emily'])

@app.route('/schedule')
def schedule():
    init_session()
    schedule_metadata = load_data('backend/metadata/schedule_metadata.json')
    
    # 현재 주 정보 계산
    import datetime
    now = datetime.datetime.now()
    onejan = datetime.datetime(now.year, 1, 1)
    week = int(((now - onejan).days + onejan.weekday() + 1) / 7)
    
    current_week = {
        'year': now.year,
        'week': week
    }
    
    # 요일 정보
    week_days = [
        {'id': 'MON', 'name': '월요일'},
        {'id': 'TUE', 'name': '화요일'},
        {'id': 'WED', 'name': '수요일'},
        {'id': 'THU', 'name': '목요일'},
        {'id': 'FRI', 'name': '금요일'},
        {'id': 'SAT', 'name': '토요일'},
        {'id': 'SUN', 'name': '일요일'}
    ]
    
    # 애니메이션 메타데이터 로드
    try:
        animation_metadata = load_data('backend/metadata/animation_metadata.json')
    except:
        animation_metadata = {'animations': []}
    
    return render_template('schedule.html',
                         user=session['user'],
                         emily=session['emily'],
                         schedule_metadata=schedule_metadata,
                         current_week=current_week,
                         week_days=week_days,
                         animation_metadata=animation_metadata)

@app.route('/schedule/execute', methods=['POST'])
def execute_schedule():
    init_session()
    data = request.json
    activity_id = data.get('activity_id')
    time_period = data.get('time_period')
    
    # 메타데이터 로드
    schedule_metadata = load_data('backend/metadata/schedule_metadata.json')
    effect_metadata = load_data('backend/metadata/effect_metadata.json')
    
    # 활동 찾기
    activity = None
    for act in schedule_metadata['schedule_system']['activities']:
        if act['id'] == activity_id:
            activity = act
            break
    
    if not activity:
        return jsonify({'success': False, 'message': '활동을 찾을 수 없습니다.'})
    
    # 시간대 검증
    if time_period not in activity['time_period']:
        return jsonify({'success': False, 'message': '이 시간대에는 선택할 수 없는 활동입니다.'})
    
    # 체력 검증
    user_energy_cost = activity['energy_cost']['user']
    emily_energy_cost = activity['energy_cost']['emily']
    
    if session['user']['energy'] + user_energy_cost < 0:
        return jsonify({'success': False, 'message': '유저 체력이 부족합니다.'})
    
    if session['emily']['energy'] + emily_energy_cost < 0:
        return jsonify({'success': False, 'message': '에밀리 체력이 부족합니다.'})
    
    # 활동 실행
    session['user']['energy'] += user_energy_cost
    session['emily']['energy'] += emily_energy_cost
    
    # 효과 적용 (메타데이터 참조)
    applied_effects = {}
    for effect_key, effect_data in activity['effects'].items():
        if isinstance(effect_data, dict) and 'value' in effect_data:
            value = effect_data['value']
            effect_info = effect_metadata['effects'].get(effect_key, {})
            
            # 효과 적용
            if effect_info.get('stat_mapping'):
                apply_effect_to_stat(effect_info['stat_mapping'], value)
                applied_effects[effect_key] = value
            elif effect_key == 'energy_recovery':
                session['emily']['energy'] += value
                applied_effects[effect_key] = value
            elif effect_key == 'fatigue_reduction':
                session['emily']['energy'] += abs(value)  # 피로 감소는 체력 회복
                applied_effects[effect_key] = value
            elif effect_key == 'fatigue':
                session['emily']['energy'] -= value  # 피로 증가는 체력 감소
                applied_effects[effect_key] = value
            else:
                applied_effects[effect_key] = value
    
    # 행동 기록
    log_user_action(
        action_type='schedule_executed',
        action_data={
            'activity_id': activity_id,
            'activity_name': activity['name'],
            'time_period': time_period,
            'energy_cost': {
                'user': user_energy_cost,
                'emily': emily_energy_cost
            },
            'effects': applied_effects
        },
        emily_response={
            'energy_change': emily_energy_cost,
            'affection_change': applied_effects.get('affection', 0),
            'mood': 'neutral'
        }
    )
    
    session.modified = True
    
    return jsonify({
        'success': True,
        'message': f'{activity["name"]}을(를) 실행했습니다.',
        'user': session['user'],
        'emily': session['emily'],
        'applied_effects': applied_effects
    })

def apply_effect_to_stat(stat_path, value):
    """스탯 경로에 효과 적용"""
    if stat_path == 'affection':
        session['emily']['affection'] = max(0, min(100, session['emily']['affection'] + value))
    elif stat_path == 'energy':
        session['emily']['energy'] = max(0, min(100, session['emily']['energy'] + value))
    elif stat_path == 'knowledge':
        session['emily']['knowledge'] = max(0, min(100, session['emily']['knowledge'] + value))
    elif stat_path == 'wisdom':
        session['emily']['wisdom'] = max(0, min(100, session['emily']['wisdom'] + value))
    elif stat_path == 'strength':
        session['emily']['strength'] = max(0, min(100, session['emily']['strength'] + value))
    elif stat_path == 'ether_sensitivity':
        session['emily']['ether_sensitivity'] = max(0, min(100, session['emily']['ether_sensitivity'] + value))
    elif stat_path == 'self_control':
        session['emily']['self_control'] = max(0, min(100, session['emily']['self_control'] + value))
    elif stat_path == 'sensitivity':
        session['emily']['sensitivity'] = max(0.0, min(1.0, session['emily']['sensitivity'] + value))
    elif stat_path == 'actions.relationship_metrics.trust_level':
        session['user']['actions']['relationship_metrics']['trust_level'] = max(0, min(100, session['user']['actions']['relationship_metrics']['trust_level'] + value))
    elif stat_path == 'actions.relationship_metrics.understanding_score':
        session['user']['actions']['relationship_metrics']['understanding_score'] = max(0, min(100, session['user']['actions']['relationship_metrics']['understanding_score'] + value))
    elif stat_path == 'actions.relationship_metrics.compatibility_index':
        session['user']['actions']['relationship_metrics']['compatibility_index'] = max(0, min(100, session['user']['actions']['relationship_metrics']['compatibility_index'] + value))

@app.route('/schedule/weekly', methods=['POST'])
def execute_weekly_schedule():
    init_session()
    data = request.json
    weekly_schedule = data.get('weekly_schedule', [])
    
    results = []
    for schedule_item in weekly_schedule:
        day = schedule_item['day']
        period = schedule_item['period']
        activity_id = schedule_item['activity_id']
        
        # 활동 실행 로직
        result = execute_single_activity(activity_id, period)
        results.append({
            'day': day,
            'period': period,
            'result': result
        })
    
    return jsonify({
        'success': True,
        'results': results,
        'user': session['user'],
        'emily': session['emily']
    })

def execute_single_activity(activity_id, time_period):
    """단일 활동 실행 함수"""
    # 메타데이터 로드
    schedule_metadata = load_data('backend/metadata/schedule_metadata.json')
    
    # 활동 찾기
    activity = None
    for act in schedule_metadata['schedule_system']['activities']:
        if act['id'] == activity_id:
            activity = act
            break
    
    if not activity:
        return {'success': False, 'message': '활동을 찾을 수 없습니다.'}
    
    # 시간대 검증
    if time_period not in activity['time_period']:
        return {'success': False, 'message': '이 시간대에는 선택할 수 없는 활동입니다.'}
    
    # 체력 검증
    user_energy_cost = activity['energy_cost']['user']
    emily_energy_cost = activity['energy_cost']['emily']
    
    if session['user']['energy'] + user_energy_cost < 0:
        return {'success': False, 'message': '유저 체력이 부족합니다.'}
    
    if session['emily']['energy'] + emily_energy_cost < 0:
        return {'success': False, 'message': '에밀리 체력이 부족합니다.'}
    
    # 활동 실행
    session['user']['energy'] += user_energy_cost
    session['emily']['energy'] += emily_energy_cost
    
    # 효과 적용
    for effect, value in activity['effects'].items():
        if effect == 'affection':
            session['emily']['affection'] += value
        elif effect == 'trust_level':
            session['user']['actions']['relationship_metrics']['trust_level'] += value
        elif effect == 'understanding_score':
            session['user']['actions']['relationship_metrics']['understanding_score'] += value
        elif effect == 'compatibility_index':
            session['user']['actions']['relationship_metrics']['compatibility_index'] += value
        elif effect == 'knowledge':
            session['emily']['knowledge'] += value
        elif effect == 'wisdom':
            session['emily']['wisdom'] += value
        elif effect == 'strength':
            session['emily']['strength'] += value
    
    session.modified = True
    
    return {
        'success': True,
        'message': f'{activity["name"]}을(를) 실행했습니다.',
        'activity': activity
    }

@app.route('/housing/buy', methods=['POST'])
def buy_object():
    init_session()
    data = request.json
    object_id = data.get('object_id')
    
    # 객체 정보 조회
    object_info = None
    for obj in object_metadata['objects']:
        if obj['object_id'] == object_id:
            object_info = obj
            break
    
    if not object_info:
        return jsonify({'success': False, 'message': '존재하지 않는 가구입니다.'})
    
    # 비용 검증 (유저 자금 기반)
    cost = object_info['metadata']['price']
    if session['user']['resources']['gold'] < cost['gold'] or session['user']['resources']['ether'] < cost['ether']:
        return jsonify({'success': False, 'message': '구매 비용이 부족합니다.'})
    
    # 객체 구매 (유저 인벤토리에 추가)
    new_object = {
        'id': f"{object_id}_{len(session['user']['housing']['inventory']) + 1}",
        'name': object_info['name'],
        'tier': object_info['tier'],
        'spatial_volume': object_info['metadata']['spatial_volume'],
        'position': None,  # 아직 배치되지 않음
        'rotation': 0
    }
    
    session['user']['housing']['inventory'].append(new_object)
    session['user']['resources']['gold'] -= cost['gold']
    session['user']['resources']['ether'] -= cost['ether']
    session['user']['energy'] -= 2  # 구매 시 에너지 소모
    
    session.modified = True
    
    # 행동 기록
    log_user_action(
        action_type='object_purchased',
        action_data={
            'object_id': object_id,
            'object_name': object_info['name'],
            'tier': object_info['tier'],
            'cost': cost
        },
        emily_response={
            'energy_change': -2,
            'affection_change': +1,
            'mood': 'happy'
        }
    )
    
    return jsonify({
        'success': True,
        'message': f'{object_info["name"]}을(를) 구매했습니다. 인벤토리에 추가되었습니다.',
        'user': session['user']
    })

@app.route('/housing/place', methods=['POST'])
def place_object():
    init_session()
    data = request.json
    inventory_id = data.get('inventory_id')
    x = data.get('x', 0)
    y = data.get('y', 0)
    
    # 인벤토리에서 객체 찾기
    target_object = None
    for obj in session['housing']['inventory']:
        if obj['id'] == inventory_id:
            target_object = obj
            break
    
    if not target_object:
        return jsonify({'success': False, 'message': '인벤토리에 해당 가구가 없습니다.'})
    
    # 현재 공간 정보
    current_space = None
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == session['housing']['current_space']:
            current_space = space
            break
    
    if not current_space:
        return jsonify({'success': False, 'message': '현재 공간 정보를 찾을 수 없습니다.'})
    
    # 티어 제한 검증 (숫자 기반)
    current_tier_count = sum(1 for obj in session['housing']['objects'] if obj['tier'] == target_object['tier'])
    max_tier_limit = current_space['capacity']['max_tier_limits'][target_object['tier']]
    
    if max_tier_limit != "unlimited" and current_tier_count >= max_tier_limit:
        return jsonify({'success': False, 'message': f'{target_object["tier"]}등급 가구는 더 이상 배치할 수 없습니다.'})
    
    # 슬롯 용량 검증
    current_used_slots = sum(obj['spatial_volume'] for obj in session['housing']['objects'])
    if current_used_slots + target_object['spatial_volume'] > current_space['capacity']['total_slots']:
        return jsonify({'success': False, 'message': '슬롯 용량이 초과되었습니다.'})
    
    # 객체 배치
    placed_object = {
        'id': f"{target_object['id']}_placed",
        'name': target_object['name'],
        'tier': target_object['tier'],
        'spatial_volume': target_object['spatial_volume'],
        'position': {'x': x, 'y': y},
        'rotation': 0
    }
    
    # 인벤토리에서 제거하고 배치된 객체에 추가
    session['housing']['inventory'].remove(target_object)
    session['housing']['objects'].append(placed_object)
    session['emily']['energy'] -= 5  # 배치 시 에너지 소모
    session['emily']['affection'] += 2  # 배치 시 호감도 상승
    
    session.modified = True
    
    return jsonify({
        'success': True,
        'message': f'{target_object["name"]}을(를) 배치했습니다.',
        'emily': session['emily'],
        'housing': session['housing']
    })

@app.route('/housing/move', methods=['POST'])
def move_object():
    init_session()
    data = request.json
    object_id = data.get('object_id')
    x = data.get('x', 0)
    y = data.get('y', 0)
    
    # 객체 찾기
    target_object = None
    for obj in session['housing']['objects']:
        if obj['id'] == object_id:
            target_object = obj
            break
    
    if not target_object:
        return jsonify({'success': False, 'message': '해당 가구를 찾을 수 없습니다.'})
    
    # 위치 업데이트
    target_object['position'] = {'x': x, 'y': y}
    session['emily']['energy'] -= 2
    session.modified = True
    
    return jsonify({
        'success': True,
        'message': f'{target_object["name"]}의 위치를 변경했습니다.',
        'emily': session['emily']
    })

@app.route('/housing/upgrade', methods=['POST'])
def upgrade_housing():
    init_session()
    data = request.json
    target_space_id = data.get('space_id')
    
    # 현재 공간 정보
    current_space = None
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == session['housing']['current_space']:
            current_space = space
            break
    
    # 목표 공간 정보
    target_space = None
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == target_space_id:
            target_space = space
            break
    
    if not target_space:
        return jsonify({'success': False, 'message': '존재하지 않는 공간입니다.'})
    
    # 업그레이드 가능 여부 검증
    current_index = next(i for i, s in enumerate(housing_metadata['housing_spaces']) if s['space_id'] == current_space['space_id'])
    target_index = next(i for i, s in enumerate(housing_metadata['housing_spaces']) if s['space_id'] == target_space['space_id'])
    
    if target_index <= current_index:
        return jsonify({'success': False, 'message': '이미 같은 등급이거나 낮은 등급입니다.'})
    
    # 비용 검증
    cost = target_space['economics']['purchase_price']
    if session['housing']['gold'] < cost['gold'] or session['housing']['ether'] < cost['ether']:
        return jsonify({'success': False, 'message': '업그레이드 비용이 부족합니다.'})
    
    # 업그레이드 실행
    session['housing']['current_space'] = target_space_id
    housing_metadata['current_space_id'] = target_space_id  # 메타데이터 동기화
    save_data(HOUSING_DATA, housing_metadata)  # 파일 저장
    
    session['housing']['gold'] -= cost['gold']
    session['housing']['ether'] -= cost['ether']
    session['emily']['energy'] += 10  # 업그레이드 시 에너지 회복
    session['emily']['affection'] += 5  # 업그레이드 시 호감도 상승
    
    session.modified = True
    
    return jsonify({
        'success': True,
        'message': f'{target_space["name"]}으로 업그레이드했습니다.',
        'emily': session['emily'],
        'housing': session['housing'],
        'current_space_id': housing_metadata['current_space_id']
    })

@app.route('/housing/save', methods=['POST'])
def save_game():
    init_session()
    # 세션 데이터를 파일로 저장
    save_data('save_data.json', {
        'emily': session['emily'],
        'housing': session['housing'],
        'timestamp': datetime.now().isoformat()
    })
    
    return jsonify({
        'success': True,
        'message': '게임을 저장했습니다.'
    })

@app.route('/housing/load', methods=['POST'])
def load_game():
    try:
        with open('save_data.json', 'r', encoding='utf-8') as f:
            save_data = json.load(f)
        
        session['emily'] = save_data['emily']
        session['housing'] = save_data['housing']
        
        return jsonify({
            'success': True,
            'message': '게임을 불러왔습니다.'
        })
    except FileNotFoundError:
        return jsonify({
            'success': False,
            'message': '저장된 게임이 없습니다.'
        })

@app.route('/api/status')
def api_status():
    init_session()
    return jsonify({
        'emily': session['emily'],
        'housing': session['housing'],
        'current_space': next(s for s in housing_metadata['housing_spaces'] if s['space_id'] == session['housing']['current_space']),
        'current_space_id': housing_metadata['current_space_id'],
        'badges': session['user']['badges'],
        'notifications': session['user']['notifications']
    })

@app.route('/api/badges')
def api_badges():
    init_session()
    badge_data = load_data(USER_BADGES_DATA)
    
    return jsonify({
        'earned_badges': session['user']['badges']['earned_badges'],
        'badge_definitions': badge_data['user_badges']['badge_definitions'],
        'badge_progress': get_badge_progress(),
        'total_badges': session['user']['badges']['total_badges']
    })

@app.route('/api/badge-progress')
def api_badge_progress():
    init_session()
    return jsonify({
        'progress': get_badge_progress()
    })

def get_badge_progress():
    """뱃지 진행 상황 반환"""
    actions = session['user']['actions']['action_log']
    behavior_analysis = analyze_user_behavior()
    
    progress = {}
    badge_data = load_data(USER_BADGES_DATA)
    
    for badge_def in badge_data['user_badges']['badge_definitions']:
        badge_id = badge_def['badge_id']
        
        if badge_id in session['user']['badges']['earned_badges']:
            progress[badge_id] = {'status': 'earned', 'progress': 100}
            continue
        
        criteria = badge_def['criteria']
        if 'action_type' in criteria and 'count' in criteria:
            current_count = sum(1 for action in actions if action['action_type'] == criteria['action_type'])
            progress[badge_id] = {
                'status': 'in_progress',
                'current': current_count,
                'target': criteria['count'],
                'progress': (current_count / criteria['count']) * 100
            }
        elif 'care_style' in criteria:
            current_style = behavior_analysis['care_style']
            target_style = criteria['care_style']
            progress[badge_id] = {
                'status': 'in_progress' if current_style != target_style else 'earned',
                'current': current_style,
                'target': target_style,
                'progress': 50 if current_style != target_style else 100
            }
        elif 'trust_level' in criteria:
            current_level = session['user']['actions']['relationship_metrics']['trust_level']
            target_level = criteria['trust_level']
            progress[badge_id] = {
                'status': 'in_progress' if current_level < target_level else 'earned',
                'current': current_level,
                'target': target_level,
                'progress': (current_level / target_level) * 100
            }
        elif 'understanding_score' in criteria:
            current_score = session['user']['actions']['relationship_metrics']['understanding_score']
            target_score = criteria['understanding_score']
            progress[badge_id] = {
                'status': 'in_progress' if current_score < target_score else 'earned',
                'current': current_score,
                'target': target_score,
                'progress': (current_score / target_score) * 100
            }
        elif 'compatibility_index' in criteria:
            current_index = session['user']['actions']['relationship_metrics']['compatibility_index']
            target_index = criteria['compatibility_index']
            progress[badge_id] = {
                'status': 'in_progress' if current_index < target_index else 'earned',
                'current': current_index,
                'target': target_index,
                'progress': (current_index / target_index) * 100
            }
        elif 'first_object_purchased' in criteria:
            has_purchased = any(action['action_type'] == 'object_purchased' for action in actions)
            progress[badge_id] = {
                'status': 'earned' if has_purchased else 'in_progress',
                'progress': 100 if has_purchased else 0
            }
        elif 'all_spaces_unlocked' in criteria:
            current_unlocked = len(session['user']['housing']['owned_spaces'])
            total_spaces = len(housing_metadata['housing_spaces'])
            progress[badge_id] = {
                'status': 'in_progress' if current_unlocked < total_spaces else 'earned',
                'current': current_unlocked,
                'target': total_spaces,
                'progress': (current_unlocked / total_spaces) * 100
            }
        elif 'slot_utilization' in criteria:
            current_space = None
            for space in housing_metadata['housing_spaces']:
                if space['space_id'] == session['user']['housing']['current_space']:
                    current_space = space
                    break
            
            if current_space:
                current_used_slots = sum(obj['spatial_volume'] for obj in session['housing']['objects'])
                total_slots = current_space['capacity']['total_slots']
                utilization = (current_used_slots / total_slots) * 100
                target_utilization = criteria['slot_utilization']
                progress[badge_id] = {
                    'status': 'in_progress' if utilization < target_utilization else 'earned',
                    'current': utilization,
                    'target': target_utilization,
                    'progress': (utilization / target_utilization) * 100
                }
        elif 'daily_interactions' in criteria:
            today_actions = [action for action in actions 
                            if action['timestamp'][:10] == datetime.now().strftime('%Y-%m-%d')]
            current_interactions = len(today_actions)
            target_interactions = criteria['daily_interactions']
            progress[badge_id] = {
                'status': 'in_progress' if current_interactions < target_interactions else 'earned',
                'current': current_interactions,
                'target': target_interactions,
                'progress': (current_interactions / target_interactions) * 100
            }
        elif 'max_energy_maintained' in criteria:
            current_energy = session['emily']['energy']
            progress[badge_id] = {
                'status': 'earned' if current_energy >= 100 else 'in_progress',
                'current': current_energy,
                'target': 100,
                'progress': current_energy
            }
        elif 'max_affection_reached' in criteria:
            current_affection = session['emily']['affection']
            progress[badge_id] = {
                'status': 'earned' if current_affection >= 100 else 'in_progress',
                'current': current_affection,
                'target': 100,
                'progress': current_affection
            }
        else:
            progress[badge_id] = {'status': 'unknown', 'progress': 0}
    
    return progress

@app.route('/housing/current')
def get_current_space():
    init_session()
    current_space = None
    for space in housing_metadata['housing_spaces']:
        if space['space_id'] == housing_metadata['current_space_id']:
            current_space = space
            break
    
    return jsonify({
        'current_space': current_space,
        'current_space_id': housing_metadata['current_space_id'],
        'available_objects': object_metadata['objects']
    })

def log_user_action(action_type, action_data, emily_response):
    """유저 행동 기록 함수"""
    action_entry = {
        'timestamp': datetime.now().isoformat(),
        'action_type': action_type,
        'action_data': action_data,
        'emily_response': emily_response
    }
    
    session['user']['actions']['action_log'].append(action_entry)
    session['user']['actions']['relationship_metrics']['last_interaction'] = action_entry['timestamp']
    
    # 행동 패턴 업데이트
    if action_type not in session['user']['actions']['behavior_patterns']['preferred_actions']:
        session['user']['actions']['behavior_patterns']['preferred_actions'].append(action_type)
    
    # 뱃지 조건 검증
    check_badge_conditions()
    
    session.modified = True

def check_badge_conditions():
    """뱃지 조건 검증 함수"""
    actions = session['user']['actions']['action_log']
    behavior_analysis = analyze_user_behavior()
    
    # 뱃지 정의 로드
    badge_data = load_data(USER_BADGES_DATA)
    
    for badge_def in badge_data['user_badges']['badge_definitions']:
        badge_id = badge_def['badge_id']
        
        # 이미 획득한 뱃지인지 확인
        if badge_id in session['user']['badges']['earned_badges']:
            continue
        
        # 뱃지 조건 검증
        if verify_badge_criteria(badge_def, actions, behavior_analysis):
            earn_badge(badge_id, badge_def)

def verify_badge_criteria(badge_def, actions, behavior_analysis):
    """뱃지 조건 검증"""
    criteria = badge_def['criteria']
    
    if 'action_type' in criteria and 'count' in criteria:
        # 행동 횟수 기반 뱃지
        action_count = sum(1 for action in actions if action['action_type'] == criteria['action_type'])
        return action_count >= criteria['count']
    
    elif 'care_style' in criteria:
        # 케어 스타일 기반 뱃지
        return behavior_analysis['care_style'] == criteria['care_style']
    
    elif 'trust_level' in criteria:
        # 관계 지표 기반 뱃지
        return session['user']['actions']['relationship_metrics']['trust_level'] >= criteria['trust_level']
    
    elif 'understanding_score' in criteria:
        # 이해 점수 기반 뱃지
        return session['user']['actions']['relationship_metrics']['understanding_score'] >= criteria['understanding_score']
    
    elif 'compatibility_index' in criteria:
        # 호환 지수 기반 뱃지
        return session['user']['actions']['relationship_metrics']['compatibility_index'] >= criteria['compatibility_index']
    
    elif 'first_object_purchased' in criteria:
        # 첫 구매 뱃지
        return any(action['action_type'] == 'object_purchased' for action in actions)
    
    elif 'all_spaces_unlocked' in criteria:
        # 모든 공간 해금 뱃지
        return len(session['user']['housing']['owned_spaces']) == len(housing_metadata['housing_spaces'])
    
    elif 'slot_utilization' in criteria:
        # 슬롯 활용도 뱃지
        current_space = None
        for space in housing_metadata['housing_spaces']:
            if space['space_id'] == session['user']['housing']['current_space']:
                current_space = space
                break
        
        if current_space:
            current_used_slots = sum(obj['spatial_volume'] for obj in session['housing']['objects'])
            total_slots = current_space['capacity']['total_slots']
            utilization = (current_used_slots / total_slots) * 100
            return utilization >= criteria['slot_utilization']
    
    elif 'daily_interactions' in criteria:
        # 일일 상호작용 뱃지
        today_actions = [action for action in actions 
                        if action['timestamp'][:10] == datetime.now().strftime('%Y-%m-%d')]
        return len(today_actions) >= criteria['daily_interactions']
    
    elif 'max_energy_maintained' in criteria:
        # 최대 에너지 유지 뱃지
        return session['emily']['energy'] >= 100
    
    elif 'max_affection_reached' in criteria:
        # 최대 호감도 달성 뱃지
        return session['emily']['affection'] >= 100
    
    return False

def earn_badge(badge_id, badge_def):
    """뱃지 획득 처리"""
    session['user']['badges']['earned_badges'].append(badge_id)
    session['user']['badges']['total_badges'] += 1
    
    # 뱃지 획득 알림
    session['user']['notifications'].append({
        'type': 'badge_earned',
        'badge': badge_def,
        'timestamp': datetime.now().isoformat()
    })
    
    session.modified = True

def analyze_user_behavior():
    """유저 행동 분석 함수"""
    actions = session['user']['actions']['action_log']
    
    if not actions:
        return {
            'care_style': 'neutral',
            'interaction_frequency': 'low',
            'preferred_actions': []
        }
    
    # 행동 빈도 분석
    action_counts = {}
    for action in actions:
        action_type = action['action_type']
        action_counts[action_type] = action_counts.get(action_type, 0) + 1
    
    # 케어 스타일 분석
    schedule_actions = action_counts.get('schedule_created', 0)
    purchase_actions = action_counts.get('object_purchased', 0)
    rest_actions = action_counts.get('emily_rested', 0)
    
    if schedule_actions > purchase_actions and schedule_actions > rest_actions:
        care_style = 'structured'
    elif purchase_actions > schedule_actions and purchase_actions > rest_actions:
        care_style = 'generous'
    elif rest_actions > schedule_actions and rest_actions > purchase_actions:
        care_style = 'caring'
    else:
        care_style = 'balanced'
    
    # 상호작용 빈도
    total_actions = len(actions)
    if total_actions < 5:
        frequency = 'low'
    elif total_actions < 15:
        frequency = 'medium'
    else:
        frequency = 'high'
    
    return {
        'care_style': care_style,
        'interaction_frequency': frequency,
        'preferred_actions': list(action_counts.keys()),
        'action_counts': action_counts
    }

def generate_ascii_grid(space, objects):
    """ASCII 그리드 생성 함수"""
    width = space['visual_info']['grid_size']['x']
    height = space['visual_info']['grid_size']['y']
    
    # 그리드 초기화
    grid = []
    for y in range(height):
        row = []
        for x in range(width):
            row.append('□')
        grid.append(row)
    
    # 객체 배치
    for obj in objects:
        # position이 None인 경우 건너뛰기
        if obj.get('position') is None:
            continue
            
        x = obj['position']['x']
        y = obj['position']['y']
        if 0 <= x < width and 0 <= y < height:
            # 티어에 따라 다른 문자 사용
            if obj['tier'] == 'S':
                grid[y][x] = '★'
            elif obj['tier'] == 'A':
                grid[y][x] = '▲'
            elif obj['tier'] == 'B':
                grid[y][x] = '●'
            elif obj['tier'] == 'C':
                grid[y][x] = '■'
            else:
                grid[y][x] = '◇'
    
    # 그리드 문자열 생성
    grid_string = '┌' + '─' * (width * 2) + '┐\n'
    for row in grid:
        grid_string += '│' + ' '.join(row) + '│\n'
    grid_string += '└' + '─' * (width * 2) + '┘'
    
    return grid_string

@app.route('/housing/remove', methods=['POST'])
def remove_object():
    init_session()
    data = request.json
    inventory_id = data.get('inventory_id')
    
    # 인벤토리에서 객체 찾기
    target_object = None
    for obj in session['user']['housing']['inventory']:
        if obj['id'] == inventory_id:
            target_object = obj
            break
    
    if not target_object:
        return jsonify({'success': False, 'message': '인벤토리에 해당 객체가 없습니다.'})
    
    # 객체 제거
    session['user']['housing']['inventory'].remove(target_object)
    session['emily']['energy'] -= 1  # 제거 시 에너지 소모
    session.modified = True
    
    # 행동 기록
    log_user_action(
        action_type='object_removed',
        action_data={
            'object_id': inventory_id,
            'object_name': target_object['name'],
            'tier': target_object['tier']
        },
        emily_response={
            'energy_change': -1,
            'affection_change': -1,
            'mood': 'sad'
        }
    )
    
    return jsonify({
        'success': True,
        'message': f'{target_object["name"]}을(를) 제거했습니다.',
        'emily': session['emily'],
        'housing': session['user']['housing']
    })

@app.route('/housing/clear', methods=['POST'])
def clear_objects():
    init_session()
    session['housing']['objects'] = []
    session['emily']['energy'] -= 10  # 초기화 시 에너지 소모
    session.modified = True
    
    return jsonify({
        'success': True,
        'message': '모든 가구를 제거했습니다.',
        'emily': session['emily']
    })

# 메타데이터 관리 API
@app.route('/api/metadata/<category>')
def get_metadata(category):
    """메타데이터 가져오기"""
    metadata_files = {
        'housing': 'backend/metadata/housing_metadata.json',
        'object': 'backend/metadata/object_metadata.json',
        'schedule': 'backend/metadata/schedule_metadata.json',
        'effect': 'backend/metadata/effect_metadata.json',
        'emily': 'backend/metadata/emily_metadata.json',
        'user': 'backend/metadata/user_metadata.json',
        'warehouse': 'backend/metadata/warehouse_metadata.json',
        'quest': 'backend/metadata/quest_metadata.json',
        'economy': 'backend/metadata/economy_metadata.json',
        'animation': 'backend/metadata/animation_metadata.json',
        'system': 'backend/metadata/system_metadata.json',
        'user_actions': 'backend/metadata/user_actions.json',
        'user_badges': 'backend/metadata/user_badges.json',
        'memory_logs': 'backend/metadata/memory_logs.json'
    }
    
    if category not in metadata_files:
        return jsonify({'success': False, 'message': 'Invalid category'}), 400
    
    try:
        with open(metadata_files[category], 'r', encoding='utf-8') as f:
            data = json.load(f)
        return jsonify({'success': True, 'data': data})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/metadata/<category>/save', methods=['POST'])
def save_metadata(category):
    """메타데이터 저장"""
    metadata_files = {
        'housing': 'backend/metadata/housing_metadata.json',
        'object': 'backend/metadata/object_metadata.json',
        'schedule': 'backend/metadata/schedule_metadata.json',
        'effect': 'backend/metadata/effect_metadata.json',
        'emily': 'backend/metadata/emily_metadata.json',
        'user': 'backend/metadata/user_metadata.json',
        'warehouse': 'backend/metadata/warehouse_metadata.json',
        'quest': 'backend/metadata/quest_metadata.json',
        'economy': 'backend/metadata/economy_metadata.json',
        'animation': 'backend/metadata/animation_metadata.json',
        'system': 'backend/metadata/system_metadata.json',
        'user_actions': 'backend/metadata/user_actions.json',
        'user_badges': 'backend/metadata/user_badges.json',
        'memory_logs': 'backend/metadata/memory_logs.json'
    }
    
    if category not in metadata_files:
        return jsonify({'success': False, 'message': 'Invalid category'}), 400
    
    try:
        data = request.json.get('data')
        with open(metadata_files[category], 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        return jsonify({'success': True, 'message': 'Metadata saved successfully'})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

# 메타데이터 에디터 페이지
@app.route('/metadata')
def metadata_editor():
    init_session()
    return render_template('metadata.html')

# 하우징 시스템 메타데이터 관리 페이지
@app.route('/metadata/housing')
def housing_metadata_editor():
    init_session()
    return render_template('housing_metadata.html')

# 스크롤 테스트 페이지
@app.route('/scroll-test')
def scroll_test():
    return render_template('scrolling_test.html')

if __name__ == '__main__':
    app.run(debug=True, port=5000)
