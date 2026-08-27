import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { saveSlots } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ ok: false, message: "not allowed in production" }, { status: 403 });
  }
  const body = await request.json().catch(() => ({}));
  const summary = body.summary as string | null | undefined;
  const db = await getDb();
  if (summary === null) {
    await db.update(saveSlots).set({ summary: null }).where(eq(saveSlots.id, 0));
  } else if (typeof summary === "string") {
    await db.update(saveSlots).set({ summary }).where(eq(saveSlots.id, 0));
  } else {
    // restore from manual
    const [manual] = await db.select().from(saveSlots).where(eq(saveSlots.slotType, "manual")).limit(1);
    if (manual) await db.update(saveSlots).set({ summary: manual.summary }).where(eq(saveSlots.id, 0));
  }
  return NextResponse.json({ ok: true });
}

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ ok: false }, { status: 403 });
  }
  const db = await getDb();
  const [row] = await db.select().from(saveSlots).where(eq(saveSlots.id, 0)).limit(1);
  return NextResponse.json({ summary: row?.summary ?? null });
}
