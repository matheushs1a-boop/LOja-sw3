"use client";

import { useEffect, useRef, useState } from "react";
import { NarutoText } from "@/components/NarutoText";
import { tocar } from "@/lib/sons-teste";
import type { Raridade } from "@/types";

interface ClaDemo {
  nome: string;
  raridade: Raridade;
}

const CLAS_DEMO: ClaDemo[] = [
  { nome: "Nara", raridade: "comum" },
  { nome: "Akimichi", raridade: "comum" },
  { nome: "Yamanaka", raridade: "comum" },
  { nome: "Inuzuka", raridade: "comum" },
  { nome: "Aburame", raridade: "raro" },
  { nome: "Hyūga", raridade: "raro" },
  { nome: "Sarutobi", raridade: "raro" },
  { nome: "Hatake", raridade: "epico" },
  { nome: "Uzumaki", raridade: "epico" },
  { nome: "Uchiha", raridade: "lendario" },
  { nome: "Senju", raridade: "lendario" },
  { nome: "Ōtsutsuki", raridade: "lendario" },
];

const ALTURA = 56;
const PASSOS = 36;
const DURACAO_MS = 3800;

/**
 * Roleta de Spin de Clãs de TESTE com cliques de madeira sincronizados a cada célula
 * que cruza o marcador + sopro de vento de shuriken + taiko/sino (ou épico para raros).
 */
export function RoletaClaTeste() {
  const [fita, setFita] = useState<ClaDemo[]>(() => CLAS_DEMO.slice(0, 5));
  const [girando, setGirando] = useState(false);
  const [offsetPx, setOffsetPx] = useState(0);
  const [resultado, setResultado] = useState<ClaDemo | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const iniciarGiro = (forcarRaro: boolean) => {
    if (girando) return;
    setGirando(true);
    setResultado(null);

    const pool = forcarRaro
      ? CLAS_DEMO.filter((c) => c.raridade === "epico" || c.raridade === "lendario")
      : CLAS_DEMO;
    const vencedor = pool[Math.floor(Math.random() * pool.length)];

    const novaFita = Array.from({ length: PASSOS + 3 }, (_, i) => {
      if (i === PASSOS) return vencedor;
      return CLAS_DEMO[(i * 5 + Math.floor(Math.random() * CLAS_DEMO.length)) % CLAS_DEMO.length];
    });
    setFita(novaFita);
    setOffsetPx(0);

    tocar("spin-vento");

    const inicio = performance.now();
    const destinoPx = (PASSOS - 1) * ALTURA;
    let ultimaCelula = -1;

    const frame = (agora: number) => {
      const u = Math.min(1, (agora - inicio) / DURACAO_MS);
      // Ease-out quártico suave (rápido no início, desacelerando célula a célula)
      const ease = 1 - Math.pow(1 - u, 4);
      const atualPx = destinoPx * ease;
      setOffsetPx(atualPx);

      const celulaAtual = Math.floor((atualPx + ALTURA * 0.5) / ALTURA);
      if (celulaAtual !== ultimaCelula) {
        ultimaCelula = celulaAtual;
        tocar("spin-clique", { intensidade: 1 - u });
      }

      if (u < 1) {
        rafRef.current = requestAnimationFrame(frame);
      } else {
        rafRef.current = 0;
        setGirando(false);
        setResultado(vencedor);
        const ehRaroCla = vencedor.raridade === "epico" || vencedor.raridade === "lendario";
        tocar(ehRaroCla ? "spin-resultado-raro" : "spin-resultado");
      }
    };

    rafRef.current = requestAnimationFrame(frame);
  };

  return (
    <div className="panel ljt-spin-card">
      <h3>
        <NarutoText>Spin de Clãs (Cliques Sincronizados)</NarutoText>
      </h3>
      <p className="note-s" style={{ marginBottom: 12 }}>
        Cada célula que cruza o marcador dispara um clique de madeira em tempo real, desacelerando junto com a roleta + sopro de shuriken.
      </p>

      <div className="ljt-spin-janela" aria-hidden="true">
        <ul
          className="ljt-spin-fita"
          style={{ transform: `translate3d(0, -${offsetPx.toFixed(1)}px, 0)` }}
        >
          {fita.map((c, idx) => (
            <li key={`${idx}-${c.nome}`} className={`ljt-spin-cel r-${c.raridade}`}>
              <b>{c.nome}</b>
              <small>{c.raridade}</small>
            </li>
          ))}
        </ul>
        <span className="ljt-spin-mira" />
      </div>

      {resultado ? (
        <p className="ljt-spin-res" role="status">
          Resultado: <strong>{resultado.nome}</strong> ({resultado.raridade})
        </p>
      ) : null}

      <div className="ljt-btn-row">
        <button
          type="button"
          className="btn sm"
          disabled={girando}
          onClick={() => iniciarGiro(false)}
        >
          <NarutoText>{girando ? "Girando..." : "Girar Clã (Aleatório)"}</NarutoText>
        </button>
        <button
          type="button"
          className="btn sec sm"
          disabled={girando}
          onClick={() => iniciarGiro(true)}
        >
          <NarutoText>Testar Clã Raro (Som Épico)</NarutoText>
        </button>
      </div>
    </div>
  );
}
