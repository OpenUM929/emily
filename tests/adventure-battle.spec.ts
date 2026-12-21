import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { setActiveSlot, setEmilyLevel } from './helpers/db-state';
import { resetTurnState } from './helpers/turn-reset';
import {
  setAdventureState,
  setFatigue,
  clearGroundJobs,
  getAdventureStateRow,
} from './helpers/adventure-state';
import { getDbClient } from './helpers/db-state';
import {
  computeEncounterPlan,
  deriveEmilyCombat,
  statMod,
  startBattle,
  resolvePlayerCommand,
} from '../src/lib/game/battle';
import { DEFAULT_BATTLE_TUNING } from '../src/lib/game/adventure-defs';

// ---------- 유닛: D&D 모디파이어 / MP / 조우 계획 / 전투 엔진 ----------

test.describe('battle engine unit', () => {
  test('statMod은 D&D −5~+5 밴드로 변환한다', () => {
    expect(statMod(0)).toBe(-5);
    expect(statMod(45)).toBe(-1);
    expect(statMod(50)).toBe(0);
    expect(statMod(72)).toBe(2);
    expect(statMod(100)).toBe(5);
  });

  test('maxMp = clamp(12 + int×3 + wis×3, 5, 80)', () => {
    const c = deriveEmilyCombat(
      { energy: 50, affection: 50, knowledge: 45, wisdom: 72, strength: 20, ether_sensitivity: 65, self_control: 50 },
      1
    );
    expect(c.maxMp).toBe(15); // 12 + (-1)*3 + 2*3
    const maxed = deriveEmilyCombat(
      { energy: 50, affection: 50, knowledge: 100, wisdom: 100, strength: 20, ether_sensitivity: 65, self_control: 50 },
      1
    );
    expect(maxed.maxMp).toBe(42); // 12 + 5*3 + 5*3
  });

  test('조우 계획: 스텔스 보유 시 가중치가 감소하고 pct 합은 pTotal', () => {
    const mk = (level: number) => ({
      id: 'M', name: 'M', tier: 'D', level,
      stats: { hp: 10, attack: 5, defense: 0, magic: 0, speed: 5 },
      rewards: { exp_min: 1, exp_max: 1, gold_min: 1, gold_max: 1 },
      spawn_weight: 40, attribute: 'beast' as const,
    });
    const base = {
      candidates: [mk(3), mk(8)],
      danger: 1,
      rate: 0.4,
      emilyLevel: 5,
      stats: { strength: 50, ether_sensitivity: 50 },
      ownedSkills: {},
      getSkill: () => undefined,
      tuning: DEFAULT_BATTLE_TUNING,
    };
    const plain = computeEncounterPlan(base)!;
    const stealth = computeEncounterPlan({
      ...base,
      ownedSkills: { SK_STEALTH: 1 },
      getSkill: (id) =>
        id === 'SK_STEALTH'
          ? ({ skill_id: id, encounter_mult: [0.85] } as never)
          : undefined,
    })!;
    expect(stealth.pTotal).toBeLessThan(plain.pTotal);
    const sumPct = plain.entries.reduce((s, e) => s + e.pct, 0);
    expect(sumPct).toBeCloseTo(plain.pTotal, 5);
  });

  test('SPD 우위 시 연속 행동 플래그가 설정되고 적 반격 없이 턴이 유지된다', () => {
    const emily = deriveEmilyCombat(
      { energy: 90, affection: 50, knowledge: 45, wisdom: 72, strength: 60, ether_sensitivity: 65, self_control: 90 },
      5
    );
    let s = startBattle({
      monster: {
        id: 'SLOW', name: '느린몬', tier: 'D', level: 1,
        stats: { hp: 500, attack: 1, defense: 0, magic: 0, speed: 1 },
        rewards: { exp_min: 1, exp_max: 1, gold_min: 1, gold_max: 1 },
      },
      locationId: 'x',
      action: 'hunt',
      emilyCombat: emily,
    });
    expect(s.turn).toBe('emily');
    s = resolvePlayerCommand(s, { type: 'attack' }, emptyCtx());
    expect(s.turn).toBe('emily'); // 연속 행동 — 아직 적 반격 없음
    expect(s.emilyDoubleUsed).toBe(true);
    expect(s.logs.some((l) => l.includes('연속으로 행동'))).toBe(true);
    s = resolvePlayerCommand(s, { type: 'attack' }, emptyCtx());
    expect(s.turn).toBe('emily'); // 라운드 종료 후 다시 에밀리
    expect(s.round).toBe(2);
    expect(s.enemy.hp).toBeLessThan(500);
    expect(s.finished || s.emily.hp > 0).toBe(true);
  });

  test('MP 부족 스킬은 턴을 소모하지 않는다', () => {
    const emily = deriveEmilyCombat(
      { energy: 50, affection: 50, knowledge: 0, wisdom: 0, strength: 20, ether_sensitivity: 0, self_control: 50 },
      1
    );
    let s = startBattle({
      monster: {
        id: 'W', name: 'W', tier: 'D', level: 1,
        stats: { hp: 999, attack: 1, defense: 0, magic: 0, speed: 0 },
        rewards: { exp_min: 1, exp_max: 1, gold_min: 1, gold_max: 1 },
      },
      locationId: 'x',
      action: 'hunt',
      emilyCombat: emily,
    });
    const before = { mp: s.emily.mp, round: s.round };
    s = resolvePlayerCommand(s, { type: 'skill', skillId: 'SK_MAGIC_ARROW' }, ctxWithMagicArrow());
    expect(s.emily.mp).toBe(before.mp);
    expect(s.round).toBe(before.round);
    expect(s.logs.some((l) => l.includes('MP가 부족'))).toBe(true);
  });
});

