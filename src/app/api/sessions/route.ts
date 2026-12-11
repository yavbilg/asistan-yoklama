import { NextRequest } from "next/server";
import {
  listSessions,
  createSession,
  getActiveSession,
  deactivateAllSessions,
  listAssistants,
  markAttendanceBulk,
  getSession,
} from "@/lib/db";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export async function GET(req: NextRequest) {
  // ?active=1 → sadece açık oturum (yoklama ekranının ilk yüklemesi için)
  if (req.nextUrl.searchParams.get("active") === "1") {
    const session = await getActiveSession();
    return Response.json({ session });
  }
  const limit = Number(req.nextUrl.searchParams.get("limit")) || 100;
  const sessions = await listSessions(Math.min(limit, 500));
  return Response.json({ sessions });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);

  const lessonName = typeof body?.lessonName === "string" ? body.lessonName.trim() : "";
  const date = typeof body?.date === "string" ? body.date : "";
  const startTime = typeof body?.startTime === "string" ? body.startTime : "";
  const endTime = typeof body?.endTime === "string" ? body.endTime : "";

  if (!lessonName) return Response.json({ error: "Ders adı gerekli." }, { status: 400 });
  if (!DATE_RE.test(date)) {
    return Response.json({ error: "Tarih YYYY-AA-GG olmalı." }, { status: 400 });
  }
  if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
    return Response.json({ error: "Saat SS:DD olmalı." }, { status: 400 });
  }
  if (endTime <= startTime) {
    return Response.json({ error: "Bitiş saati başlangıçtan sonra olmalı." }, { status: 400 });
  }

  // Tek seferde tek aktif oturum olsun.
  await deactivateAllSessions();

  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const session = await createSession({ id, lessonName, date, startTime, endTime });

  // Yeni oturumda herkes "Hayır" (yok) başlar; QR okutan "Evet" olur.
  // Rotasyon, görev çizelgesi ya da kıdem muafiyeti artık uygulanmıyor.
  // Aynı slot yeniden açıldıysa mevcut yoklamaya dokunulmaz.
  if (session.attendance.length === 0) {
    const assistants = await listAssistants();
    await markAttendanceBulk(
      session.id,
      assistants.map((a) => ({ assistantId: a.id, status: "yok" as const }))
    );
    const dolu = await getSession(session.id);
    return Response.json({ session: dolu ?? session }, { status: 201 });
  }

  return Response.json({ session }, { status: 201 });
}
