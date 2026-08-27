import { test, expect } from '@playwright/test';
import { resetTurnState } from './helpers/turn-reset';

test.describe('주간계획 슬롯 제거(X) 버튼', () => {
  test.beforeEach(async ({ page }) => {
    await resetTurnState();
    await page.goto('/schedule');
    await page.waitForLoadState('networkidle');
  });

  test('채워진 슬롯에 X 버튼이 표시된다', async ({ page }) => {
    // 활동을 주간 계획에 추가
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton.click();
    
    // 월요일 AM 슬롯에 X 버튼이 표시되는지 확인
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    const removeButton = mondayAmCell.locator('button[data-variant="ghost"]');
    await expect(removeButton).toBeVisible();
  });

  test('빈칸 슬롯에는 X 버튼이 표시되지 않는다', async ({ page }) => {
    // 월요일 AM 슬롯이 비어있는지 확인 (combobox가 있어야 함)
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    const combobox = mondayAmCell.locator('[role="combobox"]');
    await expect(combobox).toBeVisible();
    
    // X 버튼이 표시되지 않는지 확인
    const removeButton = mondayAmCell.locator('button[data-variant="ghost"]');
    await expect(removeButton).not.toBeVisible();
  });

  test('X 버튼 클릭 시 해당 슬롯이 초기화된다', async ({ page }) => {
    // 활동을 주간 계획에 추가
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton.click();
    
    // 월요일 AM 슬롯에 활동이 추가되었는지 확인
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    await expect(mondayAmCell).toContainText('청소');
    
    // X 버튼 클릭
    const removeButton = mondayAmCell.locator('button[data-variant="ghost"]');
    await removeButton.click();
    
    // 슬롯이 초기화되었는지 확인 (combobox가 다시 나타나야 함)
    const combobox = mondayAmCell.locator('[role="combobox"]');
    await expect(combobox).toBeVisible();
  });

  test('X 버튼 클릭 후 토스트 메시지가 표시된다', async ({ page }) => {
    // 활동을 주간 계획에 추가
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton.click();
    
    // X 버튼 클릭
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    const removeButton = mondayAmCell.locator('button[data-variant="ghost"]');
    await removeButton.click();
    
    // 토스트 메시지 확인
    await expect(page.locator('text=활동이 제거되었습니다')).toBeVisible();
  });

  test('기존 자동채우기 기능은 정상 동작한다', async ({ page }) => {
    // 주간계획 버튼이 여전히 동작하는지 확인
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await expect(weeklyButton).toBeVisible();
    await expect(weeklyButton).toBeEnabled();
    
    // 클릭 후 슬롯에 활동이 추가되는지 확인
    await weeklyButton.click();
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    // 빈칸 combobox가 없어야 함 (채워졌으므로)
    await expect(mondayAmCell.locator('[role="combobox"]')).not.toBeVisible();
  });
});
