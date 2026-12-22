import { WEEKLY_SCHEDULE, type ScheduledLesson } from "./schedule";

/**
 * Sunum bilgisayarındaki /ekran sayfasının zaman mantığı.
 * Saat bilgisayarın diliminden değil, açıkça Türkiye saatinden okunur.
 */

/** Ders başlamadan bu kadar dakika önce ekran QR'a hazırlanır. */
export const ONCEDEN_DK = 10;

export interface Simdi {
  tarih: string; // YYYY-AA-GG
  gun: number; // 0=Pazar … 6=Cumartesi
  dakika: number; // gece yarısından beri
}

const BICIM = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hour12: false,
});
const GUNLER = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function istanbulSimdi(d = new Date()): Simdi {
  const p = Object.fromEntries(BICIM.formatToParts(d).map((x) => [x.type, x.value]));
  const saat = Number(p.hour) % 24; // bazı ortamlar gece yarısını "24" verir
  return {
    tarih: `${p.year}-${p.month}-${p.day}`,
    gun: GUNLER.indexOf(p.weekday),
    dakika: saat * 60 + Number(p.minute),
  };
}

export const dk = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * Şu an ekranda hangi dersin yoklaması olmalı?
 * Önce süren ders; yoksa en geç ONCEDEN_DK içinde başlayacak olan.
 * (Cuma 10:00 ve 11:00 derslerinde 10:55'te hâlâ 10:00 dersi gösterilir,
 *  11:00'de sıradakine geçilir.)
 */
export function guncelDers(simdi: Simdi, program = WEEKLY_SCHEDULE): ScheduledLesson | null {
  const bugun = program
    .filter((l) => l.dayOfWeek === simdi.gun)
    .sort((a, b) => dk(a.startTime) - dk(b.startTime));

  const suren = bugun.filter((l) => dk(l.startTime) <= simdi.dakika && simdi.dakika < dk(l.endTime));
  if (suren.length) return suren[suren.length - 1];

  return (
    bugun.find(
      (l) => dk(l.startTime) > simdi.dakika && dk(l.startTime) - simdi.dakika <= ONCEDEN_DK
    ) ?? null
  );
}

/** Sıradaki ders (bugün kalanlar, sonra önümüzdeki 7 gün). */
export function siradakiDers(
  simdi: Simdi,
  program = WEEKLY_SCHEDULE
): { ders: ScheduledLesson; gunFarki: number } | null {
  for (let fark = 0; fark <= 7; fark++) {
    const gun = (simdi.gun + fark) % 7;
    const aday = program
      .filter((l) => l.dayOfWeek === gun && (fark > 0 || dk(l.startTime) > simdi.dakika))
      .sort((a, b) => dk(a.startTime) - dk(b.startTime))[0];
    if (aday) return { ders: aday, gunFarki: fark };
  }
  return null;
}

/**
 * Ders başladıktan bu kadar dakika sonra hâlâ yoklama yoksa ekran kırmızı
 * "YOKLAMA ALINMADI" uyarısına geçer ve artık kendiliğinden başlatmaz: o
 * noktada dersin yapılıp yapılmadığına bir insan karar versin.
 * Sunum bilgisayarındaki son açma denemesi de bu dakikada yapılır.
 */
export const GEC_UYARI_DK = 10;

export type EkranKarari =
  | "qr" //        yoklama açık → QR göster
  | "kapali" //    yoklama yapılmış ve kapatılmış
  | "iptal" //     "Bugün bu ders yok" denmiş
  | "bekliyor" //  ders saati henüz gelmedi
  | "baslat" //    ders saati geldi, yoklamayı şimdi başlat
  | "alinmadi"; // GEC_UYARI_DK geçti, yoklama hâlâ yok → kırmızı uyarı

export function ekranKarari(
  simdi: Simdi,
  ders: ScheduledLesson,
  durum: { oturum: { active: boolean } | null; iptal: boolean }
): EkranKarari {
  if (durum.oturum?.active) return "qr";
  if (durum.oturum) return "kapali";
  if (durum.iptal) return "iptal";
  const bas = dk(ders.startTime);
  if (simdi.dakika < bas) return "bekliyor";
  if (simdi.dakika < bas + GEC_UYARI_DK) return "baslat";
  return "alinmadi";
}
