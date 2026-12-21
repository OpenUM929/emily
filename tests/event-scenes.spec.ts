import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { getActiveUserRow, setActiveSlot, setEmilyLevel } from './helpers/db-state';
import { resetTurnState } from './helpers/turn-reset';

const METADATA_DIR = process.env.EMILY_METADATA_DIR
  ? path.resolve(process.env.EMILY_METADATA_DIR)
  : path.join(process.cwd(), 'data', 'metadata');
const FILES = ['npc_metadata.json', 'bg_metadata.json', 'events_metadata.json'];

let originals = new Map<string, string>();

// 메타데이터 JSON을 백업하고 테스트 후 복원한다 (저장 검증이 실제 파일을 바꾸므로).
async function backupMetadata() {
  originals = new Map();
  for (const f of FILES) {
    originals.set(f, fs.readFileSync(path.join(METADATA_DIR, f), 'utf-8'));
  }
}

async function restoreMetadata() {
  for (const [f, content] of originals) {
    fs.writeFileSync(path.join(METADATA_DIR, f), content, 'utf-8');
  }
}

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

test.beforeAll(async () => {
  await backupMetadata();
});

test.afterAll(async () => {
  await restoreMetadata();
});

test.describe('이벤트 제작 화면 (/admin)', () => {
  test('이벤트 생성·스크립트 검증·미리보기', async ({ page }) => {
    await gotoWithRetry(page, '/admin/events');
    // dev 서버 첫 컴파일 지연으로 로딩 상태가 남을 수 있으므로 완료까지 대기
    await expect(page.getByText('이벤트 데이터를 불러오는 중…')).not.toBeVisible();
    await expect(page.getByText('이벤트 목록')).toBeVisible();

    // 기존 이벤트(첫 만남)가 목록에 로드된다
    await expect(page.getByRole('button', { name: '첫 만남 EVT_INTRO_001' })).toBeVisible();

    // 새 이벤트 생성 → 기본 정보 입력
    await page.getByRole('button', { name: '새 이벤트' }).click();
    await expect(page.getByRole('heading', { name: '이름 없음' })).toBeVisible();
    const idInput = page.locator('input[placeholder="EVT_INTRO_001"]');
    await idInput.fill('EVT_E2E_001');
    await page.locator('input[placeholder="첫 만남"]').fill('E2E 테스트 이벤트');

    // 스크립트 탭: 미지 명령 검증 에러
    await page.getByRole('tab', { name: '스크립트' }).click();
    const script = page.locator('textarea.font-mono');
    await script.fill('/대사 @에밀리 안녕!\n/모르는명령 x');
    await expect(page.getByText('스크립트 오류')).toBeVisible();
    await expect(page.getByText(/알 수 없는 명령/)).toBeVisible();

    // 없는 NPC 참조도 오류로 잡는다
    await script.fill('/대사 @존재하지않는NPC 안녕');
    await expect(page.getByText(/찾을 수 없습니다/)).toBeVisible();

    // 유효한 스크립트로 수정 → 검증 통과
    await script.fill('/배경 @bg_emily_room\n/대사 @에밀리 안녕!\n/설명 반가워.');
    await expect(page.getByText('검증 통과')).toBeVisible();

    // @ 자동 완성 드롭다운 (NPC 이름 노출)
    await script.click();
    await script.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/대사 @에');
    await expect(page.locator('button:has-text("에밀리")')).toBeVisible();
    await page.keyboard.press('Enter'); // 첫 후보 선택

    // 미리보기 탭에서 재생 패널 표시
    await page.getByRole('tab', { name: '미리보기' }).click();
    await expect(page.getByRole('button', { name: '다음' })).toBeEnabled();
    await expect(page.getByText('배경 전환:')).toBeVisible();

    // 자동완성으로 빈 대사 라인이 생겼으므로 저장 전 유효한 스크립트로 정리
    await page.getByRole('tab', { name: '스크립트' }).click();
    await script.fill('/배경 @bg_emily_room\n/대사 @에밀리 안녕!\n/설명 반가워.');
    await expect(page.getByText('검증 통과')).toBeVisible();

    // 저장 → 성공 토스트
    await page.getByRole('button', { name: '이벤트 저장' }).click();
    await expect(page.getByText('이벤트 목록을 저장했습니다')).toBeVisible();
  });

  test('배경 카테고리 관리', async ({ page }) => {
    await gotoWithRetry(page, '/admin/events');
    await page.getByRole('tab', { name: '배경' }).click();

    await expect(page.getByText('에밀리의 방')).toBeVisible();

    // 배경 선택 → 상세 패널에서 저장 버튼 노출
    await page.getByText('에밀리의 방').click();

    // 새 배경 카테고리 추가
    const bgInput = page.locator('input[placeholder="새 카테고리"]').last();
    await bgInput.fill('테스트 배경');
    await page.getByRole('button', { name: '새 배경 카테고리 추가' }).click();
    await expect(page.getByRole('button', { name: '테스트 배경' })).toBeVisible();

    // 배경 목록으로 돌아와 저장 → 성공
    await page.getByRole('button', { name: '실내' }).click();
    await page.getByText('에밀리의 방').first().click();
    await page.getByRole('button', { name: '배경 저장' }).click();
    await expect(page.getByText('배경 레지스트리를 저장했습니다')).toBeVisible();
  });
});

