"use client";

import { useEffect, useRef } from "react";
import { AtmosphereLayer } from "@/components/ambient/AtmosphereLayer";
import { MountainLayer } from "@/components/ambient/MountainLayer";
import { FogLayer } from "@/components/ambient/FogLayer";
import { ToriiLayer } from "@/components/ambient/ToriiLayer";
import { SakuraLayer } from "@/components/ambient/SakuraLayer";
import { PetalParticles } from "@/components/ambient/PetalParticles";
import { WindWispLayer } from "@/components/ambient/WindWispLayer";
import { AmbientLighting } from "@/components/ambient/AmbientLighting";
import { ContentOverlay } from "@/components/ambient/ContentOverlay";

export interface JapaneseAmbientBackgroundProps {
  /** Desativa parallax e partículas quando necessário (ex.: em capturas de tela). */
  desativarAnimacoes?: boolean;
}

export function JapaneseAmbientBackground({
  desativarAnimacoes = false,
}: JapaneseAmbientBackgroundProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (desativarAnimacoes || typeof window === "undefined") return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const el = rootRef.current;
    if (!el) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let targetScroll = 0;
    let currentX = 0;
    let currentY = 0;
    let currentScroll = 0;

    const tick = () => {
      rafId = 0;
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      currentScroll += (targetScroll - currentScroll) * 0.1;

      el.style.setProperty("--px", `${currentX.toFixed(2)}px`);
      el.style.setProperty("--py", `${currentY.toFixed(2)}px`);
      el.style.setProperty("--sy", `${currentScroll.toFixed(2)}px`);

      if (
        Math.abs(targetX - currentX) > 0.05 ||
        Math.abs(targetY - currentY) > 0.05 ||
        Math.abs(targetScroll - currentScroll) > 0.05
      ) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const schedule = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onScroll = () => {
      // Parallax vertical extremamente sutil (limitado para nunca deslocar fora da tela)
      targetScroll = Math.min(window.scrollY * 0.04, 36);
      schedule();
    };

    const finePointer = window.matchMedia("(pointer: fine)");
    const onMouseMove = (e: MouseEvent) => {
      if (!finePointer.matches) return;
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      targetX = nx * 14;
      targetY = ny * 10;
      schedule();
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    onScroll();

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("mousemove", onMouseMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [desativarAnimacoes]);

  return (
    <div ref={rootRef} className="amb-root" aria-hidden="true">
      {/* Plano distante */}
      <AtmosphereLayer />
      <MountainLayer />

      {/* Plano intermediário */}
      <FogLayer />
      <ToriiLayer />

      {/* Primeiro plano */}
      <SakuraLayer />
      {!desativarAnimacoes ? <WindWispLayer /> : null}
      {!desativarAnimacoes ? <PetalParticles /> : null}

      {/* Iluminação cinematográfica + vinheta + canal central para leitura */}
      <AmbientLighting />
      <ContentOverlay />
    </div>
  );
}
