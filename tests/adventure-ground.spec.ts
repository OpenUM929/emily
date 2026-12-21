import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { setActiveSlot, setEmilyLevel } from './helpers/db-state';
import { resetTurnState } from './helpers/turn-reset';
import {
  getAdventureStateRow,
  resetAdventureState,
  setAdventureState,
  setFatigue,
  hasItem,
  clearItem,
  getGold,
  getExperience,
  getEmilyLevel,
  clearGroundJobs,
  giveItem,
} from './helpers/adventure-state';

const METADATA_DIR = process.env.EMILY_METADATA_DIR
  ? path.resolve(process.env.EMILY_METADATA_DIR)
  : path.join(process.cwd(), 'data', 'metadata');
const FILES = ['adventure_metadata.json', 'events_metadata.json', 'monster_metadata.json'];

let originals = new Map<string, string>();

// 메타데이터 JSON을 백업하고 테스트 후 복원한다 (조우율/이벤트 주입이 실제 파일을 바꾸므로).
// 백업 전에 중단된 이전 실행이 남긴 테스트 전용 EVENT(EVT_E2E_*)를 제거해
// 파일이 오염된 채로 다음 실행을 시작하지 않게 자가 치유한다.
async function backupMetadata() {
  const eventsFull = path.join(METADATA_DIR, 'events_metadata.json');
  const evDoc = JSON.parse(fs.readFileSync(eventsFull, 'utf-8')) as { events: Array<{ event_id: string }> };
  const before = evDoc.events.length;
  evDoc.events = evDoc.events.filter((e) => !e.event_id.startsWith('EVT_E2E_'));
  if (evDoc.events.length !== before) {
    fs.writeFileSync(eventsFull, JSON.stringify(evDoc, null, 2), 'utf-8');
  }
  originals = new Map();
  for (const f of FILES) {
    originals.set(f, fs.readFileSync(path.join(METADATA_DIR, f), 'utf-8'));
  }
  stripProgress();
}

async function restoreMetadata() {
  for (const [f, content] of originals) {
    fs.writeFileSync(path.join(METADATA_DIR, f), content, 'utf-8');
  }
}

function patchJson<T>(file: string, fn: (doc: T) => void) {
  const full = path.join(METADATA_DIR, file);
  const doc = JSON.parse(fs.readFileSync(full, 'utf-8')) as T;
  fn(doc);
  fs.writeFileSync(full, JSON.stringify(doc, null, 2), 'utf-8');
}

/** 테스트 사냥터의 진행률(progress) 설정을 제거해 게임 실행을 즉시 처리로 만든다. */
function stripProgress() {
  patchJson<AdventureFile>('adventure_metadata.json', (doc) => {
    for (const map of doc.maps) {
      for (const loc of map.locations) {
        if (loc.ground?.progress) delete loc.ground.progress;
      }
    }
  });
}

/** 지정 지역에 페이싱(잡 큐) 테스트용 진행률을 설정한다 (모든 계수 0 → 1턴 = baseSeconds). */
function setProgress(locationId: string, baseSeconds: number) {
  patchJson<AdventureFile>('adventure_metadata.json', (doc) => {
    for (const map of doc.maps) {
      const loc = map.locations.find((l) => l.id === locationId);
      if (loc?.ground) {
        loc.ground.progress = {
          base_seconds_per_turn: baseSeconds,
          stat_weights: {},
          level_weight: 0,
          skill_ids: [],
          skill_bonus: 0,
        };
      }
    }
  });
}

interface AdventureFile {
  maps: Array<{
    id: string;
    name: string;
    locations: Array<{
      id: string;
      name?: string;
      region?: string;
      connections?: string[];
      ground?: {
        actions?: { hunt?: { encounter_rate?: number } };
        bestiary?: {
          unlock_threshold?: number;
          entries: Array<{ id: string; type: string; ref: string; reveal: number }>;
        };
        progress?: {
          base_seconds_per_turn: number;
          stat_weights?: Record<string, number>;
          level_weight?: number;
          skill_ids?: string[];
          skill_bonus?: number;
        };
      };
    }>;
  }>;
}