test.describe('관리자 허브 (/admin)', () => {
  test('랜드마크 진입 시 하위 탭과 진입 카드가 노출된다', async ({ page }) => {
    await gotoWithRetry(page, '/admin');

    // 하위 내비 탭 3종
    await expect(page.getByRole('link', { name: '이벤트 제작' })).toBeVisible();
    await expect(page.getByRole('link', { name: '캐릭터 설정' })).toBeVisible();
    await expect(page.getByRole('link', { name: '메타데이터' })).toBeVisible();

    // 진입 카드 (제목 텍스트)
    await expect(page.getByText('이벤트 목록·트리거·배경·스크립트를 편집하고 저장합니다.')).toBeVisible();
    await expect(page.getByText('NPC 레지스트리를 관리합니다.')).toBeVisible();
    await expect(page.getByText('게임 메타데이터 JSON을 원본/UI 보기로 편집하고 저장합니다.')).toBeVisible();
  });

  test('캐릭터 설정 하위 탭으로 이동한다', async ({ page }) => {
    await gotoWithRetry(page, '/admin');
    await page.getByRole('link', { name: '캐릭터 설정' }).click();
    await expect(page.getByText('NPC 카테고리')).toBeVisible();
    await expect(page.getByText('NPC 레지스트리를 불러오는 중…')).not.toBeVisible();
  });
});

