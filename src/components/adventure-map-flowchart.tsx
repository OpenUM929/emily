"use client";

import { useMemo } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LocationDef } from "@/lib/game/adventure-defs";
import { cn } from "@/lib/utils";

const VIEW_W = 1000;
const VIEW_H = 360;
const NODE_H = 64;
const PAD_X = 110;
const PAD_TOP = 70;
const PAD_BOTTOM = 50;

const REGION_STYLE: Record<string, string> = {
  village: "border-sky-500/70 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  wilds: "border-emerald-500/70 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  ruins: "border-amber-500/70 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  dungeon: "border-violet-500/70 bg-violet-500/10 text-violet-700 dark:text-violet-300",
};

interface GNode {
  index: number;
  id: string;
  x: number;
  y: number;
}
interface GEdge {
  a: number;
  b: number;
  from: number;
  to: number;
  hidden: boolean;
  /** 직교 엘보 경로 + 제거 버튼 위치 */
  path: string;
  midX: number;
  midY: number;
}

function layout(
  locations: LocationDef[],
  hiddenPairs: Set<string>
): { nodes: GNode[]; edges: GEdge[]; isolated: LocationDef[] } {
  const N = locations.length;
  if (N === 0) return { nodes: [], edges: [], isolated: [] };
  const byId = new Map(locations.map((l, i) => [l.id, i]));

  const adj: number[][] = locations.map(() => []);
  const connKeys = new Set<string>();
  locations.forEach((l, i) => {
    (l.connections ?? []).forEach((c) => {
      const j = byId.get(c);
      if (j === undefined) return;
      const a = Math.min(i, j);
      const b = Math.max(i, j);
      const key = `${a}-${b}`;
      if (!connKeys.has(key)) {
        connKeys.add(key);
        adj[a].push(b);
        adj[b].push(a);
      }
    });
  });

  let root = byId.get("home");
  if (root === undefined) {
    let best = 0;
    let bestDeg = -1;
    locations.forEach((_, i) => {
      if (adj[i].length > bestDeg) {
        bestDeg = adj[i].length;
        best = i;
      }
    });
    root = best;
  }

  const parent = new Array<number>(N).fill(-1);
  const level = new Array<number>(N).fill(-1);
  const order: number[] = [];
  const queue = [root];
  parent[root] = -1;
  level[root] = 0;
  while (queue.length) {
    const u = queue.shift()!;
    order.push(u);
    const children = [...adj[u]].sort((a, b) =>
      locations[a].id.localeCompare(locations[b].id)
    );
    for (const v of children) {
      if (level[v] !== -1) continue;
      level[v] = level[u] + 1;
      parent[v] = u;
      queue.push(v);
    }
  }

  const reached = new Set(order);
  const isolated = locations.filter((_, i) => !reached.has(i));

  const childrenOf: number[][] = locations.map(() => []);
  order.forEach((u) => {
    if (parent[u] !== -1) childrenOf[parent[u]].push(u);
  });

  const slot = new Array<number>(N).fill(0);
  let nextSlot = 0;
  const assignSlots = (u: number) => {
    if (childrenOf[u].length === 0) {
      slot[u] = nextSlot++;
    } else {
      childrenOf[u].forEach(assignSlots);
      slot[u] = (slot[childrenOf[u][0]] + slot[childrenOf[u][childrenOf[u].length - 1]]) / 2;
    }
  };
  assignSlots(root);

  const maxLevel = Math.max(0, ...order.map((u) => level[u]));
  const maxSlot = Math.max(1, nextSlot - 1);
  const usableH = VIEW_H - PAD_TOP - PAD_BOTTOM;

  const nodes: GNode[] = locations.map((_, i) => {
    if (!reached.has(i)) return { index: i, id: locations[i].id, x: 0, y: 0 };
    const y = PAD_TOP + (maxLevel === 0 ? 0 : (level[i] / maxLevel) * usableH);
    const x = PAD_X + (slot[i] / maxSlot) * (VIEW_W - PAD_X * 2);
    return { index: i, id: locations[i].id, x, y };
  });

  const treeEdges: { a: number; b: number; from: number; to: number; hidden: boolean }[] = [];
  order.forEach((u) => {
    if (parent[u] === -1) return;
    const a = Math.min(parent[u], u);
    const b = Math.max(parent[u], u);
    treeEdges.push({ a, b, from: parent[u], to: u, hidden: hiddenPairs.has(`${a}-${b}`) });
  });

  const treeKeys = new Set(treeEdges.map((e) => `${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}`));
  connKeys.forEach((key) => {
    if (treeKeys.has(key)) return;
    const [a, b] = key.split("-").map(Number);
    treeEdges.push({ a, b, from: level[a] <= level[b] ? a : b, to: level[a] <= level[b] ? b : a, hidden: false });
  });

  const edges: GEdge[] = treeEdges.map((e) => {
    const na = nodes[e.from];
    const nb = nodes[e.to];
    const top = na.y + NODE_H / 2;
    const bottom = nb.y - NODE_H / 2;
    const mid = (top + bottom) / 2;
    return {
      ...e,
      path: `M ${na.x} ${top} L ${na.x} ${mid} L ${nb.x} ${mid} L ${nb.x} ${bottom}`,
      midX: (na.x + nb.x) / 2,
      midY: mid,
    };
  });

  return { nodes, edges, isolated };
}

