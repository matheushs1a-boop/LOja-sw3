"use client";

import { useEffect, useRef, useState } from "react";
import { gargantaAudio } from "@/lib/garganta-audio";
import type { GargantaIntensidade } from "@/types";
import "./criaturas.css";

export const CRIATURAS_GARGANTA = [
  "/arte/garganta/criatura-1.webp",
  "/arte/garganta/criatura-2.webp",
  "/arte/garganta/criatura-3.webp",
  "/arte/garganta/criatura-4.webp",
  "/arte/garganta/criatura-5.webp",
  "/arte/garganta/criatura-6.webp",
  "/arte/garganta/criatura-7.webp",
  "/arte/garganta/espreita-olhos.webp",
  "/arte/garganta/sorriso-vazio.webp",
];
const LADOS = ["dir", "esq", "baixo-dir", "baixo-esq"] as const;
const SAIDAS = ["recua", "recua", "apaga", "avanca"] as const;
const TEMPO_SAIDA = { recua: 1900, apaga: 1100, avanca: 1000 } as const;
const TEMPO_ENTRADA = 2400;

/** Quantas podem estar na tela e a pausa (ms) entre uma sair e a próxima entrar. */
const RITMO: Record<GargantaIntensidade, { vagas: number; min: number; max: number }> = {
  perturbador: { vagas: 1, min: 2600, max: 5200 },
  pesadelo: { vagas: 2, min: 1800, max: 4200 },
  abismo: { vagas: 3, min: 1000, max: 2800 },
};

interface Criatura {
  chave: number;
  vaga: number;
  img: string;
  lado: (typeof LADOS)[number];
  saida: (typeof SAIDAS)[number];
  fase: "entrando" | "presente" | "saindo";
}

const sortear = <T,>(lista: readonly T[]): T => lista[Math.floor(Math.random() * lista.length)];

export function CriaturasGarganta({ intensidade }: { intensidade: GargantaIntensidade }) {
  const [criaturas, setCriaturas] = useState<Criatura[]>([]);
  const chaveRef = useRef(0);

  useEffect(() => {
    const ritmoBase = RITMO[intensidade];
    const ehMobile = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    const ritmo = ehMobile
      ? {
          vagas: Math.max(1, Math.floor(ritmoBase.vagas / 2)),
          min: Math.round(ritmoBase.min * 1.6),
          max: Math.round(ritmoBase.max * 1.6),
        }
      : ritmoBase;
    const ladosOcupados = new Set<string>();
    const naTela = new Set<string>();
    let saco: string[] = [];
    let ativo = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const esperar = (ms: number) =>
      new Promise<void>((ok) => {
        const t = setTimeout(() => {
          timers.delete(t);
          ok();
        }, ms);
        timers.add(t);
      });

    // Embaralha todas antes de repetir: cada criatura aparece o mesmo tanto.
    const proximaImagem = () => {
      if (saco.length === 0) saco = [...CRIATURAS_GARGANTA].sort(() => Math.random() - 0.5);
      const i = saco.findIndex((x) => !naTela.has(x));
      return saco.splice(Math.max(0, i), 1)[0];
    };

    const rodarVaga = async (vaga: number) => {
      await esperar(1600 + vaga * 2600 + Math.random() * 1200);
      while (ativo) {
        if (document.hidden) {
          await esperar(1500);
          continue;
        }
        const img = proximaImagem();
        const lado = sortear(LADOS.filter((l) => !ladosOcupados.has(l)));
        const saida = sortear(SAIDAS);
        naTela.add(img);
        ladosOcupados.add(lado);

        // Só entra com a imagem pronta, para a animação não começar no vazio.
        const pre = new Image();
        pre.src = img;
        const pronta = await pre.decode().then(() => true, () => false);
        if (!ativo) return;

        if (pronta) {
          const chave = ++chaveRef.current;
          const mudarFase = (fase: Criatura["fase"]) =>
            setCriaturas((l) => l.map((c) => (c.chave === chave ? { ...c, fase } : c)));

          setCriaturas((l) => [...l, { chave, vaga, img, lado, saida, fase: "entrando" }]);
          gargantaAudio.criaturaRespirar(lado.includes("esq") ? -0.75 : 0.75);
          await esperar(TEMPO_ENTRADA);
          if (!ativo) return;
          mudarFase("presente");
          await esperar(1400 + Math.random() * 1800);
          if (!ativo) return;
          mudarFase("saindo");
          if (saida !== "recua") {
            gargantaAudio.tocarEstalador({ pan: lado.includes("esq") ? -0.8 : 0.8, volume: 0.4 });
          }
          await esperar(TEMPO_SAIDA[saida]);
          if (!ativo) return;
          setCriaturas((l) => l.filter((c) => c.chave !== chave));
        }
        naTela.delete(img);
        ladosOcupados.delete(lado);
        await esperar(ritmo.min + Math.random() * (ritmo.max - ritmo.min));
      }
    };

    for (let v = 0; v < ritmo.vagas; v++) void rodarVaga(v);

    return () => {
      ativo = false;
      timers.forEach(clearTimeout);
      setCriaturas([]);
    };
  }, [intensidade]);

  return (
    <>
      {criaturas.map((c) => (
        <div
          key={c.chave}
          className={`gg-criatura gg-criatura-${c.lado}`}
          data-fase={c.fase}
          data-saida={c.saida}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={c.img} alt="" loading="lazy" decoding="async" />
        </div>
      ))}
    </>
  );
}