function emptyCtx() {
  return {
    stats: { energy: 90, affection: 50, knowledge: 45, wisdom: 72, strength: 60, ether_sensitivity: 65, self_control: 90 },
    level: 5,
    rankOf: () => 1,
    getSkill: () => undefined,
    tuning: DEFAULT_BATTLE_TUNING,
    rng: () => 0.99,
  };
}

function ctxWithMagicArrow() {
  return {
    ...emptyCtx(),
    getSkill: (id: string) =>
      id === 'SK_MAGIC_ARROW'
        ? ({
            skill_id: id, name: '마력 화살', type: 'attack', target: 'enemy',
            max_level: 1, base_damage: [30], stat_scaling: { ether_sensitivity: 0.9 },
            level_scaling: 1, cost: { energy: 12 }, cooldown: 0,
          } as never)
        : undefined,
  };
}

// ---------- E2E ----------

const METADATA_DIR = process.env.EMILY_METADATA_DIR
  ? path.resolve(process.env.EMILY_METADATA_DIR)
  : path.join(process.cwd(), 'data', 'metadata');

interface AdventureFile {
  maps: Array<{
    id: string;
    locations: Array<{
      id: string;
      danger?: number;
      connections?: string[];
      ground?: {
        actions?: { hunt?: { encounter_rate?: number } };
        progress?: Record<string, unknown>;
      };
    }>;
    ground_settings?: {
      battle_settings?: Record<string, number>;
    } | undefined;
  }>;
}

interface MonsterFile {
  monsters: Array<{
    id: string;
    stats?: { hp?: number; attack?: number; defense?: number; speed?: number };
  }>;
}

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

/** forest_edge 사냥: 매턴 조우(pTotal=1 강제) + 초고속 페이싱 */
function patchForestInstantEncounter() {
  patchJson<AdventureFile>('adventure_metadata.json', (doc) => {
    for (const map of doc.maps) {
      const loc = map.locations.find((l) => l.id === 'forest_edge');
      if (loc?.ground) {
        loc.ground.actions!.hunt!.encounter_rate = 1;
        loc.ground.progress = {
          base_seconds_per_turn: 0.05,
          stat_weights: {},
          level_weight: 0,
          skill_ids: [],
          skill_bonus: 0,
        };
      }
      // 레벨차/친화도 보정을 중립화하고 상한을 1로 → P(조우) = 100% 보장
      map.ground_settings!.battle_settings = {
        level_gap_factor: 0,
        affinity_div: 1_000_000_000,
        damp: 1,
        rate_cap_max: 1,
      };
    }
  });
}

