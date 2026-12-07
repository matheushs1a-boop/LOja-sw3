"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { LojaNegraTeste } from "@/components/garganta-teste/LojaNegraTeste";
import {
  AberturaLootboxTeste,
  type CabecalhoLootboxTeste,
} from "@/components/lootbox-teste/AberturaLootboxTeste";
import { AjustesSomTeste } from "@/components/ajustes-teste/AjustesSomTeste";
import { RoletaClaTeste } from "@/components/spin-teste/RoletaClaTeste";
import type { ResultadoAbertura } from "@/lib/lootbox";
import { tocar, tocarHover, type NomeSom } from "@/lib/sons-teste";
import "./loja-teste.css";

type AbaTeste = "garganta" | "lootbox" | "sons" | "ajustes";

interface CaixaDemo {
  id: string;
  cabecalho: CabecalhoLootboxTeste;
  resultado: ResultadoAbertura;
  resumo: string;
}

const CAIXAS_DEMO: CaixaDemo[] = [
  {
    id: "orbes-5",
    cabecalho: {
      nome: "Orbes de LOOT (Eclipse)",
      cor: "#f5f1e6",
      raridade: "epico",
      esferas: 5,
    },
    resumo: "5 esferas · mistura de comum, raro, épico e lendário",
    resultado: {
      id: 1,
      lootbox: { id: 1, nome: "Orbes de LOOT (Eclipse)", cor: "#f5f1e6", raridade: "epico", esferas: 5 },
      premios: [
        { esfera: 1, tipo: "sryo", valor: 1500, nome: "S Ryō", raridade: "comum" },
        { esfera: 2, tipo: "xp", valor: 2500, nome: "XP", raridade: "raro" },
        { esfera: 3, tipo: "rp", valor: 1, nome: "Pergaminho de KKG Elemental", raridade: "epico" },
        { esfera: 4, tipo: "stoken", valor: 12, nome: "S Token", raridade: "raro" },
        { esfera: 5, tipo: "rp", valor: 1, nome: "Sharingan Desperto", raridade: "lendario" },
      ],
      pendentes: [],
      restantes: 2,
    },
  },
  {
    id: "sombra-3",
    cabecalho: {
      nome: "Orbe do Abismo",
      cor: "#b070ff",
      raridade: "lendario",
      esferas: 3,
    },
    resumo: "3 esferas · halo roxo + garantia de prêmio lendário (hesitação, raios e taiko+gongo)",
    resultado: {
      id: 2,
      lootbox: { id: 2, nome: "Orbe do Abismo", cor: "#b070ff", raridade: "lendario", esferas: 3 },
      premios: [
        { esfera: 1, tipo: "sryo", valor: 3000, nome: "S Ryō", raridade: "raro" },
        { esfera: 2, tipo: "rp", valor: 1, nome: "Talismã de Ilusão Avançada", raridade: "epico" },
        { esfera: 3, tipo: "rp", valor: 1, nome: "Misteriosa Esfera", raridade: "lendario" },
      ],
      pendentes: [],
      restantes: 1,
    },
  },
];

