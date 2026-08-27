"use client";

import { useEffect, useState } from "react";
import { Map as MapIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadMetadataJson } from "@/app/actions";
import { AdventureMapFlowchart } from "@/components/adventure-map-flowchart";
import type { AdventureMetadataFile } from "@/lib/game/adventure-defs";

export function AdventureMapMockup() {
  const [file, setFile] = useState<AdventureMetadataFile | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);

  useEffect(() => {
    loadMetadataJson("adventure").then((res) => {
      if (res.ok && res.data) {
        const parsed = JSON.parse(res.data) as AdventureMetadataFile;
        setFile(parsed);
        setSelectedIdx(0);
      }
    });
  }, []);

  if (!file) {
    return <div className="p-8 text-sm text-muted-foreground">지도 데이터를 불러오는 중…</div>;
  }

  const locations = file.maps[0]?.locations ?? [];
  const selected = selectedIdx >= 0 ? locations[selectedIdx] : undefined;

  return (
    <div className="grid gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">지도 흐름도 (디자인 목업)</h2>
        <p className="text-sm text-muted-foreground">
          시작 지점(home)에서 트리/흐름도 형태로 연결을 표시합니다. 노드 클릭으로 편집 대상을
          선택하고, 노드의 휴지통·엣지의 ×로 삭제할 수 있습니다.
        </p>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2">
            <MapIcon className="size-5" /> 지도 흐름도
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">일반 지역</Badge>
            <Badge variant="secondary">사냥터</Badge>
            <Badge variant="secondary">던전</Badge>
            <Badge variant="secondary">숨겨진 던전(점선)</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <AdventureMapFlowchart
            locations={locations}
            selectedIdx={selectedIdx}
            onSelect={setSelectedIdx}
            onAddStartLocation={() => {
              const loc = {
                id: "",
                name: "",
                description: "",
                region: "village",
                connections: [],
              };
              setFile((prev) => {
                if (!prev) return prev;
                setSelectedIdx(locations.length);
                return {
                  ...prev,
                  maps: prev.maps.map((m, i) =>
                    i === 0 ? { ...m, locations: [...m.locations, loc] } : m
                  ),
                };
              });
            }}
            onAddChild={(parentIdx) => {
              const parent = locations[parentIdx];
              if (!parent) return;
              const used = new Set(locations.map((l) => l.id));
              let n = 1;
              while (used.has(`new_loc_${n}`)) n++;
              const childId = `new_loc_${n}`;
              const loc = {
                id: childId,
                name: "",
                description: "",
                region: "village",
                connections: parent.id ? [parent.id] : [],
              };
              setFile((prev) => {
                if (!prev) return prev;
                setSelectedIdx(locations.length);
                return {
                  ...prev,
                  maps: prev.maps.map((m, i) =>
                    i === 0
                      ? {
                          ...m,
                          locations: [
                            ...m.locations.map((l, j) =>
                              j === parentIdx
                                ? {
                                    ...l,
                                    connections: Array.from(
                                      new Set([...(l.connections ?? []), childId])
                                    ),
                                  }
                                : l
                            ),
                            loc,
                          ],
                        }
                      : m
                  ),
                };
              });
            }}
            onAddLocation={() =>
              setFile((prev) => {
                if (!prev) return prev;
                setSelectedIdx(locations.length);
                return {
                  ...prev,
                  maps: prev.maps.map((m, i) =>
                    i === 0
                      ? {
                          ...m,
                          locations: [
                            ...m.locations,
                            {
                              id: "",
                              name: "",
                              description: "",
                              region: "village",
                              connections: [],
                            },
                          ],
                        }
                      : m
                  ),
                };
              })
            }
            onDeleteLocation={(idx) => {
              setFile((prev) => {
                if (!prev) return prev;
                const next = prev.maps[0].locations.filter((_, i) => i !== idx);
                if (selectedIdx === idx) {
                  setSelectedIdx(next.length ? Math.min(idx, next.length - 1) : -1);
                }
                return {
                  ...prev,
                  maps: prev.maps.map((m, i) => (i === 0 ? { ...m, locations: next } : m)),
                };
              });
            }}
            onDeleteConnection={(aId, bId) => {
              setFile((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  maps: prev.maps.map((m, i) =>
                    i === 0
                      ? {
                          ...m,
                          locations: m.locations.map((l) =>
                            l.id === aId || l.id === bId
                              ? {
                                  ...l,
                                  connections: (l.connections ?? []).filter(
                                    (c) => c !== aId && c !== bId
                                  ),
                                }
                              : l
                          ),
                        }
                      : m
                  ),
                };
              });
            }}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">선택된 지역</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {selected ? (
              <>
                <p>
                  <span className="text-muted-foreground">이름:</span> {selected.name || "이름 없음"}
                </p>
                <p>
                  <span className="text-muted-foreground">id:</span> {selected.id}
                </p>
                <p>
                  <span className="text-muted-foreground">지역 분류:</span> {selected.region}
                </p>
                <p>
                  <span className="text-muted-foreground">연결 지역:</span>{" "}
                  {(selected.connections ?? []).length > 0
                    ? selected.connections.join(", ")
                    : "없음"}
                </p>
                <p>
                  <span className="text-muted-foreground">사냥터:</span>{" "}
                  {selected.ground ? "예" : "아니오"}
                </p>
                <p>
                  <span className="text-muted-foreground">숨겨진 던전 연결:</span>{" "}
                  {selected.ground?.hidden_dungeon ?? "없음"}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">노드를 선택해 주세요.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}