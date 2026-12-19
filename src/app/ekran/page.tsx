"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSessions, startSession } from "@/lib/api";
import { getDayName, type ScheduledLesson } from "@/lib/schedule";
import { istanbulSimdi, guncelDers, siradakiDers, dk, ONCEDEN_DK } from "@/lib/ekran";
import QrGosterge from "../qr/QrGosterge";

/**
 * Sunum bilgisayarı ekranı. Kendi kendine çalışır:
 *   - Ders saatinden ONCEDEN_DK önce dersi duyurur,
 *   - ders saati gelince yoklamayı KENDİSİ başlatır ve QR'ı gösterir,
 *   - ders bitince sıradaki dersi beklemeye geçer.
 * Bilgisayardaki zamanlanmış görev bu sayfayı ders saatinde tam ekran açar.
 */

type Durum =
  | { tur: "yukleniyor" }
  | { tur: "bos"; siradaki: { ders: ScheduledLesson; gunFarki: number } | null }
  | { tur: "bekliyor"; ders: ScheduledLesson; kalanDk: number }
  | { tur: "qr"; ders: ScheduledLesson; sessionId: string }
  | { tur: "kapali"; ders: ScheduledLesson }
  | { tur: "iptal"; ders: ScheduledLesson };

const YOKLAMA_SIKLIGI_MS = 15_000;

const anahtar = (tarih: string, l: ScheduledLesson) => `ekran-iptal:${tarih}|${l.startTime}|${l.lessonName}`;

// Tarayıcı depolaması yoksa (gizli pencere vb.) yalnızca bellekte tutulur.
const bellek = new Set<string>();
function iptalEdildiMi(k: string): boolean {
  try {
    if (localStorage.getItem(k)) return true;
  } catch {}
  return bellek.has(k);
}
function iptalEt(k: string) {
  bellek.add(k);
  try {
    localStorage.setItem(k, "1");
  } catch {}
}
function iptaliKaldir(k: string) {
  bellek.delete(k);
  try {
    localStorage.removeItem(k);
  } catch {}
}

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
    const k = anahtar(tarih, ders);
    baslatilan.current.add(k);
    iptaliKaldir(k);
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
    try {
      const simdi = istanbulSimdi();
      const ders = guncelDers(simdi);

      if (!ders) {
        setDurum({ tur: "bos", siradaki: siradakiDers(simdi) });
        setHata("");
        return;
      }

      const k = anahtar(simdi.tarih, ders);
      const oturumlar = await fetchSessions();
      const mevcut = oturumlar.find(
        (s) =>
          s.date === simdi.tarih && s.lessonName === ders.lessonName && s.startTime === ders.startTime
      );

      if (mevcut?.active) {
        setDurum({ tur: "qr", ders, sessionId: mevcut.id });
      } else if (mevcut) {
        // Biri ana sayfadan elle kapattıysa ekran kendiliğinden yeniden AÇMAZ.
        setDurum({ tur: "kapali", ders });
      } else if (iptalEdildiMi(k)) {
        setDurum({ tur: "iptal", ders });
      } else if (simdi.dakika >= dk(ders.startTime) && !baslatilan.current.has(k)) {
        await baslat(ders, simdi.tarih);
      } else {
        setDurum({ tur: "bekliyor", ders, kalanDk: dk(ders.startTime) - simdi.dakika });
      }
      setHata("");
    } catch (e) {
      // Ağ kesintisinde ekran son hâlinde kalır, bir sonraki turda tekrar dener.
      setHata(e instanceof Error ? e.message : "Sunucuya ulaşılamadı.");
    } finally {
      calisiyor.current = false;
    }
  }, [baslat]);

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
                onClick={() => {
                  iptalEt(anahtar(simdi.tarih, durum.ders));
                  setDurum({ tur: "iptal", ders: durum.ders });
                }}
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
              className="text-gray-400 text-xs underline mt-10 hover:text-gray-600"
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
