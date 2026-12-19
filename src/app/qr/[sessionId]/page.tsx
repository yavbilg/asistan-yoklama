"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Session, fetchSession, trTarih } from "@/lib/api";
import QrGosterge from "../QrGosterge";

export default function QRPage() {
  const params = useParams();
  const sessionId = params.sessionId as string;

  const [session, setSession] = useState<Session | null>(null);
  const [hata, setHata] = useState("");

  useEffect(() => {
    let iptal = false;
    (async () => {
      try {
        const s = await fetchSession(sessionId);
        if (!iptal) setSession(s);
      } catch (e) {
        if (!iptal) setHata(e instanceof Error ? e.message : "Oturum bulunamadı.");
      }
    })();
    // Sayfa kapanırsa geç gelen yanıt state'e yazılmasın.
    return () => {
      iptal = true;
    };
  }, [sessionId]);

  if (!session) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-500">{hata || "Yükleniyor…"}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-white p-8">
      <h1 className="text-3xl font-bold text-gray-900 mb-2">{session.lessonName}</h1>
      <p className="text-gray-500 mb-6">
        {trTarih(session.date)} | {session.startTime} - {session.endTime}
      </p>

      <QrGosterge sessionId={sessionId} />

      <p className="text-lg text-gray-700 font-medium mb-2">QR kodu telefonunuzla okutun</p>
      <p className="text-xs text-red-500 font-medium mb-6">
        QR kod her 20 saniyede değişir, fotoğrafı iletilen kod kısa sürede geçersiz olur
      </p>

      <Link href="/" className="text-blue-600 hover:text-blue-800 font-medium">
        Ana Sayfaya Dön
      </Link>
    </div>
  );
}
