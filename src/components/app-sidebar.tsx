"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  CalendarDays,
  Compass,
  Home,
  House,
  Package,
  Settings,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "대시보드", icon: Home },
  { href: "/adventure", label: "모험", icon: Compass },
  { href: "/housing", label: "하우징", icon: House },
  { href: "/shop", label: "상점", icon: ShoppingBag },
  { href: "/inventory", label: "인벤토리", icon: Package },
  { href: "/schedule", label: "스케줄", icon: CalendarDays },
  { href: "/badges", label: "배지", icon: Award },
  { href: "/settings", label: "설정", icon: Settings },
];

export function AppSidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r bg-sidebar">
      <div className="flex items-center gap-2 border-b px-4 py-5">
        <Sparkles className="size-5 text-primary" />
        <span className="text-lg font-semibold tracking-tight">에밀리</span>
      </div>
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/dashboard" ? pathname.startsWith("/dashboard") : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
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
      <p className="border-t p-4 text-xs text-muted-foreground">
        AI 인테리어 디렉터 시뮬레이션
      </p>
    </aside>
  );
}