interface AdventureMapFlowchartProps {
  locations: LocationDef[];
  selectedIdx: number;
  onSelect: (idx: number) => void;
  onAddStartLocation: () => void;
  onAddChild: (parentIdx: number) => void;
  onAddLocation: () => void;
  onDeleteLocation: (idx: number) => void;
  onDeleteConnection: (aId: string, bId: string) => void;
}

export function AdventureMapFlowchart({
  locations,
  selectedIdx,
  onSelect,
  onAddStartLocation,
  onAddChild,
  onAddLocation,
  onDeleteLocation,
  onDeleteConnection,
}: AdventureMapFlowchartProps) {
  const graph = useMemo(() => {
    const hiddenPairs = new Set<string>();
    locations.forEach((l, i) => {
      if (l.ground?.hidden_dungeon) {
        const j = locations.findIndex((x) => x.id === l.ground!.hidden_dungeon);
        if (j !== -1) hiddenPairs.add(i < j ? `${i}-${j}` : `${j}-${i}`);
      }
    });
    return layout(locations, hiddenPairs);
  }, [locations]);

  if (locations.length === 0) {
    return (
      <div className="flex h-[300px] flex-col items-center justify-center gap-3 rounded-lg border bg-accent/30">
        <p className="text-sm text-muted-foreground">
          시작 지점부터 만들고 계층 하단의 + 버튼으로 지역을 확장하세요.
        </p>
        <Button variant="outline" size="sm" onClick={onAddStartLocation}>
          <Plus /> 시작 지점 추가
        </Button>
      </div>
    );
  }

  return (
    <div className="relative h-[380px] overflow-hidden rounded-lg border bg-accent/30">
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <g className="stroke-muted-foreground/60">
          {graph.edges
            .filter((e) => !e.hidden)
            .map((e) => (
              <path key={`${e.a}-${e.b}`} d={e.path} fill="none" strokeWidth="1.5" />
            ))}
        </g>
        <g className="stroke-violet-600">
          {graph.edges
            .filter((e) => e.hidden)
            .map((e) => (
              <path
                key={`h-${e.a}-${e.b}`}
                d={e.path}
                fill="none"
                strokeWidth="2"
                strokeDasharray="7 5"
              />
            ))}
        </g>
        <g>
          {graph.edges.map((e) => {
            const b = graph.nodes[e.to];
            const bottom = b.y - NODE_H / 2;
            const tipX = b.x;
            const tipY = bottom;
            const cls = e.hidden ? "fill-violet-600" : "fill-muted-foreground";
            const d = `M ${tipX} ${tipY} L ${tipX - 4.5} ${tipY - 8} L ${tipX + 4.5} ${tipY - 8} Z`;
            return <path key={`a-${e.a}-${e.b}`} className={cls} d={d} />;
          })}
        </g>
      </svg>

      {graph.nodes.map((n) => {
        const loc = locations[n.index];
        const isHiddenTarget = locations.some((l) => l.ground?.hidden_dungeon === loc.id);
        const isSelected = n.index === selectedIdx;
        return (
          <div
            key={n.id}
            onClick={() => onSelect(n.index)}
            className={cn(
              "group absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer",
              "flex min-w-[150px] flex-col items-center gap-0.5 rounded-lg border px-3 py-2 shadow-sm transition-all",
              REGION_STYLE[loc.region] ?? "border-foreground/20 bg-background",
              isSelected && "ring-2 ring-primary ring-offset-2"
            )}
            style={{
              left: `${(n.x / VIEW_W) * 100}%`,
              top: `${(n.y / VIEW_H) * 100}%`,
            }}
          >
            <span className="max-w-[170px] truncate text-sm font-semibold">
              {loc.name || "이름 없음"}
            </span>
            <span className="max-w-[170px] truncate font-mono text-[10px] text-muted-foreground">
              {loc.id}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center justify-center gap-1">
              {loc.ground && (
                <span className="rounded bg-secondary px-1.5 text-[10px] leading-4">사냥터</span>
              )}
              {loc.region === "dungeon" && (
                <span className="rounded bg-violet-600 px-1.5 text-[10px] leading-4 text-white">
                  던전
                </span>
              )}
              {isHiddenTarget && (
                <span className="rounded bg-violet-600/80 px-1.5 text-[10px] leading-4 text-white">
                  숨김 던전
                </span>
              )}
            </span>
            <button
              aria-label={`${loc.id} 삭제`}
              onClick={(ev) => {
                ev.stopPropagation();
                onDeleteLocation(n.index);
              }}
              className={cn(
                "absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-opacity hover:text-destructive",
                isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              )}
            >
              <Trash2 className="size-3" />
            </button>
            <button
              aria-label={`${loc.id} 하위 지역 추가`}
              title="하위 지역 추가"
              onClick={(ev) => {
                ev.stopPropagation();
                onAddChild(n.index);
              }}
              className="absolute -bottom-2 left-1/2 flex size-5 -translate-x-1/2 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors hover:text-primary"
            >
              <Plus className="size-3" />
            </button>
          </div>
        );
      })}

      {graph.edges.map((e) => {
        const aId = locations[e.a].id;
        const bId = locations[e.b].id;
        const isSelectedEdge =
          selectedIdx >= 0 &&
          (locations[selectedIdx].id === aId || locations[selectedIdx].id === bId);
        return (
          <button
            key={`del-${e.a}-${e.b}`}
            aria-label={`${aId} ↔ ${bId} 연결 삭제`}
            onClick={() => onDeleteConnection(aId, bId)}
            className={cn(
              "absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border bg-background shadow-sm text-muted-foreground transition-opacity hover:text-destructive",
              "flex size-5 items-center justify-center",
              isSelectedEdge ? "opacity-100" : "opacity-0 hover:opacity-100"
            )}
            style={{
              left: `${(e.midX / VIEW_W) * 100}%`,
              top: `${(e.midY / VIEW_H) * 100}%`,
            }}
          >
            <X className="size-3" />
          </button>
        );
      })}

      {graph.isolated.length > 0 && (
        <div className="absolute inset-x-0 bottom-0 border-t bg-background/80 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur">
          연결이 없는 지역: {graph.isolated.map((l) => l.name || l.id).join(", ")}
        </div>
      )}

      <Button
        variant="outline"
        size="sm"
        onClick={onAddLocation}
        className="absolute bottom-2 right-2"
      >
        <Plus /> 새 지역
      </Button>
    </div>
  );
}