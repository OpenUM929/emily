import type {
  BackgroundDef,
  NpcDef,
} from "@/lib/game/event-defs";

export type ScriptLine =
  | { type: "background"; image: string; fade: boolean }
  | { type: "delay"; ms: number }
  | { type: "dialogue"; npcId?: string; npcName: string; text: string }
  | { type: "monologue"; npcId?: string; npcName: string; text: string }
  | { type: "narration"; text: string };

/**
 * 라인 단위 스크립트 DSL 파서.
 * npcs/backgrounds는 호출부에서 주입한다(클라이언트·서버 공용, fs 비의존).
 * - /배경 [/fade] @id|경로 : 배경 전환. @ 뒤는 배경 id(레지스트리) 또는 이미지 경로
 * - /delay 200 : 대기(ms)
 * - /대사 @NPC 본문 : 대화 (NPC는 레지스트리 name/id로 해석)
 * - /독백 @NPC 본문 : 독백/속마음
 * - /설명 본문 : 내레이션 (화자 없음)
 * - # 주석 : 무시
 * 파싱에 실패한 라인은 건너뛴다(크래시 없음). 실패 원인은 validateScript에서 반환.
 */
export function parseScript(
  lines: string[],
  npcs: NpcDef[],
  backgrounds: BackgroundDef[]
): ScriptLine[] {
  const result: ScriptLine[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [cmd, ...restTokens] = line.split(/\s+/);
    const rest = line.slice(cmd.length).trim();

    if (cmd === "/배경") {
      const fade = restTokens.includes("/fade");
      const at = restTokens.find((t) => t.startsWith("@"));
      if (!at) continue;
      const ref = at.slice(1);
      const bg = backgrounds.find((b) => b.id === ref);
      result.push({ type: "background", image: bg?.image ?? ref, fade });
      continue;
    }

    if (cmd === "/delay") {
      const ms = Number.parseInt(rest, 10);
      if (Number.isNaN(ms) || ms < 0) continue;
      result.push({ type: "delay", ms });
      continue;
    }

    if (cmd === "/대사" || cmd === "/독백") {
      const at = restTokens.find((t) => t.startsWith("@"));
      if (!at) continue;
      const npcName = at.slice(1);
      const npc = npcs.find((n) => n.name === npcName || n.id === npcName);
      const text = rest.slice(rest.indexOf(at) + at.length).trim();
      const lineObj = {
        npcId: npc?.id,
        npcName: npc?.name ?? npcName,
        text,
      };
      result.push(cmd === "/독백" ? { type: "monologue", ...lineObj } : { type: "dialogue", ...lineObj });
      continue;
    }

    if (cmd === "/설명") {
      if (!rest) continue;
      result.push({ type: "narration", text: rest });
      continue;
    }
    // 미지 명령은 건너뜀
  }
  return result;
}

/** 스크립트 문법 검증. 오류 메시지 배열을 반환 (없으면 빈 배열). 제작 화면 저장 시 사용. */
export function validateScript(
  lines: string[],
  npcs: NpcDef[],
  backgrounds: BackgroundDef[]
): string[] {
  const errors: string[] = [];
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const [cmd, ...restTokens] = line.split(/\s+/);
    const rest = line.slice(cmd.length).trim();

    if (cmd === "/배경") {
      const at = restTokens.find((t) => t.startsWith("@"));
      if (!at) return errors.push(`${lineNo}행: /배경에 @배경id 또는 이미지 경로가 필요합니다.`);
      const ref = at.slice(1);
      const bg = backgrounds.find((b) => b.id === ref);
      if (!bg && !ref.startsWith("/") && !ref.includes(".")) {
        return errors.push(`${lineNo}행: 배경 '${ref}'을(를) 찾을 수 없습니다.`);
      }
      return;
    }

    if (cmd === "/delay") {
      const ms = Number.parseInt(rest, 10);
      if (Number.isNaN(ms) || ms < 0) return errors.push(`${lineNo}행: /delay는 0 이상의 숫자여야 합니다.`);
      return;
    }

    if (cmd === "/대사" || cmd === "/독백") {
      const at = restTokens.find((t) => t.startsWith("@"));
      if (!at) return errors.push(`${lineNo}행: ${cmd}에 @NPC 이름이 필요합니다.`);
      const npcName = at.slice(1);
      if (!npcs.some((n) => n.name === npcName || n.id === npcName)) {
        return errors.push(`${lineNo}행: NPC '${npcName}'을(를) 찾을 수 없습니다. NPC 탭에서 등록해 주세요.`);
      }
      const text = rest.slice(rest.indexOf(at) + at.length).trim();
      if (!text) return errors.push(`${lineNo}행: ${cmd} 대사 내용이 비어 있습니다.`);
      return;
    }

    if (cmd === "/설명") {
      if (!rest) return errors.push(`${lineNo}행: /설명 내용이 비어 있습니다.`);
      return;
    }

    errors.push(`${lineNo}행: 알 수 없는 명령 '${cmd}'입니다.`);
  });
  return errors;
}
