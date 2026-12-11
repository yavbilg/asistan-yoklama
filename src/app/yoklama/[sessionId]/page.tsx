"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Assistant,
  AttendanceRecord,
  Session,
  Status,
  fetchSession,
  fetchAssistants,
  markOne,
  markMany,
  trTarih,
  saat,
} from "@/lib/api";

// NOT: bu parola tarayıcı paketinde açık durur, yalnızca yanlışlıkla
// işaretlemeyi engeller. Gerçek koruma sunucu tarafında yapılmalı.
const ADMIN_PASSWORD = "SakaryaPsikiyatri";

// Yoklama iki durumlu: Evet (var) / Hayır (geri kalan her şey).
type Filtre = "all" | "var" | "yok";
const evetMi = (s: Status) => s === "var";

export default function YoklamaListePage() {
  const params = useParams();
  const sessionId = params.sessionId as string;

  const [session, setSession] = useState<Session | null>(null);
  const [assistants, setAssistants] = useState<Assistant[]>([]);
  const [filter, setFilter] = useState<Filtre>("all");
  const [arama, setArama] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState(false);
  const [hata, setHata] = useState("");

  // Kaydedilmeyi bekleyen yazma sayısı. Sıfır değilken arka plan yenilemesi
  // yapılmaz, yoksa henüz sunucuya ulaşmamış tıklamalar geri alınmış görünür.
  const bekleyen = useRef(0);

  const yenile = useCallback(async () => {
    if (bekleyen.current > 0) return;
    try {
      const s = await fetchSession(sessionId);
      setSession(s);
    } catch (e) {
      setHata(e instanceof Error ? e.message : "Oturum yüklenemedi.");
    }
  }, [sessionId]);

  useEffect(() => {
    let iptal = false;
    (async () => {
      try {
        const liste = await fetchAssistants(true);
        if (!iptal) setAssistants(liste);
      } catch {
        // İsimler gelmezse tablo id ile çalışmaya devam eder.
      }
    })();

    const ilk = setTimeout(yenile, 0);
    const t = setInterval(yenile, 10000);
    return () => {
      iptal = true;
      clearTimeout(ilk);
      clearInterval(t);
    };
  }, [yenile]);

  const handleUnlock = () => {
    if (passwordInput === ADMIN_PASSWORD) {
      setUnlocked(true);
      setPasswordInput("");
      setPasswordError(false);
    } else {
      setPasswordError(true);
    }
  };

  /**
   * İyimser güncelleme: ekran hemen değişir, kayıt arka planda gider.
   * Hata olursa eski hâle dönülür — kullanıcı yanlış bilgiye bakmasın.
   */
  const kaydet = async (rec: AttendanceRecord) => {
    if (!session) return;
    const oncesi = session;

    setSession({
      ...session,
      attendance: session.attendance.map((a) =>
        a.assistantId === rec.assistantId ? rec : a
      ),
    });
    setHata("");

    bekleyen.current++;
    try {
      await markOne(sessionId, rec);
    } catch (e) {
      setSession(oncesi);
      setHata(e instanceof Error ? e.message : "Kaydedilemedi.");
    } finally {
      bekleyen.current--;
    }
  };

  const durumDegistir = (record: AttendanceRecord) => {
    const yeni: AttendanceRecord =
      record.status === "var"
        ? { assistantId: record.assistantId, status: "yok" }
        : {
            assistantId: record.assistantId,
            status: "var",
            timestamp: new Date().toISOString(),
          };
    kaydet(yeni);
  };

  /** Görünen kişilerin tamamını tek istekte işaretler. */
  const topluIsaretle = async (status: "var" | "yok") => {
    if (!session) return;
    const hedef = gosterilen.map((r) => r.assistantId);
    if (hedef.length === 0) return;
    if (!confirm(`${hedef.length} kişi "${status === "var" ? "Evet" : "Hayır"}" olarak işaretlensin mi?`))
      return;

    const oncesi = session;
    const stamp = new Date().toISOString();
    const kayitlar: AttendanceRecord[] = hedef.map((id) => ({
      assistantId: id,
      status,
      timestamp: status === "yok" ? undefined : stamp,
    }));

    setSession({
      ...session,
      attendance: session.attendance.map((a) => {
        const y = kayitlar.find((k) => k.assistantId === a.assistantId);
        return y ?? a;
      }),
    });

    bekleyen.current++;
    try {
      await markMany(sessionId, kayitlar);
    } catch (e) {
      setSession(oncesi);
      setHata(e instanceof Error ? e.message : "Toplu işaretleme başarısız.");
    } finally {
      bekleyen.current--;
    }
  };

  if (!session) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-500">{hata || "Yükleniyor…"}</p>
      </div>
    );
  }

  const isim = new Map(assistants.map((a) => [a.id, a.name]));
  const evetSayisi = session.attendance.filter((a) => evetMi(a.status)).length;
  const sayim = { var: evetSayisi, yok: session.attendance.length - evetSayisi };

  const gosterilen = session.attendance
    .filter((a) => filter === "all" || (filter === "var") === evetMi(a.status))
    .filter((a) =>
      arama.trim()
        ? (isim.get(a.assistantId) ?? "").toLocaleLowerCase("tr").includes(
            arama.trim().toLocaleLowerCase("tr")
          )
        : true
    );

  const kutu = (etiket: string, deger: number, f: Filtre, renk: string, sinir: string) => (
    <button
      onClick={() => setFilter(f)}
      className={`rounded-lg p-3 text-center border ${
        filter === f ? `${sinir} bg-opacity-50` : "bg-white"
      }`}
    >
      <div className={`text-2xl font-bold ${renk}`}>{deger}</div>
      <div className="text-xs text-gray-500">{etiket}</div>
    </button>
  );

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6">
      <div className="mb-6">
        <Link href="/" className="text-blue-600 hover:text-blue-800 text-sm">
          &larr; Ana Sayfa
        </Link>
        <div className="flex items-start justify-between gap-3 mt-1">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{session.lessonName}</h1>
            <p className="text-gray-500">
              {trTarih(session.date)} | {session.startTime} - {session.endTime}
              {session.active && (
                <span className="ml-2 text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                  Aktif
                </span>
              )}
            </p>
          </div>
          <a
            href={`/api/sessions/${session.id}/export`}
            className="text-sm bg-green-700 text-white px-3 py-2 rounded-lg hover:bg-green-800 whitespace-nowrap"
          >
            Excel
          </a>
        </div>
      </div>

      {hata && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">
          {hata}
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 mb-4">
        {kutu("Toplam", session.attendance.length, "all", "text-gray-900", "border-blue-500 bg-blue-50")}
        {kutu("Evet", sayim.var, "var", "text-green-600", "border-green-500 bg-green-50")}
        {kutu("Hayır", sayim.yok, "yok", "text-red-600", "border-red-500 bg-red-50")}
      </div>

      <input
        type="search"
        value={arama}
        onChange={(e) => setArama(e.target.value)}
        placeholder="İsimle ara…"
        className="w-full border rounded-lg px-3 py-2 text-gray-900 mb-4"
      />

      {session.active && !unlocked && (
        <div className="mb-6 bg-yellow-50 border border-yellow-200 rounded-xl p-4">
          <p className="text-sm text-yellow-800 font-medium mb-3">
            Yoklama işlemleri için şifre gereklidir
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => {
                setPasswordInput(e.target.value);
                setPasswordError(false);
              }}
              onKeyDown={(e) => e.key === "Enter" && handleUnlock()}
              placeholder="Şifre giriniz"
              className={`border rounded-lg px-3 py-2 text-sm flex-1 text-gray-900 ${
                passwordError ? "border-red-400 bg-red-50" : ""
              }`}
            />
            <button
              onClick={handleUnlock}
              className="bg-yellow-600 text-white px-4 py-2 rounded-lg hover:bg-yellow-700 text-sm font-medium"
            >
              Kilidi Aç
            </button>
          </div>
          {passwordError && <p className="text-xs text-red-600 mt-1">Yanlış şifre</p>}
        </div>
      )}

      {session.active && unlocked && (
        <div className="mb-4 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex gap-2">
            <button
              onClick={() => topluIsaretle("var")}
              className="text-xs bg-green-100 text-green-800 px-3 py-1.5 rounded-lg hover:bg-green-200"
            >
              Görünenleri Evet yap
            </button>
            <button
              onClick={() => topluIsaretle("yok")}
              className="text-xs bg-red-100 text-red-800 px-3 py-1.5 rounded-lg hover:bg-red-200"
            >
              Görünenleri Hayır yap
            </button>
          </div>
          <button
            onClick={() => setUnlocked(false)}
            className="text-xs text-gray-500 hover:text-gray-700 underline"
          >
            Kilitle
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl border overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700">#</th>
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700">
                Ad Soyad
              </th>
              <th className="text-center px-4 py-3 text-sm font-semibold text-gray-700">
                Yoklama
              </th>
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700">
                Saat
              </th>
              {session.active && unlocked && (
                <th className="text-center px-4 py-3 text-sm font-semibold text-gray-700">
                  İşlem
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {gosterilen.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-500">
                  Eşleşen kayıt yok.
                </td>
              </tr>
            )}
            {gosterilen.map((record, index) => (
              <tr key={record.assistantId} className="border-b last:border-0">
                <td className="px-4 py-3 text-sm text-gray-500">{index + 1}</td>
                <td className="px-4 py-3 text-sm font-medium text-gray-900">
                  {isim.get(record.assistantId) ?? `#${record.assistantId}`}
                </td>
                <td className="px-4 py-3 text-center">
                  <span
                    className={`inline-block text-xs font-bold px-2 py-1 rounded ${
                      evetMi(record.status)
                        ? "bg-green-100 text-green-800"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {evetMi(record.status) ? "Evet" : "Hayır"}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {evetMi(record.status) ? saat(record.timestamp) : "-"}
                </td>
                {session.active && unlocked && (
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => durumDegistir(record)}
                      className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded hover:bg-blue-200"
                    >
                      {evetMi(record.status) ? "Hayır Yap" : "Evet Yap"}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
