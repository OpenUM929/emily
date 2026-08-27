import fs from 'fs';
import path from 'path';

/**
 * E2E 전용 메타데이터 디렉터리를 실제 메타데이터 디렉터리에서 복제한다.
 * 테스트는 복제본을 패치하므로 실제 adventure_metadata.json 등이
 * 중단된 테스트 실행으로 오염(예: lake_front.progress=0.5s, progress 삭제)되는 것을 방지한다.
 * 실행 전 매번 복제하므로 이전 실행의 잔여 오염도 자가 치유된다.
 */
export default function globalSetup(): void {
  const src = path.join(process.cwd(), 'data', 'metadata');
  const dst = process.env.EMILY_METADATA_DIR
    ? path.resolve(process.env.EMILY_METADATA_DIR)
    : path.join(process.cwd(), 'data', 'metadata-e2e');
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const full = path.join(src, name);
    if (fs.statSync(full).isFile()) {
      fs.copyFileSync(full, path.join(dst, name));
    }
  }

  // E2E DB 베이스라인: 없으면 실제 DB를 복제해 슬롯/시드를 보장한다.
  // (테스트 헬퍼가 서버 초기화 전에 DB를 직접 열므로 빈 파일이 만들어지면 안 된다.)
  const dbDst = process.env.EMILY_DB_PATH
    ? path.resolve(process.env.EMILY_DB_PATH)
    : path.join(process.cwd(), 'data', 'emily-e2e.db');
  const dbSrc = path.join(process.cwd(), 'data', 'emily.db');
  if (!fs.existsSync(dbDst) && fs.existsSync(dbSrc)) {
    fs.copyFileSync(dbSrc, dbDst);
    for (const suffix of ['-wal', '-shm']) {
      const side = dbSrc + suffix;
      if (fs.existsSync(side)) fs.copyFileSync(side, dbDst + suffix);
    }
  } else if (fs.existsSync(dbDst) && fs.statSync(dbDst).size === 0 && fs.existsSync(dbSrc)) {
    fs.copyFileSync(dbSrc, dbDst);
  }
}