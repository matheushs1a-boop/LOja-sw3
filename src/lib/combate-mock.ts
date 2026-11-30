// Prévia local (sem Supabase) das RPCs combate_* de 0011_combate.sql. Mesmas regras, em memória.
import { aplicarRecurso } from "@/lib/combate";
import type { CombateDetalhe, EventoCombate, RecursoCombate } from "@/types";

type Res = { ok: true; c: CombateDetalhe } | { ok: false; erro: string };

const hora = () =>
  new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date());
let seq = 1000;
const novoId = () => ++seq;

function evento(e: Omit<EventoCombate, "id" | "criadoEm" | "desfeito">): EventoCombate {
  return { ...e, id: novoId(), criadoEm: hora(), desfeito: false };
}

const est = (p: { hp: number; chakra: number; escudo: number }) => ({ hp: p.hp, chakra: p.chakra, escudo: p.escudo });

export function aplicarMock(
  c: CombateDetalhe,
  alvos: string[],
  boss: boolean,
  recurso: RecursoCombate,
  delta: number,
  autor: string,
): Res {
  if (c.status === "encerrado") return { ok: false, erro: "Este combate já foi encerrado." };
  if (!delta) return { ok: false, erro: "Use um valor diferente de zero." };
  if (boss && recurso !== "hp") return { ok: false, erro: "O Boss só tem HP." };
  if (!boss && alvos.length === 0) return { ok: false, erro: "Selecione pelo menos um alvo." };
  const lote = `l-${novoId()}`;
  const acao = recurso === "hp" ? (delta < 0 ? "dano" : "cura") : recurso;
  const novos: EventoCombate[] = [];
  const lista = c.lista.map((p) => {
    if (!alvos.includes(p.jogadorId)) return p;
    const n = aplicarRecurso(p, recurso, delta);
    if (n.hp === p.hp && n.chakra === p.chakra && n.escudo === p.escudo) return p;
    novos.push(evento({ lote, autor, alvo: p.nome, acao, recurso, delta, antes: est(p), depois: est(n) }));
    return n;
  });
  let bossHp = c.bossHp;
  if (boss) {
    bossHp = Math.min(c.bossHpMax, Math.max(0, c.bossHp + delta));
    if (bossHp !== c.bossHp)
      novos.push(evento({ lote, autor, alvo: c.bossNome, acao, recurso: "hp", delta, antes: { hp: c.bossHp }, depois: { hp: bossHp } }));
  }
  return { ok: true, c: { ...c, lista, bossHp, eventos: [...novos.reverse(), ...c.eventos] } };
}

export function desfazerMock(c: CombateDetalhe, autor: string): Res {
  if (c.status === "encerrado") return { ok: false, erro: "Este combate já foi encerrado." };
  const ultimo = c.eventos.find((e) => ["dano", "cura", "chakra", "escudo"].includes(e.acao) && !e.desfeito);
  if (!ultimo) return { ok: false, erro: "Não há alteração para desfazer." };
  const doLote = c.eventos.filter((e) => e.lote === ultimo.lote);
  for (const e of doLote) {
    const atual = e.alvo === c.bossNome && !c.lista.some((p) => p.nome === e.alvo) ? { hp: c.bossHp } : est(c.lista.find((p) => p.nome === e.alvo) ?? { hp: -1, chakra: -1, escudo: -1 });
    if (JSON.stringify(atual) !== JSON.stringify(e.depois)) return { ok: false, erro: "Um dos alvos mudou depois dessa ação. Ajuste manualmente." };
  }
  let bossHp = c.bossHp;
  let lista = c.lista;
  const lote = `l-${novoId()}`;
  const novos: EventoCombate[] = [];
  for (const e of doLote) {
    const antes = e.antes ?? {};
    if (!c.lista.some((p) => p.nome === e.alvo)) bossHp = antes.hp ?? bossHp;
    else lista = lista.map((p) => (p.nome === e.alvo ? { ...p, hp: antes.hp, chakra: antes.chakra, escudo: antes.escudo } : p));
    novos.push(evento({ lote, autor, alvo: e.alvo, acao: "desfazer", recurso: e.recurso, delta: null, antes: e.depois, depois: e.antes }));
  }
  const eventos = c.eventos.map((e) => (e.lote === ultimo.lote ? { ...e, desfeito: true } : e));
  return { ok: true, c: { ...c, bossHp, lista, eventos: [...novos, ...eventos] } };
}

export function fecharMock(c: CombateDetalhe, autor: string): Res {
  if (c.status !== "inscricoes") return { ok: false, erro: "As inscrições já estão fechadas." };
  return {
    ok: true,
    c: {
      ...c,
      status: "em_andamento",
      eventos: [evento({ lote: `l-${novoId()}`, autor, alvo: c.bossNome, acao: "inscricoes_fechadas", recurso: null, delta: null, antes: null, depois: null }), ...c.eventos],
    },
  };
}

export function encerrarMock(c: CombateDetalhe, pagar: string[], autor: string): Res {
  if (c.status === "encerrado") return { ok: false, erro: "Este combate já foi encerrado." };
  return {
    ok: true,
    c: {
      ...c,
      status: "encerrado",
      lista: c.lista.map((p) => (pagar.includes(p.jogadorId) ? { ...p, recompensaPaga: c.recompensaRyo } : p)),
      eventos: [evento({ lote: `l-${novoId()}`, autor, alvo: c.bossNome, acao: "encerramento", recurso: null, delta: null, antes: null, depois: null }), ...c.eventos],
    },
  };
}
