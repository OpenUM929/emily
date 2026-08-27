"use client";

import { useEffect, useState, useTransition, useMemo } from "react";
import { Database, Save, AlertCircle, FileJson, ListTree } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { JsonTreeEditor } from "@/components/json-tree-editor";
import { loadMetadataJson, saveMetadataJson } from "@/app/actions";

export function MetadataEditor({ categories }: { categories: string[] }) {
  const [category, setCategory] = useState(categories[0]);
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    startTransition(async () => {
      const result = await loadMetadataJson(category);
      if (result.ok && result.data !== undefined) setText(result.data);
      else toast.error(result.message);
    });
  }, [category]);

  const jsonError = useMemo(() => {
    if (!text.trim()) return null;
    try {
      JSON.parse(text);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }, [text]);

  /** UI보기의 현재 트리. 문법 오류면 null(원본보기로 편집 유도). */
  const treeValue: unknown = useMemo(() => {
    if (!text.trim()) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }, [text]);

  const save = () =>
    startTransition(async () => {
      const result = await saveMetadataJson(category, text);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-5" /> 메타데이터 편집기
          </CardTitle>
          <CardDescription>
            data/metadata/의 게임 설정 JSON을 편집합니다. 저장 전 JSON 문법과 구조를 검증합니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button disabled={pending || !!jsonError} onClick={save}>
              <Save /> 저장
            </Button>
            {jsonError && (
              <div className="flex items-center gap-2 text-sm text-destructive">
                <AlertCircle className="size-4" />
                <span>JSON 오류: {jsonError}</span>
              </div>
            )}
          </div>

          <Tabs defaultValue="raw">
            <TabsList>
              <TabsTrigger value="raw">
                <FileJson /> 원본보기
              </TabsTrigger>
              <TabsTrigger value="ui">
                <ListTree /> UI보기
              </TabsTrigger>
            </TabsList>
            <TabsContent value="raw" className="pt-3">
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                spellCheck={false}
                className="min-h-[32rem] font-mono text-xs"
              />
            </TabsContent>
            <TabsContent value="ui" className="pt-3">
              {treeValue === null ? (
                <p className="flex min-h-[32rem] items-center justify-center text-sm text-muted-foreground">
                  JSON 문법 오류로 UI보기를 표시할 수 없습니다. 원본보기에서 수정해 주세요.
                </p>
              ) : (
                <div className="min-h-[32rem]">
                  <JsonTreeEditor
                    value={treeValue}
                    onChange={(v) => setText(JSON.stringify(v, null, 2))}
                  />
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