function patchWolf(over: { hp?: number; attack?: number }) {
  patchJson<MonsterFile>('monster_metadata.json', (doc) => {
    const wolf = doc.monsters.find((m) => m.id === 'ENC_FOREST_WOLF');
    if (wolf?.stats) Object.assign(wolf.stats, over);
  });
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

async function startHunt(page: Page, autoBattle: boolean, turns = '3') {
  await page.goto('/adventure', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle');
  const autoBox = page.getByRole('checkbox', { name: '자동 배틀' });
  if ((await autoBox.isChecked()) !== autoBattle) await autoBox.setChecked(autoBattle);
  const turnsBox = page.getByRole('combobox').filter({ hasText: /턴|지칠 때까지|이해도 100까지/ }).first();
  await turnsBox.click();
  await page.getByRole('option', { name: `${turns}턴` }).click();
  await page.getByRole('button', { name: '사냥 시작' }).click();
}

/**
 * 연쇄 조우(잔여 턴에서 즉시 재조우되는 정상 동작)를 모두 해결한다.
 * VICTORY → 계속 → (새 오버레이면 다시 전투) → 실행 결과 패널이 뜰 때까지 반복.
 */
async function resolveAllBattles(page: Page, maxRounds = 120): Promise<void> {
  for (let i = 0; i < maxRounds; i++) {
    if (await page.getByText('실행 결과').isVisible().catch(() => false)) return;
    const victory = page.getByText('VICTORY!');
    if (await victory.isVisible().catch(() => false)) {
      await expect(page.getByText('전투 마무리 중')).toBeVisible();
      // 계속 버튼은 카운트다운(초)으로 매초 리렌더되어 click()의 안정성 대기가 끝나지 않는다.
      // 네이티브 디스패치는 안정성 검사를 우회해 확정적으로 전달된다.
      await page.getByRole('button', { name: /계속/ }).dispatchEvent('click');
      await page.waitForTimeout(400);
      continue;
    }
    const attack = page.getByRole('button', { name: /^공격/ });
    if ((await attack.isVisible().catch(() => false)) && (await attack.isEnabled().catch(() => false))) {
      await attack.click();
      await page.waitForTimeout(450);
    }
    await page.waitForTimeout(250);
  }
}

test.beforeEach(async () => {
  await setActiveSlot(1);
  await resetTurnState();
  await clearGroundJobs();
  await setEmilyLevel(5);
  await setForestState();
});

test.afterEach(async () => {
  await restorePatched();
});

test('자동 배틀 ON — 오버레이 관전으로 자동 진행되고 결과에 기록된다', async ({ page }) => {
  patchForestInstantEncounter();
  await startHunt(page, true);

  // 조우 시 오버레이가 열리고(관전) 커맨드 대신 '자동 진행 중' 배지가 보인다
  const overlayLog = page.locator('.dq-window.font-mono');
  await expect(overlayLog).toContainText('나타났다!', { timeout: 15000 });
  await expect(page.getByText('자동 진행 중 — 관전')).toBeVisible();

  await resolveAllBattles(page);

  const resultPanel = page.getByText('실행 결과').locator('..');
  await expect(resultPanel).toContainText('숲 늑대 승', { timeout: 30000 });
});

test('수동 배틀 — 조우 시 잡 일시정지 → 공격 승리 → 잔여 턴 재개', async ({ page }) => {
  patchForestInstantEncounter();
  patchWolf({ hp: 12, attack: 5 }); // 흐름 검증용 약화: 2턴 중 연쇄 조우를 부하 상황에서도 90초 안에 해소
  await startHunt(page, false, '2');

  // 첫 턴 즉시 조우 → 오버레이
  const overlayLog = page.locator('.dq-window.font-mono');
  await expect(overlayLog).toContainText('나타났다!', { timeout: 15000 });
  await expect(page.getByText('일시정지').first()).toBeVisible();

  await resolveAllBattles(page);

  // 보상 로그 + 잔여 턴 자동 재개(초고속) → 활동 완료
  const resultPanel = page.getByText('실행 결과').locator('..');
  await expect(resultPanel).toContainText('숲 늑대 승', { timeout: 20000 });

  // DB 뒷검증: active_battle 정리 확인
  const row = await getAdventureStateRow();
  const adv = JSON.parse((row?.adventureState ?? '{}') as string);
  expect(adv.active_battle ?? null).toBeNull();
});

test('수동 배틀 중 새로고침하면 오버레이가 복원된다', async ({ page }) => {
  patchForestInstantEncounter();
  await startHunt(page, false);
  const overlayLog = page.locator('.dq-window.font-mono');
  await expect(overlayLog).toContainText('나타났다!', { timeout: 15000 });

  await page.reload({ waitUntil: 'domcontentloaded' });
  // networkidle은 1초 간격 잡 폴링 때문에 부하 시 도달하지 못한다. 오버레이 복원 자체를 직접 대기한다.
  await expect(page.getByRole('button', { name: /^공격/ })).toBeEnabled({ timeout: 30000 });
});

test('도망 성공 시 활동이 재개되어 완료된다', async ({ page }) => {
  patchForestInstantEncounter();
  patchWolf({ attack: 1 }); // 도망 실패 페널티 최소화
  await startHunt(page, false);

  const overlayLog = page.locator('.dq-window.font-mono');
  await expect(overlayLog).toContainText('나타났다!', { timeout: 15000 });

  for (let i = 0; i < 120; i++) {
    if (await page.getByText('실행 결과').isVisible().catch(() => false)) break;
    const fled = await page.getByText('무사히 도망쳤다!').first().isVisible().catch(() => false);
    if (fled) {
      // 카운트다운 리렌더로 click() 안정성 대기가 끝나지 않아 dispatchEvent로 확정 전달
      await page.getByRole('button', { name: '계속' }).dispatchEvent('click');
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

  const resultPanel = page.getByText('실행 결과').locator('..');
  await expect(resultPanel).toContainText('턴 실행', { timeout: 20000 });
  await expect(resultPanel).not.toContainText('전투 패배로 중단');
});

test('패배 시 battle_lost로 활동이 중단된다', async ({ page }) => {
  patchForestInstantEncounter();
  patchWolf({ hp: 9999, attack: 300 });
  await startHunt(page, false);

  const overlayLog = page.locator('.dq-window.font-mono');
  await expect(overlayLog).toContainText('나타났다!', { timeout: 15000 });
  // 에밀리 선공/연속행동 시 여러 번 교환 필요 — 전멸할 때까지 공격한다.
  // (응답 지연 시 버튼이 잠깐 disabled → 클릭 대기로 막히지 않게 enabled 가드 필수)
  const attackBtn = page.getByRole('button', { name: /^공격/ });
  for (let i = 0; i < 40; i++) {
    if (await page.getByText('에밀리는 쓰러졌다').isVisible().catch(() => false)) break;
    if (
      (await attackBtn.isVisible().catch(() => false)) &&
      (await attackBtn.isEnabled().catch(() => false))
    ) {
      await attackBtn.click();
      await page.waitForTimeout(600);
    } else {
      await page.waitForTimeout(300);
    }
  }
  await expect(overlayLog).toContainText('에밀리는 쓰러졌다', { timeout: 20000 });

  const resultPanel = page.getByText('실행 결과').locator('..');
  await expect(resultPanel).toContainText('전투 패배로 중단', { timeout: 20000 });

  const row = await getAdventureStateRow();
  const adv = JSON.parse((row?.adventureState ?? '{}') as string);
  expect(adv.active_battle ?? null).toBeNull();
});

test('스킬 포인트로 미보유 스킬을 해금할 수 있다', async ({ page }) => {
  const client = getDbClient();
  try {
    await client.execute(
      `UPDATE emily_state SET skill_points = 1 WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1)`
    );
  } finally {
    client.close();
  }

  patchForestInstantEncounter();
  await startHunt(page, false);
  const overlayLog = page.locator('.dq-window.font-mono');
  await expect(overlayLog).toContainText('나타났다!', { timeout: 15000 });

  await expect(page.getByText('SP 1')).toBeVisible();
  await page.getByRole('button', { name: /방어 태세 해금/ }).click();
  await expect(page.getByText('SP 0')).toBeVisible({ timeout: 10000 });
});
