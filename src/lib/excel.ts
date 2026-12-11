import ExcelJS from "exceljs";
import { Assistant, Session, Status } from "./db";

/**
 * Yoklama yalnızca iki durumludur: QR okutan (ya da elle işaretlenen) "Evet",
 * diğer herkes "Hayır". Eski kayıtlardaki "muaf" da artık "Hayır" sayılır;
 * veritabanındaki ham değer değiştirilmedi.
 */
const evetMi = (s: Status | undefined) => s === "var";
const etiket = (s: Status | undefined) => (evetMi(s) ? "Evet" : "Hayır");

const DOLGU_EVET = "FFD8F0DC";
const DOLGU_HAYIR = "FFF8D7DA";
const dolgu = (s: Status | undefined): ExcelJS.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: evetMi(s) ? DOLGU_EVET : DOLGU_HAYIR },
});

export function trDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

/**
 * Saatler veritabanında UTC saklanır. Bu dosya SUNUCUDA üretiliyor ve Vercel
 * işlevleri UTC çalışıyor; yerel saate çevirmek yerine saat dilimini açıkça
 * veriyoruz, yoksa çıktı üç saat geri görünüyor.
 */
const SAAT_BICIMI = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function trTime(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return SAAT_BICIMI.format(d);
}

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDEFF2" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFB0B6BE" } } };
  });
}

/** Tek oturumun yoklama listesi. Eski CSV ile aynı sütun düzeni. */
export function buildSessionSheet(
  wb: ExcelJS.Workbook,
  session: Session,
  assistants: Assistant[],
  sheetName?: string
) {
  // Excel sayfa adı 31 karakteri geçemez ve  : \ / ? * [ ] kabul etmez.
  const raw = sheetName ?? `${session.lessonName} ${trDate(session.date)}`;
  const safeName = raw.replace(/[:\\/?*[\]]/g, "-").slice(0, 31);

  const ws = wb.addWorksheet(safeName);

  ws.addRow([session.lessonName]).font = { bold: true, size: 14 };
  ws.addRow([`${trDate(session.date)}  ${session.startTime} - ${session.endTime}`]);
  ws.addRow([]);

  const header = ws.addRow(["Ad Soyad", "Yoklama", "Saat"]);
  styleHeader(header);

  const byId = new Map(session.attendance.map((a) => [a.assistantId, a]));

  let evet = 0;
  for (const person of assistants) {
    const rec = byId.get(person.id);
    if (evetMi(rec?.status)) evet++;
    const row = ws.addRow([
      person.name,
      etiket(rec?.status),
      // Saat yalnızca yoklama verenler için anlamlı.
      evetMi(rec?.status) ? trTime(rec?.timestamp) : "-",
    ]);
    row.getCell(2).fill = dolgu(rec?.status);
  }

  ws.addRow([]);
  ws.addRow(["Toplam", `Evet: ${evet}`, `Hayır: ${assistants.length - evet}`]).font = {
    bold: true,
  };

  ws.columns = [{ width: 28 }, { width: 12 }, { width: 10 }];
  return ws;
}

export async function sessionWorkbook(
  session: Session,
  assistants: Assistant[]
): Promise<ExcelJS.Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Asistan Yoklama";
  buildSessionSheet(wb, session, assistants, "Yoklama");
  return wb.xlsx.writeBuffer();
}

/**
 * Dönem raporu: ilk sayfa asistan × oturum matrisi ve devam oranı,
 * ardından her oturumun kendi detay sayfası.
 */
export async function overallWorkbook(
  sessions: Session[],
  assistants: Assistant[]
): Promise<ExcelJS.Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Asistan Yoklama";

  const ws = wb.addWorksheet("Özet");
  const ordered = [...sessions].sort((a, b) =>
    a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)
  );

  const header = ws.addRow([
    "Ad Soyad",
    ...ordered.map((s) => `${s.lessonName}\n${trDate(s.date)}`),
    "Evet",
    "Hayır",
    "Devam %",
  ]);
  styleHeader(header);
  header.alignment = { wrapText: true, vertical: "middle" };

  const lookup = new Map(
    ordered.map((s) => [s.id, new Map(s.attendance.map((a) => [a.assistantId, a]))])
  );

  for (const person of assistants) {
    const cells: string[] = [];
    let evet = 0;
    let hayir = 0;

    for (const s of ordered) {
      const rec = lookup.get(s.id)?.get(person.id);
      if (!rec) {
        // Kişi o oturum açıldığında listede değildi (sonradan eklenmiş).
        cells.push("-");
      } else if (evetMi(rec.status)) {
        evet++;
        cells.push("Evet");
      } else {
        hayir++;
        cells.push("Hayır");
      }
    }

    const payda = evet + hayir;
    const oran = payda ? Math.round((evet / payda) * 100) : null;

    const row = ws.addRow([person.name, ...cells, evet, hayir, oran === null ? "-" : oran / 100]);

    ordered.forEach((s, i) => {
      const rec = lookup.get(s.id)?.get(person.id);
      if (rec) row.getCell(i + 2).fill = dolgu(rec.status);
    });

    if (oran !== null) row.getCell(ordered.length + 4).numFmt = "0%";
  }

  ws.getColumn(1).width = 28;
  for (let i = 0; i < ordered.length; i++) ws.getColumn(i + 2).width = 14;
  ws.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];

  for (const s of ordered) {
    buildSessionSheet(wb, s, assistants);
  }

  return wb.xlsx.writeBuffer();
}
