import { NextRequest } from "next/server";
import { getEkranDurumu, setDersIptal } from "@/lib/db";
import { istanbulSimdi } from "@/lib/ekran";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

/**
 * Sunum ekranının ve sunum bilgisayarındaki açıcı betiğin sorduğu tek soru:
 * "Bu dersin bugünkü yoklaması ne durumda?"
 *   GET  ?ders=Seminer&baslangic=13:00[&tarih=YYYY-AA-GG]
 *        → { tarih, oturum: {id, active} | null, iptal }
 *   POST { ders, baslangic, tarih?, iptal: true|false }  ("Bugün bu ders yok")
 * Tarih verilmezse Türkiye saatine göre bugün.
 */

function oku(ders: unknown, baslangic: unknown, tarih: unknown) {
  const d = typeof ders === "string" ? ders.trim() : "";
  const b = typeof baslangic === "string" ? baslangic : "";
  const t = typeof tarih === "string" && tarih ? tarih : istanbulSimdi().tarih;
  if (!d) return { hata: "Ders adı gerekli." } as const;
  if (!TIME_RE.test(b)) return { hata: "Başlangıç SS:DD olmalı." } as const;
  if (!DATE_RE.test(t)) return { hata: "Tarih YYYY-AA-GG olmalı." } as const;
  return { ders: d, baslangic: b, tarih: t } as const;
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const g = oku(q.get("ders"), q.get("baslangic"), q.get("tarih"));
  if ("hata" in g) return Response.json({ error: g.hata }, { status: 400 });

  const durum = await getEkranDurumu(g.tarih, g.ders, g.baslangic);
  return Response.json({ tarih: g.tarih, ...durum }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const g = oku(body?.ders, body?.baslangic, body?.tarih);
  if ("hata" in g) return Response.json({ error: g.hata }, { status: 400 });
  if (typeof body?.iptal !== "boolean") {
    return Response.json({ error: "iptal true ya da false olmalı." }, { status: 400 });
  }

  await setDersIptal(g.tarih, g.ders, g.baslangic, body.iptal);
  return Response.json({ tarih: g.tarih, iptal: body.iptal });
}