const GRUPOS_SONS: { titulo: string; itens: { nome: NomeSom; rotulo: string; dica: string }[] }[] = [
  {
    titulo: "Navegação e Interface",
    itens: [
      { nome: "aba", rotulo: "Mudar de aba", dica: "Papel virando / farfalhar curto" },
      { nome: "modal-abrir", rotulo: "Abrir modal", dica: "Puf de fumaça curto" },
      { nome: "modal-fechar", rotulo: "Fechar modal", dica: "Papel dobrando" },
      { nome: "hover", rotulo: "Hover (madeira)", dica: "Tique baixo (só desktop, nunca no toque)" },
      { nome: "sucesso", rotulo: "Sucesso / Toast", dica: "Sino suave" },
      { nome: "erro", rotulo: "Erro / Saldo", dica: "Batida surda de madeira + nota grave" },
    ],
  },
  {
    titulo: "Missões e Combate",
    itens: [
      { nome: "pergaminho-abrir", rotulo: "Abrir pergaminho", dica: "Papel + atrito de madeira do rolo" },
      { nome: "pergaminho-fechar", rotulo: "Fechar pergaminho", dica: "Enrolando, mais curto" },
      { nome: "carimbo", rotulo: "Carimbo Hanko", dica: "Enviar relato / aprovar missão" },
      { nome: "combate-turno", rotulo: "Troca de turno", dica: "Batida de taiko" },
      { nome: "combate-boss", rotulo: "Turno do Boss", dica: "Taiko grave + ronco baixo" },
      { nome: "combate-dano", rotulo: "Dano", dica: "Impacto seco" },
      { nome: "combate-cura", rotulo: "Cura / Chakra", dica: "Zumbido subindo de tom" },
    ],
  },
  {
    titulo: "Loja e Mercado Negro",
    itens: [
      { nome: "compra", rotulo: "Comprar na Loja", dica: "Moedas de Ryō + selo carimbando" },
      { nome: "inventario", rotulo: "Guardar inventário", dica: "Kunai deslizando na bainha" },
      { nome: "cupom", rotulo: "Resgatar cupom", dica: "Papel rasgando + brilho de sino" },
      { nome: "garganta-fenda", rotulo: "Fenda crescendo", dica: "Rangidos e estalos baixos" },
      { nome: "garganta-compra", rotulo: "Comprar na Garganta", dica: "Moedas sombrias + sussurro" },
      { nome: "garganta-aba", rotulo: "Aba na Garganta", dica: "Papel velho / úmido" },
    ],
  },
];

