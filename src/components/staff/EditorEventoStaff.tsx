"use client";

import { useRef, useState, useTransition } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { excluirEvento, salvarEvento } from "@/app/eventos/actions";
import { uploadMidiaItem } from "@/app/loja/staff-actions";
import type { EventoAgenda } from "@/types";

const TEMAS_CAPA: { valor: string; rotulo: string }[] = [
  { valor: "", rotulo: "Automático (pelo status)" },
  { valor: "coral", rotulo: "Coral (Festival)" },
  { valor: "ouro", rotulo: "Ouro (Lendário)" },
  { valor: "azul", rotulo: "Azul (Torneio)" },
  { valor: "torii", rotulo: "Torii (Vermelho)" },
  { valor: "floresta", rotulo: "Floresta (Verde)" },
  { valor: "noite", rotulo: "Noite (Sombrio)" },
];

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
  const [recompensa, setRecompensa] = useState(evento?.recompensa ?? "");
  const [requisito, setRequisito] = useState(evento?.requisito ?? "");
  const [localRp, setLocalRp] = useState(evento?.localRp ?? "");
  const [detalhes, setDetalhes] = useState(evento?.detalhes ?? "");
  const [kanji, setKanji] = useState(evento?.kanji ?? "");
  const [thumb, setThumb] = useState(evento?.thumb ?? "");
  const [thumbImg, setThumbImg] = useState(evento?.thumbImg ?? "");
  const [enviandoImg, setEnviandoImg] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const enviarCapa = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErro(null);
    setEnviandoImg(true);
    try {
      const fd = new FormData();
      fd.set("permitirVideo", "false");
      fd.set("file", file);
      const r = await uploadMidiaItem(fd);
      if (!r.ok) return setErro(r.mensagem);
      setThumbImg(r.data.url);
    } finally {
      setEnviandoImg(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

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
    const capaLimpa = thumbImg.trim();
    if (capaLimpa && !/^(https:\/\/|\/).+/.test(capaLimpa)) {
      return setErro("A URL da imagem de capa precisa começar com https:// ou /.");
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
        recompensa: recompensa.trim() || null,
        requisito: requisito.trim() || null,
        localRp: localRp.trim() || null,
        detalhes: detalhes.trim() || null,
        kanji: kanji.trim() || null,
        thumb: (thumb || null) as "coral" | "azul" | "torii" | "floresta" | "ouro" | "noite" | "custom" | null,
        thumbImg: capaLimpa || null,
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
    <BottomSheet aberto tituloId="h-editor-evento" onFechar={pendente || enviandoImg ? () => {} : onFechar} className="wide">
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
              rows={2}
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
            <label>
              Recompensa / Benefício (opcional)
              <input
                maxLength={120}
                placeholder="Ex.: +50.000 S Ryō e título exclusivo"
                value={recompensa}
                onChange={(e) => setRecompensa(e.target.value)}
              />
            </label>
          </div>
          <div className="row2">
            <label>
              Requisito (opcional)
              <input
                maxLength={120}
                placeholder="Ex.: Rank Chūnin+"
                value={requisito}
                onChange={(e) => setRequisito(e.target.value)}
              />
            </label>
            <label>
              Local no RP (opcional)
              <input
                maxLength={120}
                placeholder="Ex.: Arena da Aldeia da Folha"
                value={localRp}
                onChange={(e) => setLocalRp(e.target.value)}
              />
            </label>
          </div>
          <div className="row2">
            <label>
              Estilo da capa
              <select value={thumb} onChange={(e) => setThumb(e.target.value)}>
                {TEMAS_CAPA.map((t) => (
                  <option key={t.valor} value={t.valor}>{t.rotulo}</option>
                ))}
              </select>
            </label>
            <label>
              Kanji decorativo (opcional)
              <input
                maxLength={4}
                placeholder="Ex.: 祭, 忍, 戦"
                value={kanji}
                onChange={(e) => setKanji(e.target.value)}
              />
            </label>
          </div>
          <fieldset>
            <legend>Imagem de capa (opcional)</legend>
            <div style={{ display: "grid", gap: 8 }}>
              <div className="acts" style={{ justifyContent: "flex-start" }}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  hidden
                  onChange={(e) => void enviarCapa(e)}
                />
                <button type="button" className="btn sec sm" disabled={enviandoImg || pendente} onClick={() => fileRef.current?.click()}>
                  <NarutoText>{enviandoImg ? "Enviando..." : "Enviar imagem"}</NarutoText>
                </button>
                {thumbImg ? (
                  <button type="button" className="btn sec sm" disabled={pendente} onClick={() => setThumbImg("")}>
                    <NarutoText>Remover imagem</NarutoText>
                  </button>
                ) : null}
              </div>
              <input
                type="text"
                maxLength={500}
                placeholder="Ou cole a URL https://..."
                value={thumbImg}
                onChange={(e) => setThumbImg(e.target.value)}
              />
            </div>
          </fieldset>
          <label>
            Detalhes completos / Regras do evento (opcional)
            <textarea
              rows={4}
              maxLength={4000}
              placeholder="Cronograma, regras, premiações detalhadas..."
              value={detalhes}
              onChange={(e) => setDetalhes(e.target.value)}
            />
          </label>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
            Ativo (aparece para os jogadores)
          </label>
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
            <button type="submit" className="btn" disabled={pendente || enviandoImg}>
              <NarutoText>{evento ? "Salvar evento" : "Criar evento"}</NarutoText>
            </button>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
