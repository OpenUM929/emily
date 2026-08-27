import Link from "next/link";
import { ExternalLink, Map as MapIcon, Swords } from "lucide-react";
import { AdventureEditor } from "@/components/adventure-editor";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default function AdventureAdminPage() {
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/adventure/mockup">
            <MapIcon className="size-3.5" /> 지도 흐름도 목업
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/adventure/battle-mockup">
            <Swords className="size-3.5" /> DQ 배틀 화면 목업
          </Link>
        </Button>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <ExternalLink className="size-3" /> 클릭하면 목업 페이지로 이동합니다
        </span>
      </div>
      <AdventureEditor />
    </div>
  );
}
