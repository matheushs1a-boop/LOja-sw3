"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { carregarFilaMissoes, listarMissoesAdmin } from "@/app/admin/missoes/actions";
import { listarCombates } from "@/app/admin/combate/actions";
import type { CombateResumoLista, MissaoAdmin, RelatoMissaoFila } from "@/types";

interface AdminDadosValor {
  carregando: boolean;
  fila: RelatoMissaoFila[];
  setFila: React.Dispatch<React.SetStateAction<RelatoMissaoFila[]>>;
  missoes: MissaoAdmin[];
  setMissoes: React.Dispatch<React.SetStateAction<MissaoAdmin[]>>;
  combates: CombateResumoLista[];
  recarregar: () => Promise<void>;
}

const Ctx = createContext<AdminDadosValor | null>(null);

export function AdminDadosProvider({ children }: { children: React.ReactNode }) {
  const { mostrarToast, setRelatosPendentesCount } = useApp();
  const [carregando, setCarregando] = useState(true);
  const [fila, setFila] = useState<RelatoMissaoFila[]>([]);
  const [missoes, setMissoes] = useState<MissaoAdmin[]>([]);
  const [combates, setCombates] = useState<CombateResumoLista[]>([]);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [f, m, c] = await Promise.all([carregarFilaMissoes(), listarMissoesAdmin(), listarCombates()]);
      if (f.ok) setFila(f.data);
      if (m.ok) setMissoes(m.data);
      if (c.ok) setCombates(c.data);
      const erro = [f, m, c].find((r) => !r.ok);
      if (erro && !erro.ok) mostrarToast(erro.mensagem, { erro: true });
    } catch {
      mostrarToast("Não foi possível falar com o banco agora. Tente de novo em instantes.", { erro: true });
    } finally {
      setCarregando(false);
    }
  }, [mostrarToast]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  useEffect(() => {
    setRelatosPendentesCount(fila.length);
  }, [fila.length, setRelatosPendentesCount]);

  const valor = useMemo(
    () => ({ carregando, fila, setFila, missoes, setMissoes, combates, recarregar }),
    [carregando, fila, missoes, combates, recarregar],
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useAdminDados(): AdminDadosValor {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdminDados deve ser usado dentro de AdminDadosProvider");
  return v;
}
