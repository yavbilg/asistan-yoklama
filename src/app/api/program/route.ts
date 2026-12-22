import { WEEKLY_SCHEDULE } from "@/lib/schedule";

/**
 * Haftalık ders programı. Sunum bilgisayarındaki kurulum betiği bunu okuyup
 * her ders için ekranı açan zamanlanmış görevleri (5 dk önce, ders saatinde,
 * 5 ve 10 dk sonra) oluşturur.
 */
export function GET() {
  return Response.json({ program: WEEKLY_SCHEDULE });
}
