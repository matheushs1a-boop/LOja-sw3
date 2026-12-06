"use client";

import { useEffect, useRef, useState } from "react";
import type { CartaoPlayer } from "@/lib/discord/roles/cartao";
import { NarutoText } from "@/components/NarutoText";
import type {
  CharacterRpgTraits,
  DiscordRoleCatalogItem,
  GuildMembershipStatus,
} from "@/lib/discord/types";

interface DadosRolesApi {
  guildMembershipStatus: GuildMembershipStatus;
  lastRoleSyncAt: string | null;
  roleSyncStale: boolean;
  needsReauth: boolean;
  traits: CharacterRpgTraits;
  roles: DiscordRoleCatalogItem[];
  cartao?: CartaoPlayer;
}

async function carregarEstadoCargos(signal: AbortSignal): Promise<DadosRolesApi | null> {
  const resposta = await fetch("/api/me/roles?refresh=auto", {
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  return resposta.ok ? ((await resposta.json()) as DadosRolesApi) : null;
}

/**
 * Mantém a sincronização silenciosa dos cargos do Discord para alimentar o Cartão do Player,
 * sem exibir as seções de "Cargos e fichas do Discord" nem "Fichas e recursos por cargo".
 * Só renderiza um aviso discreto se a conta ainda precisar autorizar leitura de cargos.
 */
export function PerfilCargosDiscord({
  onCartaoChange,
}: {
  onCartaoChange: (cartao: CartaoPlayer | null) => void;
}) {
  const [needsReauth, setNeedsReauth] = useState(false);
  const atualizando = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;

    async function atualizar() {
      if (atualizando.current || document.hidden) return;
      atualizando.current = true;
      try {
        const r = await carregarEstadoCargos(controller.signal);
        if (!ativo || !r) return;
        setNeedsReauth(Boolean(r.needsReauth));
        onCartaoChange(r.cartao ?? null);
      } catch {
        // Mantém a última leitura durante falhas temporárias de rede.
      } finally {
        if (ativo) atualizando.current = false;
      }
    }
    void atualizar();
    const timer = window.setInterval(() => void atualizar(), 60_000);
    const onVisibilidade = () => void atualizar();
    document.addEventListener("visibilitychange", onVisibilidade);
    return () => {
      ativo = false;
      atualizando.current = false;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilidade);
    };
  }, [onCartaoChange]);

  if (!needsReauth) return null;

  return (
    <div className="drc-alert" role="status">
      <strong>Permissão adicional necessária:</strong> autorize a leitura de cargos para carregar
      automaticamente seu clã, patente, atributos e HP/Chakra na carteirinha.{" "}
      <a href="/auth/discord?next=/perfil&reauth=1" className="btn sm" style={{ marginLeft: 8 }}>
        <NarutoText>Autorizar Discord</NarutoText>
      </a>
    </div>
  );
}