interface MonsterFile {
  monsters: Array<{
    id: string;
    stats?: { hp: number; attack: number; defense: number; magic: number; speed: number };
  }>;
}

interface EventsFile {
  events: Array<{
    event_id: string;
    name: string;
    trigger: Record<string, unknown>;
    script: string[];
    rewards?: { gold: number; items: string[] };
  }>;
}

const gotoWithRetry = async (page: Page, url: string) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle');
      return;
    } catch (e) {
      if (attempt === 2) throw e;
      await page.waitForTimeout(1000);
    }
  }
};

/** 횟수 선택 셀렉트. 맵 선택 combobox(지도 이름 표시)와 구분한다. */
const turnsSelect = (page: Page) =>
  page.getByRole('combobox').filter({ hasText: /턴|지칠 때까지|이해도 100까지/ });

interface AdvState {
  currentLocation: string;
  discoveredLocations: string[];
  ground_state: Record<string, { understanding: number; discovered: string[] }>;
}

async function readAdvState(): Promise<AdvState> {
  const row = await getAdventureStateRow();
  return JSON.parse((row?.adventureState ?? '{}') as string);
}

async function groundLakeState() {
  return (await readAdvState()).ground_state['lake_front'] ?? { understanding: 0, discovered: [] };
}

/** 활성 슬롯을 호수 앞 사냥터로 위치시키고 피로도를 0으로 비운다. */
async function setLakeState(understanding: number, discovered: string[]) {
  await setAdventureState({
    currentLocation: 'lake_front',
    discoveredLocations: ['home', 'village_square', 'lake_front'],
    ground_state: {
      lake_front: { understanding, discovered, completed_hunts: 0 },
    },
  });
  await setFatigue(0);
}

const ACTIVITY_BUTTONS = ['채집', '사냥', '탐험'];

test.beforeAll(async () => {
  await backupMetadata();
});

test.afterAll(async () => {
  await restoreMetadata();
});

test.beforeEach(async () => {
  await setActiveSlot(1);
  await resetTurnState();
  await resetAdventureState();
  await setEmilyLevel(1); // audit 잔여 레벨(Lv20+)이 시련 권유 이벤트를 오발동시키는 것을 방지
  await clearItem('MAT_FISH_001');
  await clearItem('MAT_SLIME_GEL');
  await clearItem('MAT_HERB_001');
  await clearItem('MAT_WOLF_PELT');
  await clearGroundJobs();
  stripProgress();
});

// 각 테스트가 패치한 메타데이터를 다음 테스트 전에 모두 원복한다.
// (탐험 트리거 테스트의 events_metadata.json 주입이 뒷 테스트에 남지 않게 한다.)
test.afterEach(async () => {
  for (const [f, content] of originals) {
    fs.writeFileSync(path.join(METADATA_DIR, f), content, 'utf-8');
  }
});

