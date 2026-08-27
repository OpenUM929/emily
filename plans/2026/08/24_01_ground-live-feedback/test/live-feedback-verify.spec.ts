import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { setActiveSlot } from './helpers/db-state';
import { resetTurnState } from './helpers/turn-reset';
import {
  getAdventureStateRow,
  resetAdventureState,
  setAdventureState,
  setFatigue,
  clearGroundJobs,
} from './helpers/adventure-state';

const METADATA_DIR = process.env.EMILY_METADATA_DIR
  ? path.resolve(process.env.EMILY_METADATA_DIR)
  : path.join(process.cwd(), 'data', 'metadata');
const FILE = 'adventure_metadata.json';

let original = '';

function patchJson(fn: (doc: {
  maps: Array<{ locations: Array<{ id: string; ground?: { progress?: unknown } }> }>;
}) => void) {
  const full = path.join(METADATA_DIR, FILE);
  const doc = JSON.parse(fs.readFileSync(full, 'utf-8'));
  fn(doc);
  fs.writeFileSync(full, JSON.stringify(doc, null, 2), 'utf-8');
}

function setProgress(locationId: string, baseSeconds: number) {
  patchJson((doc) => {
    for (const map of doc.maps) {
      const loc = map.locations.find((l: { id: string }) => l.id === locationId);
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

test.beforeAll(async () => {
  original = fs.readFileSync(path.join(METADATA_DIR, FILE), 'utf-8');
});

test.afterAll(async () => {
  fs.writeFileSync(path.join(METADATA_DIR, FILE), original, 'utf-8');
});

test.beforeEach(async () => {
  await setActiveSlot(1);
  await resetTurnState();
  await resetAdventureState();
  await clearGroundJobs();
});

test.describe('사냥터 실시간 피드백 검증', () => {
  test('실행 중 로그 패널·아이템 Badge·획득 토스트가 실시간 노출된다', async ({ page }) => {
    setProgress('lake_front', 1); // 1초/턴 × 8턴 ≈ 8초 → 관측 여유
    await setAdventureState({
      currentLocation: 'lake_front',
      discoveredLocations: ['home', 'village_square', 'lake_front'],
      ground_state: {
        lake_front: { understanding: 0, discovered: ['BES_FISH'], completed_hunts: 0 },
      },
    });
    await setFatigue(100);
    await page.goto('/adventure', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');

    await page.getByRole('combobox').filter({ hasText: /턴|피로도 소진까지/ }).click();
    await page.getByRole('option', { name: '8턴' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '채집' }).click();

    // 원자질문 1.2: 실행 중 실시간 로그 패널에 턴별 로그 줄이 렌더링된다
    await expect(page.getByText(/1턴:/).first()).toBeVisible({ timeout: 10000 });

    // 원자질문 1.3: 획득 아이템이 Badge(N×M 형태)로 실시간 표시된다
    await expect(
      page.locator('[data-slot="badge"]').filter({ hasText: /×\d+/ }).first()
    ).toBeVisible({ timeout: 10000 });

    // 원자질문 1.4: 폴링으로 신규 확정분 도착 시 획득 토스트가 뜬다 (첫 턴은 기준선 제외, 2턴째부터)
    await expect(
      page.locator('[data-sonner-toast]').filter({ hasText: /획득/ }).first()
    ).toBeVisible({ timeout: 15000 });

    // 원자질문 1.8: 완료 시 기존 최종 결과 박스가 그대로 동작한다
    await expect(page.getByText(/8턴 실행/).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('실행 결과')).toBeVisible();
  });
});
