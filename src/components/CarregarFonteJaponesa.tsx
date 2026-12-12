"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const FonteJaponesa = dynamic(() => import("./FonteJaponesa"), { ssr: false });

/** Busca a parte japonesa da fonte depois que a página já abriu (ver "SW3 UI" no globals.css). */
export function CarregarFonteJaponesa() {
  const [pronta, setPronta] = useState(false);
  useEffect(() => {
    const ligar = () => setPronta(true);
    if (document.readyState === "complete") {
      const t = setTimeout(ligar, 0);
      return () => clearTimeout(t);
    }
    window.addEventListener("load", ligar, { once: true });
    return () => window.removeEventListener("load", ligar);
  }, []);
  return pronta ? <FonteJaponesa /> : null;
}