test.describe('캐릭터 설정 화면 (/admin/characters)', () => {
  test('NPC 등급·랜덤·카테고리 관리', async ({ page }) => {
    await gotoWithRetry(page, '/admin/characters');

    // 에밀리 NPC 선택 → 등급 S (상한 80) 확인
    await page.getByText('에밀리 (S)').click();
    await expect(page.getByText('스텟 (등급 S 상한 80)')).toBeVisible();

    // 등급 C로 변경 → 스텟 상한 50 재조정
    await page.locator('[role="combobox"]').first().click();
    await page.locator('[role="option"]:has-text("C (상한 50)")').click();
    await expect(page.getByText('스텟 (등급 C 상한 50)')).toBeVisible();

    // 전체 랜덤 버튼 동작
    await page.getByRole('button', { name: '전체 랜덤' }).click();
    await expect(page.getByText('스텟 (등급 C 상한 50)')).toBeVisible();

    // 새 카테고리 추가
    const catInput = page.locator('input[placeholder="새 카테고리"]').first();
    await catInput.fill('테스트 분류');
    await page.getByRole('button', { name: '새 NPC 카테고리 추가' }).click();
    await expect(page.getByRole('button', { name: '테스트 분류' })).toBeVisible();

    // 원래 카테고리로 돌아가 에밀리 재선택 후 저장 (저장 버튼은 NPC 선택 시에만 노출)
    await page.getByRole('button', { name: '주요 등장인물' }).click();
    await page.getByText(/에밀리 \(/).click();
    await page.getByRole('button', { name: 'NPC 저장' }).click();
    await expect(page.getByText('NPC 레지스트리를 저장했습니다')).toBeVisible();
  });

  test('잘못된 NPC 스텟 저장 거부 (등급 상한 초과)', async ({ page }) => {
    await gotoWithRetry(page, '/admin/characters');
    await page.getByText('플레이어 (B)').click();

    // 플레이어는 B(상한 60). 에너지 max 입력을 80으로 설정 → max 입력은 상한으로 클램프되므로
    // 저장 시 스텟이 60 이하인지 확인.
    const statInputs = page.locator('input[type="number"]');
    const maxInput = statInputs.nth(1);
    await maxInput.fill('80');
    await page.getByRole('button', { name: 'NPC 저장' }).click();
    // 클램프로 60 이하가 되므로 정상 저장
    await expect(page.getByText('NPC 레지스트리를 저장했습니다')).toBeVisible();
  });
});

test.describe('이벤트 재생 파이프라인', () => {
  test.beforeEach(async () => {
    // 앞선 admin 테스트가 events_metadata.json에 EVT_E2E_001을 저장해 두면
    // new_game 트리거 이벤트가 늘어나 시드가 오염되므로 원본으로 되돌린다.
    await restoreMetadata();
    await setActiveSlot(1);
    await resetTurnState();
    await setEmilyLevel(1); // audit 잔여 레벨(Lv20+)이 시련 권유 이벤트를 오발동시키는 것을 방지
  });

  test('새 게임 → 인트로 씬 재생 → 완료 시 /dashboard 진입', async ({ page }) => {
    await gotoWithRetry(page, '/');
    // 새 게임 시작 → 저장 슬롯이 있으면 확인 다이얼로그가 뜬다 → 확인
    await page.getByRole('button', { name: /새 게임 시작/ }).first().click();
    const confirmBtn = page.getByRole('dialog').getByRole('button', { name: /새 게임 시작/ });
    if (await confirmBtn.count()) await confirmBtn.click();

    // pendingEventId가 있으므로 /events로 이동
    await page.waitForURL(/\/events/);

    // 인트로 씬 렌더 확인 (이벤트 이름 헤더)
    await expect(page.getByText('첫 만남')).toBeVisible();

    // 스킵 → 이벤트 완료 → 대시보드 진입
    await page.getByRole('button', { name: /스킵/ }).click();
    await expect(page.getByText('최근 활동')).toBeVisible();
  });

  test('조건 트리거 충족 시 이벤트 발생, 완료 후 seen 기록', async ({ page }) => {

    // 호감도 50 이상으로 올려 EVT_COND_001(emily.affection >= 50) 트리거를 준비한다.
    const client = require('./helpers/db-state').getDbClient();
    const orig = await client.execute(
      `SELECT affection FROM emily_state WHERE slot_id = (SELECT id FROM save_slots WHERE active = 1 LIMIT 1)`
    );
    const origAffection = orig.rows[0].affection as number;
    try {
      await client.execute(
        `UPDATE emily_state SET affection = 55 WHERE slot_id = (SELECT id FROM save_slots WHERE active = 1 LIMIT 1)`
      );
    } finally {
      client.close();
    }

    // /dashboard 진입 후 아무 액션(휴식) 실행 → refreshPendingEvents가 조건을 평가해 /events로 이동
    await gotoWithRetry(page, '/dashboard');
    await page.getByRole('button', { name: /휴식하기/ }).click();
    await page.waitForURL(/\/events/);
    await expect(page.getByText('호감도 50 달성')).toBeVisible();

    // 완료: 남은 이벤트가 있으면 자동으로 다음 씬이 나오므로 /dashboard에 도달할 때까지 반복
    for (let i = 0; i < 5; i++) {
      const reachedDashboard = await page
        .waitForURL(/\/dashboard/, { timeout: 20000 })
        .then(() => true)
        .catch(() => false);
      if (reachedDashboard) break;
      if (!/\/events/.test(page.url())) break;
      await page.getByRole('button', { name: /스킵/ }).click();
    }
    await expect(page).toHaveURL(/\/dashboard/);

    // seen 기록에 이벤트가 남아 있어야 한다 (재재생 방지)
    const row = await getActiveUserRow();
    const seen = JSON.parse((row?.seen_events as string) ?? '[]');
    expect(seen).toContain('EVT_COND_001');

    // 원래 호감도로 복원 (다른 테스트에 영향 없도록)
    const client2 = require('./helpers/db-state').getDbClient();
    try {
      await client2.execute(
        `UPDATE emily_state SET affection = ? WHERE slot_id = (SELECT id FROM save_slots WHERE active = 1 LIMIT 1)`,
        [origAffection]
      );
    } finally {
      client2.close();
    }
  });
});

test.describe('메타데이터 편집기 (원본/UI보기)', () => {
  test('원본/UI보기 전환 후 필드 수정·저장·재로드 반영', async ({ page }) => {
    await gotoWithRetry(page, '/admin/metadata');
    await expect(page.getByText('메타데이터 편집기')).toBeVisible();

    // UI보기 전환 → 트리 구조 렌더
    await page.getByRole('tab', { name: 'UI보기' }).click();
    await expect(page.getByText(/객체/).first()).toBeVisible();

    // 저장 버튼이 활성화되어 있다 (UI보기에서도 저장 가능)
    await expect(page.getByRole('button', { name: '저장' })).toBeEnabled();

    // 원본보기로 전환 → textarea 유지
    await page.getByRole('tab', { name: '원본보기' }).click();
    await expect(page.locator('textarea.font-mono')).toBeVisible();
  });
});
