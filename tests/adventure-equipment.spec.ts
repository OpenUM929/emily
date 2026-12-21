import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { setActiveSlot, setEmilyLevel } from './helpers/db-state';
import { resetTurnState } from './helpers/turn-reset';
import {
  setAdventureState,
  setFatigue,
  setGold,
  hasItem,
  clearItem,
  getGold,
  getEmilyStats,
  clearGroundJobs,
  getAdventureStateRow,
  giveItem,
} from './helpers/adventure-state';
import { equipSlotOf, getEquipment, resolveEquippedBonuses } from '../src/lib/game/equipment';

const METADATA_DIR = process.env.EMILY_METADATA_DIR
  ? path.resolve(process.env.EMILY_METADATA_DIR)
  : path.join(process.cwd(), 'data', 'metadata');
const FILES = ['adventure_metadata.json', 'monster_metadata.json'];

let originals = new Map<string, string>();

function backupMetadata() {
  originals = new Map();
  for (const f of FILES) {
    originals.set(f, fs.readFileSync(path.join(METADATA_DIR, f), 'utf-8'));
  }
}

function restoreMetadata() {
  for (const [f, content] of originals) {
    fs.writeFileSync(path.join(METADATA_DIR, f), content, 'utf-8');
  }
  originals.clear();
}

function patchJson(file: string, fn: (doc: any) => void) {
  const full = path.join(METADATA_DIR, file);
  const doc = JSON.parse(fs.readFileSync(full, 'utf-8'));
  fn(doc);
  fs.writeFileSync(full, JSON.stringify(doc, null, 2), 'utf-8');
}

function patchForestInstantEncounter() {
  patchJson('adventure_metadata.json', (doc) => {
    for (const map of doc.maps) {
      const loc = map.locations.find((l: any) => l.id === 'forest_edge');
      if (loc?.ground) {
        loc.ground.actions.hunt.encounter_rate = 1;
        loc.ground.progress = {
          base_seconds_per_turn: 0.05,
          stat_weights: {},
          level_weight: 0,
          skill_ids: [],
          skill_bonus: 0,
        };
      }
      map.ground_settings.battle_settings = {
        level_gap_factor: 0,
        affinity_div: 1_000_000_000,
        damp: 1,
        rate_cap_max: 1,
      };
    }
  });
}

function patchWolf(over: { hp?: number; attack?: number }) {
  patchJson('monster_metadata.json', (doc) => {
    const wolf = doc.monsters.find((m: any) => m.id === 'ENC_FOREST_WOLF');
    if (wolf?.stats) Object.assign(wolf.stats, over);
  });
}

async function gotoPage(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle');
}

async function readAdvState(): Promise<any> {
  const row = await getAdventureStateRow();
  return JSON.parse((row?.adventureState ?? '{}') as string);
}

async function setForestState() {
  await setAdventureState({
    currentMap: 'main',
    currentLocation: 'forest_edge',
    discoveredLocations: ['home', 'village_square', 'forest_edge'],
    skills: { SK_POWER_STRIKE: 1, SK_MAGIC_ARROW: 1, SK_SELF_HEAL: 1 },
    ground_state: {
      forest_edge: { understanding: 10, discovered: ['BES_HERB', 'BES_WOLF'], completed_hunts: 0 },
    },
  });
  await setFatigue(0);
}

async function startHuntManual(page: Page) {
  await gotoPage(page, '/adventure');
  const autoBox = page.getByRole('checkbox', { name: '자동 배틀' });
  if (await autoBox.isChecked()) await autoBox.setChecked(false);
  const turnsBox = page.getByRole('combobox').filter({ hasText: /턴|지칠 때까지|이해도 100까지/ }).first();
  await turnsBox.click();
  await page.getByRole('option', { name: '3턴' }).click();
  await page.getByRole('button', { name: '사냥 시작' }).click();
}

function shopRow(page: Page, name: string) {
  return page.locator('div.rounded-lg', { hasText: name });
}

function invRow(page: Page, name: string) {
  return page.locator('li', { hasText: name });
}

async function equipUiRow(page: Page, name: string, key: 'weapon' | 'armor', id: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if ((await readAdvState()).equipment?.[key] === id) return;
    await invRow(page, name)
      .getByRole('button', { name: '장착', exact: true })
      .click({ timeout: 15000 });
    try {
      await expect.poll(async () => (await readAdvState()).equipment?.[key], { timeout: 20000 }).toBe(id);
      return;
    } catch {
      await gotoPage(page, '/inventory');
    }
  }
  throw new Error('장착 실패: ' + id);
}

