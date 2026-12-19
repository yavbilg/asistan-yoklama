import { WEEKLY_SCHEDULE } from "@/lib/schedule";

/**
 * Haftalık ders programı. Sunum bilgisayarındaki kurulum betiği bunu okuyup
 * her dersten 5 dakika önce ekranı açan zamanlanmış görevleri oluşturur.
 */
export function GET() {
  return Response.json({ program: WEEKLY_SCHEDULE });
}
