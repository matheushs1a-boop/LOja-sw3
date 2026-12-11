"use client";

import { useEffect, useRef } from "react";
import { Sons } from "@/lib/sons";

/**
 * Liga o gerenciador de sons uma vez e cuida dos sons "de moldura" do site:
 * - troca de aba: elementos role="tab" e links marcados com data-som-aba (só se não estiverem ativos);
 * - nova pendência da staff (só quando o número SOBE depois que a página abriu);
 * - modo Garganta: troca os sons normais pelas versões garganta_* e cala sino/koto.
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
  const musicaRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const musica = musicaRef.current;
    if (!musica) return;

    const sincronizarMusica = () => {
      const prefs = Sons.getPrefs();
      const volume = Math.min(1, Math.max(0, prefs.geral * prefs.musica * 0.35));
      musica.volume = volume;
      // A trilha continua tocando em segundo plano quando o usuário troca de aba.
      if (prefs.mudo || volume === 0) {
        musica.pause();
      } else if (musica.paused) {
        // Navegadores que bloqueiam autoplay permitem uma nova tentativa no primeiro gesto.
        void musica.play().catch(() => {});
      }
    };

    sincronizarMusica();
    window.addEventListener("sw3:sons-prefs", sincronizarMusica);
    document.addEventListener("click", sincronizarMusica, true);
    document.addEventListener("keydown", sincronizarMusica, true);
    return () => {
      window.removeEventListener("sw3:sons-prefs", sincronizarMusica);
      document.removeEventListener("click", sincronizarMusica, true);
      document.removeEventListener("keydown", sincronizarMusica, true);
      musica.pause();
    };
  }, []);

  useEffect(() => {
    Sons.iniciar();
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

  return <audio ref={musicaRef} src="/sons/musica/konoha-peace.m4a" loop preload="none" />;
}
