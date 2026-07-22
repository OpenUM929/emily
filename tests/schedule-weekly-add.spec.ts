import { test, expect } from '@playwright/test';

test.describe('스케줄 주간계획 자동채우기', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/schedule');
    await page.waitForLoadState('networkidle');
  });

  test('주간계획 버튼이 활동 카드에 표시된다', async ({ page }) => {
    const activityCards = page.locator('text=실행').first();
    await expect(activityCards).toBeVisible();
    
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await expect(weeklyButton).toBeVisible();
  });

  test('AM 탭에서 주간계획 버튼 클릭 시 월요일 AM에 활동이 추가된다', async ({ page }) => {
    // AM 탭이 기본적으로 선택되어 있는지 확인
    const amTab = page.locator('[role="tab"]:has-text("오전")');
    await expect(amTab).toHaveAttribute('data-state', 'active');
    
    // 첫 번째 활동의 주간계획 버튼 클릭
    const weeklyButton = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton.click();
    
    // 토스트 메시지 확인
    await expect(page.locator('text=월요일')).toBeVisible();
    
    // 주간 계획 테이블에서 월요일 AM 슬롯에 활동이 채워졌는지 확인
    const mondayAmCell = page.locator('tr:has-text("월")').locator('td').nth(1);
    const combobox = mondayAmCell.locator('[role="combobox"]');
    await expect(combobox).toContainText('청소');
  });

  test('이미 채워진 칸은 건너뛰고 다음 빈칸에 추가된다', async ({ page }) => {
    // 첫 번째 활동의 주간계획 버튼 클릭 (월요일 AM)
    const weeklyButton1 = page.locator('button:has-text("주간계획 추가")').first();
    await weeklyButton1.click();
    
    // 두 번째 활동의 주간계획 버튼 클릭 (화요일 AM)
    const weeklyButton2 = page.locator('button:has-text("주간계획 추가")').nth(1);
    await weeklyButton2.click();
    
    // 월요일 AM과 화요일 AM 모두 채워졌는지 확인
    const mondayAmCombobox = page.locator('tr:has-text("월")').locator('td').nth(1).locator('[role="combobox"]');
    const tuesdayAmCombobox = page.locator('tr:has-text("화")').locator('td').nth(1).locator('[role="combobox"]');
    
    await expect(mondayAmCombobox).not.toContainText('없음');
    await expect(tuesdayAmCombobox).not.toContainText('없음');
    
    const mondayText = await mondayAmCombobox.textContent();
    const tuesdayText = await tuesdayAmCombobox.textContent();
    expect(mondayText).not.toBe(tuesdayText);
  });

  test('모든 슬롯이 채워져 있으면 알림이 표시된다', async ({ page }) => {
    // 7개 활동의 주간계획 버튼을 모두 클릭하여 AM 슬롯을 채움
    const weeklyButtons = page.locator('button:has-text("주간계획 추가")');
    const count = await weeklyButtons.count();
    
    for (let i = 0; i < Math.min(count, 7); i++) {
      await weeklyButtons.nth(i).click();
      await page.waitForTimeout(500);
    }
    
    // 8번째 클릭 시 알림 표시 확인 (이미 모든 슬롯이 채워져 있으므로)
    if (count >= 7) {
      await weeklyButtons.first().click();
      await expect(page.locator('text=더 이상 빈칸이 없습니다')).toBeVisible();
    }
  });

  test('기존 실행 버튼은 정상 동작한다', async ({ page }) => {
    const runButton = page.locator('button:has-text("실행")').first();
    await expect(runButton).toBeVisible();
    await expect(runButton).toBeEnabled();
  });
});