async function dismissEventOverlay(page: Page) {
  for (let i = 0; i < 6; i++) {
    const skip = page.getByRole('button', { name: '스킵' });
    if (await skip.isVisible().catch(() => false)) {
      await skip.click();
      await page.waitForTimeout(500);
      continue;
    }
    const next = page.getByRole('button', { name: '다음' });
    if (await next.isVisible().catch(() => false)) {
      await next.click();
      await page.waitForTimeout(500);
      continue;
    }
    break;
  }
}

async function unequipUiRow(page: Page, name: string, key: 'weapon' | 'armor') {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!(await readAdvState()).equipment?.[key]) return;
    await invRow(page, name)
      .getByRole('button', { name: '장착 해제' })
      .click({ timeout: 15000 });
    try {
      await expect.poll(async () => (await readAdvState()).equipment?.[key] ?? 'empty', { timeout: 20000 }).toBe('empty');
      return;
    } catch {
      await gotoPage(page, '/inventory');
    }
  }
  throw new Error('해제 실패: ' + key);
}

async function readBattleEmily(): Promise<{ attack: number; defense: number }> {
  const adv = await readAdvState();
  const em = adv.active_battle?.emily;
  if (!em) throw new Error('active_battle 없음');
  return { attack: em.attack, defense: em.defense };
}

async function fleeLoop(page: Page, maxRounds = 120): Promise<void> {
  for (let i = 0; i < maxRounds; i++) {
    if (await page.getByText('실행 결과').isVisible().catch(() => false)) return;
    const fled = await page.getByText('무사히 도망쳤다!').first().isVisible().catch(() => false);
    if (fled) {
      // 계속 버튼은 카운트다운 리렌더로 안정성 대기가 끝나지 않을 수 있어 대기 상한을 둔다.
      // 실패해도 루프가 재시도하고, 카운트다운 자동계속이 대신 넘길 수도 있다.
      try {
        const handle = await page.getByRole('button', { name: '계속' }).elementHandle({ timeout: 5000 });
        await handle?.evaluate((el) => (el as HTMLElement).click());
      } catch {
        /* 다음 폴링에서 재시도 */
      }
      await page.waitForTimeout(400);
      continue;
    }
    const flee = page.getByRole('button', { name: /^도망/ });
    if (!(await flee.isVisible().catch(() => false))) continue;
    if (!(await flee.isEnabled().catch(() => false))) {
      await page.waitForTimeout(250);
      continue;
    }
    await flee.click();
    await page.waitForTimeout(450);
  }
}

test.describe('equipment unit', () => {
  test('equipSlotOf: 무기/방어구/불가 판정', () => {
    expect(equipSlotOf('WPN_TRAVELER_SWORD')).toBe('weapon');
    expect(equipSlotOf('WPN_KNIGHT_SWORD')).toBe('weapon');
    expect(equipSlotOf('WOLF_TRIAL_BLADE')).toBe('weapon');
    expect(equipSlotOf('ARM_TRAVELER_COAT')).toBe('armor');
    expect(equipSlotOf('ARM_IRON_PLATE')).toBe('armor');
    expect(equipSlotOf('ARM_MYSTIC_ROBE')).toBe('armor');
    expect(equipSlotOf('CON_HERB_TEA')).toBeNull();
    expect(equipSlotOf('NO_SUCH_ITEM')).toBeNull();
  });

  test('getEquipment: 미장착 기본값', () => {
    expect(getEquipment({})).toEqual({ weapon: undefined, armor: undefined });
    expect(getEquipment({ equipment: { weapon: 'WPN_TRAVELER_SWORD' } })).toEqual({
      weapon: 'WPN_TRAVELER_SWORD',
      armor: undefined,
    });
  });

  test('resolveEquippedBonuses: 무기+방어구 합산, 미확인 id 무시', () => {
    expect(resolveEquippedBonuses({})).toEqual({ attack: 0, defense: 0, speed: 0, ether: 0, mp: 0 });
    const both = resolveEquippedBonuses({ weapon: 'WPN_TRAVELER_SWORD', armor: 'ARM_IRON_PLATE' });
    expect(both.attack).toBe(5);
    expect(both.defense).toBe(10);
    const trial = resolveEquippedBonuses({ weapon: 'WOLF_TRIAL_BLADE' });
    expect(trial.attack).toBe(20);
    expect(trial.speed).toBe(3);
    const robe = resolveEquippedBonuses({ armor: 'ARM_MYSTIC_ROBE' });
    expect(robe.defense).toBe(8);
    expect(robe.ether).toBe(10);
    const unknown = resolveEquippedBonuses({ weapon: 'NO_SUCH_ITEM' });
    expect(unknown.attack).toBe(0);
  });
});

