import { test, expect } from '@playwright/test';
import { resetTurnState } from './helpers/turn-reset';
import {
  getAutoSlot,
  restoreAutoSlotSummary,
  setActiveSlot,
  setAutoSlotSummary,
} from './helpers/db-state';

test.describe('시작 화면 (상시 게이트 + 자동저장 불러오기)', () => {
  test.beforeEach(async () => {
    // 테스트 격리: 활성 슬롯을 수동 슬롯으로 고정하고 자동 슬롯 summary 복원
    await setActiveSlot(1);
    await restoreAutoSlotSummary();
    await resetTurnState();
  });

  test('활성 슬롯이 존재해도 "/"는 항상 시작 화면을 표시한다', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: '에밀리 프로젝트' })).toBeVisible();
    await expect(page.getByRole('button', { name: /새 게임 시작/ }).first()).toBeVisible();
    // 대시보드가 아닌 시작 화면이므로 저장 슬롯 카드가 보인다
    await expect(page.getByText('저장 슬롯')).toBeVisible();
  });

  test('자동 저장 데이터가 있으면 [자동저장 불러오기] 버튼이 표시된다', async ({ page }) => {
    const auto = await getAutoSlot();
    expect(auto).not.toBeNull();
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: /자동저장 불러오기/ })).toBeVisible();
  });

  test('자동 저장 데이터가 없으면 [자동저장 불러오기] 버튼이 표시되지 않는다', async ({ page }) => {
    await setAutoSlotSummary(null);
    try {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('button', { name: /자동저장 불러오기/ })).toHaveCount(0);
    } finally {
      await restoreAutoSlotSummary();
    }
  });

  test('[자동저장 불러오기] 클릭 시 자동 슬롯을 불러와 /dashboard로 이동한다', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /자동저장 불러오기/ }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    // 대시보드 렌더 확인
    await expect(page.getByText('최근 활동')).toBeVisible();
    // 자동 슬롯이 활성화되므로 테스트 후 수동 슬롯으로 복원 (다른 스펙 격리)
    await setActiveSlot(1);
  });

  test('시작 화면에 자동 저장 전용 카드가 자동 배지와 함께 표시된다', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const card = page.getByTestId('auto-save-slot');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-slot="badge"]', { hasText: '자동 저장' })).toBeVisible();
    await expect(card.getByText(/수동 저장이 불가능합니다/)).toBeVisible();
    await expect(card.getByRole('button', { name: '불러오기' })).toBeVisible();
    // 자동 카드에는 저장/삭제 버튼이 없어야 한다
    await expect(card.getByRole('button', { name: '저장' })).toHaveCount(0);
  });
});
