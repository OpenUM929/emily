"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, RotateCcw, Swords, Zap, Shield, Footprints, Wand2, Sword } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Phase = "field" | "appear" | "battle" | "victory" | "defeat" | "fled";
type Cmd = "attack" | "skill_magic" | "skill_heal" | "guard" | "flee";

interface MockMonster {
  id: string;
  name: string;
  emoji: string;
  level: number;
  hp: number;
  atk: number;
  def: number;
  baseWeight: number;
  trait: "야수" | "수생" | "언데드";
  exp: number;
  gold: number;
}

const MONSTERS: MockMonster[] = [
  { id: "wolf", name: "숲 늑대", emoji: "🐺", level: 3, hp: 90, atk: 16, def: 6, baseWeight: 50, trait: "야수", exp: 24, gold: 30 },
  { id: "lake", name: "호수 물괴", emoji: "🫧", level: 5, hp: 150, atk: 21, def: 10, baseWeight: 30, trait: "수생", exp: 40, gold: 52 },
  { id: "ghost", name: "탑의 망령", emoji: "👻", level: 8, hp: 110, atk: 27, def: 5, baseWeight: 15, trait: "언데드", exp: 70, gold: 88 },
];

const EMILY = {
  name: "에밀리",
  maxHp: 120,
  maxMp: 24,
  atk: 22,
  mag: 26,
  def: 12,
  strength: 42,
  ether: 58,
};

const TOTAL_TURNS = 8;
const TICK_MS = 800;

const GROUNDS = [
  { id: "forest_edge", name: "입구의 숲 (위험도 ×1.0)", danger: 1.0, baseRate: 0.45 },
  { id: "lake_front", name: "호수가 (위험도 ×1.15)", danger: 1.15, baseRate: 0.5 },
  { id: "old_tower", name: "오래된 탑 앞 (위험도 ×1.3)", danger: 1.3, baseRate: 0.35 },
];

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function rollDamage(atk: number, def: number) {
  return Math.max(1, Math.round((atk - def) * (0.85 + Math.random() * 0.3)));
}

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

