import {
  type ActiveEffect,
  type BattleCommand,
  type BattleState,
  type BattleTuning,
  DEFAULT_BATTLE_TUNING,
  type EmilyCombatant,
  type EnemyCombatant,
  type GroundActionType,
  type MonsterDef,
  type SkillDef,
  monsterSkills,
  statMod,
} from "@/lib/game/adventure-defs";

/** D&D 5e 능력치 수정치 (re-export — UI/테스트 공용 단일 진입점) */
export { statMod };

/** 에밀리 7스탯 (snake_case — getEmilyState 반환 형태와 동일) */
export interface EmilyStatsRecord {
  energy: number;
  affection: number;
  knowledge: number;
  wisdom: number;
  strength: number;
  ether_sensitivity: number;
  self_control: number;
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/**
 * 에밀리 파생 전투 스탯 (D&D 모디파이어 준용).
 * maxMp는 knowledge(INT)/wisdom(WIS) 파생 — 장비 보너스 훅(equipBonus)은 향후 확장용으로 항상 0.
 */
export function deriveEmilyCombat(
  stats: EmilyStatsRecord,
  level: number,
  equipBonusMp = 0
): EmilyCombatant {
  const maxHp = 60 + level * 20 + Math.floor(stats.strength / 2);
  const maxMp = clamp(
    12 + statMod(stats.knowledge) * 3 + statMod(stats.wisdom) * 3 + equipBonusMp,
    5,
    80
  );
  return {
    hp: maxHp,
    maxHp,
    mp: maxMp,
    maxMp,
    attack: 10 + level * 3 + Math.floor(stats.strength / 2),
    magic: 8 + Math.floor(stats.ether_sensitivity / 2) + level * 2,
    defense: 5 + Math.floor(stats.wisdom / 5) + level,
    speed: Math.floor(stats.energy / 3 + stats.self_control / 4) + level,
  };
}

// ---------- 동적 조우 확률 ----------

export interface EncounterPlanEntry {
  monsterId: string;
  monsterName: string;
  weight: number;
  /** P(몬스터 선택 | 조우) × P(조우) — 표시용 최종 백분율 분모 */
  pct: number;
  levelGap: number;
  affinity: number;
}

export interface EncounterPlan {
  /** 이번 턴 조우 확률 (0~1) */
  pTotal: number;
  entries: EncounterPlanEntry[];
}

interface AffinitySource {
  strength: number;
  ether_sensitivity: number;
}

function affinityBaseStat(mon: MonsterDef): keyof AffinitySource {
  return mon.attribute === "beast" ? "strength" : "ether_sensitivity";
}

/** 몬스터별 유효 가중치와 최종 조우 계획을 계산한다 (순수 함수 — 단위 테스트 대상). */
export function computeEncounterPlan(opts: {
  candidates: MonsterDef[];
  danger: number;
  rate: number;
  emilyLevel: number;
  stats: AffinitySource;
  ownedSkills: Record<string, number>;
  getSkill: (id: string) => SkillDef | undefined;
  tuning: BattleTuning;
}): EncounterPlan | null {
  const { candidates, danger, rate, emilyLevel, stats, ownedSkills, getSkill, tuning } = opts;
  if (candidates.length === 0) return null;

  let sumNeutral = 0;
  const weighted = candidates.map((mon) => {
    const neutral = Math.max(0, mon.spawn_weight ?? 30) * danger;
    sumNeutral += neutral;
    const gapFactor =
      mon.level === undefined
        ? 1
        : clamp(1 - (emilyLevel - mon.level) * tuning.level_gap_factor, tuning.level_gap_min, tuning.level_gap_max);
    const base = stats[affinityBaseStat(mon)];
    const affinity = 1 + (base - 50) / tuning.affinity_div;
    let mult = 1;
    for (const [skillId, rank] of Object.entries(ownedSkills)) {
      const def = getSkill(skillId);
      if (!def?.encounter_mult?.length || rank < 1) continue;
      mult *= def.encounter_mult[Math.min(rank, def.encounter_mult.length) - 1] ?? 1;
    }
    return { mon, neutral, w: neutral * gapFactor * affinity * mult, gapFactor, affinity };
  });

  const sumW = weighted.reduce((s, x) => s + x.w, 0);
  if (sumW <= 0 || sumNeutral <= 0) return null;

  const pTotal = clamp(rate * Math.pow(sumW / sumNeutral, tuning.damp), tuning.rate_cap_min, tuning.rate_cap_max);

  return {
    pTotal,
    entries: weighted.map((x) => ({
      monsterId: x.mon.id,
      monsterName: x.mon.name,
      weight: x.w,
      pct: (x.w / sumW) * pTotal,
      levelGap: x.gapFactor,
      affinity: x.affinity,
    })),
  };
}

/** 조우 계획에서 몬스터를 가중치 샘플링한다. */
export function pickMonsterFromPlan(plan: EncounterPlan, rng: () => number = Math.random): string {
  let roll = rng() * plan.entries.reduce((s, e) => s + e.weight, 0);
  for (const e of plan.entries) {
    roll -= e.weight;
    if (roll <= 0) return e.monsterId;
  }
  return plan.entries[plan.entries.length - 1].monsterId;
}

// ---------- 전투 상태 구성 ----------

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** 지속 효과가 반영된 실효 스탯 */
function effStat(base: number, effects: ActiveEffect[], stat: ActiveEffect["stat"]): number {
  let v = base;
  for (const e of effects) {
    if (e.stat !== stat) continue;
    v += e.unit === "flat" ? e.value : (base * e.value) / 100;
  }
  return Math.max(0, Math.round(v));
}

export interface StartBattleOpts {
  monster: MonsterDef;
  locationId: string;
  action: GroundActionType;
  emilyCombat: EmilyCombatant;
  /** 활동 간 이월된 잔여 MP. 미지정 시 maxMp */
  carryMp?: number;
}

/** 전투 상태 생성. 적이 더 빠르면 선공을 진행한 뒤의 상태를 반환한다. */
export function startBattle(opts: StartBattleOpts, ctx?: ResolveCtx): BattleState {
  const { monster, locationId, action, emilyCombat } = opts;
  const skills = monsterSkills(monster);
  const cooldowns: Record<string, number> = {};
  for (const s of skills) cooldowns[s.skill_id] = 0;

  const emily: EmilyCombatant = {
    ...emilyCombat,
    mp: clamp(opts.carryMp ?? emilyCombat.maxMp, 0, emilyCombat.maxMp),
  };
  const enemy: EnemyCombatant = {
    id: monster.id,
    name: monster.name,
    level: monster.level,
    hp: monster.stats.hp,
    maxHp: monster.stats.hp,
    attack: monster.stats.attack,
    magic: monster.stats.magic,
    defense: monster.stats.defense,
    speed: monster.stats.speed,
    skills,
    cooldowns,
  };

  const state: BattleState = {
    locationId,
    action,
    round: 1,
    turn: emily.speed >= enemy.speed ? "emily" : "enemy",
    emilyDoubleUsed: false,
    guarding: false,
    emily,
    enemy,
    effectsOnEmily: [],
    effectsOnEnemy: [],
    logs: [`${monster.name}이(가) 나타났다!`],
    finished: false,
  };

  if (state.turn === "enemy" && !state.finished) {
    runEnemyPhase(state, defaultResolveCtx(ctx));
  }
  return state;
}

// ---------- 커맨드 해석 ----------

export interface ResolveCtx {
  stats: EmilyStatsRecord;
  level: number;
  rankOf: (skillId: string) => number;
  getSkill: (id: string) => SkillDef | undefined;
  tuning: BattleTuning;
  /** item 커맨드용 사전 조회값 (서버에서 인벤토리 확인 후 주입) */
  mpItemAmount?: number;
  rng?: () => number;
}

function defaultResolveCtx(ctx?: ResolveCtx): ResolveCtx {
  return (
    ctx ?? {
      stats: {
        energy: 50,
        affection: 50,
        knowledge: 50,
        wisdom: 50,
        strength: 50,
        ether_sensitivity: 50,
        self_control: 50,
      },
      level: 1,
      rankOf: () => 1,
      getSkill: () => undefined,
      tuning: { ...DEFAULT_BATTLE_TUNING },
    }
  );
}

/** 스킬 원시 위력 = base[rank-1] + Σ(stat_scaling×스탯) + level_scaling×레벨 */
function skillPower(skill: SkillDef, rank: number, source: EmilyStatsRecord | EnemyCombatant, level: number): number {
  let power = skill.base_damage?.[rank - 1] ?? skill.heal?.[rank - 1] ?? 0;
  if (skill.stat_scaling) {
    for (const [key, ratio] of Object.entries(skill.stat_scaling)) {
      let statValue = 0;
      if (key === "strength") statValue = "attack" in source ? source.attack : (source as EmilyStatsRecord).strength ?? 0;
      else if (key === "ether_sensitivity") statValue = "magic" in source ? source.magic : (source as EmilyStatsRecord).ether_sensitivity ?? 0;
      else if (key === "wisdom") statValue = "defense" in source ? source.defense : (source as EmilyStatsRecord).wisdom ?? 0;
      else statValue = (source as EmilyStatsRecord)[key as keyof EmilyStatsRecord] ?? 0;
      power += ratio * statValue;
    }
  }
  power += (skill.level_scaling ?? 0) * level;
  return power;
}

function dealDamage(raw: number, defenseEffective: number, guardMult: number, guarded: boolean): number {
  const mitigated = raw - defenseEffective * 0.5;
  return Math.max(1, Math.round(Math.max(0, mitigated) * (guarded ? guardMult : 1)));
}

function applyEffects(
  target: ActiveEffect[],
  skill: SkillDef,
  rank: number,
  label: string
): void {
  if (!skill.effects) return;
  for (const e of skill.effects) {
    target.push({
      stat: e.stat as ActiveEffect["stat"],
      value: e.value[rank - 1] ?? 0,
      unit: e.unit,
      roundsLeft: e.duration ?? 1,
      label,
    });
  }
}

function tickEffects(effects: ActiveEffect[], logs: string[], ownerName: string): void {
  for (const e of effects) e.roundsLeft -= 1;
  for (let i = effects.length - 1; i >= 0; i--) {
    if (effects[i].roundsLeft <= 0) {
      logs.push(`${ownerName}의 ${effects[i].label} 효과가 사라졌다.`);
      effects.splice(i, 1);
    }
  }
}

/** 적 행동 1회 (기본 공격 또는 AI 설정에 따른 스킬) */
function enemyActOnce(s: BattleState, ctx: ResolveCtx): void {
  const { rng = Math.random, tuning } = ctx;
  const usable = s.enemy.skills.filter((ai) => (s.enemy.cooldowns[ai.skill_id] ?? 0) <= 0);

  let chosen: { ai: (typeof usable)[number]; skill: SkillDef } | undefined;
  for (const ai of usable) {
    const def = ctx.getSkill(ai.skill_id);
    if (!def) continue;
    const rate = ai.use_rate ?? 0.3;
    if (rng() < rate) {
      chosen = { ai, skill: def };
      break;
    }
  }

  if (!chosen) {
    const atk = effStat(s.enemy.attack, s.effectsOnEnemy, "attack");
    const defEff = effStat(s.emily.defense, s.effectsOnEmily, "defense");
    const dmg = dealDamage(atk * (0.85 + rng() * 0.3), defEff, tuning.guard_multiplier, s.guarding);
    s.emily.hp = Math.max(0, s.emily.hp - dmg);
    s.logs.push(
      `${s.enemy.name}의 공격! ${s.guarding ? "방어로 피해를 줄였다! " : ""}에밀리에게 ${dmg}의 피해!`
    );
    s.guarding = false;
    return;
  }

  const { ai, skill } = chosen;
  s.enemy.cooldowns[ai.skill_id] = ai.cooldown ?? 0;

  if (skill.type === "heal") {
    const amount = Math.round(skillPower(skill, 1, s.enemy, s.enemy.level));
    const healed = Math.min(s.enemy.maxHp - s.enemy.hp, amount);
    s.enemy.hp += healed;
    s.logs.push(`${s.enemy.name}의 ${skill.name}! ${healed} 회복했다.`);
    return;
  }
  if (skill.type === "buff") {
    applyEffects(s.effectsOnEnemy, skill, 1, skill.name);
    s.logs.push(`${s.enemy.name}의 ${skill.name}!`);
    return;
  }
  if (skill.type === "debuff") {
    if (rng() < tuning.enemy_debuff_rate) {
      applyEffects(s.effectsOnEmily, skill, 1, skill.name);
      s.logs.push(`${s.enemy.name}의 ${skill.name}! 에밀리는 효과에 걸렸다!`);
    } else {
      s.logs.push(`${s.enemy.name}의 ${skill.name}! 에밀리는 저항했다!`);
    }
    return;
  }

  // attack
  const raw = skillPower(skill, 1, s.enemy, s.enemy.level);
  const magicBased = Object.keys(skill.stat_scaling ?? {}).includes("ether_sensitivity");
  const defEff = magicBased
    ? effStat(s.emily.magic, s.effectsOnEmily, "magic") * 0.5
    : effStat(s.emily.defense, s.effectsOnEmily, "defense");
  const dmg = dealDamage(raw, defEff, tuning.guard_multiplier, s.guarding);
  s.emily.hp = Math.max(0, s.emily.hp - dmg);
  s.logs.push(`${s.enemy.name}의 ${skill.name}! ${s.guarding ? "방어로 피해를 줄였다! " : ""}에밀리에게 ${dmg}의 피해!`);
  s.guarding = false;
}

/** 적 턴 전체 — SPD 우위 시 연속 행동 포함 */
function runEnemyPhase(s: BattleState, ctx: ResolveCtx): void {
  const { tuning } = ctx;
  enemyActOnce(s, ctx);
  if (s.emily.hp <= 0) {
    finishBattle(s, "lose");
    return;
  }
  const eSpd = effStat(s.enemy.speed, s.effectsOnEnemy, "speed");
  const emSpd = effStat(s.emily.speed, s.effectsOnEmily, "speed");
  if (!s.emilyDoubleUsed && eSpd >= emSpd * tuning.double_action_ratio) {
    s.emilyDoubleUsed = true;
    s.logs.push(`${s.enemy.name}가 빠르게 연속으로 행동한다!`);
    enemyActOnce(s, ctx);
    if (s.emily.hp <= 0) {
      finishBattle(s, "lose");
      return;
    }
  }
  endRound(s);
}

/** 라운드 종료 정리: 효과/쿨다운 감소, 라운드 증가, 턴 초기화 */
function endRound(s: BattleState): void {
  tickEffects(s.effectsOnEnemy, s.logs, `${s.enemy.name}`);
  tickEffects(s.effectsOnEmily, s.logs, "에밀리");
  for (const id of Object.keys(s.enemy.cooldowns)) {
    if ((s.enemy.cooldowns[id] ?? 0) > 0) s.enemy.cooldowns[id] -= 1;
  }
  s.round += 1;
  s.turn = "emily";
  s.emilyDoubleUsed = false;
}

function finishBattle(s: BattleState, result: "win" | "lose" | "flee"): void {
  s.finished = true;
  s.result = result;
  if (result === "win") s.logs.push(`${s.enemy.name}을(를) 쓰러뜨렸다!`);
  else if (result === "lose") s.logs.push("에밀리는 쓰러졌다…!");
  else s.logs.push("무사히 도망쳤다!");
}

/**
 * 플레이어 커맨드 1회 해석 (순수 함수).
 * 연속 행동 조건 충족 시 적 반격 없이 에밀리 턴을 유지한 상태로 반환한다.
 * 그 외에는 적 반격까지 1회 교환을 처리한다.
 */
export function resolvePlayerCommand(
  prev: BattleState,
  cmd: BattleCommand,
  ctx: ResolveCtx
): BattleState {
  if (prev.finished || prev.turn !== "emily") return prev;
  const s = clone(prev);
  const { rng = Math.random, tuning } = ctx;
  const emSpd = effStat(s.emily.speed, s.effectsOnEmily, "speed");
  const eSpd = effStat(s.enemy.speed, s.effectsOnEnemy, "speed");

  if (cmd.type === "flee") {
    if (rng() < tuning.flee_base_rate) {
      finishBattle(s, "flee");
      return s;
    }
    s.logs.push("도망에 실패했다!");
    runEnemyPhase(s, ctx);
    return s;
  }

  if (cmd.type === "guard") {
    s.guarding = true;
    s.logs.push("에밀리는 몸을 웅크렸다.");
  } else if (cmd.type === "item") {
    const amount = ctx.mpItemAmount ?? 0;
    if (amount <= 0) {
      s.logs.push("아무 효과도 없었다.");
      return s;
    }
    const restored = Math.min(s.emily.maxMp - s.emily.mp, amount);
    s.emily.mp += restored;
    s.logs.push(`아이템을 사용해 MP를 ${restored} 회복했다!`);
  } else if (cmd.type === "attack") {
    const atk = effStat(s.emily.attack, s.effectsOnEmily, "attack");
    const defEff = effStat(s.enemy.defense, s.effectsOnEnemy, "defense");
    const dmg = dealDamage(atk * (0.85 + rng() * 0.3), defEff, 1, false);
    s.enemy.hp = Math.max(0, s.enemy.hp - dmg);
    s.logs.push(`에밀리의 공격! ${s.enemy.name}에게 ${dmg}의 피해!`);
    if (s.enemy.hp <= 0) {
      finishBattle(s, "win");
      return s;
    }
  } else {
    const skill = ctx.getSkill(cmd.skillId);
    const rank = ctx.rankOf(cmd.skillId);
    if (!skill || !rank || rank < 1) {
      s.logs.push("그런 스킬은 알 수 없다.");
      return s;
    }
    if (skill.type !== "buff" || skill.target === "self") {
      const cost = skill.cost?.energy ?? 0;
      if (cost > 0 && s.emily.mp < cost) {
        s.logs.push("MP가 부족하다!");
        return s;
      }
    }
    if (skill.type === "attack") {
      const raw = skillPower(skill, rank, ctx.stats, ctx.level);
      const magicBased = Object.keys(skill.stat_scaling ?? {}).includes("ether_sensitivity");
      const defEff = magicBased
        ? effStat(s.enemy.magic, s.effectsOnEnemy, "magic") * 0.5
        : effStat(s.enemy.defense, s.effectsOnEnemy, "defense");
      const dmg = dealDamage(raw, defEff, 1, false);
      s.enemy.hp = Math.max(0, s.enemy.hp - dmg);
      s.logs.push(`${skill.name}! ${s.enemy.name}에게 ${dmg}의 피해!`);
      if (s.enemy.hp <= 0) {
        finishBattle(s, "win");
        return s;
      }
    } else if (skill.type === "heal") {
      const amount = Math.round(skillPower(skill, rank, ctx.stats, ctx.level));
      const healed = Math.min(s.emily.maxHp - s.emily.hp, amount);
      s.emily.hp += healed;
      s.logs.push(`${skill.name}! 에밀리는 ${healed} 회복했다.`);
    } else if (skill.type === "debuff") {
      const chance = clamp(
        tuning.debuff_base_rate + statMod(ctx.stats.wisdom) * tuning.debuff_per_mod,
        tuning.debuff_cap_min,
        tuning.debuff_cap_max
      );
      if (rng() < chance) {
        applyEffects(s.effectsOnEnemy, skill, rank, skill.name);
        s.logs.push(`${skill.name}! ${s.enemy.name}는 효과에 걸렸다!`);
      } else {
        s.logs.push(`${skill.name}! 그러나 ${s.enemy.name}는 저항했다!`);
      }
    } else {
      applyEffects(s.effectsOnEmily, skill, rank, skill.name);
      s.logs.push(`${skill.name}!`);
    }
  }

  // 연속 행동 판정 (라운드당 1회)
  if (!s.emilyDoubleUsed && emSpd >= eSpd * tuning.double_action_ratio) {
    s.emilyDoubleUsed = true;
    s.logs.push("에밀리가 빠르게 연속으로 행동한다!");
    return s;
  }

  runEnemyPhase(s, ctx);
  return s;
}

// ---------- 헤드리스 자동 배틀 ----------

/** 자동 배틀: 체력이 위험하면 보유 회복 스킬을 쓰고 그 외엔 기본공격으로 자동 진행한다. */
export function runAutoBattle(
  initial: BattleState,
  ctx: ResolveCtx,
  maxRounds = 60
): BattleState {
  let s = initial;
  while (!s.finished && s.round <= maxRounds) {
    let cmd: BattleCommand = { type: "attack" };
    const healSkill = findOwnedHealSkill(ctx);
    if (
      healSkill &&
      s.emily.hp / s.emily.maxHp < 0.35 &&
      s.emily.mp >= (ctx.getSkill(healSkill)?.cost?.energy ?? Infinity)
    ) {
      cmd = { type: "skill", skillId: healSkill };
    }
    s = resolvePlayerCommand(s, cmd, ctx);
  }
  if (!s.finished) finishBattle(s, "flee");
  return s;
}

function findOwnedHealSkill(ctx: ResolveCtx): string | undefined {
  for (const id of ["SK_SELF_HEAL"]) {
    const skill = ctx.getSkill(id);
    if (skill && ctx.rankOf(id) >= 1) return id;
  }
  return undefined;
}
