import type { CSSProperties } from "react";
import { iconeDoCla, iconeEhImagem } from "@/lib/spin-clas";

/** Emblema do clã: brasão de /giros (ou o texto curto da staff) em papel claro, com o aro na cor do clã. */
export function EmblemaCla({
  nome,
  cor,
  icone: iconeSalvo,
  tamanho = 56,
  carregarJa = false,
}: {
  nome: string;
  cor: string;
  icone: string;
  tamanho?: number;
  /** Na faixa do spin as células passam rápido: sem lazy-load para não aparecerem vazias. */
  carregarJa?: boolean;
}) {
  const icone = iconeDoCla(nome, iconeSalvo);
  const estilo = { "--cc": cor, width: tamanho, height: tamanho } as CSSProperties;
  if (iconeEhImagem(icone)) {
    return (
      <span className="spn-emb" style={estilo} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icone} alt="" width={tamanho} height={tamanho} loading={carregarJa ? "eager" : "lazy"} decoding="async" />
      </span>
    );
  }
  return (
    <span className="spn-emb spn-emb-txt" style={{ ...estilo, fontSize: tamanho * 0.42 }} aria-hidden="true">
      {(icone || nome.charAt(0)).slice(0, 4)}
    </span>
  );
}
