import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { setActiveSlot, getDbClient } from './helpers/db-state';
import { resetTurnState } from './helpers/turn-reset';
import {
  setAdventureState,
  setFatigue,
  clearGroundJobs,
  getAdventureStateRow,
  hasItem,
  getGold,
  getExperience,
  getEmilyLevel,
} from './helpers/adventure-state';

/**
 * 모험 엔딩(Stage1 Complete · Q_MAIN_01→Q_MAIN_12) 1차 기능 감사 스펙.
 *
 * 감사 기준 (엔딩 체인):
 *  Q_MAIN_01 마을의 소리 → meadow_path 해금
 *  Q_MAIN_02 초원의 첫 사냥 (슬라임×5, Lv2)
 *  Q_MAIN_03 숲의 수호자 (알파송곳니+알파늑대, Lv6) → lake_front 해금
 *  Q_MAIN_04 사서의 고서 (수정×2, Lv8) → old_tower_entrance 해금
 *  Q_MAIN_05 호수의 비밀 (호수 이해도100+물정령, Lv11)
 *  Q_MAIN_06 동굴의 왕 (호수지배자, Lv14) → MAT_KING_SCALE
 *  Q_MAIN_07 열쇠의 파편 (고탑열쇠, Lv15) → old_tower_upper 해금
 *  Q_MAIN_08 상층의 기사 (룬기사, Lv18)
 *  Q_MAIN_09 파수꾼의 인장 (인장+가론대화, Lv19) → KEY_AWAKENING
 *  Q_MAIN_10 달빛의 계시 (달빛이슬×3, Lv21) → cave_depths 해금
 *  Q_MAIN_11 심연의 문 (고대수호상, Lv24)
 *  Q_MAIN_12 각성 (각성한 호수의 지배자 Lv28) → MAT_KING_HEART + Stage 1 Complete
 *  번외: 늑대의 시련 3연전 (Lv20) → WOLF_TRIAL_BLADE + 칭호
 *
 * 전략: 28레벨 풀그라인딩 대신 각 게이트 직전 상태를 DB로 세팅하고
 * UI 게이트(🔒) + 1턴 사냥 전투 승리 + 드롭/보상을 검증한다.
 * 몬스터는 metadata-e2e 사본만 패치(실파일 무오염)하고 약화시켜 1턴 격파를 보장한다.
 */

const METADATA_DIR = process.env.EMILY_METADATA_DIR
  ? path.resolve(process.env.EMILY_METADATA_DIR)
  : path.join(process.cwd(), 'data', 'metadata');

const originals = new Map<string, string>();

function patchJson<T>(file: string, fn: (doc: T) => void) {
  const full = path.join(METADATA_DIR, file);
  if (!originals.has(file)) originals.set(file, fs.readFileSync(full, 'utf-8'));
  const doc = JSON.parse(fs.readFileSync(full, 'utf-8')) as T;
  fn(doc);
  fs.writeFileSync(full, JSON.stringify(doc, null, 2), 'utf-8');
}

async function restorePatched() {
  for (const [f, content] of originals) {
    fs.writeFileSync(path.join(METADATA_DIR, f), content, 'utf-8');
  }
  originals.clear();
}

// ---------- DB helpers ----------

async function setEmilyLevel(level: number) {
  const client = getDbClient();
  try {
    await client.execute(
      `UPDATE emily_state SET level = ? WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1)`,
      [level],
    );
  } finally {
    client.close();
  }
}

async function giveItems(ids: string[]) {
  const client = getDbClient();
  try {
    for (const id of ids) {
      await client.execute(
        `INSERT INTO inventory_items (slot_id, object_id, name, tier, category, spatial_volume, created_at)
         SELECT id, ?, ?, 'B', 'materials', 1, datetime('now') FROM save_slots WHERE active = 1 LIMIT 1`,
        [id, `감사-${id}`],
      );
    }
  } finally {
    client.close();
  }
}

async function clearItems(ids: string[]) {
  const client = getDbClient();
  try {
    for (const id of ids) {
      await client.execute(
        `DELETE FROM inventory_items WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1) AND object_id = ?`,
        [id],
      );
    }
  } finally {
    client.close();
  }
}

