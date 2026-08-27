import Link from "next/link";
import { ShieldCheck, ArrowLeft } from "lucide-react";
import { AdminNav } from "@/components/admin-nav";

export const dynamic = "force-dynamic";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" />
            <h2 className="text-base font-semibold tracking-tight">관리자 모드</h2>
          </div>
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <ArrowLeft className="size-4" />
            게임 화면으로 돌아가기
          </Link>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-3">
          <AdminNav />
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}