export function AdventureBattleDqMockup() {
  const [phase, setPhase] = useState<Phase>("field");
  const [groundIdx, setGroundIdx] = useState(0);
  const [emilyLevel, setEmilyLevel] = useState(5);
  const [stealth, setStealth] = useState(false);
  const [autoBattle, setAutoBattle] = useState(false);

  const [activityRunning, setActivityRunning] = useState(false);
  const [executedTurns, setExecutedTurns] = useState(0);
  const [fieldLog, setFieldLog] = useState<string[]>([]);

  const [monster, setMonster] = useState<MockMonster>(MONSTERS[0]);
  const [monHp, setMonHp] = useState(MONSTERS[0].hp);
  const [emilyHp, setEmilyHp] = useState(EMILY.maxHp);
  const [emilyMp, setEmilyMp] = useState(EMILY.maxMp);
  const [logs, setLogs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [guarding, setGuarding] = useState(false);
  const [rewards, setRewards] = useState<{ exp: number; gold: number } | null>(null);

  const runIdRef = useRef(0);
  const busyRef = useRef(busy);
  const autoRef = useRef(autoBattle);
  const phaseRef = useRef<Phase>("field");
  const combatRef = useRef({ monHp: MONSTERS[0].hp, emilyHp: EMILY.maxHp, emilyMp: EMILY.maxMp, guarding: false });
  const doCommandRef = useRef<(cmd: Cmd) => Promise<void>>(async () => {});
  const autoKickRef = useRef<(id: number) => void>(() => {});

  busyRef.current = busy;
  autoRef.current = autoBattle;
  phaseRef.current = phase;

  const ground = GROUNDS[groundIdx];

  const weights = useMemo(
    () =>
      MONSTERS.map((m) => {
        const levelGap = clamp(1 - (emilyLevel - m.level) * 0.07, 0.35, 1.9);
        const affinity =
          m.trait === "야수"
            ? 1 + (EMILY.strength - 40) / 200
            : 1 + (EMILY.ether - 55) / 180;
        const skillMod = stealth ? 0.65 : 1;
        return { monster: m, w: m.baseWeight * ground.danger * levelGap * affinity * skillMod, levelGap, affinity };
      }),
    [ground, emilyLevel, stealth]
  );

  const sumW = weights.reduce((s, x) => s + x.w, 0);
  const encounterPct = Math.round(
    clamp(ground.baseRate * ground.danger * (sumW / (95 * ground.danger)) ** 0.4, 0.05, 0.95) * 100
  );

  const pickMonster = useCallback(() => {
    let r = Math.random() * sumW;
    for (const x of weights) {
      r -= x.w;
      if (r <= 0) return x.monster;
    }
    return weights[weights.length - 1].monster;
  }, [weights, sumW]);

  useEffect(() => {
    if (!activityRunning || phase !== "field") return;
    if (executedTurns >= TOTAL_TURNS) {
      setActivityRunning(false);
      return;
    }
    const t = setTimeout(() => {
      setExecutedTurns((n) => n + 1);
      setFieldLog((l) => [`턴 ${Math.min(executedTurns + 1, TOTAL_TURNS)} — 활동 진행 중…`, ...l].slice(0, 6));
    }, TICK_MS);
    return () => clearTimeout(t);
  }, [activityRunning, executedTurns, phase]);

  const pushLog = useCallback((line: string) => {
    setLogs((l) => [...l, line].slice(-14));
  }, []);

  const finishVictory = useCallback(
    async (id: number) => {
      await sleep(500);
      if (runIdRef.current !== id) return;
      const exp = monster.exp + Math.floor(Math.random() * 7);
      const gold = monster.gold + Math.floor(Math.random() * 11);
      pushLog(`${monster.name}을(를) 쓰러뜨렸다!`);
      setPhase("victory");
      setRewards({ exp, gold });
      await sleep(autoRef.current ? 2200 : 2600);
      if (runIdRef.current !== id) return;
      setPhase("field");
      setFieldLog((l) => [`전투 승리 — 경험치 +${exp}, 골드 +${gold}. 잔여 턴 재개`, ...l].slice(0, 6));
    },
    [monster, pushLog]
  );

  const enemyTurn = useCallback(
    async (id: number) => {
      await sleep(650);
      if (runIdRef.current !== id || phaseRef.current !== "battle") return;
      const dmg = Math.round(rollDamage(monster.atk, EMILY.def) * (combatRef.current.guarding ? 0.45 : 1));
      pushLog(
        `${monster.name}의 공격! ${combatRef.current.guarding ? "방어로 피해를 줄였다! " : ""}에밀리에게 ${dmg}의 피해!`
      );
      setGuarding(false);
      combatRef.current.guarding = false;
      combatRef.current.emilyHp -= dmg;
      setEmilyHp(combatRef.current.emilyHp);
      if (combatRef.current.emilyHp <= 0) {
        await sleep(600);
        if (runIdRef.current !== id) return;
        pushLog("에밀리는 쓰러졌다…!");
        setPhase("defeat");
        setActivityRunning(false);
      }
    },
    [monster, pushLog]
  );

  async function handleCommand(cmd: Cmd) {
    if (busyRef.current || phase !== "battle") return;
    const id = runIdRef.current;
    setBusy(true);

    if (cmd === "attack") {
      const dmg = rollDamage(EMILY.atk, monster.def);
      pushLog(`에밀리의 공격! ${monster.name}에게 ${dmg}의 피해!`);
      combatRef.current.monHp -= dmg;
      setMonHp(combatRef.current.monHp);
      if (combatRef.current.monHp <= 0) {
        await finishVictory(id);
        setBusy(false);
        return;
      }
    } else if (cmd === "skill_magic") {
      if (combatRef.current.emilyMp >= 6) {
        combatRef.current.emilyMp -= 6;
        setEmilyMp(combatRef.current.emilyMp);
        const dmg = Math.round((rollDamage(EMILY.mag, monster.def) + 10) * 1.15);
        pushLog(`마법 화살! ${monster.name}에게 ${dmg}의 피해!`);
        combatRef.current.monHp -= dmg;
        setMonHp(combatRef.current.monHp);
        if (combatRef.current.monHp <= 0) {
          await finishVictory(id);
          setBusy(false);
          return;
        }
      } else {
        pushLog("MP가 부족하다!");
      }
    } else if (cmd === "skill_heal") {
      if (combatRef.current.emilyMp >= 8) {
        combatRef.current.emilyMp -= 8;
        setEmilyMp(combatRef.current.emilyMp);
        const heal = 34;
        pushLog(`치유의 빛! 에밀리는 ${heal} 회복했다.`);
        combatRef.current.emilyHp = Math.min(EMILY.maxHp, combatRef.current.emilyHp + heal);
        setEmilyHp(combatRef.current.emilyHp);
      } else {
        pushLog("MP가 부족하다!");
      }
    } else if (cmd === "guard") {
      pushLog("에밀리는 몸을 웅크렸다.");
      combatRef.current.guarding = true;
      setGuarding(true);
    } else if (cmd === "flee") {
      if (Math.random() < 0.7) {
        pushLog("무사히 도망쳤다!");
        await sleep(500);
        if (runIdRef.current !== id) return;
        setPhase("fled");
        await sleep(1400);
        if (runIdRef.current !== id) return;
        setPhase("field");
        setFieldLog((l) => ["몬스터에서 도망 — 잔여 턴 재개", ...l].slice(0, 6));
        setBusy(false);
        return;
      }
      pushLog("도망에 실패했다!");
    }

    await enemyTurn(id);
    setBusy(false);

    if (autoRef.current && phaseRef.current === "battle" && runIdRef.current === id) {
      await sleep(700);
      if (runIdRef.current !== id || phaseRef.current !== "battle") return;
      const options: Cmd[] =
        combatRef.current.emilyHp < 45 && combatRef.current.emilyMp >= 8
          ? ["attack", "attack", "skill_heal"]
          : combatRef.current.emilyMp >= 6
            ? ["attack", "attack", "attack", "skill_magic"]
            : ["attack"];
      void doCommandRef.current(options[Math.floor(Math.random() * options.length)]);
    }
  }

  doCommandRef.current = handleCommand;

  autoKickRef.current = (id: number) => {
    setTimeout(() => {
      if (runIdRef.current !== id || phaseRef.current !== "battle") return;
      void doCommandRef.current("attack");
    }, 600);
  };

  const startEncounter = useCallback(
    async (auto: boolean) => {
      const id = ++runIdRef.current;
      const m = pickMonster();
      setAutoBattle(auto);
      setRewards(null);
      setLogs([]);
      setGuarding(false);
      combatRef.current.guarding = false;
      setMonster(m);
      setMonHp(m.hp);
      combatRef.current.monHp = m.hp;
      setEmilyHp(EMILY.maxHp);
      combatRef.current.emilyHp = EMILY.maxHp;
      setEmilyMp(EMILY.maxMp);
      combatRef.current.emilyMp = EMILY.maxMp;
      setBusy(true);
      setPhase("appear");
      await sleep(1100);
      if (runIdRef.current !== id) return;
      pushLog(`${m.name}이(가) 나타났다!`);
      setPhase("battle");
      setBusy(false);
      if (auto) autoKickRef.current(id);
    },
    [pickMonster, pushLog]
  );

  const resetAll = useCallback(() => {
    runIdRef.current++;
    setPhase("field");
    setActivityRunning(false);
    setExecutedTurns(0);
    setFieldLog([]);
    setLogs([]);
    setRewards(null);
    combatRef.current = { monHp: MONSTERS[0].hp, emilyHp: EMILY.maxHp, emilyMp: EMILY.maxMp, guarding: false };
    setMonHp(MONSTERS[0].hp);
    setEmilyHp(EMILY.maxHp);
    setEmilyMp(EMILY.maxMp);
    setBusy(false);
  }, []);

  const startActivity = useCallback(() => {
    runIdRef.current++;
    setExecutedTurns(0);
    setFieldLog(["활동 시작 — 사냥(자동) 진행"]);
    setActivityRunning(true);
    setPhase("field");
  }, []);

  const pausedByBattle = phase === "appear" || phase === "battle" || phase === "victory";
  const overlayOpen = phase !== "field";

  return (
    <div className="grid gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">DQ식 사냥터 배틀 화면 목업</h2>
        <p className="text-sm text-muted-foreground">
          조우 시 전체 화면 오버레이로 전환되고, 승리·도망 시 잔여 턴이 재개됩니다. 우측 패널에서 동적 조우
          확률(지역·레벨·스킬 개변)을 시뮬레이션할 수 있습니다.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <CardTitle className="flex items-center gap-2">
              <Swords className="size-5" /> 게임 화면 시뮬레이션
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" disabled={activityRunning || overlayOpen} onClick={startActivity}>
                <Play className="size-3.5" /> 활동 시작
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!activityRunning || pausedByBattle}
                onClick={() => void startEncounter(false)}
              >
                조우 시뮬레이션 (수동)
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!activityRunning || pausedByBattle}
                onClick={() => void startEncounter(true)}
              >
                조우 시뮬레이션 (자동)
              </Button>
              <Button size="sm" variant="ghost" onClick={resetAll}>
                <RotateCcw className="size-3.5" /> 리셋
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div
              className={`relative overflow-hidden rounded-xl border bg-muted/40 p-4 transition-[min-height] duration-300 ${
                overlayOpen ? "min-h-[560px]" : ""
              }`}
            >
              <div className={`grid gap-4 transition-opacity duration-300 ${overlayOpen ? "opacity-60" : ""}`}>
                <div className="rounded-lg border bg-card p-4">
                  <p className="text-sm font-semibold">사냥터 활동</p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${(executedTurns / TOTAL_TURNS) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {pausedByBattle
                      ? `일시정지 (${executedTurns}/${TOTAL_TURNS}턴)`
                      : activityRunning
                        ? `실행 중 (${executedTurns}/${TOTAL_TURNS}턴)`
                        : executedTurns > 0
                          ? "실행 완료"
                          : "대기 중"}
                  </p>
                  <ul className="mt-2 grid gap-0.5 text-xs text-muted-foreground">
                    {fieldLog.map((l, i) => (
                      <li key={i}>› {l}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {overlayOpen && (
                <div className="absolute inset-0 animate-in fade-in duration-300">
                  <div className="flex h-full flex-col gap-3 bg-black/95 p-4 text-white">
                    {phase === "appear" && (
                      <div className="flex h-full min-h-72 flex-col items-center justify-center gap-4">
                        <span className="animate-in zoom-in duration-500 text-7xl">{monster.emoji}</span>
                        <p className="animate-in fade-in slide-in-from-bottom-2 text-lg font-semibold tracking-widest">
                          {monster.name}이(가) 나타났다!
                        </p>
                      </div>
                    )}

                    {(phase === "battle" || phase === "fled") && (
                      <>
                        <div className="relative flex min-h-32 flex-1 flex-col items-center justify-center">
                          <span className={`text-7xl transition-transform duration-200 ${busy ? "translate-x-1 scale-105" : ""}`}>
                            {monster.emoji}
                          </span>
                          <p className="mt-2 text-sm tracking-widest text-white/80">{monster.name}</p>
                          <div className="mt-3 h-2 w-40 overflow-hidden rounded-sm border border-white/70 bg-black/60">
                            <div
                              className={`h-full transition-all duration-300 ${
                                monHp / monster.hp > 0.25 ? "bg-red-400" : "bg-red-600"
                              }`}
                              style={{ width: `${clamp((monHp / monster.hp) * 100, 0, 100)}%` }}
                            />
                          </div>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                          <div className="dq-window rounded-lg p-3">
                            <p className="text-xs tracking-wide text-white/80">
                              {EMILY.name} <span className="ml-1">Lv {emilyLevel}</span>
                            </p>
                            <div className="mt-2 grid grid-cols-[auto_1fr_auto] items-center gap-2 text-xs">
                              <span>HP</span>
                              <div className="h-2.5 overflow-hidden rounded-sm border border-white/70 bg-black/60">
                                <div
                                  className={`h-full transition-all duration-300 ${
                                    emilyHp / EMILY.maxHp > 0.5
                                      ? "bg-emerald-400"
                                      : emilyHp / EMILY.maxHp > 0.25
                                        ? "bg-amber-400"
                                        : "bg-red-500"
                                  }`}
                                  style={{ width: `${clamp((emilyHp / EMILY.maxHp) * 100, 0, 100)}%` }}
                                />
                              </div>
                              <span className="tabular-nums">{Math.max(0, emilyHp)}/{EMILY.maxHp}</span>
                              <span>MP</span>
                              <div className="h-2.5 overflow-hidden rounded-sm border border-white/70 bg-black/60">
                                <div
                                  className="h-full bg-sky-400 transition-all duration-300"
                                  style={{ width: `${(emilyMp / EMILY.maxMp) * 100}%` }}
                                />
                              </div>
                              <span className="tabular-nums">{emilyMp}/{EMILY.maxMp}</span>
                            </div>
                            {guarding && <p className="mt-1.5 text-[11px] text-sky-300">방어 중 — 다음 피해 감소</p>}
                          </div>
                          <div className="dq-window h-28 overflow-y-auto rounded-lg p-3 font-mono text-xs leading-relaxed sm:h-full">
                            {logs.map((l, i) => (
                              <p
                                key={i}
                                className={
                                  i === logs.length - 1
                                    ? "animate-in fade-in slide-in-from-bottom-1 duration-300"
                                    : undefined
                                }
                              >
                                <span className="mr-1 text-emerald-300">›</span>
                                {l}
                              </p>
                            ))}
                          </div>
                        </div>

                        <div className="dq-window flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg px-4 py-3">
                          {([
                            { key: "attack", label: "공격", icon: Sword },
                            { key: "skill_magic", label: "마법 화살 (MP 6)", icon: Wand2 },
                            { key: "skill_heal", label: "치유의 빛 (MP 8)", icon: Zap },
                            { key: "guard", label: "방어", icon: Shield },
                            { key: "flee", label: "도망", icon: Footprints },
                          ] as const).map(({ key, label, icon: Icon }) => (
                            <button
                              key={key}
                              disabled={busy}
                              onClick={() => void doCommandRef.current(key as Cmd)}
                              className="group flex items-center gap-1.5 text-sm font-medium tracking-wide text-white disabled:opacity-50 enabled:hover:text-emerald-300"
                            >
                              <Icon className="size-3.5 opacity-70" />
                              {label}
                              <span className="hidden animate-pulse text-emerald-300 group-enabled:group-hover:inline">
                                ▶
                              </span>
                            </button>
                          ))}
                          <Badge variant="secondary" className="ml-auto border border-white/30 bg-transparent text-white/70">
                            자동 배틀 {autoBattle ? "ON — 관전" : "OFF — 직접 선택"}
                          </Badge>
                        </div>
                      </>
                    )}

                    {phase === "fled" && (
                      <div className="flex h-full min-h-72 flex-1 flex-col items-center justify-center gap-3">
                        <Footprints className="size-8 text-white/70" />
                        <div className="dq-window rounded-lg px-6 py-4 text-center text-sm">
                          <p>무사히 도망쳤다!</p>
                          <p className="mt-1 text-xs text-white/60">잔여 턴 재개…</p>
                        </div>
                      </div>
                    )}

                    {phase === "victory" && rewards && (
                      <div className="flex h-full min-h-72 flex-1 flex-col items-center justify-center gap-3">
                        <p className="animate-in zoom-in duration-300 text-lg font-semibold tracking-widest">VICTORY!</p>
                        <div className="dq-window animate-in fade-in slide-in-from-bottom-2 rounded-lg px-6 py-4 text-center text-sm leading-relaxed">
                          <p>경험치를 {rewards.exp} 손에 넣었다!</p>
                          <p>골드를 {rewards.gold} 문 지불받았다!</p>
                          <p className="mt-2 text-xs text-white/60">잔여 턴 재개 중…</p>
                        </div>
                      </div>
                    )}

                    {phase === "defeat" && (
                      <div className="flex h-full min-h-72 flex-1 flex-col items-center justify-center gap-3">
                        <p className="animate-in fade-in text-lg font-semibold tracking-widest">눈앞이 캄캄해졌다…</p>
                        <div className="dq-window rounded-lg px-6 py-4 text-center text-sm">
                          <p>활동이 중단되었습니다.</p>
                          <p className="mt-1 text-xs text-white/60">전투 패배 — 남은 턴 소실</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>HP 바: 안전(녹색) → 경고(노랑) → 위험(빨강)</span>
              <span>·</span>
              <span>메시지 윈도우: DQ식 로그 (최근 줄 강조)</span>
              <span>·</span>
              <span>커맨드: hover 시 ▶ 커서</span>
            </div>
          </CardContent>
        </Card>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">동적 조우 확률 시뮬레이터</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <label className="text-sm font-medium">지역 (danger 배율)</label>
                <Select value={String(groundIdx)} onValueChange={(v) => setGroundIdx(Number(v))}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GROUNDS.map((g, i) => (
                      <SelectItem key={g.id} value={String(i)}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <label className="text-sm font-medium">
                  에밀리 레벨: <span className="font-mono">{emilyLevel}</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={14}
                  value={emilyLevel}
                  onChange={(e) => setEmilyLevel(Number(e.target.value))}
                  className="accent-primary"
                />
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="mock-stealth" checked={stealth} onCheckedChange={(v) => setStealth(v === true)} />
                <label htmlFor="mock-stealth" className="text-sm">
                  은신의 인장 보유 (조우율 ×0.65)
                </label>
              </div>

              <div className="rounded-lg border p-3 text-sm">
                <p className="flex items-center justify-between">
                  <span className="font-medium">이번 턴 조우 확률</span>
                  <span className="font-mono text-base font-semibold text-primary">{encounterPct}%</span>
                </p>
                <table className="mt-3 w-full text-xs">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-1">몬스터</th>
                      <th className="py-1 text-right">기본</th>
                      <th className="py-1 text-right">레벨차</th>
                      <th className="py-1 text-right">친화</th>
                      <th className="py-1 text-right">최종 P</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weights.map(({ monster: m, w, levelGap, affinity }) => (
                      <tr key={m.id} className="border-b last:border-b-0">
                        <td className="py-1.5">
                          {m.emoji} {m.name}
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-muted-foreground">{m.baseWeight}</td>
                        <td className="py-1.5 text-right tabular-nums text-muted-foreground">×{levelGap.toFixed(2)}</td>
                        <td className="py-1.5 text-right tabular-nums text-muted-foreground">×{affinity.toFixed(2)}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums">
                          {Math.round((w / sumW) * encounterPct)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-muted-foreground">
                  산식 예시: w = 기본가중치 × 지역위험도 × 레벨차보정 × 특성친화도 × 스킬보정 · 최종% =
                  P(조우) × P(몬스터선택)
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">설계 메모</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-1.5 text-sm text-muted-foreground">
                <li>· 조우 시 잡 일시정지 → 승리/도망 후 잔여 턴 자동 재개, 패배 시 중단</li>
                <li>· 자동 배틀 ON: 연출 관전(자동 진행), OFF: 매 턴 커맨드 직접 선택</li>
                <li>· 오버레이는 검은 페이드로 진입 — DQ의 전투 개시 전환 감각</li>
                <li>· 실구현 데미지/스킬은 12_02 턴제 엔진(SPD 선턴·2연타·LoL식 스케일링) 사용</li>
                <li>· 본 목업 수치는 전부 더미이며 밸런스는 메타데이터로 관리 예정</li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