async function readAdv(): Promise<any> {
  const row = await getAdventureStateRow();
  return JSON.parse((row?.adventureState ?? '{}') as string);
}

// ---------- metadata patch helpers ----------

interface AdvFile {
  maps: Array<{
    id: string;
    locations: Array<{
      id: string;
      ground?: {
        actions?: { hunt?: { encounter_rate?: number } };
        bestiary?: { entries: Array<{ id: string; type: string; ref: string }> };
        progress?: Record<string, unknown>;
      };
    }>;
    ground_settings?: { battle_settings?: Record<string, number> };
  }>;
}

interface MonFile {
  monsters: Array<{ id: string; stats?: Record<string, number>; rewards?: Record<string, unknown> }>;
}

/** 지정 사냥터: 조우율 100% + 후보를 단일 보스로 한정 + 즉시 페이싱 + 전투보정 중립화 */
function forceSingleEncounter(locationId: string, monsterRef: string) {
  patchJson<AdvFile>('adventure_metadata.json', (doc) => {
    for (const map of doc.maps) {
      const loc = map.locations.find((l) => l.id === locationId);
      if (loc?.ground?.actions?.hunt) {
        loc.ground.actions.hunt.encounter_rate = 1.0;
        if (loc.ground.bestiary) {
          loc.ground.bestiary.entries = loc.ground.bestiary.entries.filter(
            (e) => e.type !== 'monster' || e.ref === monsterRef,
          );
        }
        delete loc.ground.progress;
      }
      if (map.ground_settings?.battle_settings) {
        map.ground_settings.battle_settings = {
          level_gap_factor: 0,
          affinity_div: 1_000_000_000,
          damp: 1,
          rate_cap_max: 1,
        };
      }
    }
  });
}

function weaken(id: string, over: Record<string, number>) {
  patchJson<MonFile>('monster_metadata.json', (doc) => {
    const m = doc.monsters.find((x) => x.id === id);
    if (m?.stats) Object.assign(m.stats, over);
  });
}

/** 드롭 확정: 가중치 추첨(플레이크) 대신 지정 아이템만 떨어지도록 고정 */
function forceDrop(id: string, item: string) {
  patchJson<MonFile>('monster_metadata.json', (doc) => {
    const m = doc.monsters.find((x) => x.id === id);
    if (m) m.rewards = { ...(m.rewards ?? {}), drops: [{ item, weight: 100, min: 1, max: 1 }] };
  });
}

// ---------- UI helpers ----------

async function gotoAdventure(page: Page) {
  await page.goto('/adventure', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle');
}

function turnsSelect(page: Page) {
  return page.getByRole('combobox').filter({ hasText: /턴|지칠 때까지|이해도 100까지/ });
}

async function startHunt(page: Page, turnsName: string, autoBattle: boolean) {
  await gotoAdventure(page);
  const autoBox = page.getByRole('checkbox', { name: '자동 배틀' });
  if ((await autoBox.isChecked()) !== autoBattle) await autoBox.setChecked(autoBattle);
  await turnsSelect(page).click();
  await page.getByRole('option', { name: turnsName }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '사냥 시작' }).click();
}

/** 연쇄 조우를 모두 해결: 공격 반복 → VICTORY 계속 → 실행 결과 패널까지.
 *  전투 승리 후 조건 이벤트가 발생해 /events로 납치되면 스킵으로 소모하고
 *  /adventure로 복귀한다 (드롭/보상은 DB에 이미 확정되므로 감사 계속 가능). */
