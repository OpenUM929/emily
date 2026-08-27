import { test, expect, type Page } from '@playwright/test';
import { resetTurnState } from './helpers/turn-reset';
import {
  getActiveUserRow,
  getAutoSlot,
  getAutoUserRow,
  autoSlotHasData,
  setActiveSlot,
} from './helpers/db-state';

const REST = 'ACT_REST';

// dev 서버 첫 컴파일 시 내비게이션 경합(ERR_ABORTED) 대비 재시도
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

// 현재 탭(오전)에서 휴식을 실행 (프론티어 규칙 준수 — 스케줄 테스트와 동일 패턴)
const runRest = async (page: Page, period: 'am' | 'pm') => {
  const tab = page.locator(`[role="tab"]:has-text("${period === 'am' ? '오전' : '오후'}")`);
  await tab.click();
  const btn = page.getByTestId(`run-${REST}`);
  await expect(btn).toBeEnabled();
  await btn.click();
  await page.waitForTimeout(300);
};

test.describe('자동 저장 슬롯 (턴 자동 저장 + 수동 저장 불가)', () => {
  test.beforeEach(async () => {
    await setActiveSlot(1); // 활성 슬롯을 수동 슬롯으로 고정 (자동저장 불러오기 테스트 후 격리)
    await resetTurnState();
  });

  test('설정 저장/로드 탭에 자동 저장 카드가 표시되고 저장/삭제 버튼이 없다', async ({ page }) => {
    await gotoWithRetry(page, '/settings');
    await page.locator('[role="tab"]:has-text("저장/로드")').click();

    const card = page.getByTestId('settings-auto-slot');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-slot="badge"]', { hasText: '자동 저장' })).toBeVisible();
    await expect(card.getByText(/수동 저장이 불가능합니다/)).toBeVisible();
    // 불러오기만 가능, 저장/삭제 버튼 부재
    await expect(card.getByRole('button', { name: '불러오기' })).toBeVisible();
    await expect(card.getByRole('button', { name: '저장' })).toHaveCount(0);
    await expect(card.locator('button[aria-label*="삭제"]')).toHaveCount(0);
  });

  test('자동 저장 카드에는 수동 슬롯과 달리 저장/삭제 버튼이 없다 (수동 카드와 대조)', async ({ page }) => {
    await gotoWithRetry(page, '/settings');
    await page.locator('[role="tab"]:has-text("저장/로드")').click();

    const autoCard = page.getByTestId('settings-auto-slot');
    // 자동 카드: 저장/삭제 버튼 없음
    await expect(autoCard.getByRole('button', { name: '저장' })).toHaveCount(0);
    await expect(autoCard.locator('button[aria-label*="삭제"]')).toHaveCount(0);

    // 수동 카드(자동 카드 아님)는 저장/삭제 버튼이 존재
    const manualSave = page.locator('button:has-text("저장")').first();
    await expect(manualSave).toBeVisible();
  });

  test('활동 실행 시 자동 슬롯에 최신 스냅샷이 미러링된다 (턴 상태 동일)', async ({ page }) => {
    await page.goto('/schedule');
    await page.waitForLoadState('networkidle');

    // 실행 전: 자동 슬롯에 데이터가 존재 (최초 동기화)
    expect(await autoSlotHasData()).toBe(true);

    await runRest(page, 'am'); // 월 AM 실행 → autoSave() 트리거

    // 활성 슬롯과 자동 슬롯의 턴 상태(user_state)가 동일해야 한다
    const activeRow = await getActiveUserRow();
    const autoRow = await getAutoUserRow();
    expect(activeRow).not.toBeNull();
    expect(autoRow).not.toBeNull();
    expect(autoRow!.week_number).toBe(activeRow!.week_number);
    expect(autoRow!.weekly_plan).toEqual(activeRow!.weekly_plan);

    // 자동 슬롯 summary가 갱신되어 [자동저장 불러오기] 노출 조건을 충족한다
    const auto = await getAutoSlot();
    expect(auto).not.toBeNull();
    expect(auto!.summary).not.toBeNull();
  });
});
