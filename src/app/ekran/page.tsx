"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dersIptal, fetchEkranDurumu, startSession } from "@/lib/api";
import { getDayName, type ScheduledLesson } from "@/lib/schedule";
import {
  istanbulSimdi,
  guncelDers,
  siradakiDers,
  dk,
  ekranKarari,
  ONCEDEN_DK,
  GEC_UYARI_DK,
} from "@/lib/ekran";
import QrGosterge from "../qr/QrGosterge";

/**
 * Sunum bilgisayarı ekranı. Kendi kendine çalışır:
 *   - Ders saatinden ONCEDEN_DK önce dersi duyurur,
 *   - ders saati gelince yoklamayı KENDİSİ başlatır ve QR'ı gösterir,
 *   - ders başlayalı GEC_UYARI_DK olduğu hâlde yoklama yoksa kırmızı
 *     "YOKLAMA ALINMADI" uyarısı gösterir,
 *   - ders bitince sıradaki dersi beklemeye geçer.
 * Bilgisayardaki zamanlanmış görev bu sayfayı ders saatinde tam ekran açar.
 */

type Durum =
  | { tur: "yukleniyor" }
  | { tur: "bos"; siradaki: { ders: ScheduledLesson; gunFarki: number } | null }
  | { tur: "bekliyor"; ders: ScheduledLesson; kalanDk: number }
  | { tur: "qr"; ders: ScheduledLesson; sessionId: string }
  | { tur: "kapali"; ders: ScheduledLesson }
  | { tur: "iptal"; ders: ScheduledLesson }
  | { tur: "alinmadi"; ders: ScheduledLesson };

const YOKLAMA_SIKLIGI_MS = 15_000;

// Aynı dersi bir sayfa açıklığında iki kez otomatik başlatmamak için.
const anahtar = (tarih: string, l: ScheduledLesson) => `${tarih}|${l.startTime}|${l.lessonName}`;