test.describe('모험/사냥터 (/adventure)', () => {
  test('지역 이동: 방 → 광장 → 호수, 피로도 표시', async ({ page }) => {
    await gotoWithRetry(page, '/adventure');

    // 기본 위치: 에밀리의 방
    await expect(page.getByText('에밀리의 방')).toBeVisible();
    await expect(page.getByText('피로도').first()).toBeVisible();
    await expect(page.getByText('0 / 100')).toBeVisible();
    // 방에는 사냥터(ground)가 없어 활동 카드가 없다
    await expect(page.getByText('사냥터 활동')).not.toBeVisible();

    // 마을 광장으로 이동
    await page.getByRole('button', { name: '마을 광장' }).click();
    await expect
      .poll(async () => (await readAdvState()).currentLocation, { timeout: 10000 })
      .toBe('village_square');

    // 마을 앞 호수는 M3(숲의 수호자) 완료 시 개방 — 퀘스트 완료 상태를 심고 재진입
    const st = await readAdvState();
    await setAdventureState({ ...st, completedQuests: ['Q_MAIN_03'] });
    await gotoWithRetry(page, '/adventure');
    await expect(page.getByRole('button', { name: '마을 앞 호수' })).toBeEnabled({ timeout: 15000 });
    await page.getByRole('button', { name: '마을 앞 호수' }).click();
    await expect(page.getByText('사냥터 활동')).toBeVisible({ timeout: 15000 });
    for (const name of ACTIVITY_BUTTONS) {
      await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
    }
    await expect
      .poll(async () => (await readAdvState()).currentLocation, { timeout: 10000 })
      .toBe('lake_front');
  });

  test('채집: 피로도 누적·드롭 + 백과사전 게이팅 (미해금 슬라임 젤 드랍 금지)', async ({ page }) => {
    await setLakeState(0, ['BES_FISH']);
    await gotoWithRetry(page, '/adventure');

    // 이해도 0 → 물 정령(reveal 60)·암영급은 "???"로 잠김, 호수 물고기(reveal 0)는 해금 노출
    await expect(page.getByText('1/5 해금')).toBeVisible();
    await expect(page.getByText('호수 물고기')).toBeVisible();
    await expect(page.getByText('???').first()).toBeVisible();

    // 3턴 채집 → 피로도 6×3 누적, 물고기는 확정 드롭 (게이팅 후 유일 항목)
    const before = await getAdventureStateRow();
    await turnsSelect(page).click();
    await page.getByRole('option', { name: '3턴' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '채집' }).click();
    await expect(page.getByText(/3턴 실행/).first()).toBeVisible();
    await expect(page.getByText('실행 결과')).toBeVisible();

    await expect.poll(async () => hasItem('MAT_FISH_001')).toBe(true);
    await expect.poll(async () => hasItem('MAT_SLIME_GEL')).toBe(false);

    const after = await getAdventureStateRow();
    expect((after?.fatigue ?? 0)).toBeGreaterThan(before?.fatigue ?? 0);
    // 0 + 6×3 (이해도 0) = 18, 자연 감소(1/분) 여유까지 허용
    expect(after?.fatigue ?? 0).toBeGreaterThanOrEqual(16);
    expect(after?.fatigue ?? 0).toBeLessThanOrEqual(18);
  });

  test('탐험: 이해도 상승 → 백과사전 해금 갱신', async ({ page }) => {
    await setLakeState(0, []);
    await gotoWithRetry(page, '/adventure');

    // 10턴 탐험 → 이해도 최소 30 (+3~6 × 10)
    await turnsSelect(page).click();
    await page.getByRole('option', { name: '10턴' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '탐험' }).click();
    await expect(page.getByText(/10턴 실행/).first()).toBeVisible();

    await expect
      .poll(async () => (await groundLakeState()).understanding, { timeout: 10000 })
      .toBeGreaterThanOrEqual(20);
    // 이해도 ≥ 20 → 호수 물괴(monster, reveal 20) 해금
    await expect.poll(async () => (await groundLakeState()).discovered, { timeout: 10000 })
      .toEqual(expect.arrayContaining(['BES_FISH', 'BES_LAKE_MONSTER']));
    // 해금된 몬스터가 백과사전에 실제 이름으로 노출
    await expect(page.getByText('호수 물괴')).toBeVisible();
  });

  test('사냥: 조우 → 자동 배틀 승리 → 골드/경험치 지급 + 숨겨진 던전 개방', async ({ page }) => {
    // 조우를 결정적으로 만들기 위해 호수 사냥 조우율 100% + 물괴 단일 후보로 임시 변경
    patchJson<AdventureFile>('adventure_metadata.json', (doc) => {
      const lake = doc.maps[0].locations.find((l) => l.id === 'lake_front');
      if (lake?.ground?.actions?.hunt) {
        lake.ground.actions.hunt.encounter_rate = 1.0;
        // 몬스터 후보를 호수 물괴 하나로 한정 (개구리/정령 제외)
        if (lake.ground.bestiary) {
          lake.ground.bestiary.entries = lake.ground.bestiary.entries.filter(
            (e) => e.type !== 'monster' || e.ref === 'ENC_LAKE_MONSTER'
          );
        }
      }
    });
    // 리밸런스된 호수 물괴(Lv11, HP 89)를 1레벨 에밀리가 확정 격파할 수 있도록 약화
    patchJson<MonsterFile>('monster_metadata.json', (doc) => {
      const m = doc.monsters.find((x) => x.id === 'ENC_LAKE_MONSTER');
      if (m?.stats) {
        m.stats.hp = 30;
        m.stats.attack = 5;
      }
    });

    // 이해도 100 → 호수 물괴 해금 + 숨겨진 던전(lake_cave) 개방 조건 충족
    await setLakeState(100, ['BES_FISH', 'BES_LAKE_MONSTER', 'BES_GEL', 'BES_LAKE_CAVE']);
    const goldBefore = await getGold();
    const expBefore = await getExperience();
    const levelBefore = await getEmilyLevel();

    await gotoWithRetry(page, '/adventure');
    await turnsSelect(page).click();
    await page.getByRole('option', { name: '1턴' }).click();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: '사냥' }).click();
    // 기본 전투 스탯(1레벨, atk 23)으로 호수 물괴(HP 45)를 확정 격파한다
    await expect(page.getByText(/1턴 실행/).first()).toBeVisible();
    await expect(page.getByText('전투: 호수 물괴 승')).toBeVisible();

    // 승리 보상: 골드 증가 (승리 시 gold 15~30 확정 지급)
    await expect.poll(async () => getGold(), { timeout: 10000 }).toBeGreaterThan(goldBefore);
    // 경험치 지급: 경험치 증가 또는 레벨업 중 하나는 반드시 발생
    const expAfter = await getExperience();
    const levelAfter = await getEmilyLevel();
    expect(expAfter !== expBefore || levelAfter !== levelBefore).toBe(true);

    // 숨겨진 던전 개방 → 발견 지역에 반영 + 이동 버튼 노출
    await expect
      .poll(
        async () => (await readAdvState()).discoveredLocations,
        { timeout: 10000 }
      )
      .toEqual(expect.arrayContaining(['lake_cave']));
    await expect(page.getByRole('button', { name: '호수의 비밀 동굴' })).toBeVisible();
  });

  test('녹초: 활동 버튼 비활성 + 횟수 옵션 제한', async ({ page }) => {
    await setLakeState(0, []);
    await setFatigue(95); // 호수 채집 비용 6: 95 + 6 > 100 → 차단
    await gotoWithRetry(page, '/adventure');

    await expect(turnsSelect(page)).toHaveText('이해도 100까지');

    // 여유 5 < 유효 비용 → 해당 활동 버튼 비활성 + '휴식 필요' 라벨 (요구 3)
    await expect(page.getByRole('button', { name: /채집/ })).toBeDisabled();
    await expect(page.getByText('휴식 필요').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /사냥/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /탐험/ })).toBeDisabled();

    // 횟수 옵션에는 이해도·지칠 때까지 조건과 1~10턴이 제공되고, 실제 보호는 버튼 비활성으로 이뤄진다
    await turnsSelect(page).click();
    await expect(page.getByRole('option', { name: '이해도 100까지' })).toBeVisible();
    await expect(page.getByRole('option', { name: '지칠 때까지' })).toBeVisible();
    await expect(page.getByRole('option', { name: '1턴' })).toBeVisible();
    await expect(page.getByRole('option', { name: '10턴' })).toBeVisible();
    await page.keyboard.press('Escape');

    // 서버 방어 로직은 유지 확인: 피로도 그대로 유지
    await expect.poll(async () => (await getAdventureStateRow())?.fatigue, { timeout: 10000 }).toBe(95);
  });

  test('이해도 100일 때 기본 실행 조건은 지칠 때까지다', async ({ page }) => {
    await setLakeState(100, ['BES_FISH']);
    await gotoWithRetry(page, '/adventure');

    await expect(turnsSelect(page)).toHaveText('지칠 때까지');
  });

  test('피로 회복 물약: 회복하기 버튼으로 피로도 20 회복 + 개수 감소', async ({ page }) => {
    await clearItem('ITM_FATIGUE_POTION');
    await giveItem('ITM_FATIGUE_POTION');
    await setFatigue(50);
    await gotoWithRetry(page, '/adventure');

    // 물약 1개 보유 → 버튼 활성
    await expect(page.getByRole('button', { name: '회복하기 (1)' })).toBeVisible();
    await expect(page.getByRole('button', { name: /회복하기/ })).toBeEnabled();

    await page.getByRole('button', { name: '회복하기 (1)' }).click();

    // 피로도 50 → 30 (-20), 물약 개수 1 → 0
    await expect.poll(async () => (await getAdventureStateRow())?.fatigue, { timeout: 10000 }).toBe(30);
    await expect(page.getByRole('button', { name: '회복하기 (0)' })).toBeVisible();
    await expect(page.getByRole('button', { name: /회복하기/ })).toBeDisabled();
    await expect.poll(async () => hasItem('ITM_FATIGUE_POTION'), { timeout: 10000 }).toBe(false);
  });

  test('탐험 트리거 이벤트: 조건 충족 → /events 재생 → 보상 (골드) 적용', async ({ page }) => {
    // 이해도 임계(10)를 지나는 탐험이 이벤트를 발동시키도록 주입
    patchJson<EventsFile>('events_metadata.json', (doc) => {
      doc.events.push({
        event_id: 'EVT_E2E_EXPLORE',
        name: '호수의 특이한 물살',
        trigger: { type: 'explore', location_id: 'lake_front', understanding_min: 10 },
        script: ['/배경 @bg_emily_room', '/대사 @에밀리 디렉터님, 호수에 뭔가 이상한 기운이 느껴져요.'],
        rewards: { gold: 100, items: ['MAT_FISH_001'] },
      });
    });
    // 탐험 중 조우(자동 배틀 승리 골드)가 끼면 골드 단언이 흔들리므로 몬스터 후보를 제거한다.
    // (rate 하한 보정으로 encounter_rate=0에서도 조우가 발생할 수 있어 후보 제거가 유일한 확정책)
    patchJson<AdventureFile>('adventure_metadata.json', (doc) => {
      const lake = doc.maps[0].locations.find((l) => l.id === 'lake_front');
      if (lake?.ground?.bestiary) {
        lake.ground.bestiary.entries = lake.ground.bestiary.entries.filter((e) => e.type !== 'monster');
      }
    });

    await setLakeState(8, ['BES_FISH']); // 8 + 탐험(3~6) → 항상 10 이상
    const goldBefore = await getGold();

    await gotoWithRetry(page, '/adventure');
    await page.getByRole('button', { name: '탐험' }).click();

    // 조건 충족 탐험이 새 이벤트를 만들어 /events로 이동한다
    await page.waitForURL(/\/events/);
    // 사냥터 실행 토스트(top-center)가 스킵 버튼을 가릴 수 있으므로 사라질 때까지 대기
    await expect.poll(async () => page.locator('[data-sonner-toast]').count(), { timeout: 15000 }).toBe(0);
    // 콜드 스타트 컴파일 지연 대비 씬 렌더(스킵 버튼)를 먼저 대기한 뒤 이벤트명을 확인한다
    await expect(page.getByRole('button', { name: /스킵/ })).toBeVisible({ timeout: 30000 });
    await expect(page.getByText('호수의 특이한 물살')).toBeVisible();

    // 스킵 → 완료 → 남은 이벤트가 없으면 대시보드로
    for (let i = 0; i < 5; i++) {
      if (!/\/events/.test(page.url())) break;
      // 씬 전환/콜드 컴파일 지연에 대비해 매 반복마다 스킵 버튼 등장을 먼저 대기한다
      await expect(page.getByRole('button', { name: /스킵/ })).toBeVisible({ timeout: 30000 });
      await page.getByRole('button', { name: /스킵/ }).click();
      const reached = await page
        .waitForURL(/\/dashboard/, { timeout: 30000 })
        .then(() => true)
        .catch(() => false);
      if (reached) break;
      // 아직 /events에 남아 있으면 다음 씬의 스킵 버튼을 대기 후 계속 진행
    }
    await expect(page).toHaveURL(/\/dashboard/);

    // 보상 적용: 골드 +100 (탐험 자체는 골드 지급이 없으므로 이벤트 보상이 유일한 증가분)
    await expect.poll(async () => getGold(), { timeout: 10000 }).toBe(goldBefore + 100);
    await expect.poll(async () => hasItem('MAT_FISH_001')).toBe(true);
  });

  test('맵 전환: 어드민에서 새 맵 생성 → 모험 화면에서 전환 → currentLocation 첫 지역 초기화', async ({ page }) => {
    // 새 맵('테스트 맵')을 임시로 추가해 저장
    patchJson<AdventureFile>('adventure_metadata.json', (doc) => {
      doc.maps.push({
        id: 'test_map',
        name: '테스트 맵',
        locations: [
          { id: 'test_home', name: '테스트 거점', region: 'village', connections: [] },
        ],
      });
    });

    await gotoWithRetry(page, '/adventure');
    // 맵 2개 → 맵 전환 Select 노출
    await page.getByRole('combobox').filter({ hasText: '메인 월드' }).click();
    await page.getByRole('option', { name: '테스트 맵' }).click();
    await expect(page.locator('[data-sonner-toast]').first()).toContainText('테스트 맵(으)로 이동했습니다');

    // currentMap/currentLocation 갱신 확인
    await expect
      .poll(async () => (await readAdvState()).currentLocation, { timeout: 10000 })
      .toBe('test_home');
    const stateAfter = await readAdvState();
    expect(stateAfter.currentLocation).toBe('test_home');
    // 전환 후 화면에 새 맵의 첫 지역이 표시
    await expect(page.getByText('테스트 거점')).toBeVisible();
  });

  test('페이싱: 3턴 완주 (잡 큐 + 폴링으로 실제 턴 대기)', async ({ page }) => {
    setProgress('lake_front', 0.5);
    await setLakeState(0, ['BES_FISH']);
    await gotoWithRetry(page, '/adventure');

    await turnsSelect(page).click();
    await page.getByRole('option', { name: '3턴' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '채집' }).click();

    // 진행률 게이지 노출 (실행 중 상태 진입)
    await expect(page.getByText('진행률').first()).toBeVisible();

    // 잡 완료 → 3턴 실행 결과 노출 (3턴 × 0.5초 ≈ 2초, 폴링 1초 간격)
    await expect(page.getByText(/3턴 실행/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('실행 결과')).toBeVisible();

    await expect.poll(async () => hasItem('MAT_FISH_001')).toBe(true);
    const after = await getAdventureStateRow();
    // 0 + 6×3 = 18 (자연 감소 1/분 여유 허용)
    expect((after?.fatigue ?? 0)).toBeGreaterThanOrEqual(16);
    expect((after?.fatigue ?? 0)).toBeLessThanOrEqual(18);
  });

  test('페이싱: 재실행 시 진행률이 100%에서 감소하지 않고 0부터 다시 시작', async ({ page }) => {
    setProgress('lake_front', 0.5);
    await setLakeState(0, ['BES_FISH']);
    await gotoWithRetry(page, '/adventure');

    await turnsSelect(page).click();
    await page.getByRole('option', { name: '3턴' }).click();
    await page.keyboard.press('Escape');

    // 1차 실행 → 100% 완료
    await page.getByRole('button', { name: '채집' }).click();
    await expect(page.getByText(/3턴 실행/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('text=100%').first()).toBeVisible({ timeout: 10000 });

    // 2차 실행: 게이지가 이전 100%를 시작점으로 삼지 않아야 한다 (100 → 감소 회귀 방지)
    await page.getByRole('button', { name: '채집' }).click();
    await page.waitForTimeout(250);
    const row = await page
      .locator('div.flex.items-center.justify-between.text-sm')
      .filter({ hasText: '진행률' })
      .textContent();
    const m = row?.match(/(\d+)%/);
    expect(m).not.toBeNull();
    // 100%에서 시작해 감소하는 회귀 방지: 재실행 직후 게이지는 낮은 값에서 시작해야 한다
    expect(Number(m![1])).toBeLessThan(80);

    await expect(page.getByText(/3턴 실행/).first()).toBeVisible({ timeout: 15000 });
  });

  test('페이싱: 시작과 동시에 완료된 잡(1턴)도 즉시 결과가 출력된다', async ({ page }) => {
    setProgress('lake_front', 0.5);
    await setLakeState(0, ['BES_FISH']);
    await setFatigue(93); // 여유 7 → 1턴(비용 6)만 가능 → 지칠 때까지 = 1턴
    await gotoWithRetry(page, '/adventure');

    // 기본값: 지칠 때까지 (1턴만 가능)
    await page.getByRole('button', { name: '채집' }).click();

    // 시작 호출에서 잡이 이미 완료(finalize)되어도 결과 블록이 즉시 노출되어야 한다
    await expect(page.getByText('실행 결과').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/1턴 실행 · 피로도 \+6/).first()).toBeVisible();
    // 완료 상태: 진행률 100% 노출 + 중단 버튼 없음
    await expect(page.locator('text=100%').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /중단/ })).not.toBeVisible();
    // 1턴 소모 후 여유 1 < 6 → 채집 버튼은 '휴식 필요'로 비활성
    await expect(page.getByRole('button', { name: /채집/ })).toBeDisabled();
    await expect(page.getByText('휴식 필요').first()).toBeVisible();
  });

  test('페이싱: 중단 → 부분 결과 확정 + 활동 버튼 복구', async ({ page }) => {
    setProgress('lake_front', 300); // 느리게 → 완주 전에 중단 (2턴째 시작 전에 취소가 끝나야 한다)
    await setLakeState(0, ['BES_FISH']);
    await gotoWithRetry(page, '/adventure');

    await turnsSelect(page).click();
    await page.getByRole('option', { name: '3턴' }).click();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: '채집' }).click();
    // 실행 중 → 중단 버튼 노출
    await expect(page.getByRole('button', { name: /중단/ })).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /중단/ }).click();
    // 부분 결과 토스트/결과: 첫 턴 즉시 실행 후 중단
    await expect(page.getByText(/턴 실행 후 중단/).first()).toBeVisible({ timeout: 10000 });

    // 부분 결과: 1턴 실행 → 피로도 0 + 6 = 6 (자연 감소 여유 허용)
    await expect
      .poll(async () => (await getAdventureStateRow())?.fatigue ?? -1, { timeout: 10000 })
      .toBeGreaterThanOrEqual(4);
    await expect
      .poll(async () => (await getAdventureStateRow())?.fatigue ?? -1, { timeout: 10000 })
      .toBeLessThanOrEqual(6);
    // 활동 버튼 복구 (재시도 가능)
    await expect(page.getByRole('button', { name: '채집' })).toBeEnabled();
  });

  test('페이싱: 지칠 때까지 전체 완주 → 다수 결과물', async ({ page }) => {
    setProgress('lake_front', 0.4);
    await setLakeState(0, ['BES_FISH']);
    await gotoWithRetry(page, '/adventure');

    await turnsSelect(page).click();
    await page.getByRole('option', { name: '지칠 때까지' }).click();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: '채집' }).click();
    // 16턴(100/6) × 0.4초 ≈ 6초 후 완주 → "16턴 실행" 결과 노출
    await expect(page.getByText(/16턴 실행/).first()).toBeVisible({ timeout: 30000 });

    // 피로도 거의 누적 완료 (자연 감소 1/분 여유 허용)
    await expect
      .poll(async () => (await getAdventureStateRow())?.fatigue ?? -1, { timeout: 15000 })
      .toBeGreaterThanOrEqual(94);
    await expect.poll(async () => hasItem('MAT_FISH_001')).toBe(true);
  });

  test('휴식: 대시보드 휴식하기로 피로도 40 회복', async ({ page }) => {
    await setFatigue(80);
    await gotoWithRetry(page, '/dashboard');
    await page.getByRole('button', { name: /휴식하기/ }).click();
    // 80 - 40 = 40 (자연 감소 1/분 여유 허용)
    await expect
      .poll(async () => (await getAdventureStateRow())?.fatigue ?? -1, { timeout: 10000 })
      .toBeGreaterThanOrEqual(38);
    await expect
      .poll(async () => (await getAdventureStateRow())?.fatigue ?? -1, { timeout: 10000 })
      .toBeLessThanOrEqual(40);
  });
});
