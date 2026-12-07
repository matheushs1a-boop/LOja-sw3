"use client";

import { useEffect, useState } from "react";

export interface CountdownProps {
  alvoMs: number;
  prefixo?: string;
}

function formatarRestante(alvoMs: number): string {
  const s = Math.max(0, Math.floor((alvoMs - Date.now()) / 1000));
  if (s === 0) return "encerrado";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d === 0) return `${h}h ${String(m).padStart(2, "0")}min`;
  return `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}min`;
}

export function Countdown({ alvoMs, prefixo = "" }: CountdownProps) {
  const [texto, setTexto] = useState("--");

  useEffect(() => {
    const atualizar = () => setTexto(formatarRestante(alvoMs));
    atualizar();
    const id = setInterval(atualizar, 30000);
    return () => clearInterval(id);
  }, [alvoMs]);

  return (
    <>
      {prefixo}
      {texto}
    </>
  );
}
