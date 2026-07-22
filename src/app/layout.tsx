import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { AppSidebar } from "@/components/app-sidebar";
import { StatusBar } from "@/components/status-bar";

export const metadata: Metadata = {
  title: "에밀리 프로젝트",
  description: "AI 기반 가상 인테리어 디렉터 시뮬레이션",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans antialiased">
        <div className="flex min-h-screen">
          <AppSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <StatusBar />
            <main className="flex-1 overflow-x-hidden p-6">{children}</main>
          </div>
        </div>
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
