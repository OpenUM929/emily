import type { Metadata } from "next";
import { MonsterEditorMockup } from "@/components/monster-editor-mockup";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "몬스터 편집기 목업",
};

export default function MonsterEditorMockupPage() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
      <div>
        <h1 className="text-xl font-bold">몬스터 편집기 목업</h1>
        <p className="text-sm text-muted-foreground">
          자동완성 흐름·속성 탭·1줄 카드/행 구조 검토용 — 저장되지 않습니다.
        </p>
      </div>
      <MonsterEditorMockup />
    </div>
  );
}
