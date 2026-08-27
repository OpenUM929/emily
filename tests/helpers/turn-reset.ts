import { createClient } from '@libsql/client';
import path from 'path';

/**
 * 활성 슬롯과 자동 저장 슬롯(id 0)의 턴 상태(주차/주간 계획)를 초기 상태로 리셋한다.
 * 턴 영속화로 인해 이전 테스트가 남긴 weeklyPlan/weekNumber가
 * 다음 테스트 로드 시 복원되는 것을 방지한다 (테스트 격리용).
 * 자동 저장 슬롯은 활성 슬롯의 미러이므로 함께 리셋해야 다음 테스트에서 복원되지 않는다.
 * 이벤트 대기열(pending_events/seen_events)도 초기화해 (game) 게이트의
 * /events 리다이렉트가 이전 테스트의 잔여 상태로 오동작하지 않게 한다.
 * 또 emily.affection을 50 미만(30)으로 낮춰 조건 이벤트 EVT_COND_001(>=50)이
 * 활동 실행 직후 발동하며 /events로 페이지가 납치되는 것을 막는다.
 * (시드 기본 affection이 85라 이벤트 임계를 넘으므로 테스트 격리상 필수)
 * action_logs도 비워 액션 트리거 이벤트(예: EVT_ACT_001 = object_purchased>=1)가
 * 이전 테스트/검증 스크립트의 잔여 로그로 재발동하지 않게 한다.
 */
export async function resetTurnState(): Promise<void> {
  const dbFile = process.env.EMILY_DB_PATH ?? path.join(process.cwd(), 'data', 'emily.db');
  const url = `file:${dbFile.replace(/\\/g, '/')}`;
  const client = createClient({ url });
  try {
    const sql = `UPDATE user_state SET week_number = 1, weekly_plan = NULL, pending_events = '[]', seen_events = '[]'
      WHERE slot_id IN (
        SELECT id FROM save_slots WHERE active = 1 OR id = 0
      )`;
    const affectionSql = `UPDATE emily_state SET affection = 30
      WHERE slot_id IN (
        SELECT id FROM save_slots WHERE active = 1 OR id = 0
      )`;
    const logsSql = `DELETE FROM action_logs
      WHERE slot_id IN (
        SELECT id FROM save_slots WHERE active = 1 OR id = 0
      )`;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        await client.execute(sql);
        await client.execute(affectionSql);
        await client.execute(logsSql);
        return;
      } catch (e) {
        if (attempt === 7) throw e;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  } finally {
    client.close();
  }
}
