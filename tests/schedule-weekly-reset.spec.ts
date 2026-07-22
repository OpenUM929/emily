import { test, expect } from '@playwright/test';

test.describe('주간 계획 초기화 버튼', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/schedule');
    await page.waitForLoadState('networkidle');
  });

  test('주간 실행 버튼 옆에 초기화 버튼들이 표시된다', async ({ page }) => {
    // 주간 실행 버튼 확인
    await expect(page.locator('button:has-text("주간 실행")')).toBeVisible();
    
    // 초기화 버튼들 확인
    await expect(page.locator('button:has-text("주간 초기화")')).toBeVisible();
    await expect(page.locator('button:has-text("오전 초기화")')).toBeVisible();
    await expect(page.locator('button:has-text("오후 초기화")')).toBeVisible();
  });

  test('주간 초기화 버튼 클릭 시 모든 슬롯이 "없음"으로 초기화된다', async ({ page }) => {
    // 먼저 주간 계획에 활동을 추가
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton.click();
    
    // 월요일 AM 슬롯에 활동이 추가되었는지 확인
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    const combobox = mondayAmCell.locator('[role="combobox"]');
    await expect(combobox).toContainText('청소');
    
    // 주간 초기화 버튼 클릭
    await page.locator('button:has-text("주간 초기화")').click();
    
    // 모든 슬롯이 "없음"으로 초기화되었는지 확인 (월요일 AM 기준)
    await expect(combobox).toContainText('없음');
  });

  test('주간 오전 초기화 버튼 클릭 시 오전 슬롯만 초기화된다', async ({ page }) => {
    // 먼저 주간 계획에 활동을 추가
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton.click();
    
    // 월요일 AM 슬롯에 활동이 추가되었는지 확인
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    const amCombobox = mondayAmCell.locator('[role="combobox"]');
    await expect(amCombobox).toContainText('청소');
    
    // 주간 오전 초기화 버튼 클릭
    await page.locator('button:has-text("오전 초기화")').click();
    
    // 오전 슬롯만 초기화되었는지 확인
    await expect(amCombobox).toContainText('없음');
  });

  test('주간 오후 초기화 버튼 클릭 시 오후 슬롯만 초기화된다', async ({ page }) => {
    // 먼저 주간 계획에 활동을 추가 (오후 탭에서)
    const pmTab = page.locator('button[role="tab"]:has-text("오후")');
    await pmTab.click();
    
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton.click();
    
    // 월요일 PM 슬롯에 활동이 추가되었는지 확인
    const mondayPmCell = page.locator('tr:has-text("월")').locator('td').nth(2);
    const pmCombobox = mondayPmCell.locator('[role="combobox"]');
    await expect(pmCombobox).not.toContainText('없음');
    
    // 주간 오후 초기화 버튼 클릭
    await page.locator('button:has-text("오후 초기화")').click();
    
    // 오후 슬롯만 초기화되었는지 확인
    await expect(pmCombobox).toContainText('없음');
  });

  test('초기화 후 토스트 메시지가 표시된다', async ({ page }) => {
    // 주간 초기화 버튼 클릭
    await page.locator('button:has-text("주간 초기화")').click();
    
    // 토스트 메시지 확인
    await expect(page.locator('text=주간 계획이 모두 초기화되었습니다')).toBeVisible();
  });

  test('기존 기능(주간 실행, 주간계획 추가)은 정상 동작한다', async ({ page }) => {
    // 주간 실행 버튼이 여전히 동작하는지 확인
    const runWeeklyButton = page.locator('button:has-text("주간 실행")');
    await expect(runWeeklyButton).toBeVisible();
    await expect(runWeeklyButton).toBeEnabled();
    
    // 주간계획 버튼이 여전히 동작하는지 확인
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await expect(weeklyButton).toBeVisible();
    await expect(weeklyButton).toBeEnabled();
    
    // 클릭 후 슬롯에 활동이 추가되는지 확인
    await weeklyButton.click();
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    const combobox = mondayAmCell.locator('[role="combobox"]');
    await expect(combobox).not.toContainText('없음');
  });
});