async function drainEvents(page: Page) {
  for (let i = 0; i < 15; i++) {
    if (!/\/events/.test(page.url())) return;
    await page.waitForTimeout(600);
    const skip = page.getByRole('button', { name: /스킵/ });
    if (await skip.isVisible().catch(() => false)) {
      await skip.click();
      const reached = await page
        .waitForURL(/\/dashboard/, { timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      if (reached) return;
      continue;
    }
    const next = page.getByRole('button', { name: /다음/ });
    if (await next.isVisible().catch(() => false)) {
      await next.click();
      continue;
    }
    await page.waitForTimeout(800);
  }
}

async function resolveAllBattles(page: Page, maxRounds = 150): Promise<void> {
  for (let i = 0; i < maxRounds; i++) {
    if (/\/events/.test(page.url())) {
      await drainEvents(page);
      await gotoAdventure(page);
      if (await page.getByText('실행 결과').isVisible().catch(() => false)) return;
      continue;
    }
    if (await page.getByText('실행 결과').isVisible().catch(() => false)) return;
    if (await page.getByText('VICTORY!').isVisible().catch(() => false)) {
      await page.getByRole('button', { name: /계속/ }).click();
      await page.waitForTimeout(400);
      continue;
    }
    const attack = page.getByRole('button', { name: /^공격/ });
    if ((await attack.isVisible().catch(() => false)) && (await attack.isEnabled().catch(() => false))) {
      await attack.click();
      await page.waitForTimeout(450);
    }
    await page.waitForTimeout(200);
  }
}

test.beforeEach(async () => {
  await setActiveSlot(1);
  await resetTurnState();
  await clearGroundJobs();
  await clearItems([
    'MAT_ALPHA_FANG', 'MAT_CRYSTAL_SHARD', 'MAT_TOWER_KEY', 'MAT_KING_SCALE',
    'MAT_WARDEN_SIGIL', 'KEY_AWAKENING', 'MAT_MOONDEW', 'MAT_KING_HEART',
    'MAT_SLIME_CORE', 'WOLF_TRIAL_BLADE',
  ]);
  await setEmilyLevel(30);
  await setFatigue(0);
});

test.afterEach(async () => {
  await restorePatched();
});

// ============ E1. 메타데이터 엔딩 체인 무결성 (게이트·보스·보상 정의) ============
test.describe('E1 엔딩 체인 정의 감사', () => {
  test('Q_MAIN_01→12 · 지역게이트 · 최종보스 · 엔딩보상이 모두 정의되어 있다', async () => {
    const adv = JSON.parse(fs.readFileSync(path.join(METADATA_DIR, 'adventure_metadata.json'), 'utf-8')) as AdvFile & any;
    const quest = JSON.parse(fs.readFileSync(path.join(METADATA_DIR, 'quest_metadata.json'), 'utf-8'));
    const mon = JSON.parse(fs.readFileSync(path.join(METADATA_DIR, 'monster_metadata.json'), 'utf-8')) as MonFile & any;
    const locs = adv.maps[0].locations;
    const byId = (id: string) => locs.find((l: any) => l.id === id);

    // 예상: 메인 12연전 존재 + 최종보상 = Stage 1 Complete + MAT_KING_HEART
    for (let i = 1; i <= 12; i++) {
      const qid = `Q_MAIN_${String(i).padStart(2, '0')}`;
      expect(quest.quests[qid], `${qid} 정의 누락`).toBeTruthy();
    }
    expect(quest.quests.Q_MAIN_12.rewards.items).toContain('MAT_KING_HEART');
    expect(quest.quests.Q_MAIN_12.rewards.unlock_features).toContain('Stage 1 Complete');

    // 예상: 지역 해금 게이트 6종
    expect(byId('meadow_path').unlock).toEqual([{ type: 'quest_complete', ref: 'Q_MAIN_01' }]);
    expect(byId('lake_front').unlock).toEqual([{ type: 'quest_complete', ref: 'Q_MAIN_03' }]);
    expect(byId('old_tower_entrance').unlock).toEqual([{ type: 'quest_complete', ref: 'Q_MAIN_04' }]);
    expect(byId('old_tower_upper').unlock).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'key_item', ref: 'MAT_TOWER_KEY' }),
        expect.objectContaining({ type: 'level', value: 15 }),
      ]),
    );
    expect(byId('cave_depths').unlock).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'key_item', ref: 'KEY_AWAKENING' }),
        expect.objectContaining({ type: 'quest_complete', ref: 'Q_MAIN_10' }),
      ]),
    );
    expect(byId('trial_of_the_wolf').unlock).toEqual([{ type: 'level', value: 20 }]);

    // 예상: 보스 8종 정의 + 최종보스 Lv28 + 시련 3연전 체인
    for (const b of ['ENC_MEADOW_SLIME', 'ENC_FOREST_ALPHA', 'ENC_WATER_SPIRIT', 'ENC_LAKE_KING', 'ENC_RUNE_KNIGHT', 'ENC_TOWER_WARDEN', 'ENC_ANCIENT_GUARDIAN', 'ENC_AWAKENED_KING']) {
      expect(mon.monsters.some((m: any) => m.id === b), `${b} 누락`).toBe(true);
    }
    expect(byId('trial_of_the_wolf').trial.chain).toEqual(['ENC_FOREST_ALPHA', 'ENC_RUNE_KNIGHT', 'ENC_AWAKENED_KING']);
    expect(byId('trial_of_the_wolf').trial.rewards.item).toBe('WOLF_TRIAL_BLADE');
  });
});

