"use client";

import { useEffect } from "react";
import { Zen_Kaku_Gothic_New } from "next/font/google";

const zenKaku = Zen_Kaku_Gothic_New({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-ui-jp",
  display: "swap",
  preload: false,
});

/** Só liga a variável da fonte: o navegador baixa apenas os pedaços com caracteres da página. */
export default function FonteJaponesa() {
  useEffect(() => {
    document.documentElement.classList.add(zenKaku.variable);
  }, []);
  return null;
}
