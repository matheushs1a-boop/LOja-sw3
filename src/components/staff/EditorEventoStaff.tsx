"use client";

import { useState, useTransition } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { excluirEvento, salvarEvento } from "@/app/eventos/actions";
import type { EventoAgenda } from "@/types";

// Editor de eventos do Modo Staff (como o "Novo evento" do loja-sw3.html).
// Só os campos que existem em public.eventos: nome, resumo, início, fim, desconto e ativo.

/** ISO → valor de <input type="datetime-local"> no fuso do navegador. */
function paraCampoLocal(iso: string | null | undefined, padraoMs: number): string {
  const ms = iso ? Date.parse(iso) : NaN;
  const d = new Date(Number.isFinite(ms) ? ms : padraoMs);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Valor do campo local → ISO com fuso (o banco guarda timestamptz). */
function paraIso(local: string): string | null {
  const ms = Date.parse(local);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function EditorEventoStaff({
  evento,
  onFechar,
}: {
  /** null = novo evento. */
  evento: EventoAgenda | null;
  onFechar: () => void;
}) {
  const router = useRouter();
  const { mostrarToast } = useApp();
  const [pendente, iniciar] = useTransition();
  const [nome, setNome] = useState(evento?.nome ?? "");
  const [descricao, setDescricao] = useState(evento?.descricao ?? "");
  const [inicio, setInicio] = useState(() => paraCampoLocal(evento?.inicioIso, Date.now()));
  const [fim, setFim] = useState(() => paraCampoLocal(evento?.fimIso, Date.now() + 7 * 86400000));
  const [desconto, setDesconto] = useState(String(evento?.descontoPct ?? 0));
  const [ativo, setAtivo] = useState(evento?.habilitado ?? true);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    const inicioIso = paraIso(inicio);
    const fimIso = paraIso(fim);
    const descontoNum = Number(desconto);
    if (nome.trim().length < 3) return setErro("O nome precisa de pelo menos 3 letras.");
    if (!inicioIso || !fimIso) return setErro("Preencha o início e o fim.");
    if (Date.parse(fimIso) <= Date.parse(inicioIso)) return setErro("O fim precisa ser depois do início.");
    if (!Number.isInteger(descontoNum) || descontoNum < 0 || descontoNum > 90) {
      return setErro("O desconto vai de 0 a 90%.");
    }
    setErro(null);
    iniciar(async () => {
      const r = await salvarEvento({
        ...(evento ? { id: Number(evento.id) } : {}),
        nome: nome.trim(),
        descricao: descricao.trim(),
        inicio: inicioIso,
        fim: fimIso,
        descontoPct: descontoNum,
        ativo,
      });
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      mostrarToast(evento ? "Evento salvo" : "Evento criado");
      onFechar();
      router.refresh();
    });
  };

  const excluir = () => {
    if (!evento) return;
    iniciar(async () => {
      const r = await excluirEvento(Number(evento.id));
      if (!r.ok) {
        setErro(r.mensagem);
        setConfirmarExclusao(false);
        return;
      }
      mostrarToast("Evento excluído");
      onFechar();
      router.refresh();
    });
  };

  return (
    <BottomSheet aberto tituloId="h-editor-evento" onFechar={onFechar} className="wide">
      <h2 id="h-editor-evento" style={{ fontSize: "1.35rem", marginBottom: 12 }}>
        <NarutoText>{evento ? "Editar evento" : "Novo evento"}</NarutoText>
      </h2>

      {confirmarExclusao ? (
        <>
          <p className="sh-desc">
            O evento some da página de Eventos para todos. Itens exclusivos dele deixam de ser
            exclusivos e voltam a ser vendidos normalmente. Para só esconder o evento, desmarque
            &quot;Ativo&quot;.
          </p>
          <div className="acts" style={{ marginTop: 16 }}>
            <button type="button" className="btn sec" onClick={() => setConfirmarExclusao(false)} disabled={pendente}>
              <NarutoText>Voltar</NarutoText>
            </button>
            <button type="button" className="btn" onClick={excluir} disabled={pendente}>
              <NarutoText>Excluir evento</NarutoText>
            </button>
          </div>
        </>
      ) : (
        <form className="tform" onSubmit={salvar} noValidate>
          <label>
            Nome do evento
            <input
              maxLength={60}
              placeholder="Ex.: Torneio dos Três Clãs"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </label>
          <label>
            Resumo no card
            <textarea
              rows={3}
              maxLength={400}
              placeholder="Explique o evento em poucas linhas"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </label>
          <div className="row2">
            <label>
              Começa em
              <input type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </label>
            <label>
              Termina em
              <input type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
            </label>
          </div>
          <div className="row2">
            <label>
              Desconto na loja (%)
              <input
                type="number"
                min={0}
                max={90}
                step={1}
                inputMode="numeric"
                value={desconto}
                onChange={(e) => setDesconto(e.target.value)}
              />
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "end" }}>
              <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
              Ativo (aparece para os jogadores)
            </label>
          </div>
          {erro ? <p className="field-err" role="alert">{erro}</p> : null}
          <div className="acts" style={{ marginTop: 6 }}>
            {evento ? (
              <button type="button" className="btn sec" onClick={() => setConfirmarExclusao(true)} disabled={pendente}>
                <NarutoText>Excluir</NarutoText>
              </button>
            ) : (
              <button type="button" className="btn sec" onClick={onFechar} disabled={pendente}>
                <NarutoText>Cancelar</NarutoText>
              </button>
            )}
            <button type="submit" className="btn" disabled={pendente}>
              <NarutoText>{evento ? "Salvar evento" : "Criar evento"}</NarutoText>
            </button>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
