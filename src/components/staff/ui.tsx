"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/** Contador pequeno (ex.: notas pendentes). Some quando é zero, a menos que `mostrarZero`. */
export function Contador({
  valor,
  rotulo,
  tom = "alerta",
  mostrarZero = false,
}: {
  valor: number;
  rotulo: string;
  tom?: "alerta" | "neutro";
  mostrarZero?: boolean;
}) {
  if (valor <= 0 && !mostrarZero) return <span className="stf-zero" aria-label={`Nenhum: ${rotulo}`}>—</span>;
  return (
    <span className={`stf-contador ${tom}`} aria-label={`${valor} ${rotulo}`}>
      {valor}
    </span>
  );
}

export function Selo({ children, tom = "neutro" }: { children: ReactNode; tom?: "neutro" | "ok" | "alerta" | "perigo" | "info" }) {
  return <span className={`stf-selo ${tom}`}>{children}</span>;
}

/** Estado vazio que diz o que fazer. */
export function Vazio({
  titulo,
  children,
  acao,
}: {
  titulo: string;
  children?: ReactNode;
  acao?: { rotulo: string; href?: string; onClick?: () => void };
}) {
  return (
    <div className="stf-vazio">
      <p className="stf-vazio-t">{titulo}</p>
      {children ? <p>{children}</p> : null}
      {acao ? (
        acao.href ? (
          <Link href={acao.href} className="stf-btn">
            {acao.rotulo}
          </Link>
        ) : (
          <button type="button" className="stf-btn" onClick={acao.onClick}>
            {acao.rotulo}
          </button>
        )
      ) : null}
    </div>
  );
}

/** Linha de filtros: busca + selects. Os filhos são os controles. */
export function Filtros({ children, rotulo }: { children: ReactNode; rotulo: string }) {
  return (
    <div className="stf-filtros" role="search" aria-label={rotulo}>
      {children}
    </div>
  );
}

export function CampoBusca({
  id,
  valor,
  aoMudar,
  placeholder,
  rotulo,
}: {
  id: string;
  valor: string;
  aoMudar: (v: string) => void;
  placeholder: string;
  rotulo: string;
}) {
  return (
    <label className="stf-campo stf-busca" htmlFor={id}>
      <span className="sr">{rotulo}</span>
      <input
        id={id}
        type="search"
        value={valor}
        placeholder={placeholder}
        onChange={(e) => aoMudar(e.target.value)}
        autoComplete="off"
      />
    </label>
  );
}

export function CampoSelect<V extends string>({
  id,
  rotulo,
  valor,
  aoMudar,
  aoFocar,
  opcoes,
}: {
  id: string;
  rotulo: string;
  valor: V;
  aoMudar: (v: V) => void;
  aoFocar?: () => void;
  opcoes: { valor: V; rotulo: string }[];
}) {
  return (
    <label className="stf-campo" htmlFor={id}>
      <span className="stf-campo-r">{rotulo}</span>
      <select id={id} value={valor} onFocus={aoFocar} onChange={(e) => aoMudar(e.target.value as V)}>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Normaliza para busca sem acento e sem caixa. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function contemBusca(busca: string, ...campos: (string | null | undefined)[]): boolean {
  const b = normalizar(busca);
  if (!b) return true;
  return campos.some((c) => c && normalizar(c).includes(b));
}

/** Contagem de resultados com aria-live. */
export function Resultado({ mostrando, total, nome }: { mostrando: number; total: number; nome: string }) {
  return (
    <p className="stf-resultado" aria-live="polite">
      {mostrando === total ? `${total} ${nome}` : `${mostrando} de ${total} ${nome}`}
    </p>
  );
}
