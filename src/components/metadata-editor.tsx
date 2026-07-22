"use client";

import { useEffect, useState, useTransition } from "react";
import { Database, Save } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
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

  const save = () =>
    startTransition(async () => {
      const result = await saveMetadataJson(category, text);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-5" /> 메타데이터 편집기
          </CardTitle>
          <CardDescription>
            data/metadata/의 게임 설정 JSON을 직접 편집합니다. 저장 전 JSON 문법을 검증합니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-3">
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
            <Button disabled={pending} onClick={save}>
              <Save /> 저장
            </Button>
          </div>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            className="min-h-[32rem] font-mono text-xs"
          />
        </CardContent>
      </Card>
    </div>
  );
}
