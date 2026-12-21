import { createClient } from '@libsql/client';
import path from 'path';

/**
 * 모험/사냥터 E2E 전용 DB 헬퍼.
 * adventure_state/fatigue를 직접 조작해 테스트를 결정적으로 만든다.
 */

function getClient() {
  const dbFile = process.env.EMILY_DB_PATH ?? path.join(process.cwd(), 'data', 'emily.db');
  const url = `file:${dbFile.replace(/\\/g, '/')}`;
  return createClient({ url });
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt === 7) throw e;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error('unreachable');
}

const ACTIVE_SLOT = `(SELECT id FROM save_slots WHERE active = 1 LIMIT 1)`;

export interface AdventureStateRow {
  fatigue: number;
  fatigueUpdatedAt: string | null;
  adventureState: string | null;
}

/** 활성 슬롯의 피로도/adventure_state를 읽는다. */
export async function getAdventureStateRow(): Promise<AdventureStateRow | null> {
  return withRetry(async () => {
    const client = getClient();
    try {
      const res = await client.execute(
        `SELECT fatigue, fatigue_updated_at AS fatigueUpdatedAt, adventure_state AS adventureState
         FROM user_state WHERE slot_id = ${ACTIVE_SLOT} LIMIT 1`
      );
      if (res.rows.length === 0) return null;
      const r = res.rows[0];
      return {
        fatigue: r.fatigue as number,
        fatigueUpdatedAt: r.fatigueUpdatedAt as string | null,
        adventureState: r.adventureState as string | null,
      };
    } finally {
      client.close();
    }
  });
}

/** 피로도/adventure_state를 초기 상태로 리셋한다. 피로도 0 = 쌩쌩. */
export async function resetAdventureState(): Promise<void> {
  await withRetry(async () => {
    const client = getClient();
    try {
      const now = new Date().toISOString();
      await client.execute(
        `UPDATE user_state SET fatigue = 0, fatigue_updated_at = ?, adventure_state = ?
         WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1 OR id = 0)`,
        [now, JSON.stringify({ currentLocation: 'home', discoveredLocations: ['home'], ground_state: {} })]
      );
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 adventure_state를 지정 JSON으로 설정한다. */
export async function setAdventureState(json: Record<string, unknown>): Promise<void> {
  await withRetry(async () => {
    const client = getClient();
    try {
      await client.execute(
        `UPDATE user_state SET adventure_state = ?
         WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1 OR id = 0)`,
        [JSON.stringify(json)]
      );
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 피로도를 설정한다. 0 = 쌩쌩, 100 = 녹초. fatigue_updated_at는 now. */
export async function setFatigue(value: number, updatedAt?: string): Promise<void> {
  await withRetry(async () => {
    const client = getClient();
    try {
      await client.execute(
        `UPDATE user_state SET fatigue = ?, fatigue_updated_at = ?
         WHERE slot_id IN (SELECT id FROM save_slots WHERE active = 1 OR id = 0)`,
        [value, updatedAt ?? new Date().toISOString()]
      );
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯에 전리품을 직접 지급한다 (조건 이벤트 테스트용). */
export async function giveItem(objectId: string, category = 'materials', name = '테스트 재료'): Promise<void> {
  await withRetry(async () => {
    const client = getClient();
    try {
      await client.execute(
        `INSERT INTO inventory_items (slot_id, object_id, name, tier, category, spatial_volume, created_at)
         SELECT id, '${objectId}', '${name}', 'D', '${category}', 1, datetime('now') FROM save_slots WHERE active = 1 LIMIT 1`
      );
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 지정 object_id 인벤토리 행을 삭제한다. */
export async function clearItem(objectId: string): Promise<void> {
  await withRetry(async () => {
    const client = getClient();
    try {
      await client.execute(
        `DELETE FROM inventory_items WHERE slot_id = ${ACTIVE_SLOT} AND object_id = '${objectId}'`
      );
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 인벤토리에 지정 object_id가 존재하는지 확인한다. */
export async function hasItem(objectId: string): Promise<boolean> {
  return withRetry(async () => {
    const client = getClient();
    try {
      const res = await client.execute(
        `SELECT COUNT(*) AS c FROM inventory_items WHERE slot_id = ${ACTIVE_SLOT} AND object_id = '${objectId}'`
      );
      return (res.rows[0].c as number) > 0;
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 골드 조회. */
export async function getGold(): Promise<number> {  return withRetry(async () => {
    const client = getClient();
    try {
      const res = await client.execute(`SELECT gold FROM user_state WHERE slot_id = ${ACTIVE_SLOT} LIMIT 1`);
      return res.rows[0].gold as number;
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 골드 설정. */
export async function setGold(value: number): Promise<void> {
  await withRetry(async () => {
    const client = getClient();
    try {
      await client.execute(`UPDATE user_state SET gold = ${value} WHERE slot_id = ${ACTIVE_SLOT}`);
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯 에밀리의 전투 기초 스탯 조회. */
export async function getEmilyStats(): Promise<{ level: number; strength: number; wisdom: number }> {
  return withRetry(async () => {
    const client = getClient();
    try {
      const res = await client.execute(
        `SELECT level, strength, wisdom FROM emily_state WHERE slot_id = ${ACTIVE_SLOT} LIMIT 1`
      );
      const row = res.rows[0] as unknown as { level: number; strength: number; wisdom: number };
      return { level: row.level, strength: row.strength, wisdom: row.wisdom };
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 경험치 조회. */
export async function getExperience(): Promise<number> {
  return withRetry(async () => {
    const client = getClient();
    try {
      const res = await client.execute(`SELECT experience FROM user_state WHERE slot_id = ${ACTIVE_SLOT} LIMIT 1`);
      return res.rows[0].experience as number;
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯의 사냥터 페이싱 잡을 모두 삭제한다 (중단된 이전 실행 잔여물 제거). */
export async function clearGroundJobs(): Promise<void> {
  await withRetry(async () => {
    const client = getClient();
    try {
      await client.execute(`DELETE FROM ground_jobs WHERE slot_id = ${ACTIVE_SLOT}`);
    } finally {
      client.close();
    }
  });
}

/** 활성 슬롯 에밀리의 레벨 조회. */
export async function getEmilyLevel(): Promise<number> {
  return withRetry(async () => {
    const client = getClient();
    try {
      const res = await client.execute(`SELECT level FROM emily_state WHERE slot_id = ${ACTIVE_SLOT} LIMIT 1`);
      return res.rows[0].level as number;
    } finally {
      client.close();
    }
  });
}
