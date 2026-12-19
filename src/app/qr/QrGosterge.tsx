"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import QRCode from "qrcode";
import { fetchToken } from "@/lib/api";

/**
 * Bir oturumun dönen QR kodu ve geri sayımı. /qr/[id] ve /ekran kullanır.
 * Token sunucudan alınır; imzalama anahtarı tarayıcıya inmez.
 */
export default function QrGosterge({ sessionId, boyut = 400 }: { sessionId: string; boyut?: number }) {
  const [qrUrl, setQrUrl] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [hata, setHata] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const qrYenile = useCallback(async () => {
    try {
      const { token, secondsRemaining } = await fetchToken(sessionId);
      // Sabit adres yerine bulunduğumuz kök: yerelde de, yayında da çalışır.
      const qp = new URLSearchParams({ s: sessionId, t: token });
      setQrUrl(`${window.location.origin}/katilim?${qp.toString()}`);
      setCountdown(secondsRemaining);
      setHata("");
    } catch (e) {
      setHata(e instanceof Error ? e.message : "QR kod alınamadı.");
    }
  }, [sessionId]);

  // İlk token hemen alınır, sonra saniye başı geri sayım işler ve sayaç
  // bitince yeni token çekilir.
  useEffect(() => {
    const ilk = setTimeout(qrYenile, 0);
    const sayac = setInterval(() => {
      setCountdown((s) => {
        if (s <= 1) {
          qrYenile();
          return 20; // geçici; qrYenile sunucunun verdiği gerçek kalan süreyle düzeltir
        }
        return s - 1;
      });
    }, 1000);

    // Tarayıcı arka plandaki sekmenin zamanlayıcılarını yavaşlatır; sekme
    // tekrar görünür olunca beklemeden yenile ki ekranda bayat kod kalmasın.
    const gorunur = () => {
      if (document.visibilityState === "visible") qrYenile();
    };
    document.addEventListener("visibilitychange", gorunur);

    return () => {
      clearTimeout(ilk);
      clearInterval(sayac);
      document.removeEventListener("visibilitychange", gorunur);
    };
  }, [qrYenile]);

  useEffect(() => {
    if (!qrUrl || !canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, qrUrl, {
      width: boyut,
      margin: 2,
      color: { dark: "#000000", light: "#FFFFFF" },
    });
  }, [qrUrl, boyut]);

  return (
    <>
      {hata && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">
          {hata}
        </div>
      )}

      <div className="bg-white border-4 border-gray-200 rounded-2xl p-6 mb-4 shadow-lg">
        <canvas ref={canvasRef} />
      </div>

      <div className="flex items-center gap-3 mb-4">
        <div className="bg-blue-100 text-blue-800 px-4 py-2 rounded-full font-bold text-lg">
          {countdown} sn
        </div>
        <span className="text-gray-500 text-sm">sonra QR kod yenilenecek</span>
      </div>
    </>
  );
}
