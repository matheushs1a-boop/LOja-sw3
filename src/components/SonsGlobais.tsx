"use client";

import { useEffect, useRef } from "react";
import { Sons } from "@/lib/sons";
import { Musica } from "@/lib/musica";
import { TelaEntrada } from "./TelaEntrada";

/**
 * Liga o gerenciador de sons uma vez e cuida dos sons "de moldura" do site:
 * - troca de aba: elementos role="tab" e links marcados com data-som-aba (só se não estiverem ativos);
 * - nova pendência da staff (só quando o número SOBE depois que a página abriu);
 * - modo Garganta: troca os sons normais pelas versões garganta_* e cala sino/koto;
 * - música de fundo em loop no site todo, menos na Garganta (src/lib/musica.ts, trilhas em src/lib/musicas.ts).
 */
export function SonsGlobais({
  dentroDaGarganta,
  pendenciasStaff,
  ehStaff,
  saldo,
  saldoStoken,
}: {
  dentroDaGarganta: boolean;
  pendenciasStaff: number;
  ehStaff: boolean;
  saldo: number;
  saldoStoken: number;
}) {
  useEffect(() => {
    Sons.iniciar();
    Musica.iniciar();
    const aoClicar = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('[role="tab"], [data-som-aba]') as HTMLElement | null;
      if (!el) return;
      if (el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-current") === "page") return;
      if (el.getAttribute("aria-disabled") === "true" || (el as HTMLButtonElement).disabled) return;
      Sons.tocar("ui_aba_papel"); // na Garganta vira garganta_aba_papel
    };
    document.addEventListener("click", aoClicar, { passive: true });
    return () => document.removeEventListener("click", aoClicar);
  }, []);

  useEffect(() => {
    Sons.setModoGarganta(dentroDaGarganta);
    // A música calma não combina com o abismo: na Garganta ela some e volta ao sair.
    Musica.setSilenciada(dentroDaGarganta);
  }, [dentroDaGarganta]);

  // Só toca quando chega pendência NOVA com a página aberta (nunca no carregamento).
  // A primeira contagem chega por fetch logo após abrir: os primeiros 8 s não contam.
  const anterior = useRef<number | null>(null);
  const montadoEm = useRef(0);
  useEffect(() => {
    montadoEm.current = performance.now();
  }, []);
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = pendenciasStaff;
    if (!ehStaff || antes === null || performance.now() - montadoEm.current < 8000) return;
    if (pendenciasStaff > antes) Sons.tocar("ui_notificacao_staff");
  }, [pendenciasStaff, ehStaff]);

  // Ganhou S Ryō / S Token fora de uma compra (recompensa da staff, bônus, realtime):
  // uma moeda. Não toca se o saldo caiu, no carregamento, nem colado num som principal
  // (missão paga, cupom, lootbox: a comemoração daquela ação já basta).
  const saldoAnterior = useRef<{ s: number; t: number } | null>(null);
  useEffect(() => {
    const antes = saldoAnterior.current;
    saldoAnterior.current = { s: saldo, t: saldoStoken };
    if (!antes || performance.now() - montadoEm.current < 8000) return;
    const subiu = saldo > antes.s || saldoStoken > antes.t;
    if (subiu && Sons.msDesdePrincipal() > 3000) Sons.tocar("loja_moeda");
  }, [saldo, saldoStoken]);

  return <TelaEntrada />;
}
