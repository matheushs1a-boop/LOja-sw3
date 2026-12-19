"use client";

import { Sons } from "@/lib/sons";
import { useMemo, useState, type FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import { recompensarItemAction, recompensarMoedaAction, recompensarXpAction } from "@/app/ninja/recompensa-actions";
import { useChaveOperacao } from "@/lib/use-chave-operacao";
import { formatarRyo } from "@/lib/format";

type Tipo = "sryo" | "s_token" | "xp" | "item";

/**
 * Botão + painel "Dar recompensa" na ficha pública do jogador (Modo Staff).
 * Valor negativo retira. Toda alteração pede motivo e fica no histórico da staff.
 */
export function RecompensaJogadorStaff({
  jogadorId,
  jogadorNome,
  onConcluido,
}: {
  jogadorId: string;
  jogadorNome: string;
  /** Chamado após uma recompensa salva, para a ficha recarregar XP/nível. */
  onConcluido?: () => void;
}) {
  const { itens, mostrarToast, aplicarResumoJogador } = useApp();
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<Tipo>("sryo");
  const [valor, setValor] = useState("100");
  const [itemId, setItemId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const chaveOp = useChaveOperacao();

  const itensOrdenados = useMemo(
    () => [...itens].filter((i) => i.lethItemId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [itens],
  );

  const abrir = () => {
    setTipo("sryo");
    setValor("100");
    setItemId("");
    setMotivo("");
    setAberto(true);
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const numero = Math.trunc(Number(valor));
    if (!Number.isFinite(numero) || numero === 0) {
      mostrarToast("Informe um valor diferente de zero.", { erro: true });
      return;
    }
    if (motivo.trim().length < 3) {
      mostrarToast("Diga o motivo da recompensa (mínimo 3 letras).", { erro: true });
      return;
    }
    if (tipo === "item" && !itemId) {
      mostrarToast("Escolha o item.", { erro: true });
      return;
    }

    if (numero < 0) {
      const oque = tipo === "item" ? "itens" : tipo === "xp" ? "XP" : tipo === "sryo" ? "S Ryō" : "S Token";
      if (!window.confirm(`Retirar ${Math.abs(numero)} ${oque} de ${jogadorNome}?`)) return;
    }

    const chave = chaveOp.para(jogadorId, tipo, numero, itemId, motivo.trim());
    setEnviando(true);
    try {
      if (tipo === "item") {
        const r = await recompensarItemAction({
          jogadorId,
          itemId: Number(itemId),
          quantidade: numero,
          motivo: motivo.trim(),
          chave,
        });
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        if (numero > 0) Sons.tocar("loja_inventario_kunai"); // item guardado no inventário do jogador
        const nome = itens.find((i) => String(i.id) === itemId)?.nome ?? "item";
        mostrarToast(`${jogadorNome} agora tem ${r.data.quantidade}× ${nome}.`);
      } else if (tipo === "xp") {
        const r = await recompensarXpAction({ jogadorId, valor: numero, motivo: motivo.trim(), chave });
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        aplicarResumoJogador(jogadorId, { xp: r.data.xp, nivel: r.data.nivel });
        if (numero > 0) Sons.tocar("ui_sucesso");
        const nivel =
          r.data.nivel !== r.data.nivelAntes ? `nível ${r.data.nivelAntes} → ${r.data.nivel}` : `nível ${r.data.nivel}`;
        mostrarToast(
          `${numero > 0 ? "Enviado" : "Retirado"}: ${formatarRyo(Math.abs(numero))} XP. Agora ${formatarRyo(r.data.xp)} XP (${nivel}).` +
            (r.data.mudouFaixa ? " Peça para usar !rs no Discord." : ""),
        );
      } else {
        const r = await recompensarMoedaAction({ jogadorId, valor: numero, moeda: tipo, motivo: motivo.trim(), chave });
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        aplicarResumoJogador(jogadorId, tipo === "sryo" ? { ryo: Number(r.data.saldo) } : { stoken: Number(r.data.saldo) });
        if (numero > 0) Sons.tocar("loja_moeda");
        const rotulo = tipo === "sryo" ? "S Ryō" : "S Token";
        mostrarToast(`${numero > 0 ? "Enviado" : "Retirado"}: ${Math.abs(numero)} ${rotulo}. Saldo novo: ${formatarRyo(Number(r.data.saldo))}.`);
      }
      chaveOp.concluir();
      setAberto(false);
      onConcluido?.();
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Tente de novo sem mudar nada: se já entrou, não repete.", { erro: true });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <div className="acts">
        <button type="button" className="btn sm" onClick={abrir}>
          <SwIcon name="i-plus" />
          <NarutoText>Dar recompensa</NarutoText>
        </button>
      </div>

      <BottomSheet aberto={aberto} tituloId="h-recompensa-staff" onFechar={() => { if (!enviando) setAberto(false); }}>
        <h2 id="h-recompensa-staff" style={{ fontSize: "1.4rem", marginBottom: 12 }}>
          <NarutoText>{`Recompensa para ${jogadorNome}`}</NarutoText>
        </h2>
        <form className="tform" onSubmit={(e) => void enviar(e)}>
          <div className="row2">
            <label>
              Tipo
              <select value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
                <option value="sryo">S Ryō</option>
                <option value="s_token">S Token</option>
                <option value="xp">XP</option>
                <option value="item">Item</option>
              </select>
            </label>
            <label>
              {tipo === "item" ? "Quantidade" : "Valor"}
              <input
                type="number"
                inputMode="numeric"
                min={tipo === "item" ? -999 : tipo === "xp" ? -2_000_000 : -10_000_000}
                max={tipo === "item" ? 999 : tipo === "xp" ? 2_000_000 : 10_000_000}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            </label>
          </div>

          {tipo === "item" ? (
            <label>
              Item
              <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
                <option value="">Escolha um item…</option>
                {itensOrdenados.map((i) => (
                  <option key={i.id} value={String(i.id)}>
                    {i.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label>
            Motivo
            <input
              value={motivo}
              maxLength={200}
              placeholder="Ex.: prêmio do evento de sábado"
              onChange={(e) => setMotivo(e.target.value)}
            />
          </label>
          <p style={{ fontSize: "0.8rem", opacity: 0.8, margin: "4px 0 0" }}>
            Use valor negativo para retirar. Tudo fica registrado no histórico da staff.
          </p>

          <div className="acts" style={{ marginTop: 10 }}>
            <button type="button" className="btn sec" onClick={() => setAberto(false)}>
              <NarutoText>Cancelar</NarutoText>
            </button>
            <button type="submit" className="btn" disabled={enviando}>
              <NarutoText>{enviando ? "Enviando..." : "Confirmar"}</NarutoText>
            </button>
          </div>
        </form>
      </BottomSheet>
    </>
  );
}