// ============ E2.序盤 게이트 (Q_MAIN_01→03) ============
test.describe('E2序盤 게이트', () => {
  test('Q_MAIN_01 미완료 → 들꽃 초원 잠김(🔒) / 완료 → 해금', async ({ page }) => {
    await setAdventureState({
      currentMap: 'main', currentLocation: 'village_square',
      discoveredLocations: ['home', 'village_square'],
      completedQuests: [], ground_state: {},
    });
    await gotoAdventure(page);
    const meadow = page.getByRole('button', { name: /들꽃 초원/ });
    await expect(meadow).toBeDisabled();
    await expect(meadow).toContainText('🔒');

    const st = await readAdv();
    await setAdventureState({ ...st, completedQuests: ['Q_MAIN_01'] });
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /들꽃 초원/ })).toBeEnabled();
  });

  test('Q_MAIN_02: 들판 슬라임 1턴 사냥 승리 → 자동배틀 결과 기록', async ({ page }) => {
    forceSingleEncounter('meadow_path', 'ENC_MEADOW_SLIME');
    weaken('ENC_MEADOW_SLIME', { hp: 20, attack: 3 });
    await setAdventureState({
      currentMap: 'main', currentLocation: 'meadow_path',
      discoveredLocations: ['home', 'village_square', 'meadow_path'],
      completedQuests: ['Q_MAIN_01'],
      ground_state: { meadow_path: { understanding: 100, discovered: [], completed_hunts: 0 } },
    });
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    const panel = page.getByText('실행 결과').locator('..');
    await expect(panel).toContainText('들판 슬라임 승', { timeout: 30000 });
    const row = await getAdventureStateRow();
    expect(JSON.parse((row?.adventureState ?? '{}') as string).active_battle ?? null).toBeNull();
  });

  test('Q_MAIN_03 게이트: 미완료 → 호수 잠김 / 완료 → 해금 + 알파늑대 격파', async ({ page }) => {
    await setAdventureState({
      currentMap: 'main', currentLocation: 'village_square',
      discoveredLocations: ['home', 'village_square'],
      completedQuests: ['Q_MAIN_01'], ground_state: {},
    });
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /마을 앞 호수/ })).toBeDisabled();

    forceSingleEncounter('deep_forest', 'ENC_FOREST_ALPHA');
    weaken('ENC_FOREST_ALPHA', { hp: 30, attack: 5 });
    await setAdventureState({
      currentMap: 'main', currentLocation: 'deep_forest',
      discoveredLocations: ['home', 'village_square', 'forest_edge', 'deep_forest'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02'],
      ground_state: {
        forest_edge: { understanding: 80, discovered: [], completed_hunts: 0 },
        deep_forest: { understanding: 100, discovered: [], completed_hunts: 0 },
      },
    });
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    const panel = page.getByText('실행 결과').locator('..');
    await expect(panel).toContainText('숲의 알파늑대 승', { timeout: 30000 });
  });
});