export function LojaTesteHub() {
  const { saldo, saldoStoken, isAdminPainel, mostrarToast } = useApp();
  const [aba, setAba] = useState<AbaTeste>("garganta");
  // Permite testar visão Staff e Jogador no ambiente isolado /loja-teste
  const [simularStaff, setSimularStaff] = useState(true);
  const [caixaAtiva, setCaixaAtiva] = useState<CaixaDemo | null>(null);
  const [caixaChave, setCaixaChave] = useState(1);

  const trocarAba = (nova: AbaTeste) => {
    if (nova === aba) return;
    tocar(nova === "garganta" || aba === "garganta" ? "garganta-aba" : "aba");
    setAba(nova);
  };

  return (
    <section className="ljt-wrap">
      <header className="panel ljt-banner">
        <div className="ljt-banner-top">
          <div>
            <span className="ljt-pill">MODO TESTE ISOLADO · NOINDEX</span>
            <h1>
              <NarutoText>Loja SW3 · Prévia de Teste</NarutoText>
            </h1>
            <p className="note-s">
              Cópia isolada na branch <code>teste</code>. Nenhum arquivo original nem tabela/RLS do Supabase foi alterado.
            </p>
          </div>

          {aba === "garganta" ? (
            <div className="ljt-staff-toggle">
              <button
                type="button"
                className={`btn sm${simularStaff ? "" : " sec"}`}
                onMouseEnter={tocarHover}
                onClick={() => {
                  tocar("aba");
                  setSimularStaff((v) => !v);
                }}
              >
                <NarutoText>
                  {simularStaff ? "Visão: Modo Staff" : "Visão: Jogador"}
                </NarutoText>
              </button>
              {isAdminPainel ? (
                <small className="note-s">Staff autenticada</small>
              ) : (
                <small className="note-s">Simulação local</small>
              )}
            </div>
          ) : null}
        </div>

        <nav className="ljt-tabs" role="tablist" aria-label="Áreas de teste">
          {(
            [
              ["garganta", "Mercado Negro (A Garganta)"],
              ["lootbox", "Lootbox (Eclipse)"],
              ["sons", "Sons & Spin de Clãs"],
              ["ajustes", "Ajustes de Som"],
            ] as [AbaTeste, string][]
          ).map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={aba === id}
              className={`ljt-tab${aba === id ? " is-ativo" : ""}`}
              onMouseEnter={tocarHover}
              onClick={() => trocarAba(id)}
            >
              {rotulo}
            </button>
          ))}
        </nav>
      </header>

      {aba === "garganta" ? (
        <LojaNegraTeste
          saldoSryo={saldo || 4250}
          saldoStoken={saldoStoken || 18}
          modoStaff={simularStaff}
          onSair={() => trocarAba("sons")}
          onAviso={(msg, erro) => {
            tocar(erro ? "erro" : "sucesso");
            mostrarToast(msg, { erro });
          }}
        />
      ) : null}

      {aba === "lootbox" ? (
        <div className="ljt-sec-grid">
          <div className="panel">
            <h2>
              <NarutoText>Animação de Abertura da Lootbox</NarutoText>
            </h2>
            <p className="note-s" style={{ marginBottom: 14 }}>
              Cenário escuro de pedra iluminado pelas esferas, névoa em 2 camadas com parallax, poeira/brasas, órbita com rastro e zumbido de chakra, toques com trincas procedurais, segurar para carregar, explosão com física e sons integrados a <code>sons-teste.ts</code>.
            </p>
            <div className="ljt-caixas-grid">
              {CAIXAS_DEMO.map((cx) => (
                <article key={cx.id} className="ljt-caixa-card">
                  <div>
                    <strong>{cx.cabecalho.nome}</strong>
                    <p className="note-s">{cx.resumo}</p>
                  </div>
                  <button
                    type="button"
                    className="btn sm"
                    onMouseEnter={tocarHover}
                    onClick={() => {
                      tocar("modal-abrir");
                      setCaixaChave((k) => k + 1);
                      setCaixaAtiva(cx);
                    }}
                  >
                    <NarutoText>Abrir Lootbox (Teste)</NarutoText>
                  </button>
                </article>
              ))}
            </div>
          </div>
          <AjustesSomTeste />
        </div>
      ) : null}

      {aba === "sons" ? (
        <div className="ljt-sec-grid">
          <RoletaClaTeste />

          <div className="panel">
            <h2>
              <NarutoText>Painel de Efeitos Sonoros (Web Audio API)</NarutoText>
            </h2>
            <p className="note-s" style={{ marginBottom: 14 }}>
              Clique em cada botão para ouvir os sons originais com variação natural (±5% tom/volume) e anti-spam.
            </p>

            <div className="ljt-sons-grupos">
              {GRUPOS_SONS.map((gr) => (
                <div key={gr.titulo} className="ljt-som-grupo">
                  <h3>{gr.titulo}</h3>
                  <div className="ljt-som-botoes">
                    {gr.itens.map((it) => (
                      <button
                        key={it.nome}
                        type="button"
                        className="ljt-som-btn"
                        onMouseEnter={it.nome === "hover" ? tocarHover : undefined}
                        onClick={() => tocar(it.nome)}
                      >
                        <strong>{it.rotulo}</strong>
                        <small>{it.dica}</small>
                        <code>tocar(&apos;{it.nome}&apos;)</code>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {aba === "ajustes" ? <AjustesSomTeste /> : null}

      {caixaAtiva ? (
        <AberturaLootboxTeste
          key={`${caixaAtiva.id}-${caixaChave}`}
          cabecalho={caixaAtiva.cabecalho}
          restantes={caixaAtiva.resultado.restantes}
          abrir={async () => ({ ok: true, resultado: caixaAtiva.resultado })}
          onFechar={() => {
            tocar("modal-fechar");
            setCaixaAtiva(null);
          }}
          onAbrirOutra={() => {
            setCaixaChave((k) => k + 1);
          }}
        />
      ) : null}
    </section>
  );
}
