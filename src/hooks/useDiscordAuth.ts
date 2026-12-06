"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RespostaApiMe, UsuarioDiscord } from "@/lib/discord/types";

export interface UseDiscordAuthOpcoes {
  onSupabaseJustLinked?: () => void;
}

export interface UseDiscordAuthResultado {
  usuarioDiscord: UsuarioDiscord | null;
  carregandoDiscord: boolean;
  saindoDiscord: boolean;
  sairDiscord: () => Promise<boolean>;
  recarregarSessaoDiscord: () => Promise<void>;
}

async function consultarApiMe(signal?: AbortSignal): Promise<RespostaApiMe> {
  const response = await fetch("/api/me", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    return { authenticated: false, user: null };
  }
  return (await response.json()) as RespostaApiMe;
}

/**
 * Consulta o estado real da sessão Discord diretamente no backend (`/api/me`).
 * Nunca persiste tokens ou credenciais em localStorage/sessionStorage.
 */
export function useDiscordAuth(
  opcoes?: UseDiscordAuthOpcoes,
): UseDiscordAuthResultado {
  const [usuarioDiscord, setUsuarioDiscord] = useState<UsuarioDiscord | null>(null);
  const [carregandoDiscord, setCarregandoDiscord] = useState(true);
  const [saindoDiscord, setSaindoDiscord] = useState(false);
  const onLinkedRef = useRef(opcoes?.onSupabaseJustLinked);

  useEffect(() => {
    onLinkedRef.current = opcoes?.onSupabaseJustLinked;
  }, [opcoes?.onSupabaseJustLinked]);

  const recarregarSessaoDiscord = useCallback(async () => {
    try {
      const dados = await consultarApiMe();
      setUsuarioDiscord(dados.authenticated && dados.user ? dados.user : null);
      if (dados.supabaseJustLinked) {
        onLinkedRef.current?.();
      }
    } catch {
      setUsuarioDiscord(null);
    } finally {
      setCarregandoDiscord(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;

    consultarApiMe(controller.signal)
      .then((dados) => {
        if (!ativo) return;
        setUsuarioDiscord(dados.authenticated && dados.user ? dados.user : null);
        if (dados.supabaseJustLinked) {
          onLinkedRef.current?.();
        }
      })
      .catch((erro: unknown) => {
        if (!ativo) return;
        if (erro instanceof DOMException && erro.name === "AbortError") return;
        setUsuarioDiscord(null);
      })
      .finally(() => {
        if (!ativo) return;
        setCarregandoDiscord(false);
      });

    return () => {
      ativo = false;
      controller.abort();
    };
  }, []);

  const sairDiscord = useCallback(async (): Promise<boolean> => {
    if (saindoDiscord) return false;
    setSaindoDiscord(true);
    try {
      const response = await fetch("/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        return false;
      }
      setUsuarioDiscord(null);
      return true;
    } catch {
      return false;
    } finally {
      setSaindoDiscord(false);
    }
  }, [saindoDiscord]);

  return {
    usuarioDiscord,
    carregandoDiscord,
    saindoDiscord,
    sairDiscord,
    recarregarSessaoDiscord,
  };
}
