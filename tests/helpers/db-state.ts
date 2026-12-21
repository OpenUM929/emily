import { createClient } from '@libsql/client';
import path from 'path';

/** E2E 테스트에서 DB를 직접 읽어 자동 저장 동작을 검증하기 위한 헬퍼. */
export function getDbClient() {
  const dbFile = process.env.EMILY_DB_PATH ?? path.join(process.cwd(), 'data', 'emily.db');
  const url = `file:${dbFile.replace(/\\/g, '/')}`;
  return createClient({ url });
}

/** dev 서버가 DB를 쓰는 동안 발생하는 SQLITE_BUSY에 대비해 재시도한다. */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error('unreachable');
}

export interface AutoSlotRow {
  summary: string | null;
  slotType: string;
  isAutoSave: number;
  active: number;
}

/** 자동 저장 슬롯(id 0)의 save_slots 행 조회. */
export async function getAutoSlot(): Promise<AutoSlotRow | null> {
  return withRetry(async () => {
    const client = getDbClient();
    try {
      const res = await client.execute(
        `SELECT summary, slot_type AS slotType, is_auto_save AS isAutoSave, active FROM save_slots WHERE id = 0 LIMIT 1`
      );
      if (res.rows.length === 0) return null;
      const r = res.rows[0];
      return {
        summary: r.summary as string | null,
        slotType: r.slotType as string,
        isAutoSave: r.isAutoSave as number,
        active: r.active as number,
      };
    } finally {
      client.close();
    }
  });
}

/** 자동 저장 슬롯(id 0)의 summary를 임시로 설정/복원한다 (버튼 노출 조건 검증용). */
export async function setAutoSlotSummary(summary: string | null): Promise<void> {
  // e2e에서는 서버의 DB 커넥션으로 직접 갱신해야 WAL 가시성 문제를 피할 수 있다.
  // 서버가 떠 있으면 API를 통해 갱신하고, 실패 시 직접 DB로 폴백한다.
  try {
    const res = await fetch("http://localhost:3000/api/test/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ summary }),
    });
    if (res.ok) return;
  } catch {}
  await withRetry(async () => {
    const client = getDbClient();
    try {
      await client.execute(`UPDATE save_slots SET summary = ? WHERE id = 0`, [summary]);
    } finally {
      client.close();
    }
  });
}

/** 자동 저장 슬롯(id 0)의 summary를 아무 수동 슬롯의 summary로 복원한다 (버튼 노출 조건 테스트 후 정리용). */
export async function restoreAutoSlotSummary(): Promise<void> {
  try {
    const res = await fetch("http://localhost:3000/api/test/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) return;
  } catch {}
  await withRetry(async () => {
    const client = getDbClient();
    try {
      await client.execute(
        `UPDATE save_slots SET summary = (SELECT summary FROM save_slots WHERE slot_type = 'manual' AND id != 0 LIMIT 1) WHERE id = 0`
      );
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯을 지정 슬롯으로 되돌린다 (자동저장 불러오기 테스트 후 정리용). */
export async function setActiveSlot(slotId: number): Promise<void> {
  await withRetry(async () => {
    const client = getDbClient();
    try {
      await client.execute(`UPDATE save_slots SET active = 0`);
      await client.execute(`UPDATE save_slots SET active = 1 WHERE id = ?`, [slotId]);
    } finally {
      client.close();
    }
  });
}

/** 자동 저장 슬롯(id 0)의 user_state 행 존재 여부. */
export async function autoSlotHasData(): Promise<boolean> {
  return withRetry(async () => {
    const client = getDbClient();
    try {
      const res = await client.execute(`SELECT COUNT(*) AS c FROM user_state WHERE slot_id = 0`);
      return (res.rows[0].c as number) > 0;
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 user_state row (턴 상태 포함). */export async function getActiveUserRow(): Promise<Record<string, unknown> | null> {
  return withRetry(async () => {
    const client = getDbClient();
    try {
      const res = await client.execute(
        `SELECT * FROM user_state WHERE slot_id = (SELECT id FROM save_slots WHERE active = 1 LIMIT 1) LIMIT 1`
      );
      return res.rows[0] as Record<string, unknown> | null;
    } finally {
      client.close();
    }
  });
}

/** 자동 저장 슬롯(id 0)의 user_state row. */
export async function getAutoUserRow(): Promise<Record<string, unknown> | null> {
  return withRetry(async () => {
    const client = getDbClient();
    try {
      const res = await client.execute(`SELECT * FROM user_state WHERE slot_id = 0 LIMIT 1`);
      return res.rows[0] as Record<string, unknown> | null;
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 에밀리 레벨을 고정한다. 레벨 조건 이벤트(예: Lv20 시련 권유)가
 * 이전 파일의 잔여 레벨로 오발동해 /events로 납치하는 순서 의존 실패를 방지한다. */
export async function setEmilyLevel(level: number): Promise<void> {
  await withRetry(async () => {
    const client = getDbClient();
    try {
      await client.execute(
        `UPDATE emily_state SET level = ? WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1)`,
        [level]
      );
    } finally {
      client.close();
    }
  });
}
