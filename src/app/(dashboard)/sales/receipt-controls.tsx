"use client";

import { useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import styles from "./receipt.module.css";

export function ReceiptControls({ children }: { children: ReactNode }) {
  const [format, setFormat] = useState<"modern" | "thermal">("thermal");
  const [width, setWidth] = useState<58 | 80>(80);
  return <>
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button variant={format === "modern" ? "secondary" : "outline"} aria-pressed={format === "modern"} onClick={() => setFormat("modern")}>Modern invoice</Button>
      <Button variant={format === "thermal" ? "secondary" : "outline"} aria-pressed={format === "thermal"} onClick={() => setFormat("thermal")}>Thermal receipt</Button>
      {format === "thermal" && <div className="flex gap-2" role="group" aria-label="Thermal paper width">
      {([58, 80] as const).map(size => <Button key={size} variant={width === size ? "secondary" : "outline"}
        aria-pressed={width === size} onClick={() => setWidth(size)}>{size} mm</Button>)}</div>}
      <Button onClick={() => window.print()}><Printer className="size-4" />{format === "modern" ? "Print invoice" : "Print receipt"}</Button>
    </div>
    <article className={format === "modern" ? styles.modern : `${styles.paper} ${width === 58 ? styles.narrow : ""}`}>{children}</article>
  </>;
}
