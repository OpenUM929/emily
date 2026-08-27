import Link from "next/link";
import { Clapperboard, Database, Map, Package, ScrollText, Skull, Store, Users, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const SECTIONS = [
  {
    href: "/admin/events",
    title: "이벤트 제작",
    description: "이벤트 목록·트리거·배경·스크립트를 편집하고 저장합니다.",
    icon: Clapperboard,
  },
  {
    href: "/admin/characters",
    title: "캐릭터 설정",
    description: "NPC 레지스트리를 관리합니다. 등급·MBTI·특성·스텟을 편집하고 저장합니다.",
    icon: Users,
  },
  {
    href: "/admin/metadata",
    title: "메타데이터",
    description: "게임 메타데이터 JSON을 원본/UI 보기로 편집하고 저장합니다.",
    icon: Database,
  },
  {
    href: "/admin/adventure",
    title: "지도",
    description: "모험 지역·연결·사냥터(ground) 활동·드롭테이블·조우확률·백과사전·진행률 설정을 편집합니다.",
    icon: Map,
  },
  {
    href: "/admin/monsters",
    title: "몬스터",
    description: "몬스터 스탯·레벨·스킬·드롭 보상을 관리하고 참조 무결성을 검증합니다.",
    icon: Skull,
  },
  {
    href: "/admin/skills",
    title: "스킬",
    description: "스킬 레벨체계(rank)와 효과 유형(공격/회복/버프/디버프)을 관리합니다.",
    icon: Zap,
  },
  {
    href: "/admin/items",
    title: "아이템",
    description: "아이템 카탈로그 오브젝트를 카테고리별로 추가·수정·삭제합니다.",
    icon: Package,
  },
  {
    href: "/admin/quests",
    title: "퀘스트",
    description: "메인/사이드/데일리 퀘스트와 보상·단계·지역 해금 연계를 관리합니다.",
    icon: ScrollText,
  },
  {
    href: "/admin/shops",
    title: "상점",
    description: "지도에서 상점 지역을 관리합니다. 카테고리·등급·개별 상품으로 판매 품목을 제한합니다.",
    icon: Store,
  },
];

export default function AdminHomePage() {
  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">관리자</h2>
        <p className="text-sm text-muted-foreground">
          게임 데이터를 관리하는 화면으로, 에밀리 게임 화면과 분리된 관리자 모드입니다.
        </p>
        <p className="text-xs text-muted-foreground">
          진입 경로: <code className="rounded bg-muted px-1.5 py-0.5 font-mono">/admin</code> — 하위 탭을 통해 각 관리 페이지로 이동합니다.
        </p>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {SECTIONS.map(({ href, title, description, icon: Icon }) => (
          <Card key={href}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Icon className="size-5" /> {title}
              </CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Button asChild variant="outline" className="w-full">
                <Link href={href}>열기</Link>
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                <code className="font-mono">{href}</code>
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
