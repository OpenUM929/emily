"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

/** JSON 원시값 종류. null은 "null", 객체/배열은 재귀 노드로 다룬다. */
export type JsonPrimitiveKind = "string" | "number" | "boolean" | "null";

function kindOf(value: unknown): JsonPrimitiveKind {
  if (value === null) return "null";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "string";
}

interface JsonTreeEditorProps {
  value: unknown;
  onChange: (value: unknown) => void;
  depth?: number;
}

/**
 * 재귀 제네릭 JSON 트리 편집기. 객체/배열/원시값을 필드 단위로 편집한다.
 * 값 변경 시 즉시 onChange로 부모 상태를 갱신한다(직렬화는 저장 시).
 */
export function JsonTreeEditor({ value, onChange, depth = 0 }: JsonTreeEditorProps) {
  const [expanded, setExpanded] = useState(true);

  const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
  const isArray = Array.isArray(value);

  if (!isObject && !isArray) {
    return <PrimitiveEditor value={value} onChange={onChange} />;
  }

  const entries = isArray
    ? (value as unknown[]).map((v, i) => ({ key: String(i), value: v }))
    : Object.entries(value as Record<string, unknown>).map(([k, v]) => ({ key: k, value: v }));

  const setKey = (oldKey: string, newKey: string) => {
    if (newKey === oldKey || !newKey.trim()) return;
    if (isArray) return;
    const obj = value as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) next[k === oldKey ? newKey : k] = v;
    onChange(next);
  };

  const setItemValue = (key: string, nextValue: unknown) => {
    if (isArray) {
      const idx = Number(key);
      const arr = [...(value as unknown[])];
      arr[idx] = nextValue;
      onChange(arr);
    } else {
      onChange({ ...(value as Record<string, unknown>), [key]: nextValue });
    }
  };

  const removeItem = (key: string) => {
    if (isArray) {
      const idx = Number(key);
      onChange((value as unknown[]).filter((_, i) => i !== idx));
    } else {
      const obj = { ...(value as Record<string, unknown>) };
      delete obj[key];
      onChange(obj);
    }
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const arr = [...(value as unknown[])];
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    onChange(arr);
  };

  const addItem = () => {
    if (isArray) onChange([...(value as unknown[]), ""]);
    else onChange({ ...(value as Record<string, unknown>), "": "" });
  };

  return (
    <div className="rounded-md border">
      <div className="flex items-center gap-2 border-b bg-muted/30 px-2 py-1">
        <button
          type="button"
          className="text-sm font-medium"
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? "▾" : "▸"} {isArray ? `배열 [${entries.length}]` : `객체 {${entries.length}}`}
        </button>
        <span className="text-xs text-muted-foreground">
          {isArray ? "Array" : "Object"}
        </span>
      </div>

      {expanded && (
        <div className="grid gap-1 p-2">
          {entries.map(({ key, value: itemValue }, i) => (
            <div key={isArray ? i : key} className="flex items-start gap-1.5">
              {isArray ? (
                <span className="mt-1.5 w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                  {i}
                </span>
              ) : (
                <Input
                  value={key}
                  onChange={(e) => setKey(key, e.target.value)}
                  className="w-36 shrink-0 font-mono text-xs"
                />
              )}
              <div className="min-w-0 flex-1">
                <JsonTreeEditor value={itemValue} onChange={(v) => setItemValue(key, v)} depth={depth + 1} />
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                {isArray && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={i === 0}
                      onClick={() => moveItem(i, -1)}
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={i === entries.length - 1}
                      onClick={() => moveItem(i, 1)}
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                  </>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-destructive"
                  onClick={() => removeItem(key)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            className="mt-1 justify-self-start"
            onClick={addItem}
          >
            <Plus /> {isArray ? "항목 추가" : "필드 추가"}
          </Button>
        </div>
      )}
    </div>
  );
}

function PrimitiveEditor({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const kind = kindOf(value);

  const changeKind = (nextKind: JsonPrimitiveKind) => {
    if (nextKind === kind) return;
    switch (nextKind) {
      case "string":
        onChange("");
        break;
      case "number":
        onChange(0);
        break;
      case "boolean":
        onChange(false);
        break;
      case "null":
        onChange(null);
        break;
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <select
        value={kind}
        onChange={(e) => changeKind(e.target.value as JsonPrimitiveKind)}
        className="h-7 shrink-0 rounded-md border border-input bg-transparent px-1 text-xs text-muted-foreground"
      >
        <option value="string">문자열</option>
        <option value="number">숫자</option>
        <option value="boolean">불리언</option>
        <option value="null">null</option>
      </select>
      {kind === "boolean" && (
        <Checkbox checked={value === true} onCheckedChange={(c) => onChange(c === true)} />
      )}
      {kind === "number" && (
        <Input
          type="number"
          value={value as number}
          onChange={(e) => {
            const n = e.target.value === "" ? 0 : Number(e.target.value);
            onChange(Number.isNaN(n) ? 0 : n);
          }}
          className="h-7 w-32 font-mono text-xs"
        />
      )}
      {kind === "null" && <span className="text-xs text-muted-foreground">null</span>}
      {kind === "string" && (
        <Input
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 font-mono text-xs"
        />
      )}
    </div>
  );
}