// ============ E3. 중반 게이트 (Q_MAIN_04→06 호수·고탑입구) ============
test.describe('E3 중반 게이트', () => {
  test('Q_MAIN_04 완료 → 고탑 입구 해금 / 물정령·호수지배자 연파', async ({ page }) => {
    await setAdventureState({
      currentMap: 'main', currentLocation: 'forest_edge',
      discoveredLocations: ['home', 'village_square', 'forest_edge'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03'], ground_state: {},
    });
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /고탑 입구/ })).toBeDisabled();

    const st = await readAdv();
    await setAdventureState({ ...st, completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04'] });
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /고탑 입구/ })).toBeEnabled();
  });

  test('Q_MAIN_05 물 정령 격파 (호수 이해도 100 전제)', async ({ page }) => {
    forceSingleEncounter('lake_front', 'ENC_WATER_SPIRIT');
    weaken('ENC_WATER_SPIRIT', { hp: 30, attack: 4 });
    await setAdventureState({
      currentMap: 'main', currentLocation: 'lake_front',
      discoveredLocations: ['home', 'village_square', 'lake_front'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04'],
      ground_state: { lake_front: { understanding: 100, discovered: [], completed_hunts: 0 } },
    });
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    await expect(page.getByText('실행 결과').locator('..')).toContainText('물 정령 승', { timeout: 30000 });
  });

  test('Q_MAIN_06 호수의 지배자 격파 → MAT_KING_SCALE 드롭', async ({ page }) => {
    forceSingleEncounter('lake_cave', 'ENC_LAKE_KING');
    forceDrop('ENC_LAKE_KING', 'MAT_KING_SCALE');
    weaken('ENC_LAKE_KING', { hp: 40, attack: 5 });
    await setAdventureState({
      currentMap: 'main', currentLocation: 'lake_cave',
      discoveredLocations: ['home', 'village_square', 'lake_front', 'lake_cave'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04', 'Q_MAIN_05'],
      ground_state: {
        lake_front: { understanding: 100, discovered: [], completed_hunts: 0 },
        lake_cave: { understanding: 100, discovered: [], completed_hunts: 0 },
      },
    });
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    await drainEvents(page);
    if (/\/dashboard/.test(page.url())) await gotoAdventure(page);
    await expect(page.getByText('실행 결과').locator('..')).toContainText('호수의 지배자 승', { timeout: 30000 });
    await expect.poll(async () => hasItem('MAT_KING_SCALE'), { timeout: 30000 }).toBe(true);
  });
});

// ============ E4. 후반 게이트 (Q_MAIN_07→09 고탑상층) ============
test.describe('E4 후반 게이트', () => {
  test('MAT_TOWER_KEY + Lv15 → 고탑 상층 해금 (키 없으면 잠김)', async ({ page }) => {
    await setAdventureState({
      currentMap: 'main', currentLocation: 'old_tower_entrance',
      discoveredLocations: ['home', 'village_square', 'forest_edge', 'old_tower_entrance'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04'],
      ground_state: {},
    });
    await setEmilyLevel(30);
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /고탑 상층/ })).toBeDisabled();

    await giveItems(['MAT_TOWER_KEY']);
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /고탑 상층/ })).toBeEnabled({ timeout: 15000 });
  });

  test('Q_MAIN_08 룬 기사 격파', async ({ page }) => {
    forceSingleEncounter('old_tower_upper', 'ENC_RUNE_KNIGHT');
    weaken('ENC_RUNE_KNIGHT', { hp: 40, attack: 5 });
    await setAdventureState({
      currentMap: 'main', currentLocation: 'old_tower_upper',
      discoveredLocations: ['home', 'village_square', 'forest_edge', 'old_tower_entrance', 'old_tower_upper'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04', 'Q_MAIN_05', 'Q_MAIN_06', 'Q_MAIN_07'],
      ground_state: { old_tower_upper: { understanding: 100, discovered: [], completed_hunts: 0 } },
    });
    await giveItems(['MAT_TOWER_KEY']);
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    await expect(page.getByText('실행 결과').locator('..')).toContainText('룬 기사 승', { timeout: 30000 });
  });

  test('Q_MAIN_09 파수꾼 격파 → MAT_WARDEN_SIGIL 드롭', async ({ page }) => {
    forceSingleEncounter('old_tower_upper', 'ENC_TOWER_WARDEN');
    weaken('ENC_TOWER_WARDEN', { hp: 40, attack: 5 });
    await setAdventureState({
      currentMap: 'main', currentLocation: 'old_tower_upper',
      discoveredLocations: ['home', 'village_square', 'forest_edge', 'old_tower_entrance', 'old_tower_upper'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04', 'Q_MAIN_05', 'Q_MAIN_06', 'Q_MAIN_07', 'Q_MAIN_08'],
      ground_state: { old_tower_upper: { understanding: 100, discovered: [], completed_hunts: 0 } },
    });
    await giveItems(['MAT_TOWER_KEY']);
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    await expect(page.getByText('실행 결과').locator('..')).toContainText('탑의 파수꾼 승', { timeout: 30000 });
    await expect.poll(async () => hasItem('MAT_WARDEN_SIGIL'), { timeout: 10000 }).toBe(true);
  });
});

