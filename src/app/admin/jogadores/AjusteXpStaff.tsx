"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { ajustarXp } from "@/app/admin/actions";
import { BarraNivel } from "@/components/BarraNivel";
import { useChaveOperacao } from "@/lib/use-chave-operacao";
import { formatarRyo } from "@/lib/format";
import { nivelMaximo, nivelPorXp, xpMaximo, xpParaNivel } from "@/lib/nivel";

type ModoXp = "adicionar" | "remover" | "definir_xp" | "definir_nivel";

const MODOS: { id: ModoXp; rotulo: string; campo: string }[] = [
  { id: "adicionar", rotulo: "Adicionar XP", campo: "Quanto XP dar" },
  { id: "remover", rotulo: "Remover XP", campo: "Quanto XP tirar" },
  { id: "definir_xp", rotulo: "Definir XP", campo: "XP total" },
  { id: "definir_nivel", rotulo: "Definir nível", campo: "Nível" },
];

interface Props {
  jogadorId: string;
  nomeJogador: string;
  /** XP atual lido do bot; undefined = não carregado (migration/leitura ausente). */
  xp: number | undefined;
  /** Unlimited: passa do nível 100. */
  semTeto?: boolean;
  onToast: (mensagem: string, erro?: boolean) => void;
}

/** Cartão do painel da staff: XP e nível do bot Iro (RPC staff_ajustar_xp). */
export function AjusteXpStaff({ jogadorId, nomeJogador, xp, semTeto, onToast }: Props) {
  const { aplicarResumoJogador } = useApp();
  const [modo, setModo] = useState<ModoXp>("adicionar");
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const chaveOp = useChaveOperacao();
  // Valor confirmado pelo servidor depois do último ajuste (antes do refresh chegar).
  const [xpLocal, setXpLocal] = useState<{ base: number | undefined; xp: number } | null>(null);
  const xpAtual = xpLocal && xpLocal.base === xp ? xpLocal.xp : xp;

  const nivelMax = nivelMaximo(semTeto);
  const xpMax = xpMaximo(semTeto);
  const n = Number(valor);
  const valido = valor.trim() !== "" && Number.isInteger(n) && n >= 0;
  const previsto =
    xpAtual === undefined || !valido
      ? null
      : Math.max(
          modo === "adicionar"
            ? xpAtual + n
            : modo === "remover"
              ? xpAtual - n
              : modo === "definir_xp"
                ? n
                : xpParaNivel(Math.min(n, nivelMax)),
          0,
        );

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!valido) return setErro("Digite um número inteiro.");
    if ((modo === "adicionar" || modo === "remover") && n === 0) return setErro("Use um valor maior que zero.");
    if ((modo === "adicionar" || modo === "remover") && n > 2_000_000) return setErro("O limite é 2.000.000 de XP por vez.");
    if (modo === "definir_nivel" && n > nivelMax) return setErro(`O nível vai de 0 a ${nivelMax}.`);
    if (modo === "definir_xp" && n > xpMax) return setErro(`O XP vai até ${formatarRyo(xpMax)} (nível ${nivelMax}).`);
    if (motivo.trim().length < 3) return setErro("Diga o motivo (aparece na auditoria).");

    setEnviando(true);
    try {
      const r = await ajustarXp({ jogadorId, modo, valor: n, motivo: motivo.trim(), chave: chaveOp.para(jogadorId, modo, n, motivo.trim()) });
      if (!r.ok) return setErro(r.mensagem);
      chaveOp.concluir();
      setXpLocal({ base: xp, xp: r.data.xp });
      setValor("");
      setMotivo("");
      const nivelTxt =
        r.data.nivel !== r.data.nivelAntes ? ` · nível ${r.data.nivelAntes} → ${r.data.nivel}` : ` · nível ${r.data.nivel}`;
      onToast(
        `${nomeJogador}: ${formatarRyo(r.data.xpAntes)} → ${formatarRyo(r.data.xp)} XP${nivelTxt}.` +
          (r.data.mudouFaixa ? " Peça para usar !rs no Discord (HP/Chakra mudam de faixa)." : ""),
      );
      aplicarResumoJogador(jogadorId, { xp: r.data.xp, nivel: r.data.nivel });
    } catch {
      setErro("Falha de conexão com o servidor. Confira a internet e tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  const campo = MODOS.find((m) => m.id === modo)!.campo;

  return (
    <form className="pj-card" onSubmit={enviar}>
      <div className="pj-card-head">
        <h4>XP e nível (bot Iro)</h4>
      </div>

      {xpAtual === undefined ? (
        <p className="pj-hint">XP indisponível: aplique a migration 0033 ou confira a ligação com o bot.</p>
      ) : (
        <BarraNivel xp={xpAtual} semTeto={semTeto} />
      )}

      <div className="pj-fields-3" style={{ marginTop: 14 }}>
        <label className="pj-field" htmlFor="pj-xp-modo">
          Ação
          <select id="pj-xp-modo" value={modo} onChange={(e) => setModo(e.target.value as ModoXp)}>
            {MODOS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.rotulo}
              </option>
            ))}
          </select>
        </label>
        <label className="pj-field" htmlFor="pj-xp-valor">
          {campo}
          <input
            id="pj-xp-valor"
            type="number"
            inputMode="numeric"
            min={0}
            max={modo === "definir_nivel" ? nivelMax : modo === "definir_xp" ? xpMax : 2_000_000}
            step={1}
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </label>
        <label className="pj-field" htmlFor="pj-xp-motivo">
          Motivo
          <input
            id="pj-xp-motivo"
            type="text"
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ex.: evento de sábado"
          />
        </label>
      </div>

      {erro ? (
        <p className="pj-alert-err" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>
          {erro}
        </p>
      ) : null}

      <div className="pj-form-foot">
        <span className="pj-hint">
          {previsto !== null && xpAtual !== undefined
            ? `Fica: ${formatarRyo(previsto)} XP · nível ${nivelPorXp(xpAtual, semTeto)} → ${nivelPorXp(previsto, semTeto)}`
            : "HP e Chakra não mudam aqui: o jogador usa !rs no Discord."}
        </span>
        <button type="submit" className="pj-btn pj-btn-primary" disabled={enviando || xpAtual === undefined}>
          {enviando ? "Salvando…" : "Aplicar"}
        </button>
      </div>
    </form>
  );
}
