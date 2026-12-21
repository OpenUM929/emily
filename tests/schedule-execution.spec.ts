import { test, expect, type Page } from '@playwright/test';
import { resetTurnState } from './helpers/turn-reset';
import { setActiveSlot, setEmilyLevel } from './helpers/db-state';
import { getAdventureStateRow, setFatigue } from './helpers/adventure-state';

// 휴식(ACT_REST): 에너지 비용이 음수라 거부/에너지 부족이 없는 활동. AM/PM 모두 가능.
// 실행 규칙(제약조건) 검증에는 항상 이 활동을 사용한다.
const REST = 'ACT_REST';

const selectTab = (page: Page, period: 'am' | 'pm') =>
  page.locator(`[role="tab"]:has-text("${period === 'am' ? '오전' : '오후'}")`).click();

// 현재 탭에서 휴식을 주간 계획의 다음 빈 슬롯에 추가
const addRest = async (page: Page, period: 'am' | 'pm') => {
  await selectTab(page, period);
  await page.getByTestId(`add-${REST}`).click();
  await page.waitForTimeout(200);
};

// 현재 슬롯(휴식)을 카드의 실행 버튼으로 실행. 탭을 맞춰 카드가 보이게 한다.
const runRest = async (page: Page, period: 'am' | 'pm') => {
  await selectTab(page, period);
  const btn = page.getByTestId(`run-${REST}`);
  await expect(btn).toBeEnabled();
  await btn.click();
  await page.waitForTimeout(300);
};

