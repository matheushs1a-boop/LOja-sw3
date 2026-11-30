"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ASPECTO_LABEL,
  ASPECTO_ORDEM,
  rankBase,
  valorRank,
  type AspectoGolpe,
  type EstiloResumo,
} from "@/lib/golpes";

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

import { ThumbItem } from "@/components/ThumbItem";

function Icone({ e }: { e: EstiloResumo }) {
  return <ThumbItem src={e.icone} alt={e.nome} size={64} className="gp-icone" />;
}

export function CatalogoGolpes({ estilos }: { estilos: EstiloResumo[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const abaInicial = (params.get("aspecto") as AspectoGolpe | null) ?? "todos";
  const [aba, setAba] = useState<AspectoGolpe | "todos">(
    abaInicial === "todos" || ASPECTO_ORDEM.includes(abaInicial as AspectoGolpe) ? abaInicial : "todos",
  );
  const [busca, setBusca] = useState(params.get("q") ?? "");
  const [rank, setRank] = useState("");
  const [limite, setLimite] = useState(9);

  useEffect(() => {
    setLimite(9);
  }, [aba, busca, rank]);

  const contagem = useMemo(() => {
    const c = new Map<AspectoGolpe, number>();
    for (const e of estilos) c.set(e.aspecto, (c.get(e.aspecto) ?? 0) + 1);
    return c;
  }, [estilos]);

  const ranks = useMemo(
    () =>
      Array.from(new Set(estilos.map((e) => rankBase(e.rank)).filter((r): r is string => Boolean(r)))).sort(
        (a, b) => valorRank(a) - valorRank(b),
      ),
    [estilos],
  );

  const filtrados = useMemo(() => {
    const q = normalizar(busca.trim());
    return estilos.filter((e) => {
      if (aba !== "todos" && e.aspecto !== aba) return false;
      if (rank && rankBase(e.rank) !== rank) return false;
      if (q && !normalizar(e.busca).includes(q)) return false;
      return true;
    });
  }, [aba, busca, estilos, rank]);

  const trocarAba = (a: AspectoGolpe | "todos") => {
    setAba(a);
    const sp = new URLSearchParams(params.toString());
    if (a === "todos") sp.delete("aspecto");
    else sp.set("aspecto", a);
    const qs = sp.toString();
    router.replace(`/golpes${qs ? `?${qs}` : ""}`, { scroll: false });
  };

  return (
    <div className="gp">
      <div className="gp-abas" role="tablist" aria-label="Aspecto">
        <button type="button" role="tab" aria-selected={aba === "todos"} onClick={() => trocarAba("todos")}>
          Todos <span className="gp-n num">{estilos.length}</span>
        </button>
        {ASPECTO_ORDEM.filter((a) => contagem.get(a)).map((a) => (
          <button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => trocarAba(a)}>
            {ASPECTO_LABEL[a]} <span className="gp-n num">{contagem.get(a)}</span>
          </button>
        ))}
      </div>

      <div className="gp-filtros" role="search">
        <label className="gp-busca" htmlFor="gp-q">
          <span className="sr-only">Buscar estilo, golpe ou comando</span>
          <input
            id="gp-q"
            type="search"
            placeholder="Buscar por estilo, golpe ou comando (ex.: !renewal)"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <label className="gp-rank" htmlFor="gp-rank">
          <span>Rank</span>
          <select id="gp-rank" value={rank} onChange={(e) => setRank(e.target.value)}>
            <option value="">Todos</option>
            {ranks.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="gp-res" aria-live="polite">
        {filtrados.length === estilos.length
          ? `${estilos.length} estilos`
          : `${filtrados.length} de ${estilos.length} estilos`}
      </p>

      {filtrados.length === 0 ? (
        <div className="gp-vazio">
          <p>Nenhum estilo encontrado com esses filtros.</p>
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              setBusca("");
              setRank("");
              trocarAba("todos");
            }}
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <>
          <ul className="gp-grade">
            {filtrados.slice(0, limite).map((e) => (
              <li key={e.id}>
                <Link
                  href={`/wiki/${e.id}`}
                  className="gp-card"
                  style={{ "--gp-cor": e.cor ?? "var(--acc)" } as CSSProperties}
                >
                  <Icone e={e} />
                  <span className="gp-corpo">
                    <span className="gp-nome">{e.nome}</span>
                    <span className="gp-gatilho">{e.gatilhos.join(" / ") || "botão do Discord"}</span>
                    <span className="gp-meta">
                      <span className="gp-pill">{ASPECTO_LABEL[e.aspecto]}</span>
                      {e.rank ? <span className="gp-pill gp-pill-rank">Rank {e.rank}</span> : null}
                      <span className="gp-qtd num">
                        {e.totalGolpes} {e.totalGolpes === 1 ? "golpe" : "golpes"}
                      </span>
                    </span>
                    {e.requisito ? <span className="gp-req">{e.requisito}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {filtrados.length > limite ? (
            <div className="loja-mais-wrap">
              <div className="loja-mais-prog" aria-hidden="true">
                <i
                  style={{
                    width: `${Math.min(100, Math.round((limite / filtrados.length) * 100))}%`,
                  }}
                />
              </div>
              <button
                type="button"
                className="btn-naruto-mais"
                onClick={() => setLimite((n) => n + 6)}
              >
                <span className="nmais-hanko" aria-hidden="true">
                  巻
                </span>
                <span className="nmais-txt">
                  Mostrar mais (+{Math.min(6, filtrados.length - limite)})
                </span>
                <span className="nmais-seta" aria-hidden="true">
                  ↓
                </span>
              </button>
              <span className="loja-mais-info">
                Mostrando <b>{limite}</b> de <b>{filtrados.length}</b> · use os
                filtros acima para achar mais rápido
              </span>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
