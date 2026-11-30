"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { carregarFilaMissoes, listarMissoesAdmin } from "@/app/admin/missoes/actions";
import { listarCombates } from "@/app/admin/combate/actions";
import { MOCK_FILA_RELATOS, MOCK_MISSOES_ADMIN, combateMockInicial } from "@/lib/mock-staff";
import type { CombateDetalhe, CombateResumoLista, MissaoAdmin, RelatoMissaoFila } from "@/types";

interface AdminDadosValor {
  carregando: boolean;
  fila: RelatoMissaoFila[];
  setFila: React.Dispatch<React.SetStateAction<RelatoMissaoFila[]>>;
  missoes: MissaoAdmin[];
  setMissoes: React.Dispatch<React.SetStateAction<MissaoAdmin[]>>;
  combates: CombateResumoLista[];
  recarregar: () => Promise<void>;
  /** Só na prévia local: combates guardados em memória. */
  combatesMock: CombateDetalhe[];
  setCombatesMock: React.Dispatch<React.SetStateAction<CombateDetalhe[]>>;
}

const Ctx = createContext<AdminDadosValor | null>(null);

export function AdminDadosProvider({ children }: { children: React.ReactNode }) {
  const { modoSupabase, jogadores, mostrarToast, setRelatosPendentesCount } = useApp();
  const [carregando, setCarregando] = useState(modoSupabase);
  const [fila, setFila] = useState<RelatoMissaoFila[]>(modoSupabase ? [] : MOCK_FILA_RELATOS);
  const [missoes, setMissoes] = useState<MissaoAdmin[]>(modoSupabase ? [] : MOCK_MISSOES_ADMIN);
  const [combatesReais, setCombatesReais] = useState<CombateResumoLista[]>([]);
  const [combatesMock, setCombatesMock] = useState<CombateDetalhe[]>(() =>
    modoSupabase ? [] : [combateMockInicial(jogadores)],
  );

  const recarregar = useCallback(async () => {
    if (!modoSupabase) return;
    setCarregando(true);
    try {
      const [f, m, c] = await Promise.all([carregarFilaMissoes(), listarMissoesAdmin(), listarCombates()]);
      if (f.ok) setFila(f.data);
      if (m.ok) setMissoes(m.data);
      if (c.ok) setCombatesReais(c.data);
      const erro = [f, m, c].find((r) => !r.ok);
      if (erro && !erro.ok) mostrarToast(erro.mensagem, { erro: true });
    } finally {
      setCarregando(false);
    }
  }, [modoSupabase, mostrarToast]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  useEffect(() => {
    setRelatosPendentesCount(fila.length);
  }, [fila.length, setRelatosPendentesCount]);

  const combates = useMemo<CombateResumoLista[]>(
    () =>
      modoSupabase
        ? combatesReais
        : combatesMock
            .filter((c) => c.status !== "encerrado")
            .map((c) => ({
              id: c.id,
              missaoId: c.missaoId,
              missaoTitulo: c.missaoTitulo,
              status: c.status,
              bossNome: c.bossNome,
              participantes: c.lista.length,
            })),
    [combatesMock, combatesReais, modoSupabase],
  );

  const valor = useMemo(
    () => ({ carregando, fila, setFila, missoes, setMissoes, combates, recarregar, combatesMock, setCombatesMock }),
    [carregando, fila, missoes, combates, recarregar, combatesMock],
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useAdminDados(): AdminDadosValor {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdminDados deve ser usado dentro de AdminDadosProvider");
  return v;
}
