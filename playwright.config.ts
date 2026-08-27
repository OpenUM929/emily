import { defineConfig } from '@playwright/test';

// 테스트 워커 프로세스는 webServer env를 상속하지 않으므로,
// config 로드 시점에 설정해 모든 워커(직접 DB 접근 헬퍼 포함)가
// 실제 게임 DB(data/emily.db)가 아닌 격리된 E2E DB를 사용하게 한다.
process.env.EMILY_DB_PATH = './data/emily-e2e.db';
// 메타데이터도 격리: 실제 adventure_metadata.json이 테스트에 의해
// 오염(progress 삭제/0.5s 등)되는 것을 방지한다. 테스트 사본은 globalSetup이 준비한다.
process.env.EMILY_METADATA_DIR = './data/metadata-e2e';

export default defineConfig({
  testDir: './tests',
  timeout: 90000,
  fullyParallel: false,
  workers: 1,
  reporter: [['line']],
  globalSetup: './tests/global-setup.ts',
  expect: { timeout: 10000 },
  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
  },
  webServer: {
    command: 'npm run dev',
    port: 3000,
    reuseExistingServer: true,
    timeout: 120000,
    env: {
      ...process.env,
      EMILY_DB_PATH: './data/emily-e2e.db',
      EMILY_METADATA_DIR: './data/metadata-e2e',
    },
  },
});
