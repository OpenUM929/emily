"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, Database, Map, Package, ScrollText, Skull, Store, Users, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

const ADMIN_TABS = [
  { href: "/admin/events", label: "이벤트 제작", icon: Clapperboard },
  { href: "/admin/characters", label: "캐릭터 설정", icon: Users },
  { href: "/admin/metadata", label: "메타데이터", icon: Database },
  { href: "/admin/adventure", label: "지도", icon: Map },
  { href: "/admin/monsters", label: "몬스터", icon: Skull },
  { href: "/admin/skills", label: "스킬", icon: Zap },
  { href: "/admin/items", label: "아이템", icon: Package },
  { href: "/admin/quests", label: "퀘스트", icon: ScrollText },
  { href: "/admin/shops", label: "상점", icon: Store },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="flex items-center gap-1 rounded-lg border bg-card p-1">
      {ADMIN_TABS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