const SAAT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export default function EkranPage() {
  const [durum, setDurum] = useState<Durum>({ tur: "yukleniyor" });
  const [hata, setHata] = useState("");
  const [saat, setSaat] = useState("");
  const [qrBoyut, setQrBoyut] = useState(420);
  const baslatilan = useRef(new Set<string>());
  const calisiyor = useRef(false);

  const baslat = useCallback(async (ders: ScheduledLesson, tarih: string) => {
    const { session } = await startSession({
      lessonName: ders.lessonName,
      date: tarih,
      startTime: ders.startTime,
      endTime: ders.endTime,
    });
    setDurum({ tur: "qr", ders, sessionId: session.id });
  }, []);

  const kontrol = useCallback(async () => {
    if (calisiyor.current) return;
    calisiyor.current = true;
    const simdi = istanbulSimdi();
    const ders = guncelDers(simdi);
    try {
      if (!ders) {
        setDurum({ tur: "bos", siradaki: siradakiDers(simdi) });
        setHata("");
        return;
      }

      const d = await fetchEkranDurumu(ders.lessonName, ders.startTime);
      const karar = ekranKarari(simdi, ders, d);

      if (karar === "qr") setDurum({ tur: "qr", ders, sessionId: d.oturum!.id });
      // Biri ana sayfadan elle kapattıysa ekran kendiliğinden yeniden AÇMAZ.
      else if (karar === "kapali") setDurum({ tur: "kapali", ders });
      else if (karar === "iptal") setDurum({ tur: "iptal", ders });
      else if (karar === "alinmadi") setDurum({ tur: "alinmadi", ders });
      else if (karar === "bekliyor")
        setDurum({ tur: "bekliyor", ders, kalanDk: dk(ders.startTime) - simdi.dakika });
      else {
        const k = anahtar(simdi.tarih, ders);
        setDurum({ tur: "bekliyor", ders, kalanDk: 0 });
        if (!baslatilan.current.has(k)) {
          baslatilan.current.add(k);
          try {
            await baslat(ders, simdi.tarih);
          } catch (e) {
            // Başaramadıysa bir sonraki turda yeniden denesin.
            baslatilan.current.delete(k);
            throw e;
          }
        }
      }
      setHata("");
    } catch (e) {
      // Ağ kesintisinde ekran son hâlinde kalır, bir sonraki turda tekrar dener.
      setHata(e instanceof Error ? e.message : "Sunucuya ulaşılamadı.");
      // Sunucuya hiç ulaşılamıyorsa da süre dolunca uyarı çıksın; ama bu dersin
      // QR'ı zaten ekrandaysa (anlık kopma) ona dokunma.
      if (ders && simdi.dakika >= dk(ders.startTime) + GEC_UYARI_DK) {
        setDurum((onceki) =>
          "ders" in onceki && onceki.ders === ders && onceki.tur !== "bekliyor"
            ? onceki
            : { tur: "alinmadi", ders }
        );
      }
    } finally {
      calisiyor.current = false;
    }
  }, [baslat]);

  const iptalEt = useCallback(async (ders: ScheduledLesson, tarih: string) => {
    try {
      await dersIptal(ders.lessonName, ders.startTime, tarih, true);
      setDurum({ tur: "iptal", ders });
      setHata("");
    } catch (e) {
      setHata(e instanceof Error ? e.message : "Kaydedilemedi.");
    }
  }, []);

  useEffect(() => {
    const tik = () => setSaat(SAAT.format(new Date()));
    const boyutla = () =>
      setQrBoyut(Math.round(Math.max(240, Math.min(window.innerHeight * 0.6, window.innerWidth * 0.5, 700))));

    const ilk = setTimeout(() => {
      tik();
      boyutla();
      kontrol();
    }, 0);
    const t1 = setInterval(tik, 1000);
    const t2 = setInterval(kontrol, YOKLAMA_SIKLIGI_MS);
    window.addEventListener("resize", boyutla);
    return () => {
      clearTimeout(ilk);
      clearInterval(t1);
      clearInterval(t2);
      window.removeEventListener("resize", boyutla);
    };
  }, [kontrol]);

  const simdi = istanbulSimdi();

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <div className="flex justify-between items-center px-6 py-3 text-gray-400 text-sm">
        <span>Sakarya Psikiyatri — Asistan Yoklama</span>
        <span className="font-mono text-lg text-gray-500">{saat}</span>
      </div>

      <main className="flex-1 flex flex-col items-center justify-center px-6 pb-10 text-center">
        {hata && (
          <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">
            Bağlantı sorunu: {hata} — tekrar deneniyor…
          </div>
        )}

        {durum.tur === "yukleniyor" && <p className="text-gray-400 text-xl">Yükleniyor…</p>}

        {durum.tur === "alinmadi" && (
          <div className="w-full max-w-3xl bg-red-50 border-4 border-red-500 rounded-3xl px-8 py-12">
            <p className="text-red-600 text-6xl font-extrabold tracking-wide mb-4">YOKLAMA ALINMADI</p>
            <p className="text-2xl text-red-800 mb-2">
              <strong>{durum.ders.lessonName}</strong> — {durum.ders.startTime}
            </p>
            <p className="text-xl text-red-700 mb-10">
              Ders başlayalı {GEC_UYARI_DK} dakikadan fazla oldu ama yoklama başlatılmadı.
            </p>
            <div className="flex flex-wrap gap-3 justify-center">
              <button
                onClick={() => baslat(durum.ders, simdi.tarih).catch((e) => setHata(String(e?.message ?? e)))}
                className="bg-red-600 text-white px-8 py-4 rounded-xl text-2xl font-bold hover:bg-red-700"
              >
                Yoklamayı Şimdi Başlat
              </button>
              <button
                onClick={() => iptalEt(durum.ders, simdi.tarih)}
                className="bg-white text-gray-700 border border-gray-300 px-6 py-4 rounded-xl text-lg hover:bg-gray-50"
              >
                Bugün bu ders yok
              </button>
            </div>
          </div>
        )}

        {durum.tur === "qr" && (
          <>
            <h1 className="text-4xl font-bold text-gray-900 mb-1">{durum.ders.lessonName}</h1>
            <p className="text-gray-500 text-lg mb-5">
              {durum.ders.startTime} - {durum.ders.endTime}
            </p>
            <QrGosterge key={durum.sessionId} sessionId={durum.sessionId} boyut={qrBoyut} />
            <p className="text-2xl text-gray-800 font-semibold">QR kodu telefonunuzla okutun</p>
          </>
        )}

        {durum.tur === "bekliyor" && (
          <>
            <p className="text-gray-500 text-xl mb-2">Sıradaki ders</p>
            <h1 className="text-5xl font-bold text-gray-900 mb-3">{durum.ders.lessonName}</h1>
            <p className="text-2xl text-gray-600 mb-8">
              {durum.ders.startTime}&apos;de yoklama otomatik başlayacak
              {durum.kalanDk > 0 && ` (${durum.kalanDk} dk)`}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => baslat(durum.ders, simdi.tarih).catch((e) => setHata(String(e?.message ?? e)))}
                className="bg-blue-600 text-white px-6 py-3 rounded-xl text-lg font-medium hover:bg-blue-700"
              >
                Şimdi Başlat
              </button>
              <button
                onClick={() => iptalEt(durum.ders, simdi.tarih)}
                className="bg-gray-100 text-gray-700 px-6 py-3 rounded-xl text-lg hover:bg-gray-200"
              >
                Bugün bu ders yok
              </button>
            </div>
          </>
        )}

        {(durum.tur === "kapali" || durum.tur === "iptal") && (
          <>
            <h1 className="text-4xl font-bold text-gray-900 mb-3">{durum.ders.lessonName}</h1>
            <p className="text-xl text-gray-500 mb-8">
              {durum.tur === "kapali"
                ? "Bu dersin yoklaması kapatıldı."
                : "Bugün bu ders için yoklama alınmayacak."}
            </p>
            <button
              onClick={() => baslat(durum.ders, simdi.tarih).catch((e) => setHata(String(e?.message ?? e)))}
              className="bg-blue-600 text-white px-6 py-3 rounded-xl text-lg font-medium hover:bg-blue-700"
            >
              {durum.tur === "kapali" ? "Yoklamayı Yeniden Aç" : "Yine de Başlat"}
            </button>
          </>
        )}

        {durum.tur === "bos" && (
          <>
            <p className="text-gray-400 text-xl mb-3">Şu an yoklama yok</p>
            {durum.siradaki && (
              <p className="text-2xl text-gray-700">
                Sıradaki:{" "}
                <strong>{durum.siradaki.ders.lessonName}</strong> —{" "}
                {durum.siradaki.gunFarki === 0
                  ? "bugün"
                  : durum.siradaki.gunFarki === 1
                  ? "yarın"
                  : getDayName(durum.siradaki.ders.dayOfWeek)}{" "}
                {durum.siradaki.ders.startTime}
              </p>
            )}
            <p className="text-gray-400 text-sm mt-6">
              Ders saatinden {ONCEDEN_DK} dakika önce bu ekran yoklamaya hazırlanır.
            </p>
            <a
              href="/ekran-kurulum.zip"
              download
              className="mt-10 text-sm text-blue-700 border border-blue-300 bg-blue-50 rounded-lg px-4 py-2 hover:bg-blue-100"
            >
              Bu bilgisayarda ders saatinde otomatik açılsın (Windows kurulumu)
            </a>
          </>
        )}
      </main>

      <p className="text-center text-xs text-gray-300 pb-3">Kapatmak için Alt+F4</p>
    </div>
  );
}