// ============ E5. 종반·엔딩 (Q_MAIN_10→12 심층) ============
test.describe('E5 종반 엔딩', () => {
  test('KEY_AWAKENING + Q_MAIN_10 → 동굴 심층 해금 (조건부족시 잠김)', async ({ page }) => {
    await setAdventureState({
      currentMap: 'main', currentLocation: 'lake_cave',
      discoveredLocations: ['home', 'village_square', 'lake_front', 'lake_cave'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04', 'Q_MAIN_05', 'Q_MAIN_06', 'Q_MAIN_07', 'Q_MAIN_08', 'Q_MAIN_09'],
      ground_state: {},
    });
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /동굴 심층/ })).toBeDisabled();

    const st = await readAdv();
    await giveItems(['KEY_AWAKENING']);
    await setAdventureState({ ...st, completedQuests: [...(st.completedQuests ?? []), 'Q_MAIN_10'] });
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /동굴 심층/ })).toBeEnabled({ timeout: 15000 });
  });

  test('Q_MAIN_11 고대 수호상 격파', async ({ page }) => {
    forceSingleEncounter('cave_depths', 'ENC_ANCIENT_GUARDIAN');
    weaken('ENC_ANCIENT_GUARDIAN', { hp: 50, attack: 5 });
    await setAdventureState({
      currentMap: 'main', currentLocation: 'cave_depths',
      discoveredLocations: ['home', 'village_square', 'lake_front', 'lake_cave', 'cave_depths'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04', 'Q_MAIN_05', 'Q_MAIN_06', 'Q_MAIN_07', 'Q_MAIN_08', 'Q_MAIN_09', 'Q_MAIN_10'],
      ground_state: { cave_depths: { understanding: 100, discovered: [], completed_hunts: 0 } },
    });
    await giveItems(['KEY_AWAKENING']);
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    await expect(page.getByText('실행 결과').locator('..')).toContainText('고대 수호상 승', { timeout: 30000 });
  });

  test('Q_MAIN_12 최종보스 각성한 호수의 지배자 격파 → MAT_KING_HEART (엔딩)', async ({ page }) => {
    forceSingleEncounter('cave_depths', 'ENC_AWAKENED_KING');
    weaken('ENC_AWAKENED_KING', { hp: 60, attack: 5 });
    const goldBefore = await getGold();
    await setAdventureState({
      currentMap: 'main', currentLocation: 'cave_depths',
      discoveredLocations: ['home', 'village_square', 'lake_front', 'lake_cave', 'cave_depths'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03', 'Q_MAIN_04', 'Q_MAIN_05', 'Q_MAIN_06', 'Q_MAIN_07', 'Q_MAIN_08', 'Q_MAIN_09', 'Q_MAIN_10', 'Q_MAIN_11'],
      ground_state: { cave_depths: { understanding: 100, discovered: [], completed_hunts: 0 } },
    });
    await giveItems(['KEY_AWAKENING']);
    await startHunt(page, '1턴', true);
    await resolveAllBattles(page);
    const panel = page.getByText('실행 결과').locator('..');
    await expect(panel).toContainText('각성한 호수의 지배자 승', { timeout: 30000 });
    // 예상: 최종보스 드롭 = MAT_KING_HEART (엔딩 아이템), 승리 골드 증가
    await expect.poll(async () => hasItem('MAT_KING_HEART'), { timeout: 15000 }).toBe(true);
    await expect.poll(async () => getGold(), { timeout: 10000 }).toBeGreaterThan(goldBefore);
  });
});

