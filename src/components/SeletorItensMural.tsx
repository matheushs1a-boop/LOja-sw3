"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { ThumbItem } from "@/components/ThumbItem";
import { RARIDADE_LABEL } from "@/lib/format";
import type { ItemInventario, ItemLoja, Raridade } from "@/types";

/** Item escolhido para o anúncio (o banco confere posse e quantidade de novo). */
export interface ItemMuralEscolhido {
  itemId: number;
  quantidade: number;
}

interface Opcao {
  itemId: number;
  nome: string;
  raridade: Raridade;
  imagemUrl: string | null;
  /** Quanto o jogador tem (só no modo inventário). */
  maximo: number;
  bloqueado: boolean;
}

/**
 * Escolhe itens com a imagem do catálogo:
 * - modo "inventario": só o que o jogador tem (Vendo / Ofereço), até a quantidade que tem;
 * - modo "catalogo": qualquer item negociável da loja (Quero em troca).
 * Itens não negociáveis aparecem com cadeado e não podem ser escolhidos.
 */
export function SeletorItensMural({
  modo,
  rotulo,
  escolhidos,
  onMudar,
  inventario,
  catalogo,
  maximoItens = 9,
  desabilitado = false,
}: {
  modo: "inventario" | "catalogo";
  rotulo: string;
  escolhidos: ItemMuralEscolhido[];
  onMudar: (lista: ItemMuralEscolhido[]) => void;
  inventario: ItemInventario[];
  catalogo: ItemLoja[];
  maximoItens?: number;
  desabilitado?: boolean;
}) {
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState(false);

  const opcoes = useMemo<Opcao[]>(() => {
    const porId = new Map(catalogo.map((i) => [i.id, i]));
    if (modo === "inventario") {
      return inventario
        .filter((inv) => inv.itemId !== undefined && inv.quantidade > 0)
        .map((inv) => {
          const cat = porId.get(inv.itemId as number);
          return {
            itemId: inv.itemId as number,
            nome: inv.nome,
            raridade: inv.raridade,
            imagemUrl: cat?.imagemUrl ?? null,
            maximo: inv.quantidade,
            bloqueado: cat?.negociavel === false,
          };
        });
    }
    return catalogo.map((i) => ({
      itemId: i.id,
      nome: i.nome,
      raridade: i.raridade,
      imagemUrl: i.imagemUrl ?? null,
      maximo: 999,
      bloqueado: i.negociavel === false,
    }));
  }, [catalogo, inventario, modo]);

  const porId = useMemo(() => new Map(opcoes.map((o) => [o.itemId, o])), [opcoes]);
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (q ? opcoes.filter((o) => o.nome.toLowerCase().includes(q)) : opcoes).slice(0, 60);
  }, [busca, opcoes]);

  const qtdDe = (id: number) => escolhidos.find((e) => e.itemId === id)?.quantidade ?? 0;
  const definir = (id: number, qtd: number) => {
    const max = porId.get(id)?.maximo ?? 999;
    const q = Math.max(0, Math.min(max, Math.floor(qtd) || 0));
    if (q === 0) return onMudar(escolhidos.filter((e) => e.itemId !== id));
    if (escolhidos.some((e) => e.itemId === id)) {
      return onMudar(escolhidos.map((e) => (e.itemId === id ? { ...e, quantidade: q } : e)));
    }
    if (escolhidos.length >= maximoItens) return;
    onMudar([...escolhidos, { itemId: id, quantidade: q }]);
  };

  return (
    <fieldset className="mural-itens" disabled={desabilitado}>
      <legend>{rotulo}</legend>

      {escolhidos.length > 0 ? (
        <ul className="mural-itens-escolhidos">
          {escolhidos.map((e) => {
            const o = porId.get(e.itemId);
            return (
              <li key={e.itemId} className="mural-item" style={{ "--rc": `var(--${o?.raridade ?? "comum"})` } as CSSProperties}>
                <ThumbItem src={o?.imagemUrl} alt={o?.nome ?? "Item"} size={48} className="mural-item-thumb" />
                <span className="mural-item-nome">
                  {o?.nome ?? `Item ${e.itemId}`}
                  {o ? <small>{RARIDADE_LABEL[o.raridade]}{modo === "inventario" ? ` · você tem ${o.maximo}` : ""}</small> : null}
                </span>
                <span className="mural-item-qtd">
                  <button type="button" className="btn sec sm" onClick={() => definir(e.itemId, e.quantidade - 1)}
                    aria-label={`Diminuir ${o?.nome ?? "item"}`}>−</button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={o?.maximo ?? 999}
                    value={e.quantidade}
                    onChange={(ev) => definir(e.itemId, Number(ev.target.value))}
                    aria-label={`Quantidade de ${o?.nome ?? "item"}`}
                  />
                  <button type="button" className="btn sec sm" onClick={() => definir(e.itemId, e.quantidade + 1)}
                    disabled={e.quantidade >= (o?.maximo ?? 999)} aria-label={`Aumentar ${o?.nome ?? "item"}`}>+</button>
                </span>
                <button type="button" className="btn sec sm" onClick={() => definir(e.itemId, 0)}
                  aria-label={`Tirar ${o?.nome ?? "item"}`}>✕</button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <button type="button" className="btn sec sm" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        {aberto ? "Fechar lista" : modo === "inventario" ? "+ Escolher do meu inventário" : "+ Escolher item da loja"}
      </button>

      {aberto ? (
        <div className="mural-itens-busca">
          <input type="search" placeholder="Buscar item" value={busca} onChange={(e) => setBusca(e.target.value)}
            aria-label={`Buscar — ${rotulo}`} />
          {opcoes.length === 0 ? (
            <p className="note-s">
              {modo === "inventario" ? "Seu inventário está vazio." : "Nenhum item disponível."}
            </p>
          ) : (
            <ul className="mural-itens-grade">
              {filtradas.map((o) => {
                const ja = qtdDe(o.itemId) > 0;
                return (
                  <li key={o.itemId}>
                    <button
                      type="button"
                      className="mural-item-op"
                      style={{ "--rc": `var(--${o.raridade})` } as CSSProperties}
                      disabled={o.bloqueado || ja || escolhidos.length >= maximoItens}
                      aria-pressed={ja}
                      title={o.bloqueado ? "Item não negociável" : o.nome}
                      onClick={() => definir(o.itemId, 1)}
                    >
                      <ThumbItem src={o.imagemUrl} alt="" size={56} className="mural-item-thumb" />
                      <span>{o.nome}</span>
                      {modo === "inventario" ? <small>x{o.maximo}</small> : null}
                      {o.bloqueado ? <span className="mural-item-cadeado" aria-label="Não negociável">🔒</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </fieldset>
  );
}

/** Lista de itens só para mostrar (card e anúncio aberto). */
export function ListaItensMural({
  itens,
  compacto = false,
}: {
  itens: { itemId: number; nome: string; imagemUrl: string | null; raridade: Raridade; quantidade: number }[];
  compacto?: boolean;
}) {
  const mostrar = compacto ? itens.slice(0, 3) : itens;
  return (
    <ul className={`mural-itens-lista${compacto ? " compacto" : ""}`}>
      {mostrar.map((i) => (
        <li key={i.itemId} className="mural-item" style={{ "--rc": `var(--${i.raridade})` } as CSSProperties}>
          <ThumbItem src={i.imagemUrl} alt={i.nome} size={compacto ? 36 : 56} className="mural-item-thumb" />
          <span className="mural-item-nome">
            {i.nome}
            <small>
              x{i.quantidade}
              {compacto ? "" : ` · ${RARIDADE_LABEL[i.raridade]}`}
            </small>
          </span>
        </li>
      ))}
      {compacto && itens.length > 3 ? <li className="mural-itens-mais">+{itens.length - 3}</li> : null}
    </ul>
  );
}

/** Estado dos campos de negócio (Venda/Troca) no formulário. */
export interface NegocioMural {
  oferece: ItemMuralEscolhido[];
  quer: ItemMuralEscolhido[];
  precoSryo: string;
  precoStoken: string;
  aceitaPropostas: boolean;
}

export const NEGOCIO_VAZIO: NegocioMural = { oferece: [], quer: [], precoSryo: "", precoStoken: "", aceitaPropostas: false };

const numOuNulo = (v: string) => {
  const n = Math.floor(Number(v.replace(/\D/g, "")));
  return n > 0 ? n : null;
};

/** O que vai para o servidor; null = nada a gravar (anúncio só com texto). */
export function negocioParaEnvio(tipo: string, n: NegocioMural) {
  const precoSryo = tipo === "venda" ? numOuNulo(n.precoSryo) : null;
  const precoStoken = tipo === "venda" ? numOuNulo(n.precoStoken) : null;
  const vazio = n.oferece.length === 0 && n.quer.length === 0 && !precoSryo && !precoStoken && !n.aceitaPropostas;
  if (vazio) return null;
  return { oferece: n.oferece, quer: n.quer, precoSryo, precoStoken, aceitaPropostas: n.aceitaPropostas };
}

/** Erro de preenchimento (antes de enviar), ou null. */
export function validarNegocio(tipo: string, n: NegocioMural): string | null {
  const env = negocioParaEnvio(tipo, n);
  if (!env || tipo !== "venda") return null;
  if (env.oferece.length === 0) return "Escolha do seu inventário o item que está vendendo.";
  if (!env.precoSryo && !env.precoStoken && env.quer.length === 0 && !env.aceitaPropostas)
    return "Diga o preço, os itens que quer em troca ou marque “aceito propostas”.";
  return null;
}

/** Campos de Venda/Troca: itens do inventário, itens que quer e preço. */
export function CamposNegocioMural({
  tipo,
  valor,
  onMudar,
  inventario,
  catalogo,
  desabilitado = false,
}: {
  tipo: "venda" | "troca";
  valor: NegocioMural;
  onMudar: (n: NegocioMural) => void;
  inventario: ItemInventario[];
  catalogo: ItemLoja[];
  desabilitado?: boolean;
}) {
  return (
    <div className="mural-negocio">
      <SeletorItensMural
        modo="inventario"
        rotulo={tipo === "venda" ? "Estou vendendo (do meu inventário)" : "Ofereço (do meu inventário)"}
        escolhidos={valor.oferece}
        onMudar={(oferece) => onMudar({ ...valor, oferece })}
        inventario={inventario}
        catalogo={catalogo}
        desabilitado={desabilitado}
      />
      {tipo === "venda" ? (
        <fieldset className="mural-itens" disabled={desabilitado}>
          <legend>Preço</legend>
          <div className="mural-precos">
            <label>
              S Ryō
              <input inputMode="numeric" placeholder="ex.: 5000" value={valor.precoSryo}
                onChange={(e) => onMudar({ ...valor, precoSryo: e.target.value.replace(/\D/g, "").slice(0, 9) })} />
            </label>
            <label>
              S Token
              <input inputMode="numeric" placeholder="opcional" value={valor.precoStoken}
                onChange={(e) => onMudar({ ...valor, precoStoken: e.target.value.replace(/\D/g, "").slice(0, 9) })} />
            </label>
          </div>
        </fieldset>
      ) : null}
      <SeletorItensMural
        modo="catalogo"
        rotulo={tipo === "venda" ? "Ou aceito estes itens em troca (opcional)" : "Quero em troca"}
        escolhidos={valor.quer}
        onMudar={(quer) => onMudar({ ...valor, quer })}
        inventario={inventario}
        catalogo={catalogo}
        desabilitado={desabilitado}
      />
      <label className="mural-check">
        <input type="checkbox" checked={valor.aceitaPropostas} disabled={desabilitado}
          onChange={(e) => onMudar({ ...valor, aceitaPropostas: e.target.checked })} />
        Aceito propostas
      </label>
    </div>
  );
}