test.describe('equipment e2e', () => {
  test.beforeEach(async () => {
    await setActiveSlot(1);
    await resetTurnState();
    await clearGroundJobs();
    await setEmilyLevel(5);
    await clearItem('WPN_TRAVELER_SWORD');
    await clearItem('ARM_TRAVELER_COAT');
    backupMetadata();
  });

  test.afterEach(async () => {
    restoreMetadata();
  });

  test('잡화점에서 여행자의 검을 구매한다', async ({ page }) => {
    await setGold(2000);
    await setAdventureState({
      currentMap: 'main',
      currentLocation: 'home',
      discoveredLocations: ['home', 'village_square', 'village_general_shop'],
      skills: { SK_POWER_STRIKE: 1, SK_MAGIC_ARROW: 1, SK_SELF_HEAL: 1 },
      ground_state: {},
    });
    await gotoPage(page, '/adventure');

    await page.getByRole('button', { name: '마을 광장' }).click();
    await expect.poll(async () => (await readAdvState()).currentLocation, { timeout: 10000 }).toBe('village_square');
    await page.getByRole('button', { name: '마을 잡화점' }).click();
    await expect
      .poll(async () => (await readAdvState()).currentLocation, { timeout: 10000 })
      .toBe('village_general_shop');

    await expect(page.getByText('여행자의 검').first()).toBeVisible();
    await shopRow(page, '여행자의 검').getByRole('button', { name: '구매', exact: true }).click();

    await expect.poll(async () => hasItem('WPN_TRAVELER_SWORD')).toBe(true);
    expect(await getGold()).toBe(1800);
    await dismissEventOverlay(page);
  });

  test('장착하면 전투 공격력/방어력이 오르고 해제하면 원복된다', async ({ page }) => {
    test.setTimeout(240000);
    patchForestInstantEncounter();
    patchWolf({ hp: 500, attack: 1 });
    await setForestState();

    // 1) 지급 + 인벤토리에서 장착 (검 공격+5, 외투 방어+4)
    await giveItem('WPN_TRAVELER_SWORD', 'equipment', '여행자의 검');
    await giveItem('ARM_TRAVELER_COAT', 'equipment', '여행자 외투');
    await gotoPage(page, '/inventory');
    await dismissEventOverlay(page);
    // DB와 렌더 사이를 다른 writer가 비울 수 있어 (이벤트 seen 기록 등) 확보될 때까지 재시도한다
    let badges = 0;
    for (let attempt = 0; attempt < 3 && badges !== 2; attempt++) {
      await equipUiRow(page, '여행자의 검', 'weapon', 'WPN_TRAVELER_SWORD');
      await equipUiRow(page, '여행자 외투', 'armor', 'ARM_TRAVELER_COAT');
      await gotoPage(page, '/inventory');
      badges = await page.getByText('장착 중').count();
    }
    expect(badges).toBe(2);

    // 2) 단일 활동 전투에서 장착 보너스 검증 (공식: 공격=10+Lv×3+힘÷2, 방어=5+지혜÷5+Lv)
    await startHuntManual(page);
    await expect(page.locator('.dq-window.font-mono')).toContainText('나타났다!', { timeout: 15000 });
    const geared = await readBattleEmily();
    const st = await getEmilyStats();
    expect(geared.attack).toBe(10 + st.level * 3 + Math.floor(st.strength / 2) + 5);
    expect(geared.defense).toBe(5 + Math.floor(st.wisdom / 5) + st.level + 4);
    await fleeLoop(page);
    await expect(page.getByText('실행 결과')).toBeVisible({ timeout: 30000 });

    // 3) 해제하면 장비 상태가 비워진다
    await gotoPage(page, '/inventory');
    let left = -1;
    for (let attempt = 0; attempt < 3 && left !== 0; attempt++) {
      await unequipUiRow(page, '여행자의 검', 'weapon');
      await unequipUiRow(page, '여행자 외투', 'armor');
      await gotoPage(page, '/inventory');
      left = await page.getByText('장착 중').count();
    }
    expect(left).toBe(0);
  });
});