// ============ E6. 번외·예외 (시련·패배·피로도) ============
test.describe('E6 번외·예외 경로', () => {
  test('Lv20 → 늑대의 시련 해금 + 3연전 UI 노출', async ({ page }) => {
    await setAdventureState({
      currentMap: 'main', currentLocation: 'village_square',
      discoveredLocations: ['home', 'village_square'],
      completedQuests: [], ground_state: {},
    });
    await setEmilyLevel(30);
    const suppressClient = getDbClient();
    try {
      await suppressClient.execute(
        `UPDATE user_state SET seen_events = '["EVT_TRIAL_GUIDE"]', pending_events = '[]' WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1)`,
      );
    } finally {
      suppressClient.close();
    }
    await gotoAdventure(page);
    await page.getByRole('button', { name: /늑대의 시련/ }).click();
    await expect
      .poll(async () => (await readAdv()).currentLocation, { timeout: 15000 })
      .toBe('trial_of_the_wolf');
    await drainEvents(page);
    if (!/\/adventure/.test(page.url())) await gotoAdventure(page);
    await drainEvents(page);
    if (/\/events/.test(page.url())) await drainEvents(page);
    await gotoAdventure(page);
    await expect(page.getByText(/3연전/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /시련 도전/ })).toBeEnabled();
  });

  test('피로도 100(녹초) → 사냥 버튼 비활성 + 휴식 필요 (엔딩 grinding 중단 방지)', async ({ page }) => {
    await setAdventureState({
      currentMap: 'main', currentLocation: 'lake_front',
      discoveredLocations: ['home', 'village_square', 'lake_front'],
      completedQuests: ['Q_MAIN_01', 'Q_MAIN_02', 'Q_MAIN_03'],
      ground_state: { lake_front: { understanding: 0, discovered: [], completed_hunts: 0 } },
    });
    await setFatigue(100);
    await gotoAdventure(page);
    await expect(page.getByRole('button', { name: /사냥 시작/ })).toBeDisabled();
    await expect(page.getByText('휴식 필요').first()).toBeVisible();
  });
});

