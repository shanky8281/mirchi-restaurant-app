"use client";
import { useT } from "@/components/Lang";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** QR code drawn in the browser (no extra server package needed). */
export function QrCode({ value, size = 128 }: { value: string; size?: number }) {
  const tr = useT();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: "M" })
      .then((u) => { if (alive) setSrc(u); })
      .catch(() => {});
    return () => { alive = false; };
  }, [value, size]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={tr("Código QR")} width={size} height={size} /> : <div style={{ width: size, height: size }} />;
}