test.describe('스케줄 실행 규칙 (제약조건)', () => {
  test.beforeEach(async ({ page }) => {
    await setActiveSlot(1);
    await resetTurnState();
    await setEmilyLevel(1); // audit 잔여 레벨(Lv20+)이 시련 권유 이벤트를 오발동시키는 것을 방지
    await page.goto('/schedule');
    await page.waitForLoadState('networkidle');
  });

  test('실행 버튼은 활동 카드에 존재한다 (별도 실행 뷰 없음)', async ({ page }) => {
    // 카드에 주간계획 추가 + 실행 버튼이 함께 존재
    await expect(page.getByTestId(`add-${REST}`)).toBeVisible();
    await expect(page.getByTestId(`run-${REST}`)).toBeVisible();
    // 별도 "오늘의 실행 뷰" 섹션은 없어야 함
    await expect(page.getByTestId('today-view')).toHaveCount(0);
  });

  test('초기(월 오전) 상태에서는 주간 계획에 비활성화된 슬롯이 없다', async ({ page }) => {
    // 계획 없이 바로 실행해도 됨 — 실행 전에는 어떤 슬롯도 실행 완료(비활성화) 상태가 아님
    await expect(page.locator('[data-executed="true"]')).toHaveCount(0);
  });

  test('월 AM 실행 시 주간 계획의 월 오전이 비활성화(회색)로 바뀌고 월 오후로 이동', async ({ page }) => {
    // 계획 없이 바로 실행 — 오전 카드의 실행 버튼이 활성화됨
    await runRest(page, 'am'); // 월 AM 실행

    // 월 오전 슬롯(plan-0-am)이 실행 완료 → 비활성화 표시
    await expect(page.getByTestId('plan-0-am')).toHaveAttribute('data-executed', 'true');
    // 월 오후는 아직 미실행
    await expect(page.getByTestId('plan-0-pm')).toHaveAttribute('data-executed', 'false');
    // 현재 슬롯이 월 오후로 이동
    await expect(page.locator('text=2일차 (월요일 오후)')).toBeVisible({ timeout: 5000 });
  });

  test('수요일 오후 시점: 수요일 오전까지 비활성화된다', async ({ page }) => {
    test.setTimeout(120000);
    // 계획 없이 바로 실행 — 월AM→월PM→화AM→화PM→수AM 5개 실행
    await runRest(page, 'am'); // 월 AM
    await runRest(page, 'pm'); // 월 PM
    await runRest(page, 'am'); // 화 AM
    await runRest(page, 'pm'); // 화 PM
    await runRest(page, 'am'); // 수 AM

    // 현재 슬롯 = 수요일 오후
    await expect(page.locator('text=6일차 (수요일 오후)')).toBeVisible({ timeout: 5000 });

    // 수요일 오전까지(월AM..수AM = 5개)가 비활성화
    for (const id of ['plan-0-am', 'plan-0-pm', 'plan-1-am', 'plan-1-pm', 'plan-2-am']) {
      await expect(page.getByTestId(id)).toHaveAttribute('data-executed', 'true');
    }
    // 수요일 오후는 아직 비활성화 아님
    await expect(page.getByTestId('plan-2-pm')).toHaveAttribute('data-executed', 'false');
  });

  test('빈칸 PM → 다음 날 AM 차단 (월 PM 실행 전까지 화 AM에 도달 불가)', async ({ page }) => {
    // 월 AM만 실행하고 월 PM은 비워둠
    await runRest(page, 'am'); // 월 AM 실행

    // 월 PM이 비어있어 현재 슬롯(프론티어)이 월 오후 빈칸에 멈춤
    await expect(page.locator('text=2일차 (월요일 오후)')).toBeVisible({ timeout: 5000 });
    
    // 월 PM은 실행 가능 (월 AM 완료됨) → 실행 버튼 활성화
    await selectTab(page, 'pm');
    await expect(page.getByTestId(`run-${REST}`)).toBeEnabled();
    
    // 월 PM 실행 전까지 화 AM은 실행 불가 (차단)
    await expect(page.getByTestId('plan-1-am')).toHaveAttribute('data-executed', 'false');
  });

  test('현재 탭이 frontier 시간대와 일치할 때만 실행 버튼 활성화', async ({ page }) => {
    // 월 AM 실행 → frontier가 월 PM으로 이동
    await runRest(page, 'am');

    // 현재 탭이 AM이면 실행 버튼 비활성화 (frontier는 PM)
    await selectTab(page, 'am');
    await expect(page.getByTestId(`run-${REST}`)).toBeDisabled();

    // 현재 탭이 PM이면 실행 버튼 활성화 (frontier는 PM)
    await selectTab(page, 'pm');
    await expect(page.getByTestId(`run-${REST}`)).toBeEnabled();
  });

  test('빈 슬롯 상태에서 현재 탭이 frontier와 일치하면 실행 버튼 활성화', async ({ page }) => {
    // 초기 상태: frontier는 월 AM (빈칸)
    await selectTab(page, 'am');
    // 빈칸이어도 frontier가 AM이므로 실행 버튼 활성화
    await expect(page.getByTestId(`run-${REST}`)).toBeEnabled();
  });

  test('14개 슬롯 모두 실행 시 자동으로 다음 주로 전환', async ({ page }) => {
    test.setTimeout(180000);
    await setFatigue(0);
    // 계획 없이 바로 14개 슬롯 실행
    for (let day = 0; day < 7; day++) {
      await runRest(page, 'am');
      await runRest(page, 'pm');
      if (day === 5) await setFatigue(80);
    }

    await expect(page.locator('text=2주차 - 1일차')).toBeVisible({ timeout: 10000 });
    // 13·14번째 휴식으로 80 → 40까지만 내려가므로, 0이면 주간 전환 리셋이 동작한 증거
    await expect.poll(async () => (await getAdventureStateRow())?.fatigue ?? -1, { timeout: 10000 }).toBe(0);
  });

  test('일부 슬롯만 실행을 마쳐도 주차가 전환되지 않는다', async ({ page }) => {
    // 월 AM, 월 PM 실행
    await runRest(page, 'am');
    await runRest(page, 'pm');

    // 화 AM이 비어있어 현재 슬롯(프론티어)이 화 오전 빈칸에 멈춤 + 14개 미완료 → 1주차 유지
    await expect(page.locator('text=3일차 (화요일 오전)')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=1주차')).toBeVisible();
  });

  test('덮어쓰기: 슬롯에 이미 활동이 있어도 실행한 활동으로 덮어쓰기', async ({ page }) => {
    // 월 AM에 휴식을 주간계획으로 추가
    await addRest(page, 'am');

    // 주간 계획에 휴식이 추가되었는지 확인
    await expect(page.getByTestId('plan-0-am')).toContainText('휴식');

    // 다른 활동(청소)을 실행하면 덮어쓰기됨
    await selectTab(page, 'am');
    const cleaningBtn = page.getByTestId('run-ACT_CLEANING');
    await expect(cleaningBtn).toBeEnabled();
    await cleaningBtn.click();
    await page.waitForTimeout(300);

    // 월 오전 슬롯이 청소로 변경되었는지 확인
    await expect(page.getByTestId('plan-0-am')).toHaveAttribute('data-executed', 'true');
    await expect(page.getByTestId('plan-0-am')).toContainText('청소');
  });

  test('주간 실행 버튼이 표시된다', async ({ page }) => {
    const weeklyRunBtn = page.locator('button:has-text("주간 실행")');
    await expect(weeklyRunBtn).toBeVisible();
  });

  test('주간 실행: 빈 슬롯에서 버튼 클릭 시 에러 메시지', async ({ page }) => {
    const weeklyRunBtn = page.locator('button:has-text("주간 실행")');
    await weeklyRunBtn.click();
    await expect(page.locator('text=현재 슬롯에 활동이 없습니다')).toBeVisible();
  });

  test('주간 실행: 드롭다운으로 계획 후 일괄 실행', async ({ page }) => {
    test.setTimeout(180000);
    // 월 AM, 월 PM에 휴식을 주간계획으로 추가
    await addRest(page, 'am');
    await addRest(page, 'pm');

    // 주간 실행 버튼 클릭
    const weeklyRunBtn = page.locator('button:has-text("주간 실행")');
    await weeklyRunBtn.click();
    await page.waitForTimeout(1000);

    // 월 AM, 월 PM이 실행되었는지 확인
    await expect(page.getByTestId('plan-0-am')).toHaveAttribute('data-executed', 'true');
    await expect(page.getByTestId('plan-0-pm')).toHaveAttribute('data-executed', 'true');
  });
});