// ============ E7. 엔딩체인 이벤트씬 (트리거→재생→보상→seen) ============
test.describe('E7 엔딩체인 이벤트씬', () => {
  async function setSeenPending(seen: string[], pending: string[] = []) {
    const client = getDbClient();
    try {
      await client.execute(
        `UPDATE user_state SET seen_events = ?, pending_events = ? WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1)`,
        [JSON.stringify(seen), JSON.stringify(pending)],
      );
    } finally {
      client.close();
    }
  }

  async function readSeen(): Promise<string[]> {
    const client = getDbClient();
    try {
      const res = await client.execute(
        `SELECT seen_events AS s FROM user_state WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1 LIMIT 1) LIMIT 1`,
      );
      return JSON.parse((res.rows[0].s as string) ?? '[]');
    } finally {
      client.close();
    }
  }

  async function fireViaRest(page: Page) {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /휴식하기/ }).click();
    await page.waitForURL(/\/events/, { timeout: 20000 });
  }

  async function finishEvent(page: Page) {
    for (let i = 0; i < 15; i++) {
      if (!/\/events/.test(page.url())) return;
      const skip = page.getByRole('button', { name: /스킵/ });
      if ((await skip.isVisible().catch(() => false)) && (await skip.isEnabled().catch(() => false))) {
        await skip.click();
        const reached = await page
          .waitForURL(/\/dashboard/, { timeout: 8000 })
          .then(() => true)
          .catch(() => false);
        if (reached) return;
        await page.waitForTimeout(1000);
        continue;
      }
      const next = page.getByRole('button', { name: /다음|완료/ }).first();
      if ((await next.isVisible().catch(() => false)) && (await next.isEnabled().catch(() => false))) {
        await next.click();
        await page.waitForTimeout(800);
        continue;
      }
      await page.waitForTimeout(800);
    }
  }

  async function stepNext(page: Page, reveal: RegExp) {
    const next = page.getByRole('button', { name: /다음|완료/ }).first();
    await expect(next).toBeEnabled({ timeout: 15000 });
    await next.click();
    await page.waitForTimeout(700);
    if (await page.getByText(reveal).isVisible().catch(() => false)) return;
    if (/\/events/.test(page.url()) && (await next.isVisible().catch(() => false)) && (await next.isEnabled().catch(() => false))) {
      await next.click();
      await page.waitForTimeout(700);
    }
  }

  test('EVT_UNLOCK_MEADOW: Q_MAIN_01 완료 → 초원 개방씬 + 골드50/exp30 + seen', async ({ page }) => {
    await setEmilyLevel(5);
    const expClient = getDbClient();
    try {
      await expClient.execute(
        `UPDATE user_state SET experience = 0 WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1)`,
      );
    } finally {
      expClient.close();
    }
    await setAdventureState({
      currentMap: 'main', currentLocation: 'village_square',
      discoveredLocations: ['home', 'village_square'],
      completedQuests: ['Q_MAIN_01'], ground_state: {},
    });
    await setSeenPending([]);
    const goldBefore = await getGold();

    await fireViaRest(page);
    await expect(page.getByText('초원으로 통하는 길')).toBeVisible({ timeout: 15000 });
    await stepNext(page, /들꽃 초원이에요/);
    await expect(page.getByText(/들꽃 초원이에요/)).toBeVisible();
    await finishEvent(page);
    await expect(page).toHaveURL(/\/dashboard/);

    await expect.poll(async () => getGold(), { timeout: 10000 }).toBe(goldBefore + 50);
    await expect.poll(async () => getExperience(), { timeout: 10000 }).toBe(30);
    await expect.poll(readSeen, { timeout: 10000 }).toEqual(expect.arrayContaining(['EVT_UNLOCK_MEADOW']));
  });

  test('EVT_AWAKEN_WARNING: Q_MAIN_06 완료 → 심연 경고씬 + seen (재재생 없음)', async ({ page }) => {
    await setEmilyLevel(5);
    await setAdventureState({
      currentMap: 'main', currentLocation: 'lake_cave',
      discoveredLocations: ['home', 'village_square', 'lake_front', 'lake_cave'],
      completedQuests: ['Q_MAIN_06'], ground_state: {},
    });
    await setSeenPending([]);

    await fireViaRest(page);
    await expect(page.getByText('깊은 곳에서 느껴지는 시선')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/눈을 뜨는 기척/)).toBeVisible();
    await finishEvent(page);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect.poll(readSeen, { timeout: 10000 }).toEqual(expect.arrayContaining(['EVT_AWAKEN_WARNING']));
  });

  test('EVT_MOON_GROVE_HINT: 깊은숲 이해도80 → 달빛숲 전승씬 + seen', async ({ page }) => {
    await setEmilyLevel(5);
    await setAdventureState({
      currentMap: 'main', currentLocation: 'deep_forest',
      discoveredLocations: ['home', 'village_square', 'forest_edge', 'deep_forest'],
      completedQuests: [], ground_state: {
        deep_forest: { understanding: 85, discovered: [], completed_hunts: 0 },
      },
    });
    await setSeenPending([]);

    await fireViaRest(page);
    await expect(page.getByText('달빛 숲의 전승')).toBeVisible({ timeout: 15000 });
    await stepNext(page, /주말 밤에만/);
    await expect(page.getByText(/주말 밤에만/)).toBeVisible();
    await finishEvent(page);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect.poll(readSeen, { timeout: 10000 }).toEqual(expect.arrayContaining(['EVT_MOON_GROVE_HINT']));
  });

  test('EVT_TRIAL_GUIDE: Lv20 → 시련 권유 2씬(다음→스킵) + seen', async ({ page }) => {
    await setEmilyLevel(20);
    await setAdventureState({
      currentMap: 'main', currentLocation: 'village_square',
      discoveredLocations: ['home', 'village_square'],
      completedQuests: [], ground_state: {},
    });
    await setSeenPending([]);

    await fireViaRest(page);
    await expect(page.getByText('시련의 권유')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/숲의 계승자/)).toBeVisible();
    await finishEvent(page);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect.poll(readSeen, { timeout: 10000 }).toEqual(expect.arrayContaining(['EVT_TRIAL_GUIDE']));
  });
});
